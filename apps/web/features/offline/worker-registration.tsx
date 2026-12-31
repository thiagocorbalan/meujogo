"use client"

import { useEffect } from "react"

export function WorkerRegistration() {
  useEffect(() => {
    if (process.env.OFFLINE_SHELL !== "on" || !("serviceWorker" in navigator)) return
    // Without the worker the site is the same, except with no network.
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {})
  }, [])

  return null
}
