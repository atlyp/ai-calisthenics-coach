// Minimal static server for local development (no dependencies).
// Serves ./public on http://localhost:5173. If certs/key.pem and certs/cert.pem
// exist it serves HTTPS on all interfaces instead, so a phone on the same
// Wi-Fi can open it (browsers only allow camera access on HTTPS or localhost).
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, 'public');
const port = Number(process.env.PORT) || 5173;
const keyFile = path.join(here, 'certs', 'key.pem');
const certFile = path.join(here, 'certs', 'cert.pem');
const useHttps = fs.existsSync(keyFile) && fs.existsSync(certFile);
const host = process.env.HOST || (useHttps ? '0.0.0.0' : '127.0.0.1');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

// Same security headers as production (vercel.json), so CSP problems show up locally.
const prodHeaders = Object.fromEntries((JSON.parse(fs.readFileSync(path.join(here, 'vercel.json'), 'utf8')).headers?.[0]?.headers ?? []).filter((h) => h.key !== 'Strict-Transport-Security').map((h) => [h.key, h.value]));

function handler(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.normalize(path.join(root, pathname));
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      ...prodHeaders,
    });
    res.end(data);
  });
}

const server = useHttps
  ? https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, handler)
  : http.createServer(handler);

server.listen(port, host, () => {
  const scheme = useHttps ? 'https' : 'http';
  console.log(`AI Calisthenics Coach running at ${scheme}://localhost:${port}`);
  if (useHttps) {
    for (const addrs of Object.values(os.networkInterfaces())) {
      for (const a of addrs ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  on your network: ${scheme}://${a.address}:${port}`);
      }
    }
  }
});
