# YaPoo! Messenger

A nostalgic yet modern, fully reactive instant messenger inspired by classic Yahoo! Messenger — built with **Desktop & Mobile** responsive views, **Google Account registration/login**, real-time **Buddy Lists**, **Public Chat Rooms**, **Direct Messages**, **classic emoticons**, synthesized **retro chimes**, and **BUZZ!!** screen-shake alerts.

## Features

- **Strict Sign-In Gate & Zero Public Directory**: Users cannot access any chats, rooms, friends, or settings until signing in with Google. There is no browsable user directory—friends connect only by exact `@handle` lookup.
- **Friend Requests with E2EE Code Verification, Custom Names, Mute & Block**: Send friend requests by exact `@handle` (or from a chat room), compare and confirm post-quantum E2EE safety codes during friend acceptance, set custom friend nicknames alongside their display name & `@screenname` across Direct Messages, mute notifications/BUZZ!! from specific users, or block users (enforced both in the UI and in Firestore rules).
- **Post-Quantum End-to-End Encryption (ML-KEM-768 + ECDH P-256 + AES-256-GCM)**: Every message is encrypted client-side on your device using NIST FIPS 203 **ML-KEM-768** hybrid key encapsulation combined with ECDH P-256 and AES-256-GCM. Private keys never leave your device, with verifiable safety fingerprints and key backup/restore.
- **Push & Lock-Screen Notifications + BUZZ!! Device Vibration**: Standards-based W3C Web Push via Service Worker (`/sw.js`) delivers background and lock-screen notifications for messages, BUZZ!! alerts, and friend requests—with a lock-screen privacy toggle (never exposing encrypted message plaintext) and haptic device vibration (`navigator.vibrate`) on supported devices when buzzing friends.
- **Customizable Sound Effects & Custom MP3 Upload**: Upload your own `.mp3` files (up to 5 MB, stored in browser IndexedDB) and assign them—or built-in retro synth presets—to any action, adjust master volume, and test each sound or trigger a live **Test BUZZ!!** preview.
- **Full-Screen BUZZ!! Shake & Toggleable Action Animations**: Whole-screen tremor + flash alert when someone buzzes you, springy message pop-ins, emoticon bounces, status orb ripples, and a dedicated setting to disable all animations cleanly.
- **Desktop, Mobile & Self-Hostable Docker**: Multi-tab desktop IM workbench adapting seamlessly into a mobile PWA, packaged with a multi-stage `Dockerfile` and `docker-compose.yml`.

---

## Run on Your Own Docker Host

### Quick Start (Docker Compose)

```bash
git clone https://github.com/Michael-Brooks-XYZ/yapoo-messenger.git
cd yapoo-messenger
docker compose up --build -d
```

Open **http://localhost:8080** in your browser.

To run on a custom port (e.g., port `3000`):

```bash
PORT=3000 docker compose up --build -d
```

### Persistent Web Push VAPID Keys in Docker (Optional)

For persistent background Web Push subscriptions across container restarts when self-hosting in Docker, generate a VAPID keypair once and pass it via `docker-compose.yml` environment variables:

```bash
npx web-push generate-vapid-keys
```

Set `VAPOO_VAPID_PUBLIC_KEY`, `VAPOO_VAPID_PRIVATE_KEY`, and `VAPOO_VAPID_SUBJECT` (e.g., `mailto:you@yourdomain.com`) in `docker-compose.yml`. Note that browsers require HTTPS (or `http://localhost`) for Service Workers and Web Push.

### Using Your Own Domain with Google Sign-In

`http://localhost` is pre-authorized for local Docker testing. If you host YaPoo Messenger behind your own domain or LAN hostname (for example `https://chat.yourdomain.com`), add that domain under **Firebase Console → Authentication → Settings → Authorized domains** for your Firebase project so Google Sign-In popups work on that domain.

You can also override the bundled `firebase-applet-config.json` in `docker-compose.yml` using the `YAPOO_FIREBASE_*` environment variables if you want to point your Docker container at a different Firebase project.

---

## Local Development

```bash
npm install
npm run dev
```

For a production build and Express server locally:

```bash
npm run build
npm start
```

Health check endpoint: `GET /api/health`
