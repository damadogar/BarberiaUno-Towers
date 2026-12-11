import { describe, expect, it } from "vitest";

import { takeFromWindow, type RateWindow } from "./rate-limit";

const cfg = { limit: 3, windowMs: 60_000 };

describe("takeFromWindow", () => {
  it("abre ventana nueva cuando no hay estado", () => {
    const d = takeFromWindow(undefined, 1_000, cfg);
    expect(d.ok).toBe(true);
    expect(d.remaining).toBe(2);
    expect(d.window).toEqual({ count: 1, resetAt: 61_000 });
  });

  it("cuenta dentro de la ventana hasta el límite", () => {
    let w: RateWindow | undefined;
    const r1 = takeFromWindow(w, 0, cfg);
    w = r1.window;
    const r2 = takeFromWindow(w, 10, cfg);
    w = r2.window;
    const r3 = takeFromWindow(w, 20, cfg);
    w = r3.window;
    expect([r1.ok, r2.ok, r3.ok]).toEqual([true, true, true]);
    expect(r3.remaining).toBe(0);

    const r4 = takeFromWindow(w, 30, cfg);
    expect(r4.ok).toBe(false);
    expect(r4.remaining).toBe(0);
    expect(r4.retryAfterMs).toBe(60_000 - 30);
    // una denegación no mueve resetAt
    expect(r4.window.resetAt).toBe(60_000);
  });

  it("reinicia la ventana cuando expiró", () => {
    const full: RateWindow = { count: 3, resetAt: 60_000 };
    const d = takeFromWindow(full, 60_000, cfg);
    expect(d.ok).toBe(true);
    expect(d.window).toEqual({ count: 1, resetAt: 120_000 });
  });
});
