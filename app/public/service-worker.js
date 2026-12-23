const CACHE = "school-manager-shell-v2";
const ASSETS = [
  "/index.html",
  "/manifest-en.json",
  "/manifest-it.json",
  "/favicon.ico",
  "/icons/icon-monochrome-512.png",
  "/icons/icon-default-light.png",
];

// The worker caches the UI shell only. API traffic, authenticated requests,
// and third-party responses are deliberately left to the network.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    Promise.allSettled(ASSETS.map(url => cache.add(url)))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name !== CACHE &&
      (name === "school-manager-v1" || name.startsWith("school-manager-shell-")))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") || request.headers.has("Authorization")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok && !url.search && !url.pathname.startsWith("/passkeys") &&
            !url.pathname.startsWith("/welcome/account")) {
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        return await cache.match(request) || await cache.match("/index.html") || Response.error();
      }
    })());
    return;
  }

  if (!url.pathname.startsWith("/_expo/") && !url.pathname.startsWith("/assets/") &&
      !ASSETS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && !response.headers.get("Cache-Control")?.includes("no-store")) {
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  })());
});

// Push payloads are intentionally generic and never supply a navigation URL.
self.addEventListener("push", event => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (payload?.data?.screen !== "registry" || typeof payload.body !== "string") return;
  event.waitUntil(self.registration.showNotification("School Manager", {
    body: payload.body.slice(0, 180),
    icon: "/icons/icon-default-light.png",
    badge: "/icons/icon-monochrome-512.png",
    data: { screen: "registry" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  if (event.notification.data?.screen !== "registry") return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      await client.focus();
      client.postMessage({ type: "OPEN_REGISTER" });
      return;
    }
    await self.clients.openWindow("/registry");
  })());
});
