import { useId, type ReactNode } from 'react';

export const DEFAULT_SIDEBAR_SECTIONS = {
  cooling: false,
  environment: true,
  temperatures: true,
  airflow: false,
  power: false,
  diagnostics: false,
  advice: false,
};

type SidebarSectionId = keyof typeof DEFAULT_SIDEBAR_SECTIONS;

export interface SidebarSections {
  expanded: Readonly<typeof DEFAULT_SIDEBAR_SECTIONS>;
  toggle: (section: SidebarSectionId) => void;
}

interface SidebarSectionProps {
  section: SidebarSectionId;
  sections: SidebarSections;
  title: string;
  summary: ReactNode;
  /** Highest severity inside the section; shown as a dot beside the title while collapsed. */
  alert?: 'warn' | 'danger';
  children: ReactNode;
}

export default function SidebarSection({ section, sections, title, summary, alert, children }: SidebarSectionProps) {
  const contentId = useId();
  const expanded = sections.expanded[section];

  return (
    <section className="overflow-hidden rounded-xl border border-white/8 bg-white/[0.025]">
      <h3>
        <button
          type="button"
          data-sidebar-section={section}
          data-sidebar-alert={alert ?? 'none'}
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => sections.toggle(section)}
          className="flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-left transition hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-300"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-bold leading-snug text-slate-100">
            {alert && (
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${alert === 'danger' ? 'bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.9)]' : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'}`}
              />
            )}
            <span className="min-w-0">{title}</span>
          </span>
          <span
            className={`max-w-[52%] text-right text-[10px] font-medium leading-snug ${
              alert === 'danger' ? 'text-red-300' : alert === 'warn' ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            {summary}
          </span>
          <svg
            viewBox="0 0 20 20"
            className={`h-3.5 w-3.5 shrink-0 text-cyan-300/80 transition-transform ${expanded ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m5 8 5 5 5-5" />
          </svg>
        </button>
      </h3>
      <div id={contentId} hidden={!expanded} className="space-y-3 border-t border-white/8 px-3 pb-3 pt-2.5">
        {children}
      </div>
    </section>
  );
}
