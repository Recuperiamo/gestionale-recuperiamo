self.addEventListener("push", event => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || "Recuperiamo", {
    body: data.body || "Hai una nuova notifica.",
    icon: "/icon-192.png",
    data: { url: "/notifiche" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/notifiche"));
});
