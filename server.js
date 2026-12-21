import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '64kb' }));

function loadFirebaseConfig() {
  let fileConfig = {};
  const configPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      fileConfig = {};
    }
  }
  return {
    apiKey: process.env.YAPOO_FIREBASE_API_KEY || fileConfig.apiKey || '',
    authDomain: process.env.YAPOO_FIREBASE_AUTH_DOMAIN || fileConfig.authDomain || '',
    projectId: process.env.YAPOO_FIREBASE_PROJECT_ID || fileConfig.projectId || '',
    storageBucket: process.env.YAPOO_FIREBASE_STORAGE_BUCKET || fileConfig.storageBucket || '',
    messagingSenderId: process.env.YAPOO_FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId || '',
    appId: process.env.YAPOO_FIREBASE_APP_ID || fileConfig.appId || '',
    firestoreDatabaseId: process.env.YAPOO_FIRESTORE_DATABASE_ID || fileConfig.firestoreDatabaseId || '',
  };
}

const firebaseConfig = loadFirebaseConfig();

let adminAuth = null;
try {
  if (firebaseConfig.projectId) {
    const adminApp = getApps().length
      ? getApps()[0]
      : initializeApp({ projectId: firebaseConfig.projectId });
    adminAuth = getAuth(adminApp);
  }
} catch (err) {
  console.warn('Firebase Admin SDK initialized without default credentials:', err instanceof Error ? err.message : String(err));
}

// Security headers suitable for Google Sign-In popup flows
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'YaPoo Messenger',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json(firebaseConfig);
});

// Verify Firebase ID token via Firebase Admin SDK
app.post('/api/me/verify', async (req, res) => {
  if (!adminAuth) {
    return res.status(503).json({ error: 'Token verification unavailable on this host.' });
  }
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Missing Bearer ID token.' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    return res.json({
      verified: true,
      uid: decoded.uid,
      name: decoded.name || null,
      picture: decoded.picture || null,
    });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired ID token.' });
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir, {
  maxAge: '1h',
  setHeaders(res, filePath) {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }
  const indexFile = path.join(distDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    return res.sendFile(indexFile);
  }
  return res.status(503).send('YaPoo Messenger build not found. Run npm run build first.');
});

const port = Number(process.env.PORT || 8080);
const host = (process.env.K_SERVICE || process.env.DOCKER || process.env.HOST === '0.0.0.0')
  ? '0.0.0.0'
  : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`YaPoo Messenger server listening at http://localhost:${port}`);
});
