// SPDX-License-Identifier: AGPL-3.0-only
// scripts/ci/web-shell.js fills this in after Expo exports the public UI.
// An unprepared copy must never replace a working offline installation.
const SHELL = null;
const CACHE = "school-manager-shell-" + SHELL?.id;
const PREVIOUS = "school-manager-previous-" + SHELL?.id;
const files = new Map(SHELL?.files);
const assigned = new Map(SHELL?.assigned);
const index = "/index.html";

async function download(path, integrity) {
  // Reject missing files that a SPA host rewrites to index.html. Integrity
  // also prevents a partially published bundle replacing a working version.
  const response = await fetch(path, {
    credentials: "omit", redirect: "error", cache: path === index ? "no-store" : "default",
    integrity,
  });
  if (!response.ok || response.type === "opaque" || response.redirected ||
      response.headers.get("Cache-Control")?.includes("no-store")) {
    throw new Error("Offline file unavailable");
  }
  return response;
}

async function populate(cache, path, key = path, integrity = files.get(path)) {
  const response = await download(path, integrity);
  await cache.put(key, response.clone());
  return response;
}

async function matches(bytes, integrity) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "sha256-" + btoa(String.fromCharCode(...hash)) === integrity;
}

async function unpack(cache, pack) {
  const response = await download(pack.url, pack.integrity);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let offset = 0;
  // Paths, sizes and MIME types come from the installed worker, never
  // from the downloaded bytes. Verify each member before exposing it.
  for (const { url, size, type } of pack.members) {
    const body = bytes.subarray(offset, offset + size);
    const integrity = files.get(url);
    if (size !== body.length || !await matches(body, integrity)) throw new Error("Invalid offline file");
    const headers = { "Content-Type": type, "X-Content-Type-Options": "nosniff", "X-School-Asset": integrity };
    await cache.put(url, new Response(body, { headers }));
    offset += size;
  }
  if (offset !== bytes.length) throw new Error("Unexpected offline data");
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    if (!SHELL || !files.has(index)) throw new Error("Missing School Manager export");
    const cache = await caches.open(CACHE);
    try {
      // Check the entry first so an interrupted deployment fails before
      // downloading the rest of the app. Unpack one bounded group at a time.
      await populate(cache, index);
      const remaining = new Set(files.keys());
      remaining.delete(index);
      for (const pack of SHELL.packs) {
        await unpack(cache, pack);
        for (const file of pack.members) remaining.delete(file.url);
      }
      const paths = [...remaining];
      // Cap the number of outstanding transfers on small devices.
      for (let i = 0; i < paths.length; i += 3) {
        const batch = await Promise.allSettled(paths.slice(i, i + 3).map(path => populate(cache, path)));
        if (batch.some(result => result.status === "rejected")) throw new Error("Incomplete School Manager export");
      }
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
});

// An open tab may still lazy-load a route from the previous Expo bundle.
// Only immutable public files can cross this boundary, never the entry
// document, an account URL or a page response.
function oldAsset(url) {
  if (url.origin !== self.location.origin || url.search || files.has(url.pathname)) return false;
  if (url.pathname.startsWith("/assets/assets/icons/icon-")) return false;
  return /^\/_expo\/static\/(?:js|css)\/[\w./@+\[\]-]+-[a-f0-9]{32}\.(?:js|css)$/.test(url.pathname)
    || /^\/assets\/[\w./@+-]+\.[a-f0-9]{32}\.(?:png|webp|svg|jpe?g|woff2?|ttf|otf|gif|wasm|bin|avif)$/i.test(url.pathname);
}

async function keepOpenTabs(names) {
  const prior = names.find(name => name !== CACHE && /^school-manager-shell-[a-f0-9]{24}$/.test(name));
  if (!prior) return;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (windows.length < 2) return;

  // Copy just the changed files once. Never carry older fallback caches
  // through another activation or store any client identifiers.
  const source = await caches.open(prior);
  for (const request of await source.keys()) {
    if (!oldAsset(new URL(request.url))) continue;
    const response = await source.match(request);
    if (!response?.ok || response.redirected || response.headers.get("Cache-Control")?.includes("no-store")) continue;
    // A Response built from a pack has no network URL. Only carry it over
    // for an older tab if the bytes still match the recorded digest.
    if (response.type === "default" && !response.url) {
      const integrity = response.headers.get("X-School-Asset");
      if (!integrity || !await matches(await response.clone().arrayBuffer(), integrity)) continue;
    } else if (response.type !== "basic" || response.url !== request.url) continue;
    const fallback = await caches.open(PREVIOUS);
    await fallback.put(request, response);
  }
}

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Cache pressure can evict an older asset. Preserve the completed
    // installation even if a browser has no room for an optional copy.
    await keepOpenTabs(names).catch(() => {});
    await Promise.all(names.filter(name => name !== CACHE && name !== PREVIOUS &&
      (name === "school-manager-v1" || name.startsWith("school-manager-shell-") ||
        name.startsWith("school-manager-previous-"))).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

// A Home Screen app can have a different cache from its browser. Check
// this worker's complete public file list without downloading anything.
async function availableOffline() {
  const cache = await caches.open(CACHE);
  const keys = new Set((await cache.keys()).map(request => new URL(request.url, self.location.origin).href));
  for (const path of files.keys()) {
    if (!keys.has(new URL(path, self.location.origin).href)) return false;
  }
  return keys.has(new URL(index, self.location.origin).href);
}

self.addEventListener("message", event => {
  if (event.data?.type === "CHECK_OFFLINE" && event.ports[0]) {
    event.waitUntil(availableOffline().catch(() => false).then(ready => event.ports[0].postMessage(ready)));
  }
  if (event.data?.type === "GET_RELEASE") {
    event.ports[0]?.postMessage({ id: SHELL.id, notes: SHELL.notes });
  }
  if (event.data?.type === "ACTIVATE_UPDATE" && event.data.id === SHELL.id) {
    event.waitUntil(self.skipWaiting());
  }
});

async function readFile(path, key = path, integrity = files.get(path)) {
  const cache = await caches.open(CACHE);
  const local = await cache.match(key);
  if (local) return local;
  try {
    return await populate(cache, path, key, integrity);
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
      /^\/(?:$|index\.html$|sample-class\/?$|(?:home|registry|ai|calendar|profile|modal|welcome|passkeys)(?:\/|$))/.test(url.pathname)) {
    // Serve the single entry document. Never store an authenticated URL,
    // a path containing a record ID or the query string of a deep link.
    event.respondWith(readFile(index));
    return;
  }
  if (!url.search && files.has(url.pathname)) {
    event.respondWith(readFile(url.pathname));
  } else if (!url.search && request.destination === "image" && url.pathname.startsWith("/assets/assets/icons/icon-")) {
    // Load only artwork in this build, and only if a view actually
    // displays it. Never include a theme or account name in the key.
    const hash = /^\/assets\/assets\/icons\/icon-[a-z]+\/icon-[a-z-]+\.([a-f0-9]{32})\.png$/.exec(url.pathname)?.[1];
    if (hash && assigned.has(hash)) {
      event.respondWith(readFile(url.pathname, "/icons/" + hash + ".png", assigned.get(hash)));
    }
  } else if (event.clientId && ["script", "style", "font", "image"].includes(request.destination) && oldAsset(url)) {
    event.respondWith(caches.match(request, { cacheName: PREVIOUS }).then(found => found || fetch(request)));
  }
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
