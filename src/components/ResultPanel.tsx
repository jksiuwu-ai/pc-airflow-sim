import type { JSX } from 'react';
import type {
  AdviceChange,
  AdviceSuggestion,
  CompatibilityIssue,
  Cooler,
  Cpu,
  DustLevel,
  Gpu,
  Locale,
  PcCase,
  SimConfig,
  Severity,
  ThermalResult,
} from '../types/hardware';
import { fanLabel, formatNumber, translate } from '../i18n/translations';
import { getActiveAffiliateOffers } from '../config/monetization';
import { buildSelectedBuildOffers } from '../config/hardwareOffers';
import { track } from '../utils/analytics';
import AdSlot from './AdSlot';

export interface ResultPanelProps {
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  config: SimConfig;
  thermal: ThermalResult;
  compatIssues: CompatibilityIssue[];
  advice: AdviceSuggestion[];
  onApplySuggestion: (config: SimConfig, suggestionId: string) => void;
  locale: Locale;
  /** True only after the visitor accepted advertising cookies (enables AdSense units when configured). */
  adsGranted: boolean;
}

const DUST_TEXT: Record<DustLevel, string> = {
  low: 'text-emerald-300',
  moderate: 'text-amber-300',
  high: 'text-red-300',
};

const DUST_BAR: Record<DustLevel, string> = {
  low: 'bg-gradient-to-r from-emerald-500 to-emerald-300',
  moderate: 'bg-gradient-to-r from-amber-500 to-amber-300',
  high: 'bg-gradient-to-r from-red-500 to-rose-400',
};

function describeAdviceChange(change: AdviceChange, locale: Locale, pcCase: PcCase): string {
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  const fan = (slotId: string): string => {
    const slot = pcCase.fan_slots.find((s) => s.id === slotId);
    return slot ? fanLabel(locale, slot) : slotId;
  };
  switch (change.type) {
    case 'state':
      return `${fan(change.slotId)}: ${t('fanState.' + change.from)} → ${t('fanState.' + change.to)}`;
    case 'rpm':
      return `${fan(change.slotId)}: ${change.from}% → ${change.to}%`;
    case 'airDirection':
      return `${t('air.dirLabel')}: ${t('air.dir.' + change.from)} → ${t('air.dir.' + change.to)}`;
    case 'aioMode':
      return `${t('aio.directionLabel')}: ${t('aio.' + change.from)} → ${t('aio.' + change.to)}`;
    case 'aioRpm':
      return `${t('aio.speedLabel')}: ${change.from}% → ${change.to}%`;
    case 'aioZone':
      return `${t('aio.mountLabel')}: ${t('zone.' + change.from)} → ${t('zone.' + change.to)}`;
  }
}

/** Small delta chip: lower temperature / dust is good (green ▼), higher is amber ▲. */
function DeltaTag({ value, unit = '', digits = 1 }: { value: number; unit?: string; digits?: number }): JSX.Element {
  if (Math.abs(value) < (digits === 0 ? 0.5 : 0.05)) {
    return <span className="font-mono text-[10px] text-slate-500">±0{unit}</span>;
  }
  const good = value < 0;
  return (
    <span className={`font-mono text-[10px] font-semibold ${good ? 'text-emerald-300' : 'text-amber-300'}`}>
      {good ? '▼' : '▲'}
      {Math.abs(value).toFixed(digits)}
      {unit}
    </span>
  );
}

const SEV_DOT: Record<Severity, string> = {
  ok: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]',
  warn: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]',
  danger: 'bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.85)]',
};

function tempTextClass(temp: number, tjMax: number): string {
  if (temp >= tjMax) return 'text-red-300';
  if (temp / tjMax >= 0.88) return 'text-amber-200';
  return 'text-slate-50';
}

function CheckIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 10.5 8.3 14l7.2-8" />
    </svg>
  );
}

function WarnIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 3.5 17 15.5H3L10 3.5Z" />
      <path d="M10 8.2v3.4M10 13.9v.1" />
    </svg>
  );
}

function BoltIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 2.5 4.5 11H9l-1 6.5L15 8.5h-4.5L11 2.5Z" />
    </svg>
  );
}

function ResultPanel(props: ResultPanelProps) {
  const { pcCase, thermal, compatIssues, config, locale, cooler, cpu, gpu, advice, onApplySuggestion, adsGranted } = props;
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);
  // Only https affiliate URLs configured in src/config/monetization.ts appear here; empty by default.
  const affiliateOffers = getActiveAffiliateOffers();
  // "Shop the selected parts" card: Amazon Associates links for the four currently selected items
  // (verified ASIN product page, or a tagged Amazon search fallback). Hidden when tracking is off.
  const selectedOffers = buildSelectedBuildOffers([
    { category: 'case', id: pcCase.id, name: pcCase.name },
    { category: 'cooler', id: cooler.id, name: cooler.name },
    { category: 'cpu', id: cpu.id, name: cpu.name },
    { category: 'gpu', id: gpu.id, name: gpu.name },
  ]);

  const pressureTone =
    thermal.pressure === 'positive'
      ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
      : thermal.pressure === 'balanced'
        ? 'border-sky-400/40 bg-sky-400/10 text-sky-200'
        : thermal.pressure === 'negative'
          ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
          : 'border-slate-500/40 bg-slate-500/10 text-slate-300';

  const maxFlow = Math.max(thermal.total_intake_cfm, thermal.total_exhaust_cfm, 1);
  const intakePct = Math.min(100, (thermal.total_intake_cfm / maxFlow) * 100);
  const exhaustPct = Math.min(100, (thermal.total_exhaust_cfm / maxFlow) * 100);
  const signedDelta = `${thermal.pressure_delta_cfm >= 0 ? '+' : '−'}${formatNumber(Math.abs(thermal.pressure_delta_cfm), 1)}`;

  const bd = thermal.derate_breakdown;
  const breakdown: Array<{ key: string; value: number }> = [
    { key: 'airflow.breakdown.short', value: bd.short_circuit },
    { key: 'airflow.breakdown.rear', value: bd.rear_collision },
    { key: 'airflow.breakdown.side', value: bd.side_collision },
    { key: 'airflow.breakdown.top', value: bd.top_steal },
  ].filter((b) => b.value > 0.004);
  const deratePct = Math.round(thermal.derate_factor * 100);
  const rho = thermal.recirculation_ratio;
  const retPct = Math.round(rho * 100);
  const retColor = rho >= 0.18 ? 'text-red-300' : rho >= 0.05 ? 'text-amber-300' : 'text-emerald-300';
  const retBar =
    rho >= 0.18
      ? 'bg-gradient-to-r from-red-500 to-rose-400'
      : rho >= 0.05
        ? 'bg-gradient-to-r from-amber-500 to-amber-300'
        : 'bg-gradient-to-r from-emerald-500 to-emerald-300';
  const retDesc = rho >= 0.18 ? 'high' : rho >= 0.05 ? 'moderate' : 'low';
  const rr = thermal.recirculation_breakdown;
  const zones = thermal.zone_rises_c;
  const hottestZone = Math.max(zones.top, zones.cpu, zones.gpu, zones.bottom);
  const recircRise = thermal.exhaust_recirc_rise_c;
  const recircShare = thermal.exhaust_recirc_share;
  const recircLevel: 'none' | 'some' | 'high' = recircRise >= 2.5 ? 'high' : recircRise >= 0.4 ? 'some' : 'none';
  const recircTone = recircLevel === 'high' ? 'text-red-300' : recircLevel === 'some' ? 'text-amber-300' : 'text-emerald-300';
  const slotLabel = (id: string): string => {
    const slot = pcCase.fan_slots.find((s) => s.id === id);
    return slot ? fanLabel(locale, slot) : id;
  };
  const recircPairs = thermal.exhaust_recirc_pairs.filter((p) => p.intake_rise_c >= 0.05).slice(0, 2);

  const totalPower = thermal.power_cpu_w + thermal.power_gpu_w;
  const cpuLimit = cpu.thermal_spec.tj_max_c;
  const gpuLimit = gpu.thermal_spec.tj_max_c;
  const ramTone =
    thermal.ram_temp_c >= 72 ? 'text-red-300' : thermal.ram_temp_c >= 60 ? 'text-amber-200' : 'text-slate-50';
  const ramSubTone =
    thermal.ram_temp_c >= 72 ? 'text-red-300' : thermal.ram_temp_c >= 60 ? 'text-amber-300' : 'text-slate-500';
  const hasDanger = thermal.diagnostics.some((d) => d.severity === 'danger');

  return (
    <aside className="space-y-4">
      {/* --- Telemetry --- */}
      <section className="panel p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-100">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
            </span>
            {t('results.title')}
          </h2>
          <span className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-slate-300">
            {t('temp.ambient')} {config.ambientC}°C
          </span>
        </div>

        {/* Temperature tiles (2 × 2: CPU, GPU, RAM estimate, internal air average) */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="relative overflow-hidden rounded-xl border border-white/8 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-2.5 pt-3">
            <span className="absolute inset-x-0 top-0 h-0.5 bg-cyan-400/80" />
            <div className="text-[10px] font-semibold leading-tight text-slate-400">{t('temp.cpu')}</div>
            <div className={`mt-1 font-mono text-[26px] font-extrabold leading-none tabular-nums tracking-tight ${tempTextClass(thermal.cpu_temp_c, cpuLimit)}`}>
              {Math.round(thermal.cpu_temp_c)}°C
            </div>
            <div className={`mt-1.5 text-[10px] leading-tight ${thermal.cpu_throttled ? 'text-red-300' : thermal.cpu_temp_c / cpuLimit >= 0.88 ? 'text-amber-300' : 'text-slate-500'}`}>
              {thermal.cpu_throttled
                ? t('temp.limitReached')
                : t('temp.headroom', { delta: formatNumber(thermal.cpu_headroom_c, 1) })}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-white/8 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-2.5 pt-3">
            <span className="absolute inset-x-0 top-0 h-0.5 bg-orange-400/80" />
            <div className="text-[10px] font-semibold leading-tight text-slate-400">{t('temp.gpu')}</div>
            <div className={`mt-1 font-mono text-[26px] font-extrabold leading-none tabular-nums tracking-tight ${tempTextClass(thermal.gpu_temp_c, gpuLimit)}`}>
              {Math.round(thermal.gpu_temp_c)}°C
            </div>
            <div className={`mt-1.5 text-[10px] leading-tight ${thermal.gpu_throttled ? 'text-red-300' : thermal.gpu_temp_c / gpuLimit >= 0.88 ? 'text-amber-300' : 'text-slate-500'}`}>
              {thermal.gpu_throttled
                ? t('temp.limitReached')
                : t('temp.headroom', { delta: formatNumber(thermal.gpu_headroom_c, 1) })}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-white/8 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-2.5 pt-3">
            <span className="absolute inset-x-0 top-0 h-0.5 bg-violet-400/80" />
            <div className="text-[10px] font-semibold leading-tight text-slate-400">{t('temp.ram')}</div>
            <div className={`mt-1 font-mono text-[26px] font-extrabold leading-none tabular-nums tracking-tight ${ramTone}`}>
              {Math.round(thermal.ram_temp_c)}°C
            </div>
            <div className={`mt-1.5 text-[10px] leading-tight ${ramSubTone}`}>
              +{formatNumber(thermal.ram_rise_c, 1)}°C {t('temp.vsAmbient')}
              {thermal.ram_temp_c >= 60 && <span className="ml-1 font-semibold">· {t('temp.ramWarm')}</span>}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-white/8 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-2.5 pt-3">
            <span className="absolute inset-x-0 top-0 h-0.5 bg-emerald-400/80" />
            <div className="text-[10px] font-semibold leading-loose text-slate-400">{t('temp.case')}</div>
            <div className="mt-1 font-mono text-[26px] font-extrabold leading-none tabular-nums tracking-tight text-emerald-100">
              {Math.round(thermal.case_avg_temp_c)}°C
            </div>
            <div className="mt-1.5 text-[10px] leading-tight text-slate-500">
              +{formatNumber(thermal.dT_bulk_c, 1)}°C {t('temp.vsAmbient')}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[10.5px] text-slate-500">
          <span>CPU {thermal.power_cpu_w} W</span>
          <span>GPU {thermal.power_gpu_w} W</span>
          <span className="text-slate-400">{t('load.' + config.load)} · {totalPower} W</span>
        </div>

        {/* Airflow & pressure */}
        <div className="mt-4 space-y-2.5 border-t border-white/5 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{t('airflow.title')}</h3>
            <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${pressureTone}`}>
              {t('pressure.' + thermal.pressure)}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between text-[11.5px]">
              <span className="text-slate-400">{t('airflow.intake')}</span>
              <span className="font-mono font-semibold text-cyan-300">{formatNumber(thermal.total_intake_cfm, 1)} CFM</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
              <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-300 transition-[width] duration-300" style={{ width: `${intakePct}%` }} />
            </div>
            <div className="flex items-baseline justify-between text-[11.5px]">
              <span className="text-slate-400">{t('airflow.exhaust')}</span>
              <span className="font-mono font-semibold text-orange-300">{formatNumber(thermal.total_exhaust_cfm, 1)} CFM</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
              <div className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-300 transition-[width] duration-300" style={{ width: `${exhaustPct}%` }} />
            </div>
          </div>

          <div className="rounded-lg border border-white/5 bg-black/20 px-2.5 py-2">
            <div className="flex items-baseline justify-between text-[11.5px]">
              <span className="text-slate-400">{t('airflow.delta')}</span>
              <span className={`font-mono font-semibold ${thermal.pressure === 'negative' ? 'text-amber-300' : thermal.pressure === 'positive' ? 'text-emerald-300' : 'text-slate-200'}`}>
                {signedDelta} CFM
                {thermal.pressure !== 'none' && thermal.pressure !== 'balanced' && (
                  <span className="ml-1.5 opacity-80">({formatNumber(thermal.pressure_pct, 0)}%)</span>
                )}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{t('pressure.' + thermal.pressure + '.desc')}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-white/5 bg-white/[0.025] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('airflow.derate')}</div>
              <div className={`mt-0.5 font-mono text-base font-bold ${deratePct < 100 ? 'text-amber-300' : 'text-emerald-300'}`}>
                {deratePct}%
              </div>
            </div>
            <div className="rounded-lg border border-white/5 bg-white/[0.025] px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{t('airflow.exchange')}</div>
              <div className={`mt-0.5 font-mono text-base font-bold ${thermal.effective_exchange_cfm < 35 ? 'text-red-300' : thermal.effective_exchange_cfm < 65 ? 'text-amber-300' : 'text-slate-100'}`}>
                {formatNumber(thermal.effective_exchange_cfm, 1)}
                <span className="ml-1 text-[10px] font-medium text-slate-500">CFM</span>
              </div>
            </div>
          </div>

          {breakdown.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {breakdown.map((b) => (
                <span
                  key={b.key}
                  className="rounded-md border border-amber-400/25 bg-amber-400/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90"
                >
                  {t(b.key, { pct: Math.round(b.value * 100) })}
                </span>
              ))}
            </div>
          )}

          {/* Heat retention / recirculation (closed-loop gain on intake temperatures) */}
          <div className="rounded-lg border border-white/5 bg-black/20 px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11.5px] text-slate-400">{t('retention.title')}</span>
              <span className={`font-mono text-[12px] font-semibold ${retColor}`}>
                {retPct}%
                {rho > 0.005 && (
                  <span className="ml-1.5 text-[10.5px] font-medium opacity-85">
                    {t('retention.extra', { delta: formatNumber(thermal.retention_extra_c, 1) })}
                  </span>
                )}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
              <div
                className={`h-full rounded-full ${retBar} transition-[width] duration-300`}
                style={{ width: `${Math.min(100, (rho / 0.35) * 100)}%` }}
              />
            </div>
            {(rr.top_intake > 0.004 || rr.stagnation > 0.004) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {rr.top_intake > 0.004 && (
                  <span className="rounded border border-amber-400/25 bg-amber-400/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90">
                    {t('retention.topIntake', { pct: Math.round(rr.top_intake * 100) })}
                  </span>
                )}
                {rr.stagnation > 0.004 && (
                  <span className="rounded border border-amber-400/25 bg-amber-400/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90">
                    {t('retention.stagnation', { pct: Math.round(rr.stagnation * 100) })}
                  </span>
                )}
              </div>
            )}
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{t('retention.desc.' + retDesc)}</p>
          </div>

          {/* External exhaust recirculation: hot exhaust pulled straight back in by nearby intake fans */}
          <div
            className="rounded-lg border border-white/5 bg-black/20 px-2.5 py-2"
            data-exhaust-recirc={recircRise.toFixed(2)}
            data-exhaust-recirc-level={recircLevel}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="text-[11.5px] text-slate-400">{t('exhaustRecirc.title')}</span>
              <span className={`font-mono text-[12px] font-semibold ${recircTone}`}>
                {recircRise >= 0.05 ? t('exhaustRecirc.extra', { delta: formatNumber(recircRise, 1) }) : t('exhaustRecirc.none')}
                {recircRise >= 0.4 && (
                  <span className="ml-1.5 text-[10.5px] font-medium opacity-85">
                    {t('exhaustRecirc.share', { pct: Math.round(recircShare * 100) })}
                  </span>
                )}
              </span>
            </div>
            {recircPairs.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {recircPairs.map((p) => (
                  <span
                    key={`${p.exhaust_slot_id}-${p.intake_slot_id}`}
                    className="rounded border border-orange-400/25 bg-orange-400/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-orange-200/90"
                  >
                    {slotLabel(p.exhaust_slot_id)} → {slotLabel(p.intake_slot_id)}
                  </span>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{t('exhaustRecirc.desc.' + recircLevel)}</p>
          </div>

          {/* Zone air temperature rises (bottom → gpu → cpu → top) */}
          <div className="rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{t('airzone.title')}</div>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {(['top', 'cpu', 'gpu', 'bottom'] as const).map((z) => {
                const rise = zones[z];
                const tone =
                  hottestZone > 0.5 && rise >= hottestZone - 0.01
                    ? 'text-orange-200'
                    : rise >= 0.6
                      ? 'text-amber-200'
                      : 'text-cyan-200';
                return (
                  <div key={z} className="rounded-md border border-white/5 bg-black/20 px-1 py-1 text-center">
                    <div className="truncate text-[9.5px] text-slate-500">{t('airzone.' + z)}</div>
                    <div className={`font-mono text-[12px] font-bold ${tone}`}>+{formatNumber(rise, 1)}°C</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dust ingress estimate */}
          <div className="rounded-lg border border-white/5 bg-black/20 px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11.5px] text-slate-400">{t('dust.title')}</span>
              <span className={`font-mono text-[12px] font-semibold ${DUST_TEXT[thermal.dust_level]}`}>
                {t('dust.level.' + thermal.dust_level)} · {thermal.dust_index}/100
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
              <div
                className={`h-full rounded-full ${DUST_BAR[thermal.dust_level]} transition-[width] duration-300`}
                style={{ width: `${thermal.dust_index}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {thermal.pressure === 'none' ? t('dust.desc.none') : t('dust.desc.' + thermal.dust_level)}
            </p>
          </div>

          {thermal.aio_bound && cooler.type === 'aio' && (
            <div className="flex items-center justify-between text-[10.5px] text-slate-500">
              <span className="font-mono">
                {cooler.radiator_spec.size_mm} mm AIO · {t('zone.' + (thermal.aio_zone ?? 'top'))} · {t('aio.' + config.aioFanMode)}
              </span>
              <span className="font-mono text-violet-300/90">{formatNumber(thermal.radiator_cfm, 1)} CFM</span>
            </div>
          )}
        </div>
      </section>

      {/* --- Compatibility --- */}
      <section className="panel p-4">
        <h2 className="text-sm font-bold tracking-tight text-slate-100">{t('compat.title')}</h2>
        <div className="mt-2.5 space-y-2">
          {compatIssues.length === 0 ? (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2.5 text-[12.5px] leading-relaxed text-emerald-100">
              <span className="mt-0.5 text-emerald-300"><CheckIcon /></span>
              <span>{t('compat.ok')}</span>
            </div>
          ) : (
            compatIssues.map((issue, idx) => {
              const danger = issue.severity === 'danger';
              return (
                <div
                  key={`${issue.code}-${idx}`}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] leading-relaxed ${
                    danger
                      ? 'border-red-400/35 bg-red-400/[0.07] text-red-100'
                      : 'border-amber-400/30 bg-amber-400/[0.06] text-amber-50'
                  }`}
                  role="alert"
                >
                  <span className={`mt-0.5 ${danger ? 'text-red-300' : 'text-amber-300'}`}>
                    <WarnIcon />
                  </span>
                  <span>{t(issue.code, issue.params)}</span>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* --- Diagnostics --- */}
      <section className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold tracking-tight text-slate-100">{t('diag.title')}</h2>
          <div className="flex items-center gap-2.5 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${SEV_DOT.ok}`} />{t('diag.legend.ok')}</span>
            <span className="inline-flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${SEV_DOT.warn}`} />{t('diag.legend.warn')}</span>
            <span className="inline-flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${SEV_DOT.danger}`} />{t('diag.legend.danger')}</span>
          </div>
        </div>

        <ul className="mt-3 space-y-2">
          {thermal.diagnostics.map((d, idx) => (
            <li
              key={`${d.code}-${idx}`}
              className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] leading-relaxed ${
                d.severity === 'danger'
                  ? 'bg-red-400/[0.06] text-red-50'
                  : d.severity === 'warn'
                    ? 'bg-amber-400/[0.05] text-slate-200'
                    : 'text-slate-300'
              }`}
            >
              <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${SEV_DOT[d.severity]}`} />
              <span>{t(d.code, d.params)}</span>
            </li>
          ))}
        </ul>
        {hasDanger && (
          <p className="mt-2 px-2 font-mono text-[10px] uppercase tracking-wide text-red-300/70">
            {thermal.diagnostics.filter((d) => d.severity === 'danger').length} × {t('diag.legend.danger')}
          </p>
        )}
      </section>

      {/* --- Fan setup advisor --- */}
      <section className="panel p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-slate-100">
              <span className="text-cyan-300"><BoltIcon /></span>
              {t('advice.title')}
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{t('advice.subtitle')}</p>
          </div>
          <span className="shrink-0 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-wide text-cyan-200">
            {advice.length > 0 ? `TOP ${advice.length}` : 'OPTIMAL'}
          </span>
        </div>

        {advice.length === 0 ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2.5 text-[12.5px] leading-relaxed text-emerald-100">
            <span className="mt-0.5 text-emerald-300"><CheckIcon /></span>
            <span>{t('advice.none')}</span>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {advice.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-white/8 bg-white/[0.025] p-3 transition hover:border-cyan-300/25 hover:bg-white/[0.04]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    {s.headlineKey && (
                      <div className="flex items-start gap-1.5 text-[12px] font-semibold leading-snug text-cyan-100">
                        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />
                        <span className="min-w-0 break-words">{t(s.headlineKey, s.headlineParams)}</span>
                      </div>
                    )}
                    {!s.hideChanges &&
                      s.changes.slice(0, 3).map((ch, i) => (
                        <div key={i} className="flex items-start gap-1.5 text-[12px] leading-snug text-slate-200">
                          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                          <span className="min-w-0 break-words">{describeAdviceChange(ch, locale, pcCase)}</span>
                        </div>
                      ))}
                    {!s.hideChanges && s.changes.length > 3 && (
                      <div className="pl-3 text-[10.5px] text-slate-500">{t('advice.changesMore', { n: s.changes.length - 3 })}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplySuggestion(s.nextConfig, s.id)}
                    className="shrink-0 rounded-lg border border-cyan-400/50 bg-cyan-400/15 px-2.5 py-1.5 text-[11px] font-bold text-cyan-100 transition hover:bg-cyan-400/25 active:translate-y-px"
                  >
                    {t('advice.apply')}
                  </button>
                </div>

                <div className="mt-2.5 grid grid-cols-4 gap-x-2 gap-y-1.5 border-t border-white/5 pt-2">
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">CPU</div>
                    <div className={`mt-0.5 font-mono text-[12.5px] font-bold ${tempTextClass(s.predicted.cpu_temp_c, cpu.thermal_spec.tj_max_c)}`}>
                      {Math.round(s.predicted.cpu_temp_c)}°C
                    </div>
                    <div className="mt-0.5"><DeltaTag value={s.delta_cpu} unit="°C" /></div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">GPU</div>
                    <div className={`mt-0.5 font-mono text-[12.5px] font-bold ${tempTextClass(s.predicted.gpu_temp_c, gpu.thermal_spec.tj_max_c)}`}>
                      {Math.round(s.predicted.gpu_temp_c)}°C
                    </div>
                    <div className="mt-0.5"><DeltaTag value={s.delta_gpu} unit="°C" /></div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">RAM</div>
                    <div className={`mt-0.5 font-mono text-[12.5px] font-bold ${s.predicted.ram_temp_c >= 72 ? 'text-red-300' : s.predicted.ram_temp_c >= 60 ? 'text-amber-200' : 'text-slate-100'}`}>
                      {Math.round(s.predicted.ram_temp_c)}°C
                    </div>
                    <div className="mt-0.5"><DeltaTag value={s.delta_ram} unit="°C" /></div>
                  </div>
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">{t('advice.dust')}</div>
                    <div className={`mt-0.5 font-mono text-[12.5px] font-bold ${DUST_TEXT[s.predicted.dust_level]}`}>
                      {t('dust.level.' + s.predicted.dust_level)} {s.predicted.dust_index}
                    </div>
                    <div className="mt-0.5"><DeltaTag value={s.delta_dust} digits={0} /></div>
                  </div>
                </div>
              </div>
            ))}
            <p className="px-1 text-[10.5px] leading-relaxed text-slate-500">{t('advice.note')}</p>
          </div>
        )}
      </section>

      {/* --- Shop the selected parts: Amazon Associates links (verified ASIN or tagged search) --- */}
      {selectedOffers.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4" data-selected-parts-card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-bold tracking-tight text-slate-300">{t('buy.title')}</h2>
            <span className="rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-amber-200/90">
              {t('buy.badge')}
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {selectedOffers.map((offer) => (
              <a
                key={offer.category}
                href={offer.url}
                target="_blank"
                rel="sponsored nofollow noopener noreferrer"
                data-buy-link={offer.category}
                data-buy-kind={offer.kind}
                data-buy-id={offer.hardwareId}
                title={offer.kind === 'product' ? t('buy.productTitle') : t('buy.searchTitle')}
                onClick={() => track('buy_click', { category: offer.category, id: offer.hardwareId, kind: offer.kind, merchant: offer.merchant })}
                className="group flex items-center gap-2.5 rounded-xl border border-white/5 bg-black/15 px-2.5 py-2 transition hover:border-cyan-300/30 hover:bg-cyan-400/[0.06]"
              >
                <span className="grid w-[56px] shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.03] px-1.5 py-1 text-center text-[9.5px] font-semibold uppercase leading-none tracking-wide text-slate-400">
                  {t(`buy.cat.${offer.category}`)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-slate-200 group-hover:text-cyan-50">{offer.name}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-500">{t('affiliate.via', { merchant: offer.merchant })}</span>
                </span>
                <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-wide text-cyan-200/80 group-hover:text-cyan-100">
                  {t('buy.cta')} ↗
                </span>
              </a>
            ))}
          </div>
          <p className="mt-2.5 text-[10.5px] leading-relaxed text-slate-500">{t('buy.disclosure')}</p>
        </section>
      )}

      {/* --- Sponsored affiliate offers (only rendered for offers configured with https URLs) --- */}
      {affiliateOffers.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-4" data-affiliate-card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-bold tracking-tight text-slate-300">{t('affiliate.title')}</h2>
            <span className="rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-amber-200/90">
              {t('affiliate.badge')}
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {affiliateOffers.map((offer) => (
              <a
                key={offer.id}
                href={offer.url}
                target="_blank"
                rel="sponsored nofollow noopener noreferrer"
                data-affiliate-link={offer.id}
                onClick={() => track('affiliate_click', { offer: offer.id, merchant: offer.merchant, case: config.caseId, load: config.load })}
                className="group flex items-center gap-2.5 rounded-xl border border-white/5 bg-black/15 px-2.5 py-2 transition hover:border-cyan-300/30 hover:bg-cyan-400/[0.06]"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-cyan-200/80">
                  <BoltIcon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-slate-200 group-hover:text-cyan-50">
                    {t(`affiliate.item${offer.item}.name`)}
                  </span>
                  <span className="block truncate text-[10.5px] text-slate-500">
                    {t(`affiliate.item${offer.item}.desc`)} · {t('affiliate.via', { merchant: offer.merchant })}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[9px] uppercase tracking-wide text-slate-500 group-hover:text-cyan-200">
                  {t('affiliate.cta')} ↗
                </span>
              </a>
            ))}
          </div>
          <p className="mt-2.5 text-[10.5px] leading-relaxed text-slate-500">{t('affiliate.note')}</p>
        </section>
      )}

      {/* --- Result-panel display ad (only rendered when AdSense is configured + consent granted) --- */}
      <AdSlot slot="result" locale={locale} adsGranted={adsGranted} />
    </aside>
  );
}

export default ResultPanel;
