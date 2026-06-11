const CACHE_NAME = "experiment-hub-v2";
const APP_SHELL = [
    "./",
    "index.html",
    "manifest.json",
    "service-worker.js",
    "assets/css/style.css",
    "assets/js/app.js",
    "data/experiments.json",
    "assets/images/icon-192.svg",
    "assets/images/icon-512.svg"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE_NAME);
            await cache.addAll(APP_SHELL);

            try {
                const response = await fetch("data/experiments.json");
                const experiments = await response.json();
                const experimentAssets = experiments.flatMap((experiment) => [
                    experiment.demo,
                    experiment.download,
                    experiment.thumbnail
                ]);

                await Promise.allSettled(
                    experimentAssets.map((asset) => cache.add(asset))
                );
            } catch (error) {
                console.error("Dynamic experiment caching failed:", error);
            }

            self.skipWaiting();
        })()
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            const cacheNames = await caches.keys();

            await Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }

                    return Promise.resolve();
                })
            );

            await self.clients.claim();
        })()
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") {
        return;
    }

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) {
                return cachedResponse;
            }

            return fetch(event.request)
                .then((networkResponse) => {
                    const responseClone = networkResponse.clone();

                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });

                    return networkResponse;
                })
                .catch(async () => {
                    if (event.request.mode === "navigate") {
                        const fallback = await caches.match("index.html");
                        return fallback || Response.error();
                    }

                    return Response.error();
                });
        })
    );
});
