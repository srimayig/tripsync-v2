"use client";

import { useEffect } from "react";

/**
 * Lets the site header float transparently over the home-page hero.
 * Rendered by the hero only, so no route hooks are needed: while mounted it
 * sets `data-over` on the header until the visitor scrolls, and clears it on
 * unmount. The header and its children style themselves with
 * `data-[over=true]:` and `group-data-[over=true]/header:` variants.
 */
export function HeaderOverHero() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("header[data-site-header]");
    if (!header) return;
    const update = () => header.setAttribute("data-over", String(window.scrollY <= 24));
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      header.setAttribute("data-over", "false");
    };
  }, []);
  return null;
}
