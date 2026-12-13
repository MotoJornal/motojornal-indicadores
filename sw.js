const CACHE = 'motojornal-redes-v4';
const STATE_CACHE = 'motojornal-notification-state';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'logo.svg', 'icons/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(k => k !== CACHE && k !== STATE_CACHE)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.pathname.endsWith('data.json')) {
    // Dados: rede primeiro, cache como reserva offline.
    e.respondWith(fetch(e.request)
      .then(r => {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put('data.json', copy));
        return r;
      })
      .catch(() => caches.match('data.json')));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});

async function checkForDailyUpdate() {
  const response = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
  if (!response.ok) return;
  const data = await response.json();
  if (!data.updated_at) return;

  const state = await caches.open(STATE_CACHE);
  const previous = await state.match('last-notified-update');
  const previousAt = previous ? await previous.text() : null;
  if (!previousAt) {
    await state.put('last-notified-update', new Response(data.updated_at));
    return;
  }
  if (previousAt === data.updated_at) return;

  await self.registration.showNotification('Motojornal - indicadores', {
    body: 'Os números de hoje já foram atualizados.',
    icon: 'icons/icon.svg',
    badge: 'icons/icon.svg',
    tag: 'motojornal-daily-update',
    data: { url: './' }
  });
  await state.put('last-notified-update', new Response(data.updated_at));
}

self.addEventListener('periodicsync', e => {
  if (e.tag === 'motojornal-update-check') {
    e.waitUntil(checkForDailyUpdate().catch(() => {}));
  }
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.location.href).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    for (const client of windows) {
      if ('focus' in client) return client.focus();
    }
    if (clients.openWindow) return clients.openWindow(target);
  }));
});
