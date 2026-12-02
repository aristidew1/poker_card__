#!/usr/bin/env node
// Local preview server replicating Caddy's production routing for Local Poker:
//   /          -> demo/index.html
//   /demo/*    -> demo/*
//   /app/*     -> build/web/* (or helpful build guidance if Flutter web isn't built yet)
//   /favicon.svg -> web/favicon.svg
//
// Usage: node scripts/dev-preview.mjs [port]

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const demoDir = path.join(rootDir, 'demo');
const webDir = path.join(rootDir, 'web');
const buildWebDir = path.join(rootDir, 'build', 'web');
const port = Number(process.argv[2] || process.env.PORT || 8421);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function safeResolve(baseDir, relPath) {
  const clean = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, clean);
  if (!resolved.startsWith(baseDir)) return null;
  return resolved;
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

const APP_MISSING_HTML = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Local Poker — Client Flutter Web non compilé</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#090705;color:#f8efe0;font:16px/1.55 system-ui,-apple-system,sans-serif}
    main{max-width:520px;padding:28px;border-radius:16px;border:1px solid rgba(239,200,141,.35);background:#121713}
    h1{margin:0 0 10px;color:#efc88d;font-size:1.45rem}
    code{display:block;margin:14px 0;padding:12px 14px;border-radius:8px;background:#090d0b;color:#8ee0b0;font-size:.9rem}
    a{display:inline-block;margin-top:8px;padding:10px 16px;border-radius:8px;background:#efc88d;color:#1e140a;font-weight:700;text-decoration:none}
  </style>
</head>
<body>
  <main>
    <h1>Client Flutter Web (<code>/app/</code>) non compilé en local</h1>
    <p>Le dossier <code>build/web</code> n’existe pas encore sur cette machine. Pour compiler le client Web Flutter localement :</p>
    <code>flutter build web --release --base-href /app/</code>
    <p>Astuce : sur une partie réelle en Wi-Fi local, le téléphone Host sert directement son propre client Web léger sur <code>http://&lt;ip-host&gt;:8765/</code> sans blocage HTTPS.</p>
    <a href="/">← Retour à la table 3D</a>
  </main>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/app') {
    res.writeHead(308, { Location: '/app/' });
    res.end();
    return;
  }

  if (urlPath === '/' || urlPath === '/index.html') {
    return sendFile(res, path.join(demoDir, 'index.html'));
  }

  if (urlPath === '/favicon.svg') {
    return sendFile(res, path.join(webDir, 'favicon.svg'));
  }

  if (urlPath.startsWith('/demo/')) {
    const file = safeResolve(demoDir, urlPath.slice('/demo/'.length));
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return sendFile(res, file);
    }
  }

  if (urlPath.startsWith('/app/')) {
    if (!fs.existsSync(path.join(buildWebDir, 'index.html'))) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(APP_MISSING_HTML);
      return;
    }
    const rel = urlPath === '/app/' ? 'index.html' : urlPath.slice('/app/'.length);
    const file = safeResolve(buildWebDir, rel);
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return sendFile(res, file);
    }
    return sendFile(res, path.join(buildWebDir, 'index.html'));
  }

  // Fallback for Flutter root-relative assets when build/web exists
  const buildCandidate = safeResolve(buildWebDir, urlPath);
  if (buildCandidate && fs.existsSync(buildCandidate) && fs.statSync(buildCandidate).isFile()) {
    return sendFile(res, buildCandidate);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`Not found: ${urlPath}`);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Local Poker preview running at http://localhost:${port}/`);
});
