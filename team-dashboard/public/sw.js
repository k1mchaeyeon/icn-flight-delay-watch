// 편 알림 서비스 워커: 웹 푸시를 받아 알림으로 띄우고, 누르면 그 편 화면을 연다
self.addEventListener("push", (event) => {
  const d = event.data ? event.data.json() : { title: "제때", body: "", url: "/" };
  event.waitUntil(self.registration.showNotification(d.title, { body: d.body, tag: d.tag, data: { url: d.url }, icon: "/apple-icon.png", badge: "/apple-icon.png" }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.location.origin) && "navigate" in c) return c.navigate(url).then((w) => w && w.focus());
    return clients.openWindow(url);
  }));
});
