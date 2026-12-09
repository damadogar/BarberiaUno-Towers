"use client";

import { useEffect } from "react";

/**
 * Comportamiento del sitio público (sin dependencias): barra al hacer scroll,
 * parallax de las bandas, reveal al entrar en viewport y fondo cinematográfico
 * con crossfade según el avance del scroll. Respeta prefers-reduced-motion y
 * difiere la carga de las imágenes de fondo (mejor en datos móviles).
 */
export default function SiteEffects() {
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;

    // --- NAV: fondo al bajar ---
    const nav = document.getElementById("site-nav");
    const onScrollNav = () => nav?.classList.toggle("scrolled", window.scrollY > 24);
    window.addEventListener("scroll", onScrollNav, { passive: true });
    onScrollNav();

    // --- PARALLAX de bandas ---
    const pEls = Array.from(document.querySelectorAll<HTMLElement>("[data-parallax]"));
    let pTick = false;
    const updPar = () => {
      pTick = false;
      const vh = window.innerHeight;
      for (const el of pEls) {
        const parent = el.parentElement;
        if (!parent) continue;
        const r = parent.getBoundingClientRect();
        if (r.bottom < -60 || r.top > vh + 60) continue;
        const prog = (r.top + r.height / 2 - vh / 2) / vh;
        el.style.transform = `translateY(${prog * -16}%)`;
      }
    };
    const onScrollPar = () => {
      if (!pTick) {
        pTick = true;
        requestAnimationFrame(updPar);
      }
    };
    if (pEls.length && !reduce) {
      window.addEventListener("scroll", onScrollPar, { passive: true });
      window.addEventListener("resize", updPar);
      updPar();
    }

    // --- REVEAL al entrar ---
    const rEls = Array.from(document.querySelectorAll(".reveal"));
    let io: IntersectionObserver | undefined;
    if (reduce || !("IntersectionObserver" in window)) {
      rEls.forEach((e) => e.classList.add("in"));
    } else {
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("in");
              io?.unobserve(e.target);
            }
          }),
        { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
      );
      rEls.forEach((e) => io?.observe(e));
    }
    // Red de seguridad: si algo falla, muestra todo.
    const revealFallback = window.setTimeout(
      () => rEls.forEach((e) => e.classList.add("in")),
      1600,
    );

    // --- FONDO CINEMATOGRÁFICO ---
    const imgs = Array.from(document.querySelectorAll<HTMLElement>(".site-cinebg .cimg"));
    // Carga diferida de los fondos (no bloquea el primer pintado en móvil).
    const loadBg = () =>
      imgs.forEach((im) => {
        const src = im.dataset.bg;
        if (src && !im.style.backgroundImage) im.style.backgroundImage = `url("${src}")`;
      });
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) ric(loadBg);
    else window.setTimeout(loadBg, 400);

    const updCine = () => {
      const de = document.documentElement;
      const max = de.scrollHeight - de.clientHeight;
      const p = max > 0 ? de.scrollTop / max : 0;
      const idx = Math.max(0, Math.min(imgs.length - 1, Math.floor(p * imgs.length)));
      imgs.forEach((im, i) => im.classList.toggle("on", i === idx));
    };
    const onScrollCine = () => requestAnimationFrame(updCine);
    if (imgs.length) {
      window.addEventListener("scroll", onScrollCine, { passive: true });
      updCine();
    }

    return () => {
      window.removeEventListener("scroll", onScrollNav);
      window.removeEventListener("scroll", onScrollPar);
      window.removeEventListener("resize", updPar);
      window.removeEventListener("scroll", onScrollCine);
      io?.disconnect();
      window.clearTimeout(revealFallback);
    };
  }, []);

  return null;
}
