"use client"

import { useEffect } from "react"

const CACHE_PREFIX = "mj-shell-"

export function WorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    // Without the worker the site is the same, except with no network.
    void (process.env.OFFLINE_SHELL === "on" ? turnOn() : turnOff()).catch(() => {})
  }, [])

  return null
}

async function turnOn(): Promise<void> {
  const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
  // One that was on its way out comes back with the script that it had.
  await registration.update()
}

/** The worker removes itself, unless a page that was open brought it back meanwhile. */
async function turnOff(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) return
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)))
  await registration.unregister()
}
