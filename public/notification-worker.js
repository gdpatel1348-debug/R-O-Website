/* global clients */
const sections = { "low-stock": "/#low-stock", "service-due": "/#service-due" };

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener("push", (event) => {
  let message;
  try { message = event.data?.json(); } catch { /* Show a generic alert for an unrecognized payload. */ }
  const title = typeof message?.title === "string" ? message.title : "VyaparDesk update";
  const body = typeof message?.body === "string" ? message.body : "Open VyaparDesk to see your alerts.";
  const route = Object.hasOwn(sections, message?.target) ? sections[message.target] : "/";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "/workspace-192.png",
    tag: typeof message?.key === "string" ? message.key : "vyapardesk-update",
    data: { route },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const route = Object.values(sections).includes(event.notification.data?.route) ? event.notification.data.route : "/";
  const target = new URL(route, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const workspace = windows.find((client) => new URL(client.url).origin === self.location.origin && new URL(client.url).pathname === "/");
    if (workspace) {
      try { await workspace.navigate(target); await workspace.focus(); return; }
      catch { /* Open another tab when an existing window can’t be reused. */ }
    }
    await clients.openWindow(target);
  })());
});
