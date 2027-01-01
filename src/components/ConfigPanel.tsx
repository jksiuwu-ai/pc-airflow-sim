import { Operating } from './Operating';
import { RearControls } from './Rear';
import type { JSX, ReactNode } from 'react';
import type {
  AirflowDirection,
  AioFanMode,
  Cooler,
  Cpu,
  Gpu,
  LoadMode,
  Locale,
  MountOption,
  PcCase,
  RadiatorZone,
  SimConfig,
} from '../types/hardware';
import { AMBIENT_MAX_C, AMBIENT_MIN_C } from '../engine/build';
import { fanLabel, formatNumber, translate } from '../i18n/translations';
import SidebarSection, { type SidebarSections } from './SidebarSection';

export interface ConfigPanelProps {
  config: SimConfig;
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  mountOptions: MountOption[];
  sections: SidebarSections;
  locale: Locale;
  onTopGlassChange: (on: boolean) => void;
  onAirDirectionChange: (dir: AirflowDirection) => void;
  onAioZoneChange: (zone: RadiatorZone) => void;
  onAioFanModeChange: (mode: AioFanMode) => void;
  onRearChange:(patch:Partial<SimConfig>)=>void;
  onAmbientChange: (value: number) => void;
  onLoadChange: (load: LoadMode) => void;
}

const AMBIENT_PRESETS = [18, 23, 30];
const LOAD_MODES: LoadMode[] = ['idle', 'gaming', 'stress'];

function SlidersIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M3 6h8M14 6h3M3 14h2M8 14h9" />
      <circle cx="12.5" cy="6" r="1.8" />
      <circle cx="6.5" cy="14" r="1.8" />
    </svg>
  );
}

function LockIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="4.5" y="9" width="11" height="8" rx="2" />
      <path d="M7 9V6.8a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

function SectionLabel({ children, tone = 'cyan' }: { children: ReactNode; tone?: 'cyan' | 'violet' | 'amber' }): JSX.Element {
  const dot = tone === 'violet' ? 'bg-violet-400' : tone === 'amber' ? 'bg-amber-400' : 'bg-cyan-400';
  return (
    <div className="flex items-center gap-2">
      <span className={`h-1.5 w-1.5 rounded-full ${dot} shadow-[0_0_8px_currentColor]`} />
      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{children}</span>
    </div>
  );
}

export default function ConfigPanel(props: ConfigPanelProps) {
  const {
    config,
    pcCase,
    cpu,
    gpu,
    cooler,
    mountOptions,
    sections,
    locale,
    onTopGlassChange,
    onAirDirectionChange,
    onAioZoneChange,
    onAioFanModeChange,
    onRearChange, onAmbientChange,
    onLoadChange,
  } = props;
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);

  const selectedMount = mountOptions.find((o) => o.zone === config.aioZone);
  const boundSlotNames = selectedMount
    ? selectedMount.bound_slot_ids
        .map((id) => {
          const slot = pcCase.fan_slots.find((s) => s.id === id);
          return slot ? fanLabel(locale, slot) : id;
        })
        .join(locale === 'zh-HK' || locale === 'ja' ? '、' : ', ')
    : '';

  const coolingSummary =
    cooler.type === 'aio'
      ? `${t('zone.' + config.aioZone)} · ${t('aio.' + config.aioFanMode)}`
      : t('air.dir.' + config.airDirection);
  const environmentSummary = `${config.ambientC}°C · ${t('load.' + config.load)}`;

  return (
    <aside className="panel space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-100">
          <SlidersIcon />
          {t('config.title')}
        </h2>
        <span className="font-mono text-[10px] text-slate-500">
          {formatNumber(pcCase.dimensions_mm.depth, 0)}×{formatNumber(pcCase.dimensions_mm.height, 0)} mm
        </span>
      </div>

      {/* Hardware (case / CPU / cooler / GPU / fan) is chosen with the dropdown buttons floating on the case canvas. */}
      <SidebarSection section="cooling" sections={sections} title={t('config.cooling')} summary={coolingSummary}>
      {/* --- Top glass mode --- */}
      {pcCase.layout.supports_top_glass_mode && (
        <div className="rounded-xl border border-cyan-300/15 bg-cyan-400/[0.04] p-3">
          <div className="flex items-center justify-between gap-2">
            <SectionLabel>{t('case.topMode')}</SectionLabel>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onTopGlassChange(true)}
              className={`seg-btn ${config.topGlass ? 'seg-btn-active-cyan' : ''}`}
              aria-pressed={config.topGlass}
            >
              {t('case.topMode.glass')}
            </button>
            <button
              type="button"
              onClick={() => onTopGlassChange(false)}
              className={`seg-btn ${!config.topGlass ? 'seg-btn-active-cyan' : ''}`}
              aria-pressed={!config.topGlass}
            >
              {t('case.topMode.mesh')}
            </button>
          </div>
          {config.topGlass && <p className="mt-2 text-[11px] leading-relaxed text-cyan-200/70">{t('case.topMode.glassNote')}</p>}
        </div>
      )}

      {/* --- AIO controls --- */}
      {cooler.type === 'aio' && (
        <div className="space-y-3 rounded-xl border border-violet-400/15 bg-violet-500/[0.04] p-3">
          <SectionLabel tone="violet">{t('aio.title')}</SectionLabel>

          <div>
            <div className="field-label">{t('aio.mountLabel')}</div>
            <div className="space-y-1.5" role="group" aria-label={t('aio.mountLabel')}>
              {mountOptions.map((opt) => {
                const selected = config.aioZone === opt.zone;
                const zoneName = t('zone.' + opt.zone);
                const badge =
                  opt.status === 'tight' && opt.available
                    ? { text: t('mount.badge.tight', { remaining: formatNumber(opt.remaining_mm, 0) }), cls: 'border-amber-400/40 bg-amber-400/10 text-amber-200' }
                    : opt.status === 'conflict' && opt.available
                      ? { text: t('mount.badge.conflict', { over: formatNumber(opt.over_mm, 0) }), cls: 'border-red-400/50 bg-red-400/10 text-red-200' }
                      : null;
                const reasonText = !opt.available
                  ? opt.reason === 'size_unsupported'
                    ? t('mount.reason.size_unsupported', { sizes: opt.supported_sizes_mm.join(' / ') })
                    : opt.reason === 'too_thick'
                      ? t('mount.reason.too_thick', { thickness: opt.thickness_mm, max: opt.max_thickness_mm })
                      : opt.reason === 'top_glass_disabled'
                        ? t('mount.reason.top_glass_disabled')
                        : t('mount.reason.zone_not_supported')
                  : null;
                return (
                  <button
                    key={opt.zone}
                    type="button"
                    disabled={!opt.available}
                    aria-pressed={selected}
                    onClick={() => opt.available && onAioZoneChange(opt.zone)}
                    className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                      !opt.available
                        ? 'cursor-not-allowed border-white/5 bg-white/[0.015] text-slate-500'
                        : selected
                          ? 'border-violet-400/60 bg-violet-400/10 text-slate-50 shadow-[0_0_0_1px_rgba(167,139,250,0.25)]'
                          : 'border-white/8 bg-white/[0.02] text-slate-300 hover:border-white/15 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span
                      className={`mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full border ${
                        !opt.available
                          ? 'border-slate-600'
                          : selected
                            ? 'border-violet-300 bg-violet-400'
                            : 'border-slate-500'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{zoneName}</span>
                        {!opt.available && <LockIcon />}
                        {badge && (
                          <span className={`rounded-md border px-1.5 py-px text-[10px] font-semibold ${badge.cls}`}>
                            {badge.text}
                          </span>
                        )}
                      </span>
                      {reasonText ? (
                        <span className="mt-0.5 block text-[10.5px] leading-snug text-slate-500">{reasonText}</span>
                      ) : (
                        <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                          {opt.size_mm} mm · {opt.thickness_mm}/{opt.max_thickness_mm} mm
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedMount?.available && boundSlotNames && (
              <p className="mt-2 text-[11px] leading-relaxed text-violet-200/70">
                {t('aio.boundHint', { slots: boundSlotNames })}
              </p>
            )}
            {!selectedMount?.available && (
              <p className="mt-2 text-[11px] leading-relaxed text-red-200/85">{t('aio.noMountNote')}</p>
            )}
            {selectedMount?.available && (
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-500">{t('aio.dragHint')}</p>
            )}
          </div>

          <div>
            <div className="field-label">{t('aio.directionLabel')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['exhaust', 'intake'] as AioFanMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-aio-mode={mode}
                  onClick={() => onAioFanModeChange(mode)}
                  aria-pressed={config.aioFanMode === mode}
                  className={`seg-btn ${config.aioFanMode === mode ? (mode === 'exhaust' ? 'seg-btn-active-orange' : 'seg-btn-active-cyan') : ''}`}
                >
                  <span
                    className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: mode === 'exhaust' ? '#fb923c' : '#22d3ee' }}
                  />
                  {t('aio.' + mode)}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">{t('aio.speedHint')}</p>
        </div>
      )}

      {/* --- Air cooler direction --- */}
      {cooler.type === 'air' && (
        <div className="space-y-2 rounded-xl border border-amber-300/15 bg-amber-400/[0.04] p-3">
          <SectionLabel tone="amber">{t('air.title')}</SectionLabel>
          <div className="grid grid-cols-1 gap-1.5">
            {cooler.airflow_options.directions.map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => onAirDirectionChange(dir)}
                aria-pressed={config.airDirection === dir}
                className={`seg-btn justify-start text-left ${config.airDirection === dir ? 'seg-btn-active-cyan' : ''}`}
              >
                <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: config.airDirection === dir ? '#67e8f9' : '#475569' }} />
                {t('air.dir.' + dir)}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">{t('air.hint')}</p>
        </div>
      )}

      </SidebarSection>

      <SidebarSection section="environment" sections={sections} title={t('config.environment')} summary={environmentSummary}>
      <Operating locale={locale} config={config} pcCase={pcCase} change={onRearChange} />
      <RearControls locale={locale} config={config} change={onRearChange} />
      {/* --- Ambient temperature --- */}
      <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
        <div className="flex items-center justify-between">
          <label className="field-label mb-0" htmlFor="ambient-range">{t('ambient.title')}</label>
          <span className="rounded-md border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-200">
            {config.ambientC}°C
          </span>
        </div>
        <input
          id="ambient-range"
          type="range"
          min={AMBIENT_MIN_C}
          max={AMBIENT_MAX_C}
          step={1}
          value={config.ambientC}
          onChange={(e) => onAmbientChange(Number(e.target.value))}
          className="slider mt-3 w-full"
        />
        <div className="mt-1 flex items-center justify-between">
          <span className="font-mono text-[10px] text-slate-500">{AMBIENT_MIN_C}°C</span>
          <div className="flex gap-1.5">
            {AMBIENT_PRESETS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onAmbientChange(v)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                  config.ambientC === v
                    ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-100'
                    : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200'
                }`}
              >
                {v}°C
              </button>
            ))}
          </div>
          <span className="font-mono text-[10px] text-slate-500">{AMBIENT_MAX_C}°C</span>
        </div>
      </div>

      {/* --- Load mode --- */}
      <div>
        <div className="field-label">{t('load.title')}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {LOAD_MODES.map((mode) => {
            const watts = config.load===mode ? (config.cpuW??cpu.power_w[mode])+(config.gpuW??gpu.power_w[mode]) : cpu.power_w[mode]+gpu.power_w[mode];
            const active = config.load === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onLoadChange(mode)}
                aria-pressed={active}
                className={`flex flex-col items-center gap-0.5 rounded-lg border px-2 py-2 text-xs transition ${
                  active
                    ? mode === 'stress'
                      ? 'border-red-400/60 bg-red-400/10 text-red-100 shadow-[0_0_18px_-6px_rgba(248,113,113,0.6)]'
                      : mode === 'gaming'
                        ? 'border-orange-400/60 bg-orange-400/10 text-orange-100 shadow-[0_0_18px_-6px_rgba(251,146,60,0.6)]'
                        : 'border-cyan-400/60 bg-cyan-400/10 text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.6)]'
                    : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200'
                }`}
              >
                <span className="font-semibold">{t('load.' + mode)}</span>
                <span className="font-mono text-[10px] opacity-70">{t('load.total', { w: watts })}</span>
              </button>
            );
          })}
        </div>
      </div>
      </SidebarSection>
    </aside>
  );
}
