// YaPoo! Messenger Service Worker — handles background W3C Web Push, video call alerts, and graceful updates

self.addEventListener('install', () => {
  // Do NOT force skipWaiting() during install so active video calls & chats are never disrupted.
  // The app triggers YAPOO_APPLY_UPDATE when the user clicks "Update Now" or has no active chat/call.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'YAPOO_APPLY_UPDATE') {
    self.skipWaiting();
  }
});

// Minimal network pass-through handler required by browsers for PWA installability
self.addEventListener('fetch', () => {});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'YaPoo! Messenger',
    body: 'New private activity',
    tag: 'yapoo-general',
    conversationId: '',
    isBuzz: false,
    isWebcam: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: payload.tag || 'yapoo-general',
    renotify: true,
    requireInteraction: Boolean(payload.isBuzz || payload.isWebcam),
    vibrate: payload.isWebcam
      ? [280, 120, 280, 120, 280]
      : payload.isBuzz
        ? [180, 70, 220, 70, 260]
        : [80, 40, 80],
    silent: false,
    data: {
      conversationId: payload.conversationId || '',
      isWebcam: Boolean(payload.isWebcam),
      url: payload.conversationId
        ? `/?chat=${encodeURIComponent(payload.conversationId)}${payload.isWebcam ? '&webcam=1' : ''}`
        : '/',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  const convId = (event.notification.data && event.notification.data.conversationId) || '';
  const isWebcam = Boolean(event.notification.data && event.notification.data.isWebcam);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (convId) {
            client.postMessage({
              type: isWebcam ? 'YAPOO_OPEN_WEBCAM' : 'YAPOO_OPEN_CONVERSATION',
              conversationId: convId,
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
