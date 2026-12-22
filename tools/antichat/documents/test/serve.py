"""Dev only: serves the engine on 127.0.0.1:8931 for timing it in a phone's web engine."""
import http.server, json, os, urllib.parse
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.wasm': 'application/wasm'}
    def do_GET(self):
        if self.path.startswith('/log?'):
            open('.cache/web.log', 'a').write(urllib.parse.unquote(self.path[5:]) + '\n')
            self.send_response(204); self.end_headers(); return
        if self.path == '/wheels.json':
            body = json.dumps(os.listdir('.cache/wheels')).encode()
            self.send_response(200); self.end_headers(); self.wfile.write(body); return
        super().do_GET()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', 8931), H).serve_forever()
