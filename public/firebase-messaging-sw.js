/* eslint-disable no-undef */
// Firebase Cloud Messaging & Web Push Background Service Worker for SHEIKH AI
// Runs independently of open browser tabs to display push notifications and handle clicks.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const rawText = event.data ? event.data.text() : '';
    payload = { notification: { title: 'SHEIKH AI Alert', body: rawText || 'Proactive update available.' } };
  }

  const notif = payload.notification || payload.data || {};
  const title = notif.title || payload.title || 'SHEIKH AI';
  const body = notif.body || notif.message || payload.body || 'Background automation update.';
  const tag = notif.tag || (payload.data && payload.data.notificationId) || 'sheikh-ai-proactive';

  const options = {
    body,
    tag,
    data: {
      url: (payload.data && payload.data.url) || '/',
      notificationId: payload.data && payload.data.notificationId,
      category: payload.data && payload.data.category,
    },
    requireInteraction: Boolean(payload.data && payload.data.requiresApproval === 'true'),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
