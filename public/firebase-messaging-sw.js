// Service worker de PLAM: recibe las notificaciones aunque la app esté cerrada.
importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCeTI8vHdskGbBlJEmqb4V5BMlxzCJUr9Y",
  authDomain: "plam-5712f.firebaseapp.com",
  projectId: "plam-5712f",
  storageBucket: "plam-5712f.firebasestorage.app",
  messagingSenderId: "391304789872",
  appId: "1:391304789872:web:9c9dcfc96d16f6f48319b5"
});
const messaging = firebase.messaging();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

// Los mensajes llegan solo con datos: los mostramos acá, con botones si corresponde.
messaging.onBackgroundMessage(p => {
  const d = p.data || {};
  let actions = [];
  try { actions = JSON.parse(d.actions || "[]"); } catch (e) {}
  return self.registration.showNotification(d.title || "PLAM", {
    body: d.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { hash: d.hash || "", acts: d.acts || "{}" },
    actions
  });
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const d = e.notification.data || {};
  let acts = {};
  try { acts = JSON.parse(d.acts || "{}"); } catch (x) {}
  const hash = e.action && e.action in acts ? acts[e.action] : d.hash;
  if (e.action && !hash) return; // por ejemplo "Sí, llego": solo cierra
  e.waitUntil((async () => {
    const cs = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of cs) {
      if ("focus" in c) { await c.focus(); c.postMessage({ hash }); return; }
    }
    await clients.openWindow("/" + (hash ? "#" + hash : ""));
  })());
});
