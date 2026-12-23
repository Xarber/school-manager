// SPDX-License-Identifier: AGPL-3.0-only
// scripts/ci/web-shell.js fills this in after Expo exports the public UI.
// An unprepared copy must never replace a working offline installation.
const SHELL = null;
const CACHE = "school-manager-shell-" + SHELL?.id;
const files = new Map(SHELL?.files);
const index = "/index.html";

async function populate(cache, path) {
  // Reject missing files that a SPA host rewrites to index.html. Integrity
  // also prevents a partially published bundle replacing a working version.
  const response = await fetch(path, {
    credentials: "omit", redirect: "error", cache: "no-store",
    integrity: files.get(path),
  });
  if (!response.ok || response.type === "opaque" || response.redirected ||
      response.headers.get("Cache-Control")?.includes("no-store")) {
    throw new Error("Offline file unavailable");
  }
  await cache.put(path, response.clone());
  return response;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    if (!SHELL || !files.has(index)) throw new Error("Missing School Manager export");
    const cache = await caches.open(CACHE);
    const paths = [...files.keys()];
    try {
      // Cap the number of outstanding transfers on small devices.
      for (let i = 0; i < paths.length; i += 5) {
        const batch = await Promise.allSettled(paths.slice(i, i + 5).map(path => populate(cache, path)));
        if (batch.some(result => result.status === "rejected")) throw new Error("Incomplete School Manager export");
      }
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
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
  if (event.data?.type === "GET_RELEASE") {
    event.ports[0]?.postMessage({ id: SHELL.id, notes: SHELL.notes });
  }
  if (event.data?.type === "ACTIVATE_UPDATE" && event.data.id === SHELL.id) {
    event.waitUntil(self.skipWaiting());
  }
});

async function readFile(path) {
  const cache = await caches.open(CACHE);
  const local = await cache.match(path);
  if (local) return local;
  try {
    return await populate(cache, path);
  } catch {
    // When a browser has evicted this release, ask for a new worker. Only
    // a navigation can recover from the network and it is never cached.
    self.registration.update().catch(() => {});
    if (path === index) {
      try {
        return await fetch(index, { credentials: "omit", redirect: "error", cache: "no-store" });
      } catch {
        return new Response("School Manager · Offline\nReconnect and reload to restore this installation.\nRiconnettiti e ricarica per ripristinare l’app.",
          { status: 503, headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" } });
      }
    }
    return Response.error();
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Authorization") ||
      request.headers.has("X-School-Session") || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate" &&
      /^\/(?:$|index\.html$|(?:home|registry|ai|calendar|profile|modal|welcome|passkeys)(?:\/|$))/.test(url.pathname)) {
    // Serve the single entry document. Never store an authenticated URL,
    // a path containing a record ID or the query string of a deep link.
    event.respondWith(readFile(index));
    return;
  }
  if (!url.search && files.has(url.pathname)) event.respondWith(readFile(url.pathname));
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
    icon: "/icons/school-192.png",
    badge: "/icons/school-mono.png",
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
