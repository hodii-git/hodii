import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/** Light is the default on desktop, dark on phones and tablets (under 1024px) until a person chooses. A person's choice is kept in this browser under "hodii-theme" ("light" or "dark"). */
export const THEME_KEY = "hodii-theme";
export type ThemeChoice = "light" | "dark";

/** Runs before first paint, so the page never flashes the wrong theme. Keep the colours in sync with src/lib/theme.ts. */
export const themeBootScript = `try{var t=localStorage.getItem("${THEME_KEY}");var s=t==="dark"||t==="light"?t:(window.matchMedia&&window.matchMedia("(max-width:1023.98px)").matches?"dark":"light");var l=s!=="dark";var d=document.documentElement;if(l){d.setAttribute("data-theme","light");d.style.colorScheme="light";d.style.backgroundColor="#f5f5f7";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#f5f5f7")}else{d.setAttribute("data-theme","dark");d.style.colorScheme="dark";d.style.backgroundColor="#000000";var m2=document.querySelector('meta[name="theme-color"]');if(m2)m2.setAttribute("content","#000000")}var c=d.getAttribute("data-theme")==="dark"?"#000000":"#f5f5f7";var fix=function(){var ms=document.querySelectorAll('meta[name="theme-color"]');if(!ms.length){var n=document.createElement("meta");n.name="theme-color";document.head.appendChild(n);ms=[n]}for(var i=0;i<ms.length;i++)if(ms[i].getAttribute("content")!==c)ms[i].setAttribute("content",c)};fix();document.addEventListener("DOMContentLoaded",fix)}catch(e){}`;

/** The colour the phone paints its status and navigation bars with (browser and installed app). Follows the chosen theme. */
export const themeColorFor = (choice: ThemeChoice) => (choice === "light" ? "#f5f5f7" : "#000000");

/**
 * Keeps every theme-color tag equal to the current theme. The page head is rebuilt on navigation, which would put the light default back,
 * and the boot script runs before the tag exists on first load, so this watches both and puts the right colour back. Returns a cleanup.
 */
export function keepThemeColorInSync(): () => void {
  const root = document.documentElement;
  const sync = () => {
    const c = themeColorFor(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
    const tags = document.querySelectorAll('meta[name="theme-color"]');
    if (!tags.length) { const m = document.createElement("meta"); m.name = "theme-color"; m.content = c; document.head.appendChild(m); return; }
    tags.forEach((m) => { if (m.getAttribute("content") !== c) m.setAttribute("content", c); });
  };
  sync();
  const obs = new MutationObserver(sync);
  obs.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  obs.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
  return () => obs.disconnect();
}

export function applyTheme(choice: ThemeChoice) {
  const d = document.documentElement;
  d.setAttribute("data-theme", choice);
  d.style.colorScheme = choice;
  d.style.backgroundColor = choice === "light" ? "#f5f5f7" : "#000000";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", choice === "light" ? "#f5f5f7" : "#000000");
  try { localStorage.setItem(THEME_KEY, choice); } catch { /* private mode: the choice lasts until the page closes */ }
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [theme, setTheme] = useState<ThemeChoice>("light");
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
    read();
    const obs = new MutationObserver(read);
    obs.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return [theme, (c) => { applyTheme(c); setTheme(c); }];
}

/** A two-option switch: Dark | Light. Works as a menu row or inside settings. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  const opt = (value: ThemeChoice, label: string, Icon: typeof Sun) => (
    <button type="button" role="radio" aria-checked={theme === value} onClick={() => setTheme(value)}
      className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${theme === value ? "bg-[var(--t-inv)] text-[var(--t-on-inv)]" : "text-muted-foreground hover:text-foreground"}`}>
      <Icon className="size-4" aria-hidden /> {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Colour theme" className={`flex gap-1 rounded-full border border-border bg-[var(--t-s2)] p-1 ${className}`}>
      {opt("dark", "Dark", Moon)}
      {opt("light", "Light", Sun)}
    </div>
  );
}
