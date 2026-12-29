import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);
const authUpstreamHost = firebaseConfig.authDomain;

const app = express();

const SKIP_REQ_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'transfer-encoding',
]);

const SKIP_RES_HEADERS = new Set([
  'content-encoding',
  'transfer-encoding',
  'content-length',
  'connection',
  'set-cookie',
]);

async function proxyFirebaseAuth(req, res) {
  try {
    const targetUrl = `https://${authUpstreamHost}${req.originalUrl}`;
    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (SKIP_REQ_HEADERS.has(key.toLowerCase())) continue;
      headers[key] = Array.isArray(value) ? value.join(', ') : value;
    }
    headers.host = authUpstreamHost;

    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      body = Buffer.concat(chunks);
    }

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: 'manual',
    });

    res.status(upstream.status);

    upstream.headers.forEach((value, key) => {
      if (SKIP_RES_HEADERS.has(key.toLowerCase())) return;
      res.setHeader(key, value);
    });

    if (typeof upstream.headers.getSetCookie === 'function') {
      const cookies = upstream.headers.getSetCookie();
      if (cookies.length > 0) {
        res.setHeader(
          'set-cookie',
          cookies.map((c) => c.replace(/;\s*domain=[^;]+/gi, ''))
        );
      }
    }

    if (req.originalUrl.startsWith('/__/auth/handler')) {
      res.setHeader('cache-control', 'no-store');
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch (err) {
    console.error('Firebase Auth proxy error:', err);
    res.status(502).send('Authentication proxy error');
  }
}

// Same-origin Firebase Auth proxy prevents iOS Safari storage-partitioning errors
app.use('/__/auth', proxyFirebaseAuth);
app.use('/__/firebase', proxyFirebaseAuth);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use(express.static(distDir, { maxAge: '1h' }));

app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
