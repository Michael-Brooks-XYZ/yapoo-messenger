# YaPoo! Messenger

A nostalgic yet modern, fully reactive instant messenger inspired by classic Yahoo! Messenger — built with **Desktop & Mobile** responsive views, **Google Account registration/login**, real-time **Buddy Lists**, **Public Chat Rooms**, **Direct Messages**, **classic emoticons**, synthesized **retro chimes**, and **BUZZ!!** screen-shake alerts.

## Features

- **Post-Quantum End-to-End Encryption (ML-KEM-768 + ECDH P-256 + AES-256-GCM)**: Every message is encrypted client-side on your device before leaving the browser using NIST FIPS 203 **ML-KEM-768** hybrid key encapsulation combined with ECDH P-256 and AES-256-GCM. Private keys never leave your device, with verifiable safety fingerprints and encrypted key backup/restore.
- **Customizable Sound Effects & Test Controls**: Customize sound presets per action (Incoming Message, Send Message, BUZZ!! Alert, Sign-In Chime, Buddy/Room Actions), adjust master volume, and test each sound or trigger a live **Test BUZZ!!** preview directly from Settings.
- **Full-Screen BUZZ!! Shake & Toggleable Action Animations**: Whole-screen tremor + flash alert when someone buzzes you (including background DMs), springy message pop-ins, emoticon bounces, status orb ripples, and a dedicated setting to disable all animations cleanly.
- **Desktop & Mobile Experience**: Multi-tabbed desktop IM workbench with a classic Buddy List dock that automatically adapts into a thumb-friendly mobile messenger (PWA-ready with bottom navigation tabs and an in-app Desktop/Mobile view switcher).
- **Google Account Registration & Login**: One-click Google Sign-In via Firebase Authentication automatically creates your YaPoo ID (`@handle`) and publishes your device's public PQ key bundle.
- **Self-Hostable via Docker**: Ships with a multi-stage `Dockerfile` and `docker-compose.yml` so you can run the server on your own Docker host in one command.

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
