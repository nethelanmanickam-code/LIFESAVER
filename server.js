import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import donorsHandler from './api/donors.js';
import requestsHandler from './api/requests.js';
import contactHandler from './api/contact.js';
import adminHandler from './api/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Security headers (omitting X-Frame-Options so iframe previews remain functional)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Mount Vercel serverless handlers directly for parity with production deployment
app.all('/api/donors', (req, res) => donorsHandler(req, res));
app.all('/api/requests', (req, res) => requestsHandler(req, res));
app.all('/api/contact', (req, res) => contactHandler(req, res));
app.all('/api/admin', (req, res) => adminHandler(req, res));

// Explicitly serve only allowlisted static directories & HTML pages
const ALLOWED_HTML = new Set([
  '/',
  '/index.html',
  '/find-donors.html',
  '/register-donor.html',
  '/blood-request.html',
  '/about.html',
  '/contact.html',
  '/admin',
  '/admin/',
  '/admin/login.html',
  '/admin/dashboard.html',
  '/admin/donors.html',
  '/admin/requests.html'
]);

app.use('/css', express.static(path.join(__dirname, 'css'), { index: false, dotfiles: 'ignore' }));
app.use('/js', express.static(path.join(__dirname, 'js'), { index: false, dotfiles: 'ignore' }));
app.use('/src/assets/images', express.static(path.join(__dirname, 'src/assets/images'), { index: false, dotfiles: 'ignore' }));

app.get('*', (req, res) => {
  const reqPath = req.path;
  if (!ALLOWED_HTML.has(reqPath)) {
    res.status(404).type('text/plain').send('Not Found');
    return;
  }

  let filePath;
  if (reqPath === '/') {
    filePath = path.join(__dirname, 'index.html');
  } else if (reqPath === '/admin' || reqPath === '/admin/') {
    filePath = path.join(__dirname, 'admin', 'login.html');
  } else {
    filePath = path.resolve(__dirname, `.${reqPath}`);
  }

  if (!filePath.startsWith(__dirname + path.sep)) {
    res.status(403).type('text/plain').send('Forbidden');
    return;
  }

  res.sendFile(filePath);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`LIFESAVER server running at http://localhost:${PORT}`);
});
