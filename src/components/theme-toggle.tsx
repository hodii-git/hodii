import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/** Light is the default on desktop, dark on phones and tablets (under 1024px) until a person chooses. A person's choice is kept in this browser under "hodii-theme" ("light" or "dark"). */
export const THEME_KEY = "hodii-theme";
export type ThemeChoice = "light" | "dark";

/** Runs before first paint, so the page never flashes the wrong theme. Keep the colours in sync with src/lib/theme.ts. */
export const themeBootScript = `try{var t=localStorage.getItem("${THEME_KEY}");var s=t==="dark"||t==="light"?t:(window.matchMedia&&window.matchMedia("(max-width:1023.98px)").matches?"dark":"light");var d=document.documentElement;var paint=function(k){var c=k==="light"?"#f5f5f7":"#000000";d.setAttribute("data-theme",k);d.style.colorScheme=k;d.style.backgroundColor=c;var o=document.querySelector('meta[name="theme-color"]');var m=document.createElement("meta");m.name="theme-color";m.content=c;if(o)o.replaceWith(m);else document.head.appendChild(m)};paint(s);document.addEventListener("visibilitychange",function(){if(!document.hidden)paint(d.getAttribute("data-theme")==="light"?"light":"dark")})}catch(e){}`;

export function applyTheme(choice: ThemeChoice) {
  const d = document.documentElement;
  d.setAttribute("data-theme", choice);
  d.style.colorScheme = choice;
  d.style.backgroundColor = choice === "light" ? "#f5f5f7" : "#000000";
  // Replace the tag instead of editing it: an installed app (PWA) only repaints the phone's system bars when the element itself is new.
  const colour = choice === "light" ? "#f5f5f7" : "#000000";
  const old = document.querySelector('meta[name="theme-color"]');
  const fresh = document.createElement("meta");
  fresh.name = "theme-color"; fresh.content = colour;
  if (old) old.replaceWith(fresh); else document.head.appendChild(fresh);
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
