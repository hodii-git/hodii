import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Markdown } from "@/components/docs/markdown";
import { ThemeToggle } from "@/components/theme-toggle";
import { docs, type DocSection, type Shot } from "@/lib/docs-model";

const INK = "text-[var(--t-text)]", MUTED = "text-[var(--t-muted)]", LINE = "border-[rgb(var(--t-ov)/0.14)]";

/** One picture per theme: the one that matches the reader's current theme is shown, the other is hidden by CSS. */
function Figure({ s }: { s: Shot }) {
  const cls = `w-full rounded-2xl border ${LINE} shadow-sm`;
  return (
    <figure className="my-6">
      <img src={`${s.file}-light.png`} alt={s.alt} loading="lazy" className={`${cls} hd-shot-light`} />
      <img src={`${s.file}-dark.png`} alt={s.alt} loading="lazy" className={`${cls} hd-shot-dark`} />
      <figcaption className={`mt-2 text-center text-sm ${MUTED}`}>{s.alt}</figcaption>
    </figure>
  );
}

/** First paragraph, then the pictures, then the rest, so a picture always lands next to the words that explain it. */
function Body({ s }: { s: DocSection }) {
  if (!s.shots.length) return <Markdown source={s.body} />;
  const cut = s.body.indexOf("\n\n");
  const first = cut < 0 ? s.body : s.body.slice(0, cut), rest = cut < 0 ? "" : s.body.slice(cut + 2);
  return (<><Markdown source={first} />{s.shots.map((x) => <Figure key={x.file} s={x} />)}{rest ? <Markdown source={rest} /> : null}</>);
}

export function DocsPage() {
  const [active, setActive] = useState(""), [show, setShow] = useState(false);
  useEffect(() => {
    const els = docs.groups.flatMap((g) => g.sections).map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id); }, { rootMargin: "-10% 0px -75% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return (
    <div className={`min-h-dvh bg-[var(--t-bg)] font-sans ${INK}`}>
      <style>{`html[data-theme="light"] .hd-shot-dark{display:none}html:not([data-theme="light"]) .hd-shot-light{display:none}`}</style>
      <header className={`border-b ${LINE} bg-[var(--t-bg)]/85 backdrop-blur`}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" className="text-base font-extrabold tracking-tight">Hodii</Link>
          <div className="flex items-center gap-4">
            <ThemeToggle className="w-44" />
            <Link to="/" className="text-sm font-medium underline-offset-4 hover:underline">Back to Hodii</Link>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 pb-6 pt-12 sm:pt-16">
        <p className={`text-sm font-semibold uppercase tracking-[0.14em] ${MUTED}`}>Documentation</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">{docs.title}</h1>
        <div className={`mt-5 max-w-2xl space-y-3 text-lg leading-relaxed [&_em]:not-italic ${MUTED}`}><Markdown source={docs.lede} /></div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 pt-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Contents" className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:pr-2">
          <button type="button" aria-expanded={show} onClick={() => setShow(!show)} className={`flex w-full items-center justify-between rounded-2xl border ${LINE} bg-[var(--t-s1)] px-4 py-3 text-sm font-bold uppercase tracking-wide ${MUTED} lg:hidden`}>
            Contents <span aria-hidden>{show ? "−" : "+"}</span>
          </button>
          <p className={`mb-3 hidden text-sm font-bold uppercase tracking-wide lg:block ${MUTED}`}>Contents</p>
          <div className={`mt-4 space-y-5 lg:mt-0 lg:block ${show ? "" : "hidden"}`}>
            {docs.groups.map((g) => (
              <div key={g.title}>
                <p className={`mb-1.5 text-xs font-bold uppercase tracking-wide ${MUTED}`}>{g.title}</p>
                <ol className="space-y-0.5 text-[0.92rem]">
                  {g.sections.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} onClick={() => setShow(false)} aria-current={active === s.id ? "true" : undefined}
                        className={`flex gap-2 rounded-lg px-2 py-1.5 hover:bg-[rgb(var(--t-ov)/0.07)] ${active === s.id ? "bg-[rgb(var(--t-ov)/0.10)] font-semibold" : ""}`}>
                        <span className={`w-5 shrink-0 tabular-nums ${MUTED}`}>{s.n}.</span><span>{s.h}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </nav>
        <main className="min-w-0 space-y-16">
          {docs.groups.map((g) => (
            <div key={g.title} className="space-y-14">
              <p className={`border-b ${LINE} pb-2 text-sm font-bold uppercase tracking-[0.14em] ${MUTED}`}>{g.title}</p>
              {g.sections.map((s) => (
                <section key={s.id} id={s.id} className="scroll-mt-8 space-y-5">
                  <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.7rem]"><span className={`mr-2 tabular-nums ${MUTED}`}>{s.n}.</span>{s.h}</h2>
                  <Body s={s} />
                </section>
              ))}
            </div>
          ))}
          <footer className={`border-t ${LINE} pt-6 text-sm ${MUTED}`}>Hodii documentation</footer>
        </main>
      </div>
    </div>
  );
}
