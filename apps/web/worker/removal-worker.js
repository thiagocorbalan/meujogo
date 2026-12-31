// Takes the place of the shell worker on the devices that have it, and removes itself.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(turnOff()))

async function turnOff() {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith("mj-shell-")).map((name) => caches.delete(name)))
  await self.registration.unregister()
}
