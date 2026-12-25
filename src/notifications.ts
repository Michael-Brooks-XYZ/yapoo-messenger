// Push Notifications, Lock-Screen Alerts, Service Worker Registration, & Device Vibration

export interface NotificationSettings {
  pushEnabled: boolean;
  showSenderOnLockScreen: boolean;
  notifyMessages: boolean;
  notifyBuzz: boolean;
  notifyFriendRequests: boolean;
  vibrateOnBuzz: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  pushEnabled: false,
  showSenderOnLockScreen: true,
  notifyMessages: true,
  notifyBuzz: true,
  notifyFriendRequests: true,
  vibrateOnBuzz: true,
};

const NOTIF_STORAGE_KEY = 'yapoo_notification_settings_v1';

export function loadNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
    return {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

export function saveNotificationSettings(settings: NotificationSettings): void {
  try {
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function isVibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function vibrateForBuzz(enabled: boolean): boolean {
  if (!enabled || !isVibrationSupported()) return false;
  try {
    // Classic rhythmic BUZZ!! triple vibration pattern
    return navigator.vibrate([180, 70, 220, 70, 260]);
  } catch {
    return false;
  }
}

export function vibrateForNotification(enabled: boolean): boolean {
  if (!enabled || !isVibrationSupported()) return false;
  try {
    return navigator.vibrate([65]);
  } catch {
    return false;
  }
}

export function isNotificationApiSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationApiSupported()) return 'unsupported';
  return Notification.permission;
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg)
      .catch(() => null);
  }
  return swRegistrationPromise;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWebPush(
  idToken: string
): Promise<{ subscribed: boolean; permission: NotificationPermission | 'unsupported'; reason?: string }> {
  if (!isNotificationApiSupported()) {
    return {
      subscribed: false,
      permission: 'unsupported',
      reason: 'This browser does not support system notifications.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      subscribed: false,
      permission,
      reason: 'Notification permission was denied. Enable notifications in your browser or OS site settings.',
    };
  }

  const reg = await registerServiceWorker();
  if (!reg) {
    return {
      subscribed: true,
      permission,
      reason: 'OS notifications enabled (Service Worker unavailable on this context).',
    };
  }

  // Subscribe via W3C PushManager when VAPID key is available on the server
  if ('pushManager' in reg) {
    try {
      const vapidRes = await fetch('/api/push/vapid-public-key', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-YaPoo-Client': 'app',
        },
      });
      if (vapidRes.ok) {
        const { publicKey } = (await vapidRes.json()) as { publicKey?: string };
        if (publicKey) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            const keyBytes = urlBase64ToUint8Array(publicKey);
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: keyBytes.buffer.slice(
                keyBytes.byteOffset,
                keyBytes.byteOffset + keyBytes.byteLength
              ) as ArrayBuffer,
            });
          }
          await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
              'X-YaPoo-Client': 'app',
            },
            body: JSON.stringify({ subscription: sub.toJSON() }),
          });
        }
      }
    } catch {
      // OS / lock-screen notifications via reg.showNotification still work cleanly
    }
  }

  return { subscribed: true, permission };
}

export async function unsubscribeFromWebPush(idToken: string | null): Promise<void> {
  const reg = await registerServiceWorker();
  if (!reg || !('pushManager' in reg)) return;
  try {
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      if (idToken) {
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-YaPoo-Client': 'app',
          },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

export function vibrateForWebcamRing(enabled: boolean): boolean {
  if (!enabled || !isVibrationSupported()) return false;
  try {
    return navigator.vibrate([260, 120, 260, 120, 260]);
  } catch {
    return false;
  }
}

export interface LocalPushNotificationOptions {
  title: string;
  body: string;
  tag: string;
  conversationId?: string;
  isBuzz?: boolean;
  isWebcam?: boolean;
  vibrate?: boolean;
}

/**
 * Displays a native OS & lock-screen notification via native Android bridge (if in APK)
 * or ServiceWorkerRegistration.showNotification (falling back to window.Notification).
 */
export async function showSystemNotification(
  opts: LocalPushNotificationOptions
): Promise<boolean> {
  if (typeof window !== 'undefined' && window.YaPooAndroid?.showNativeNotification) {
    try {
      window.YaPooAndroid.showNativeNotification(
        opts.title,
        opts.body,
        opts.conversationId || '',
        Boolean(opts.isBuzz),
        Boolean(opts.isWebcam)
      );
      return true;
    } catch {
      // fall through
    }
  }

  if (!isNotificationApiSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const reg = await registerServiceWorker();
  const notifOptions: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
  } = {
    body: opts.body,
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: opts.tag,
    renotify: true,
    requireInteraction: Boolean(opts.isBuzz || opts.isWebcam),
    data: {
      conversationId: opts.conversationId || '',
      isWebcam: Boolean(opts.isWebcam),
      url: opts.conversationId
        ? `/?chat=${encodeURIComponent(opts.conversationId)}${opts.isWebcam ? '&webcam=1' : ''}`
        : '/',
    },
  };

  if (opts.vibrate !== false) {
    notifOptions.vibrate = opts.isWebcam
      ? [260, 120, 260, 120, 260]
      : opts.isBuzz
        ? [180, 70, 220, 70, 260]
        : [80, 40, 80];
  }

  if (reg && typeof reg.showNotification === 'function') {
    try {
      await reg.showNotification(opts.title, notifOptions);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const n = new Notification(opts.title, notifOptions);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function dispatchRemotePush(
  idToken: string,
  payload: {
    recipientUids: string[];
    title: string;
    body: string;
    tag: string;
    conversationId?: string;
    isBuzz?: boolean;
    isWebcam?: boolean;
    category?: 'chat' | 'webcam' | 'system';
  }
): Promise<void> {
  if (!payload.recipientUids.length) return;
  try {
    await fetch('/api/push/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'X-YaPoo-Client': 'app',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-fatal: real-time Firestore listener still delivers when online
  }
}
