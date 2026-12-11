/* Minimal zero-dep proxy + static server for the Vocabulary Atlas dashboard.
   Why: some podcast RSS hosts (TED via acast, VOA via voanews) do NOT send
   Access-Control-Allow-Origin, so the browser cannot fetch the episode list.
   This tiny server fetches the RSS and re-serves it with CORS: *. The mp3s
   themselves are already CORS-open, so only the feed list needs proxying.

   Run:  node proxy.js        (default http://127.0.0.1:8777)
   Then open:  http://127.0.0.1:8777/dashboard.html
   Override port:  PORT=9000 node proxy.js
*/
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL, URLSearchParams } = require('url');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT, 10) || 8777;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36 vocab-proxy';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.xml': 'application/rss+xml; charset=utf-8', '.rss': 'application/rss+xml; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2'
};

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
}

// Follow up to 6 redirects manually and stream the final body with CORS.
function proxyFetch(target, res, depth) {
  depth = depth || 0;
  let parsed;
  try { parsed = new URL(target); } catch (e) { res.writeHead(400); res.end('bad url'); return; }
  if (!/^https?:$/.test(parsed.protocol)) { res.writeHead(400); res.end('only http(s) allowed'); return; }
  if (depth > 6) { res.writeHead(502); res.end('too many redirects'); return; }

  const mod = parsed.protocol === 'https:' ? https : http;
  const up = mod.get(target, {
    headers: { 'User-Agent': BROWSER_UA, 'Accept': '*/*' },
    rejectUnauthorized: false,
    timeout: 20000
  }, (upstream) => {
    const code = upstream.statusCode || 0;
    if (code >= 301 && code <= 308 && upstream.headers.location) {
      upstream.resume();
      const next = new URL(upstream.headers.location, target).href;
      return proxyFetch(next, res, depth + 1);
    }
    if (code >= 400) {
      const err = [];
      upstream.on('data', c => err.push(c));
      upstream.on('end', () => { setCors(res); res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('upstream ' + code); });
      return;
    }
    const chunks = [];
    upstream.on('data', c => chunks.push(c));
    upstream.on('end', () => {
      const body = Buffer.concat(chunks);
      const ct = upstream.headers['content-type'] || 'application/octet-stream';
      setCors(res);
      res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-store' });
      res.end(body);
    });
    upstream.on('error', e => { res.writeHead(502); res.end('stream error ' + e.message); });
  });
  up.on('error', e => { res.writeHead(502); res.end('fetch error ' + e.message); });
  up.on('timeout', () => { up.destroy(); res.writeHead(504); res.end('timeout'); });
}

function serveStatic(pathname, res) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '\\') rel = '/dashboard.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (file.indexOf(ROOT) !== 0) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found: ' + rel); return; }
    res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/proxy') {
    const t = new URLSearchParams(u.search).get('url');
    if (!t) { res.writeHead(400); res.end('need ?url='); return; }
    return proxyFetch(t, res, 0);
  }
  if (u.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return; }
  serveStatic(u.pathname, res);
});

server.listen(PORT, () => {
  console.log('Vocabulary Atlas proxy running:');
  console.log('  open   http://127.0.0.1:' + PORT + '/dashboard.html');
  console.log('  rss    http://127.0.0.1:' + PORT + '/proxy?url=<encoded feed>');
  console.log('  health http://127.0.0.1:' + PORT + '/health');
});
