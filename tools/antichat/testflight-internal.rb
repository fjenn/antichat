#!/usr/bin/env ruby
# frozen_string_literal: true
# Put an exported AntiChat .ipa on TestFlight for internal testing only (no App Review, no external
# group, no public link). Needs the App Store Connect app record for ai.antichat.app (the API
# cannot create one) and an App Store Connect API key.
#
#   ASC_KEY_PATH=... ASC_KEY_ID=... ASC_ISSUER_ID=... ruby tools/antichat/testflight-internal.rb <AntiChat.ipa>
#
# Steps: upload with altool (skipped when the build is already there), wait for processing, set
# export compliance (no non-exempt encryption), make sure an internal group "Team" with access to
# all builds exists, and add the account holder to it as a tester. Stdlib only.
require "openssl"
require "json"
require "base64"
require "net/http"
require "uri"

BUNDLE = ENV.fetch("ASC_BUNDLE", "ai.antichat.app")
IPA = ARGV[0] or abort "usage: #{$PROGRAM_NAME} <AntiChat.ipa>"
KEY_PATH = ENV.fetch("ASC_KEY_PATH")
KEY_ID = ENV.fetch("ASC_KEY_ID")
ISSUER = ENV.fetch("ASC_ISSUER_ID")

def b64url(bytes) = Base64.urlsafe_encode64(bytes, padding: false)

def token
  key = OpenSSL::PKey.read(File.read(KEY_PATH))
  now = Time.now.to_i
  head = b64url(JSON.generate({ alg: "ES256", kid: KEY_ID, typ: "JWT" }))
  body = b64url(JSON.generate({ iss: ISSUER, iat: now, exp: now + 600, aud: "appstoreconnect-v1" }))
  der = key.sign(OpenSSL::Digest.new("SHA256"), "#{head}.#{body}")
  raw = OpenSSL::ASN1.decode(der).value.map { |i| i.value.to_s(2).rjust(32, "\0".b) }.join
  "#{head}.#{body}.#{b64url(raw)}"
end

def api(method, path, body = nil)
  uri = URI("https://api.appstoreconnect.apple.com#{path}")
  req = Net::HTTP.const_get(method.capitalize).new(uri, "Authorization" => "Bearer #{token}",
                                                        "Content-Type" => "application/json")
  req.body = JSON.generate(body) if body
  res = Net::HTTP.start(uri.host, uri.port, use_ssl: true, read_timeout: 60) { |h| h.request(req) }
  abort "#{method} #{uri.path}: HTTP #{res.code} #{res.body.to_s[0, 600]}" unless res.is_a?(Net::HTTPSuccess)
  res.body.to_s.empty? ? {} : JSON.parse(res.body)
end

app = api("GET", "/v1/apps?filter[bundleId]=#{BUNDLE}")["data"].find { |a| a.dig("attributes", "bundleId") == BUNDLE }
abort "no App Store Connect app record for #{BUNDLE}: create it in App Store Connect first" unless app
app_id = app["id"]
puts "app #{app_id} (#{app.dig('attributes', 'name')})"

info = `unzip -p "#{IPA}" 'Payload/*.app/Info.plist' | plutil -convert json -o - -`
plist = JSON.parse(info)
version = plist.fetch("CFBundleShortVersionString")
build_no = plist.fetch("CFBundleVersion")

find_build = lambda do
  api("GET", "/v1/builds?filter[app]=#{app_id}&filter[version]=#{build_no}" \
             "&filter[preReleaseVersion.version]=#{version}&limit=5")["data"].first
end

unless find_build.call
  puts "uploading #{version} (#{build_no})"
  ok = system("xcrun", "altool", "--upload-app", "-f", IPA, "-t", "ios", "--apiKey", KEY_ID,
              "--apiIssuer", ISSUER, "--apple-id", app_id)
  abort "upload failed" unless ok
end

build = nil
120.times do
  build = find_build.call
  state = build&.dig("attributes", "processingState")
  puts "processing: #{state || 'not visible yet'}"
  break if %w[VALID FAILED INVALID].include?(state)
  sleep 30
end
abort "build did not finish processing" unless build&.dig("attributes", "processingState") == "VALID"

if build.dig("attributes", "usesNonExemptEncryption").nil?
  api("PATCH", "/v1/builds/#{build['id']}",
      { data: { type: "builds", id: build["id"], attributes: { usesNonExemptEncryption: false } } })
end

groups = api("GET", "/v1/apps/#{app_id}/betaGroups")["data"]
group = groups.find { |g| g.dig("attributes", "isInternalGroup") }
group ||= api("POST", "/v1/betaGroups", { data: {
  type: "betaGroups", attributes: { name: "Team", isInternalGroup: true, hasAccessToAllBuilds: true },
  relationships: { app: { data: { type: "apps", id: app_id } } }
} })["data"]
puts "internal group #{group['id']} (#{group.dig('attributes', 'name')})"

unless group.dig("attributes", "hasAccessToAllBuilds")
  api("POST", "/v1/betaGroups/#{group['id']}/relationships/builds", { data: [{ type: "builds", id: build["id"] }] })
end

holder = api("GET", "/v1/users?limit=200")["data"].find { |u| u.dig("attributes", "roles").include?("ACCOUNT_HOLDER") }
abort "no account holder found" unless holder
email = holder.dig("attributes", "username")
present = api("GET", "/v1/betaGroups/#{group['id']}/betaTesters?limit=200")["data"]
          .any? { |t| t.dig("attributes", "email").to_s.casecmp?(email) }
unless present
  api("POST", "/v1/betaTesters", { data: {
    type: "betaTesters",
    attributes: { email: email, firstName: holder.dig("attributes", "firstName"),
                  lastName: holder.dig("attributes", "lastName") },
    relationships: { betaGroups: { data: [{ type: "betaGroups", id: group["id"] }] } }
  } })
end
puts "done: build #{version} (#{build_no}) is VALID and in internal group #{group.dig('attributes', 'name')}" \
     " with the account holder"
