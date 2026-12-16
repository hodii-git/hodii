// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { THEME_KEY, applyTheme, themeBootScript } from "@/components/theme-toggle";

beforeEach(() => {
  localStorage.clear();
  const d = document.documentElement;
  d.removeAttribute("data-theme"); d.removeAttribute("style");
  document.head.innerHTML = '<meta name="theme-color" content="#000000">';
});
const run = () => new Function(themeBootScript)();

describe("theme boot script", () => {
  it("defaults to light when nothing is saved", () => {
    run();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
  it("defaults to dark on phones and tablets when nothing is saved", () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("1023"), media: q }) as MediaQueryList) as typeof window.matchMedia;
    try { run(); expect(document.documentElement.getAttribute("data-theme")).toBe("dark"); } finally { window.matchMedia = orig; }
  });
  it("a saved light choice beats the small-screen dark default", () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q }) as MediaQueryList) as typeof window.matchMedia;
    localStorage.setItem(THEME_KEY, "light");
    try { run(); expect(document.documentElement.getAttribute("data-theme")).toBe("light"); } finally { window.matchMedia = orig; }
  });
  it("applies a saved dark choice", () => {
    localStorage.setItem(THEME_KEY, "dark");
    run();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });
  it("applies a saved light choice before paint and updates the browser colour", () => {
    localStorage.setItem(THEME_KEY, "light");
    run();
    const d = document.documentElement;
    expect(d.getAttribute("data-theme")).toBe("light");
    expect(d.style.colorScheme).toBe("light");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#f5f5f7");
  });
  it("ignores junk in storage", () => {
    localStorage.setItem(THEME_KEY, "<script>");
    run();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
  it("applyTheme saves the choice and flips back to dark", () => {
    applyTheme("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    applyTheme("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.style.backgroundColor).toBe("rgb(0, 0, 0)");
  });
});
