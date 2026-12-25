import type { JSX } from 'react';
import type { Locale } from '../types/hardware';
import { HOME_EXPLORE } from '../content/homeExplore';

export interface HomeExploreProps {
  locale: Locale;
}

function ChevronIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4l6 6-6 6" />
    </svg>
  );
}

/**
 * Crawlable home-page content shown below the simulator (`/` zh-HK, `/en/` English).
 * Keeps the interactive simulator first while giving the home pages explanatory text,
 * links into the hardware database / guides and FAQs.
 */
export default function HomeExplore({ locale }: HomeExploreProps): JSX.Element {
  const c = HOME_EXPLORE[locale];
  const prefix = locale === 'en' ? '/en' : '';
  const link = (path: string): string => `${prefix}${path}`;

  return (
    <section data-home-explore aria-labelledby="home-explore-title" className="mx-auto mt-8 w-full max-w-[1600px] px-3 sm:px-5">
      <div className="panel p-5 sm:p-7">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-300/80">{c.kicker}</p>
        <h2 id="home-explore-title" className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-50 sm:text-2xl">
          {c.title}
        </h2>
        <p className="mt-2 max-w-4xl text-[13px] leading-relaxed text-slate-300">{c.lead}</p>

        <dl className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {c.stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-white/8 bg-white/[0.025] px-3.5 py-3">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{s.label}</dt>
              <dd className="mt-1 font-mono text-lg font-extrabold tracking-tight text-cyan-200">{s.value}</dd>
              <dd className="mt-0.5 text-[11px] leading-snug text-slate-400">{s.note}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-7 grid gap-7 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold tracking-tight text-slate-100">{c.databaseTitle}</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {c.database.map((item) => (
                <a
                  key={item.kind}
                  href={link(`/${item.kind}/`)}
                  data-explore-hub={item.kind}
                  className="group rounded-xl border border-white/8 bg-white/[0.025] p-3 transition hover:border-cyan-300/40 hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300/70"
                >
                  <strong className="flex items-center justify-between gap-2 text-[12.5px] font-bold text-slate-100">
                    <span>{item.label}</span>
                    <span className="text-cyan-300/70 transition group-hover:text-cyan-200">
                      <ChevronIcon />
                    </span>
                  </strong>
                  <span className="mt-1 block text-[11.5px] leading-relaxed text-slate-400">{item.desc}</span>
                </a>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold tracking-tight text-slate-100">{c.insideTitle}</h3>
            <ul className="mt-3 space-y-2">
              {c.inside.map((item) => (
                <li key={item.label} className="flex gap-2 text-[12px] leading-relaxed text-slate-400">
                  <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-cyan-300/80" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-slate-200">{item.label}:</strong> {item.text}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11.5px] leading-relaxed text-slate-500">
              {c.methodNote}{' '}
              <a
                href={link('/guides/how-the-simulator-works/')}
                className="text-cyan-300/90 underline decoration-cyan-300/30 underline-offset-2 transition hover:text-cyan-200 hover:decoration-cyan-200"
              >
                {c.methodLink} →
              </a>
            </p>
          </div>
        </div>

        <div className="mt-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold tracking-tight text-slate-100">{c.guidesTitle}</h3>
            <a
              href={link('/guides/')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 underline-offset-4 transition hover:text-cyan-200 hover:underline"
            >
              {c.guidesAll} →
            </a>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {c.guides.map((g) => (
              <a
                key={g.slug}
                href={link(`/guides/${g.slug}/`)}
                data-explore-guide={g.slug}
                className="group flex h-full flex-col rounded-xl border border-white/8 bg-white/[0.025] p-3 transition hover:border-cyan-300/40 hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300/70"
              >
                <strong className="text-[12.5px] leading-snug font-bold text-slate-100 group-hover:text-cyan-100">{g.title}</strong>
                <span className="mt-1.5 text-[11.5px] leading-relaxed text-slate-400">{g.desc}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="mt-7">
          <h3 className="text-sm font-bold tracking-tight text-slate-100">{c.faqTitle}</h3>
          <div className="mt-3 grid gap-2 lg:grid-cols-2">
            {c.faqs.map((f) => (
              <details key={f.q} className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-2.5 open:bg-white/[0.035]">
                <summary className="cursor-pointer list-none text-[12.5px] font-semibold text-slate-200">
                  {f.q}
                </summary>
                <p className="mt-2 text-[12px] leading-relaxed text-slate-400">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
