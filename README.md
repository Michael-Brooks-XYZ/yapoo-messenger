# YaPoo! Messenger

A nostalgic yet modern, fully reactive instant messenger celebrating classic early-2000s chat — built with **Desktop & Mobile** responsive views, **Google Account registration/login**, real-time **Buddy Lists**, **Public Chat Rooms**, **Direct Messages**, **classic emoticons**, synthesized **retro chimes**, and **BUZZ!!** screen-shake alerts.

## Features

- **Invite-Only Sign-In & Email/Text Invitations**: New users must be invited by an existing member via a single-use **Email**, **Text Message (SMS)**, or **Invite Link** (with an automatic first-user setup safety net for brand-new self-hosted Docker instances). When an invited friend signs in, an encryption confirmation request is automatically sent back to the inviter so they can confirm Safety Codes and start a private chat immediately.
- **Simple, Mobile-Friendly Interface & Retro Video Calls**: Clean single-row mobile chat headers with a tidy `⋮` options menu, smart auto-scroll with `{N} new messages` indicator, keyboard-aware mobile layout, and a streamlined Picture-in-Picture **YaPoo! RetroCam** video call view with front/back camera flip and retro snapshots.
- **100% Peer-to-Peer Optimized Photo/Media & Retro Video**: Photos are resized, EXIF-stripped, and compressed client-side and transferred **directly device-to-device via WebRTC** into local on-device storage—**zero media bytes ever touch the server**.
- **Post-Quantum End-to-End Encryption (ML-KEM-768 + ECDH P-256 + AES-256-GCM)**: Every message and P2P media transfer is encrypted client-side on your device using NIST FIPS 203 **ML-KEM-768** hybrid key encapsulation combined with ECDH P-256 and AES-256-GCM. Private keys never leave your device, with verifiable safety fingerprints and key backup/restore.
- **Push & Lock-Screen Notifications + BUZZ!! Device Vibration**: Standards-based W3C Web Push via Service Worker (`/sw.js`) delivers background and lock-screen notifications for messages, BUZZ!! alerts, and friend requests—with a lock-screen privacy toggle (never exposing encrypted message plaintext) and haptic device vibration (`navigator.vibrate`) on supported devices when buzzing friends.
- **Installable PWA + Automated Android APK on GitHub**: Non-installed browsers get a clean install pop-up (supporting Chrome/Edge/Android native install & iOS Add to Home Screen), and this repo includes a native Android Trusted Web Activity project (`android/`) with a GitHub Actions workflow that builds a downloadable `.apk`.
- **Customizable Sound Effects & Custom MP3 Upload**: Upload your own `.mp3` files (up to 5 MB, stored in browser IndexedDB) and assign them—or built-in retro synth presets—to any action, adjust master volume, and test each sound or trigger a live **Test BUZZ!!** preview.
- **Full-Screen BUZZ!! Shake & Toggleable Action Animations**: Whole-screen tremor + flash alert when someone buzzes you, springy message pop-ins, emoticon bounces, status orb ripples, and a dedicated setting to disable all animations cleanly.
- **Lightweight Application-Only Server (Self-Hostable Docker)**: Because photos and video are 100% peer-to-peer, the server strictly hosts the lightweight web application—packaged with a multi-stage `Dockerfile` and `docker-compose.yml`.

---

## Download or Build the Android App (`.apk`) from GitHub

Every push to `main` (and any `v*` release tag) automatically builds an installable **YaPoo! Messenger Android APK** via GitHub Actions (`.github/workflows/build-android.yml`):

1. Open the **Actions** tab on GitHub → select the latest **Build Android APK** workflow run.
2. Download the **`yapoo-messenger-android-apk`** artifact and unzip `yapoo-messenger-android.apk` onto your Android device.
3. Want an APK pointing to **your own self-hosted Docker domain**? Click **Actions → Build Android APK → Run workflow**, enter your HTTPS URL in `app_url`, and download your custom `.apk` in ~1–2 minutes!

*(For tagged releases like `v1.0.0`, the APK is also attached directly to the GitHub Releases page.)*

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

Set `VAPOO_VAPID_PUBLIC_KEY`, `VAPOO_VAPID_PRIVATE_KEY`, and `VAPOO_VAPID_SUBJECT` (e.g., `mailto:you@yourdomain.com`) in `docker-compose.yml`. Note that browsers require HTTPS (or `http://localhost`) for Service Workers, WebRTC Webcam, and Web Push.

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
