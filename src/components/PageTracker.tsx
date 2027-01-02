"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Signale discrètement chaque page publique vue au serveur.
 * Monté une fois dans le layout : les navigations internes ne rechargent pas
 * le layout, `pathname` déclenche donc l'envoi à chaque changement de page.
 */
export function PageTracker() {
  const pathname = usePathname();
  const lastTracked = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;
    if (pathname.startsWith("/admin") || pathname.startsWith("/api")) return;
    if ((document.visibilityState as string) === "prerender") return;
    // Évite un double comptage en développement (StrictMode rejoue l'effet).
    if (lastTracked.current === pathname) return;
    lastTracked.current = pathname;

    let referrer = "";
    try {
      if (document.referrer) {
        const url = new URL(document.referrer);
        if (url.host !== window.location.host) referrer = url.href;
      }
    } catch {
      referrer = "";
    }

    const payload = JSON.stringify({ path: pathname, referrer });
    let sent = false;
    try {
      if (typeof navigator.sendBeacon === "function") {
        sent = navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
      }
    } catch {
      sent = false;
    }
    if (!sent) {
      void fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  }, [pathname]);

  return null;
}
