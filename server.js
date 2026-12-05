'use strict';

// Local development server (Vercel uses api/index.js). Env: PORT, ADMIN_USER, ADMIN_PASSWORD, DATABASE_URL.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { handle } = require('./lib/app');

const PORT = Number(process.env.PORT) || 3000;
const PUB = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const CLEAN_PAGES = { '/': '/index.html' };
for (const name of ['about', 'gallery', 'early-bird', 'form', 'admin']) {
  CLEAN_PAGES[`/${name}`] = CLEAN_PAGES[`/${name}/`] = `/${name}.html`;
}

const API_ROUTE = /^\/(api|export|photo)\//;

function serveStatic(req, res, pathname) {
  let file;
  try {
    file = path.join(PUB, decodeURIComponent(CLEAN_PAGES[pathname] || pathname));
  } catch {
    res.writeHead(400);
    return res.end();
  }

  if (!file.startsWith(PUB + path.sep)) {
    res.writeHead(404);
    return res.end();
  }

  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end('{"error":"Not found"}');
    }

    const ext = path.extname(file).toLowerCase();
    const isAdmin = file.endsWith(path.sep + 'admin.html');
    const etag = `W/"${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16)}"`;
    const headers = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': ['.html', '.css', '.js'].includes(ext)
        ? 'public, max-age=0, must-revalidate'
        : 'public, max-age=2592000',
      ETag: etag,
    };

    if (isAdmin) {
      headers['Cache-Control'] = 'no-store';
      headers['X-Robots-Tag'] = 'noindex, nofollow';
      delete headers.ETag;
    } else if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }

    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://local').pathname;
  if (API_ROUTE.test(pathname)) return handle(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end();
  }
  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`Cultural Section running at http://localhost:${PORT}  (form: /form, admin: /admin)`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
