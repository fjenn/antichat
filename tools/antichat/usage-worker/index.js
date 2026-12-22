// Anonymous active-use count for AntiChat (app side: src/antichat/app/usage.ts).
// POST /ping {v, id, platform, version, edition, test}: one row per install id
// per UTC day. Nothing else is stored: no IP address, no headers, no content.
// GET /stats?token=…  (secret STATS_TOKEN): DAU, WAU, MAU and new installs.
// Pings with test: true are kept apart and never in the real numbers.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PLATFORMS = new Set(['ios', 'android']);
const EDITIONS = new Set(['plain', 'publik']);

function day(offset = 0) {
  return new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
}

async function ping(request, env) {
  let b;
  try {
    b = await request.json();
  } catch {
    return new Response('bad', {status: 400});
  }
  const version = String(b?.version ?? '').slice(0, 20);
  if (
    !ID.test(String(b?.id)) ||
    !PLATFORMS.has(b?.platform) ||
    !EDITIONS.has(b?.edition) ||
    !/^[0-9][0-9.]*$/.test(version)
  ) {
    return new Response('bad', {status: 400});
  }
  const test = b.test === false ? 0 : 1;
  const today = day();
  // INSERT OR IGNORE: repeat pings of the same day write nothing.
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO active (day, id, platform, version, edition, test) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(today, b.id, b.platform, version, b.edition, test),
    env.DB.prepare(
      'INSERT OR IGNORE INTO installs (id, first_day, platform, edition, test) VALUES (?, ?, ?, ?, ?)',
    ).bind(b.id, today, b.platform, b.edition, test),
  ]);
  return new Response(null, {status: 204});
}

async function stats(env, test) {
  const q = (sql, ...args) =>
    env.DB.prepare(sql)
      .bind(...args)
      .all()
      .then(r => r.results);
  const distinct = from =>
    q(
      'SELECT platform, edition, COUNT(DISTINCT id) AS n FROM active WHERE test = ? AND day >= ? GROUP BY platform, edition',
      test,
      from,
    );
  const total = rows => rows.reduce((s, r) => s + r.n, 0);
  const [dauRows, wauRows, mauRows, days, installs, versions, all] =
    await Promise.all([
      distinct(day(0)),
      distinct(day(6)),
      distinct(day(29)),
      q(
        'SELECT day, COUNT(*) AS active FROM active WHERE test = ? AND day >= ? GROUP BY day ORDER BY day DESC',
        test,
        day(29),
      ),
      q(
        'SELECT first_day AS day, COUNT(*) AS new FROM installs WHERE test = ? AND first_day >= ? GROUP BY first_day',
        test,
        day(29),
      ),
      q(
        'SELECT edition, platform, version, COUNT(DISTINCT id) AS n FROM active WHERE test = ? AND day >= ? GROUP BY edition, platform, version ORDER BY n DESC',
        test,
        day(6),
      ),
      q('SELECT COUNT(*) AS n FROM installs WHERE test = ?', test),
    ]);
  const newBy = Object.fromEntries(installs.map(r => [r.day, r.new]));
  return {
    utcDay: day(),
    test: !!test,
    dau: total(dauRows),
    wau: total(wauRows),
    mau: total(mauRows),
    installsAllTime: all[0]?.n ?? 0,
    split: {dau: dauRows, wau: wauRows, mau: mauRows},
    versionsLast7Days: versions,
    last30Days: days.map(d => ({...d, new: newBy[d.day] ?? 0})),
  };
}

const esc = s => String(s).replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);
function html(s) {
  const rows = (list, cols) =>
    list
      .map(r => `<tr>${cols.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`)
      .join('');
  return `<!doctype html><meta name=viewport content="width=device-width"><title>AntiChat use</title>
<style>body{font:15px system-ui;margin:24px;max-width:640px}td,th{padding:3px 10px;text-align:left}b{font-size:28px}</style>
<h2>AntiChat active users${s.test ? ' (test builds)' : ''}</h2><p>UTC day ${s.utcDay}</p>
<p><b>${s.dau}</b> today &nbsp; <b>${s.wau}</b> 7 days &nbsp; <b>${s.mau}</b> 30 days &nbsp; ${s.installsAllTime} installs all time</p>
<h3>Split (30 days)</h3><table><tr><th>Platform<th>Edition<th>Users</tr>${rows(s.split.mau, ['platform', 'edition', 'n'])}</table>
<h3>Versions (7 days)</h3><table><tr><th>Edition<th>Platform<th>Version<th>Users</tr>${rows(s.versionsLast7Days, ['edition', 'platform', 'version', 'n'])}</table>
<h3>Per day</h3><table><tr><th>Day<th>Active<th>New</tr>${rows(s.last30Days, ['day', 'active', 'new'])}</table>
<p>Add &amp;test=1 to the address for test builds, &amp;format=json for JSON.</p>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/ping') {
      return ping(request, env);
    }
    if (request.method === 'GET' && url.pathname === '/stats') {
      const token = url.searchParams.get('token') ?? '';
      if (!env.STATS_TOKEN || token !== env.STATS_TOKEN) {
        return new Response('not found', {status: 404});
      }
      const s = await stats(env, url.searchParams.get('test') === '1' ? 1 : 0);
      return url.searchParams.get('format') === 'json'
        ? Response.json(s)
        : new Response(html(s), {
            headers: {
              'content-type': 'text/html; charset=utf-8',
              'cache-control': 'no-store',
            },
          });
    }
    return new Response('not found', {status: 404});
  },
  async scheduled(_event, env) {
    await env.DB.prepare('DELETE FROM active WHERE day < ?').bind(day(400)).run();
  },
};
