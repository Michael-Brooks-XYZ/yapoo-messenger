import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import webpush from 'web-push';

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
let adminDb = null;
try {
  if (firebaseConfig.projectId) {
    const adminApp = getApps().length
      ? getApps()[0]
      : initializeApp({ projectId: firebaseConfig.projectId });
    adminAuth = getAuth(adminApp);
    if (firebaseConfig.firestoreDatabaseId) {
      adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
    }
  }
} catch (err) {
  console.warn(
    'Firebase Admin SDK initialized without default credentials:',
    err instanceof Error ? err.message : String(err)
  );
}

// Fallback in-memory push subscription store (used if running self-hosted Docker without GCP ADC)
const memorySubscriptions = new Map(); // uid -> Map<endpoint, subscription>
let vapidKeysPromise = null;

async function ensureVapidKeys() {
  if (vapidKeysPromise) return vapidKeysPromise;
  vapidKeysPromise = (async () => {
    const subject = process.env.VAPOO_VAPID_SUBJECT || 'mailto:notifications@yapoo-messenger.local';
    if (process.env.VAPOO_VAPID_PUBLIC_KEY && process.env.VAPOO_VAPID_PRIVATE_KEY) {
      const keys = {
        publicKey: process.env.VAPOO_VAPID_PUBLIC_KEY.trim(),
        privateKey: process.env.VAPOO_VAPID_PRIVATE_KEY.trim(),
      };
      webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
      return keys;
    }

    // Persist VAPID keypair in server-owned Firestore doc when Admin Firestore is available
    if (adminDb) {
      try {
        const ref = adminDb.doc('serverConfig/vapidKeys');
        const snap = await ref.get();
        if (snap.exists && snap.data()?.publicKey && snap.data()?.privateKey) {
          const keys = {
            publicKey: String(snap.data().publicKey),
            privateKey: String(snap.data().privateKey),
          };
          webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
          return keys;
        }
        const generated = webpush.generateVAPIDKeys();
        await ref.set({
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          createdAt: FieldValue.serverTimestamp(),
        });
        webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
        return generated;
      } catch (err) {
        console.warn(
          'Using ephemeral VAPID keys (set VAPOO_VAPID_PUBLIC_KEY & VAPOO_VAPID_PRIVATE_KEY in Docker for persistence):',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    const ephemeral = webpush.generateVAPIDKeys();
    webpush.setVapidDetails(subject, ephemeral.publicKey, ephemeral.privateKey);
    return ephemeral;
  })();
  return vapidKeysPromise;
}

function hashSubId(uid, endpoint) {
  return crypto.createHash('sha256').update(`${uid}|${endpoint}`).digest('hex').slice(0, 40);
}

async function verifyCaller(req, res) {
  if (!adminAuth) {
    res.status(503).json({ error: 'Token verification unavailable on this host.' });
    return null;
  }
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Missing Bearer ID token.' });
    return null;
  }
  try {
    return await adminAuth.verifyIdToken(match[1]);
  } catch {
    res.status(401).json({ error: 'Invalid or expired ID token.' });
    return null;
  }
}

function isValidPushSubscription(sub) {
  return (
    sub &&
    typeof sub === 'object' &&
    typeof sub.endpoint === 'string' &&
    sub.endpoint.startsWith('https://') &&
    sub.endpoint.length <= 2048 &&
    sub.keys &&
    typeof sub.keys.p256dh === 'string' &&
    sub.keys.p256dh.length >= 20 &&
    sub.keys.p256dh.length <= 512 &&
    typeof sub.keys.auth === 'string' &&
    sub.keys.auth.length >= 10 &&
    sub.keys.auth.length <= 256
  );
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

app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const versionFile = path.join(__dirname, 'dist', 'version.json');
  if (fs.existsSync(versionFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
      return res.json({
        version: String(parsed.version || 'dev'),
        builtAt: String(parsed.builtAt || ''),
      });
    } catch {
      // Fallback below
    }
  }
  return res.json({ version: 'dev', builtAt: '' });
});

app.get('/api/config', (_req, res) => {
  res.json(firebaseConfig);
});

// Safe pre-login invite preview: returns ONLY inviter's first-facing display name and validity (never emails/UIDs)
app.get('/api/invite/preview', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9_-]{10,32}$/.test(code)) {
    return res.status(400).json({ valid: false });
  }
  if (!adminDb) {
    return res.json({ valid: true, inviterName: 'a friend', status: 'pending' });
  }
  try {
    const snap = await adminDb.doc(`invitations/${code}`).get();
    if (!snap.exists) {
      return res.json({ valid: false });
    }
    const data = snap.data() || {};
    return res.json({
      valid: data.status === 'pending',
      status: String(data.status || 'pending'),
      inviterName: String(data.inviterName || 'a friend').slice(0, 60),
    });
  } catch {
    return res.json({ valid: true, inviterName: 'a friend', status: 'pending' });
  }
});

// Self-hosted Docker bootstrap: ONLY works if the database has 0 users so the very first owner isn't locked out
app.post('/api/invite/bootstrap', async (req, res) => {
  const decoded = await verifyCaller(req, res);
  if (!decoded) return;
  if (!adminDb) {
    return res.status(503).json({ error: 'Bootstrap unavailable without server credentials.' });
  }
  try {
    const existingProfiles = await adminDb.collection('profiles').limit(1).get();
    if (!existingProfiles.empty) {
      return res.status(403).json({ error: 'An invite from an existing member is required to join.' });
    }
    const code = `FOUNDER${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    await adminDb.doc(`invitations/${code}`).set({
      code,
      inviterUid: 'system-bootstrap',
      inviterName: 'YaPoo! Setup',
      inviterHandle: 'yapoo_setup',
      inviterPhotoURL: '',
      inviterCode: '0000-0000-0000-0000',
      channel: 'link',
      recipientHint: 'First account setup',
      group: 'Friends',
      note: 'Founding account setup',
      status: 'pending',
      claimedByUid: '',
      createdAt: FieldValue.serverTimestamp(),
      claimedAt: null,
    });
    return res.json({ code });
  } catch {
    return res.status(500).json({ error: 'Unable to initialize first account.' });
  }
});

app.get('/api/push/vapid-public-key', async (_req, res) => {
  try {
    const keys = await ensureVapidKeys();
    return res.json({ publicKey: keys.publicKey });
  } catch {
    return res.status(503).json({ error: 'Web Push VAPID key unavailable.' });
  }
});

app.post('/api/push/subscribe', async (req, res) => {
  const decoded = await verifyCaller(req, res);
  if (!decoded) return;

  const { subscription } = req.body || {};
  if (!isValidPushSubscription(subscription)) {
    return res.status(400).json({ error: 'Invalid Web Push subscription.' });
  }

  const normalized = {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
  };

  if (!memorySubscriptions.has(decoded.uid)) {
    memorySubscriptions.set(decoded.uid, new Map());
  }
  memorySubscriptions.get(decoded.uid).set(normalized.endpoint, normalized);

  if (adminDb) {
    try {
      const subId = hashSubId(decoded.uid, normalized.endpoint);
      await adminDb.doc(`pushSubscriptions/${subId}`).set({
        uid: decoded.uid,
        endpoint: normalized.endpoint,
        keys: normalized.keys,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch {
      // Memory store still active on this instance
    }
  }

  return res.json({ subscribed: true });
});

app.post('/api/push/unsubscribe', async (req, res) => {
  const decoded = await verifyCaller(req, res);
  if (!decoded) return;

  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (endpoint) {
    memorySubscriptions.get(decoded.uid)?.delete(endpoint);
    if (adminDb) {
      const subId = hashSubId(decoded.uid, endpoint);
      await adminDb.doc(`pushSubscriptions/${subId}`).delete().catch(() => {});
    }
  }
  return res.json({ unsubscribed: true });
});

app.post('/api/push/notify', async (req, res) => {
  const decoded = await verifyCaller(req, res);
  if (!decoded) return;

  const body = req.body || {};
  const rawRecipients = Array.isArray(body.recipientUids) ? body.recipientUids : [];
  const recipientUids = Array.from(
    new Set(
      rawRecipients
        .filter((u) => typeof u === 'string' && u.length > 0 && u.length <= 128 && u !== decoded.uid)
        .slice(0, 20)
    )
  );
  if (!recipientUids.length) {
    return res.json({ delivered: 0 });
  }

  const title = String(body.title || 'YaPoo! Messenger').slice(0, 80);
  const messageBody = String(body.body || 'New private message').slice(0, 140);
  const tag = String(body.tag || `yapoo-${Date.now()}`).slice(0, 80);
  const conversationId = typeof body.conversationId === 'string' ? body.conversationId.slice(0, 128) : '';
  const isBuzz = Boolean(body.isBuzz);
  const isWebcam = Boolean(body.isWebcam);
  const category =
    body.category === 'webcam' || body.category === 'system' || body.category === 'chat'
      ? body.category
      : isWebcam
        ? 'webcam'
        : 'chat';

  await ensureVapidKeys();
  const payloadStr = JSON.stringify({
    title,
    body: messageBody,
    tag,
    conversationId,
    isBuzz,
    isWebcam,
  });

  let delivered = 0;

  for (const recipientUid of recipientUids) {
    // Respect recipient's server-side block, granular mute scope, & relationship rules before pushing
    if (adminDb) {
      try {
        const sortedPair = [decoded.uid, recipientUid].sort();
        const dmId = `dm_${sortedPair[0]}_${sortedPair[1]}`;
        const [blockSnap, muteSnap, buddySnap, reqSnap, dmSnap] = await Promise.all([
          adminDb.doc(`blocks/${recipientUid}_${decoded.uid}`).get(),
          adminDb.doc(`mutes/${recipientUid}_${decoded.uid}`).get(),
          adminDb.doc(`buddies/${recipientUid}_${decoded.uid}`).get(),
          adminDb.doc(`friendRequests/${decoded.uid}_${recipientUid}`).get(),
          adminDb.doc(`conversations/${dmId}`).get(),
        ]);
        if (blockSnap.exists) {
          continue;
        }
        if (muteSnap.exists) {
          const scope = muteSnap.data()?.scope || 'all';
          if (
            scope === 'all' ||
            (scope === 'chat' && category === 'chat') ||
            (scope === 'webcam' && category === 'webcam')
          ) {
            continue;
          }
        }
        if (!buddySnap.exists && !reqSnap.exists && !dmSnap.exists) {
          continue;
        }
      } catch {
        // Proceed with memory check if Firestore ADC unavailable
      }
    }

    const subsMap = new Map();
    const mem = memorySubscriptions.get(recipientUid);
    if (mem) {
      for (const [ep, sub] of mem.entries()) subsMap.set(ep, sub);
    }

    if (adminDb) {
      try {
        const snap = await adminDb
          .collection('pushSubscriptions')
          .where('uid', '==', recipientUid)
          .limit(10)
          .get();
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          if (isValidPushSubscription(d)) {
            subsMap.set(d.endpoint, { endpoint: d.endpoint, keys: d.keys });
          }
        }
      } catch {
        // Use in-memory subscriptions
      }
    }

    for (const [endpoint, sub] of subsMap.entries()) {
      try {
        await webpush.sendNotification(sub, payloadStr, {
          TTL: isBuzz ? 120 : 3600,
          urgency: isBuzz ? 'high' : 'normal',
        });
        delivered += 1;
      } catch (err) {
        const statusCode = err && typeof err === 'object' && 'statusCode' in err ? err.statusCode : 0;
        if (statusCode === 404 || statusCode === 410) {
          memorySubscriptions.get(recipientUid)?.delete(endpoint);
          if (adminDb) {
            const subId = hashSubId(recipientUid, endpoint);
            adminDb.doc(`pushSubscriptions/${subId}`).delete().catch(() => {});
          }
        }
      }
    }
  }

  return res.json({ delivered });
});

app.post('/api/me/verify', async (req, res) => {
  const decoded = await verifyCaller(req, res);
  if (!decoded) return;
  return res.json({
    verified: true,
    uid: decoded.uid,
    name: decoded.name || null,
    picture: decoded.picture || null,
  });
});

const distDir = path.join(__dirname, 'dist');
app.use(
  express.static(distDir, {
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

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
const host =
  process.env.K_SERVICE || process.env.DOCKER || process.env.HOST === '0.0.0.0'
    ? '0.0.0.0'
    : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`YaPoo Messenger server listening at http://localhost:${port}`);
});
