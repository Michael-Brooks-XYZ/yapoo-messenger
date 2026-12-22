// YaPoo! Messenger Service Worker — handles background W3C Web Push & lock-screen notifications

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Minimal network pass-through handler required by browsers for PWA installability
self.addEventListener('fetch', () => {});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'YaPoo! Messenger',
    body: 'New encrypted activity',
    tag: 'yapoo-general',
    conversationId: '',
    isBuzz: false,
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
    requireInteraction: Boolean(payload.isBuzz),
    vibrate: payload.isBuzz ? [180, 70, 220, 70, 260] : [80, 40, 80],
    silent: false,
    data: {
      conversationId: payload.conversationId || '',
      url: payload.conversationId ? `/?chat=${encodeURIComponent(payload.conversationId)}` : '/',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  const convId = (event.notification.data && event.notification.data.conversationId) || '';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (convId) {
            client.postMessage({ type: 'YAPOO_OPEN_CONVERSATION', conversationId: convId });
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
