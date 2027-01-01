import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, JSX, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, RefObject } from 'react';
import type { HardwareData } from '../data';
import type { Cooler, Cpu, FanModel, Gpu, Locale, PcCase, Psu } from '../types/hardware';
import type { Geometry } from '../engine/geometry';
import { computeCanvasLayout } from './canvas/renderer';
import { formatNumber, shortName, translate } from '../i18n/translations';

export type HwSelectorKey = 'case' | 'cpu' | 'cooler' | 'gpu' | 'fan' | 'psu';

export interface HardwareSelectorOverlayProps {
  /** Wrapper around the canvas used for measuring the overlay coordinate space. */
  wrapRef: RefObject<HTMLDivElement | null>;
  data: HardwareData;
  geo: Geometry;
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  fanModel: FanModel | null;
  psu: Psu;
  locale: Locale;
  onCaseChange: (id: string) => void;
  onCpuChange: (id: string) => void;
  onCoolerChange: (id: string) => void;
  onGpuChange: (id: string) => void;
  onFanModelChange: (id: string | null) => void;
  onPsuChange: (id: string) => void;
}

interface MenuState {
  key: HwSelectorKey;
  left: number;
  width: number;
  maxHeight: number;
  below: boolean;
  top?: number;
  bottom?: number;
}

interface OptionItem {
  value: string;
  name: string;
  sub: string;
  group?: string;
}

function ChevronIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-2.5 w-2.5 shrink-0 opacity-70" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  );
}

function CheckIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="mt-0.5 h-3 w-3 shrink-0 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4.5 10.5 3.8 3.5 7.2-8" />
    </svg>
  );
}

/**
 * Interactive hardware selector drawn on top of the case canvas: compact dropdown pills floating
 * over the case / CPU cooler / GPU (plus the case & fan tags in the top corners). Choosing an
 * option changes the build exactly like the old sidebar selects; the hidden native <select>
 * controls stay in the DOM for accessibility tooling and programmatic use.
 *
 * Geometry uses the same computeCanvasLayout() as the canvas renderer so the pills stay attached
 * to their hardware at every viewport size. Pills are positioned to avoid the clickable canvas
 * hotspots (fan slots, radiator drag areas, air-cooler tower centre).
 */
export default function HardwareSelectorOverlay(props: HardwareSelectorOverlayProps): JSX.Element | null {
  const {
    wrapRef,
    data,
    geo,
    pcCase,
    cpu,
    gpu,
    cooler,
    fanModel,
    psu,
    locale,
    onCaseChange,
    onCpuChange,
    onCoolerChange,
    onGpuChange,
    onFanModelChange,
    onPsuChange,
  } = props;
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);

  const rootRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<HwSelectorKey, HTMLButtonElement | null>>>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [openKey, setOpenKey] = useState<HwSelectorKey | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  // Track the canvas wrapper size (the renderer updates the canvas height after every layout).
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = (): void => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      setDims((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(() => {
      update();
      setOpenKey(null);
      setMenu(null);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [wrapRef]);

  // Close the open menu when the pointer goes down anywhere outside the overlay.
  useEffect(() => {
    if (!openKey) return;
    const onDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpenKey(null);
        setMenu(null);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [openKey]);

  // Focus the currently selected option whenever a menu opens.
  useEffect(() => {
    if (!openKey) return;
    const el =
      menuRef.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') ??
      menuRef.current?.querySelector<HTMLButtonElement>('[role="option"]');
    el?.focus({ preventScroll: true });
  }, [openKey]);

  const closeMenu = useCallback((key: HwSelectorKey | null, restoreFocus = true): void => {
    setOpenKey(null);
    setMenu(null);
    if (restoreFocus && key) btnRefs.current[key]?.focus({ preventScroll: true });
  }, []);

  const openMenu = useCallback(
    (key: HwSelectorKey, e: ReactMouseEvent<HTMLButtonElement>): void => {
      if (openKey === key) {
        closeMenu(key);
        return;
      }
      const wrap = wrapRef.current;
      if (!wrap) return;
      const wr = wrap.getBoundingClientRect();
      const br = e.currentTarget.getBoundingClientRect();
      const menuW = Math.max(200, Math.min(330, wr.width - 12));
      let left = br.left - wr.left;
      if (key === 'fan' || key === 'cooler' || key === 'psu') left = br.right - wr.left - menuW;
      if (key === 'cpu') left = br.left - wr.left + br.width / 2 - menuW / 2;
      left = Math.max(6, Math.min(wr.width - menuW - 6, left));
      const btnTop = br.top - wr.top;
      const btnBottom = br.bottom - wr.top;
      const spaceBelow = wr.height - btnBottom - 8;
      const spaceAbove = btnTop - 8;
      const below = spaceBelow >= 230 || spaceBelow >= spaceAbove;
      const maxHeight = Math.max(130, Math.min(320, below ? spaceBelow : spaceAbove));
      setMenu({
        key,
        left,
        width: menuW,
        maxHeight,
        below,
        ...(below ? { top: btnBottom + 7 } : { bottom: wr.height - btnTop + 7 }),
      });
      setOpenKey(key);
    },
    [closeMenu, openKey, wrapRef],
  );

  const onRootKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape' && openKey) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(openKey);
    }
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      closeMenu(openKey, false);
    }
  };

  // ---- Geometry → CSS pixel anchors (same layout as the canvas renderer) --------------------
  const layout = useMemo(() => computeCanvasLayout(dims.w || 760, geo.aspect), [dims.w, geo.aspect]);
  const px = (simX: number, simY: number): { x: number; y: number } => ({
    x: layout.caseX + simX * layout.scale,
    y: layout.caseY + simY * layout.scale,
  });

  const narrow = dims.w < 520;
  const topBandTop = narrow ? 56 : 8;
  const cornerMaxW = narrow ? Math.min(158, Math.max(96, dims.w * 0.44)) : Math.min(164, Math.max(110, dims.w * 0.3));

  const coolerRect = geo.cooler.kind === 'air' ? geo.cooler.rect : geo.cooler.pump.rect;
  // Reserve the rear fan rim for the per-slot controls on small screens.
  const leftLimit = Math.max(6,...geo.fans.filter(v=>v.zone==='rear').map(v=>px(v.cx+v.rx,0).x+29));
  const rightLimit = Math.min(dims.w-6,...geo.fans.filter(v=>v.zone==='side'||v.zone==='front').map(v=>px(v.cx-v.rx,0).x-4));
  const coolerRight = Math.max(px(coolerRect.x + coolerRect.w,0).x-6,Math.min(rightLimit,leftLimit+122));
  const coolerTop = px(0, coolerRect.y).y + 6;
  const coolerMaxW = Math.min(160, Math.max(84, layout.caseW * (narrow ? 0.5 : 0.3)), Math.max(60, coolerRight - leftLimit));

  const socketX = px(geo.socket.x, 0).x;
  const cpuTop = px(0, coolerRect.y + coolerRect.h).y + 8;
  const cpuMaxW = Math.min(
    176,
    Math.max(88, layout.caseW * (narrow ? 0.52 : 0.34)),
    2 * Math.max(44, Math.min(socketX - 6, dims.w - 6 - socketX)),
  );

  const gpuLeft = px(geo.gpu.rect.x, 0).x + 12;
  const gpuMidY = px(0, geo.gpu.rect.y + geo.gpu.rect.h / 2).y;
  const gpuMaxW = Math.min(176, Math.max(88, layout.caseW * (narrow ? 0.52 : 0.34)), Math.max(44, dims.w - 6 - gpuLeft));

  // PSU pill: bottom-right corner of the case (kept narrow enough to clear the bottom fan centres).
  const psuRight = Math.max(6, dims.w - (layout.caseX + layout.caseW) + 6);
  const psuBottom = Math.max(2, (layout.caseX - 22) / 2);
  const psuMaxW = Math.max(80, Math.min(150, layout.caseW * .39));

  // ---- Labels, options & hints --------------------------------------------------------------
  const catLabel: Record<HwSelectorKey, string> = {
    case: t('hw.cat.case'),
    cpu: t('hw.cat.cpu'),
    cooler: t('hw.cat.cooler'),
    gpu: t('hw.cat.gpu'),
    fan: t('hw.cat.fan'),
    psu: t('hw.cat.psu'),
  };
  const values: Record<HwSelectorKey, string> = {
    case: shortName(pcCase.name, pcCase.brand),
    cpu: shortName(cpu.name, cpu.brand),
    cooler: shortName(cooler.name, cooler.brand),
    gpu: shortName(gpu.name, gpu.brand),
    fan: fanModel ? shortName(fanModel.name, fanModel.brand) : t('hw.fanDefault'),
    psu: shortName(psu.name, psu.brand),
  };
  const fullTitles: Record<HwSelectorKey, string> = {
    case: pcCase.name,
    cpu: cpu.name,
    cooler: cooler.name,
    gpu: gpu.name,
    fan: fanModel ? fanModel.name : `${t('hw.fanDefault')} — ${t('hw.fanDefaultNote')}`,
    psu: `${psu.name} — ${psu.wattage_w} W ${psu.efficiency_rating}`,
  };
  const hints: Record<HwSelectorKey, string> = {
    case: t('hint.case', {
      depth: formatNumber(pcCase.dimensions_mm.depth, 0),
      height: formatNumber(pcCase.dimensions_mm.height, 0),
      maxGpu: pcCase.clearances_mm.max_gpu_length,
      maxCooler: pcCase.clearances_mm.max_cooler_height,
      volume: formatNumber(pcCase.volume_liters, 1),
    }),
    cpu: t('hint.cpu', {
      socket: cpu.socket,
      idle: cpu.power_w.idle,
      gaming: cpu.power_w.gaming,
      stress: cpu.power_w.stress,
      tjmax: cpu.thermal_spec.tj_max_c,
    }),
    cooler:
      cooler.type === 'air'
        ? t('hint.cooler.air', {
            tdp: cooler.cooling_spec.max_tdp_w,
            height: cooler.dimensions_mm.height_z,
            res: formatNumber(cooler.cooling_spec.thermal_resistance_c_per_w, 3),
          })
        : t('hint.cooler.aio', {
            size: cooler.radiator_spec.size_mm,
            thickness: cooler.radiator_spec.total_thickness_mm,
            tdp: cooler.cooling_spec.max_tdp_w,
            res: formatNumber(cooler.cooling_spec.thermal_resistance_c_per_w, 3),
          }),
    gpu: t('hint.gpu', {
      length: gpu.dimensions_mm.length,
      slots: formatNumber(gpu.dimensions_mm.slots, 1),
      idle: gpu.power_w.idle,
      gaming: gpu.power_w.gaming,
      stress: gpu.power_w.stress,
      tjmax: gpu.thermal_spec.tj_max_c,
    }),
    fan: t('hw.fanHint'),
    psu: t('hw.psuHint'),
  };

  const fanSpec = (f: FanModel): string =>
    t('hw.fanSpec', {
      size: f.size_mm,
      cfm: f.airflow_cfm,
      pressure: f.static_pressure_mmh2o,
      rpm: f.max_rpm,
      db: f.noise_dba,
    });

  const optionsFor = (key: HwSelectorKey): OptionItem[] => {
    if (key === 'case') {
      return data.cases.map((c) => ({
        value: c.id,
        name: c.name,
        sub: `${formatNumber(c.dimensions_mm.depth, 0)}×${formatNumber(c.dimensions_mm.height, 0)} mm · GPU ≤ ${c.clearances_mm.max_gpu_length} mm · ${formatNumber(c.volume_liters, 1)} L`,
      }));
    }
    if (key === 'cpu') {
      return data.cpus.map((c) => ({
        value: c.id,
        name: c.name,
        sub: `${c.socket} · ${c.power_w.gaming}/${c.power_w.stress} W · Tj ${c.thermal_spec.tj_max_c}°C`,
      }));
    }
    if (key === 'cooler') {
      return data.coolers.map((c) => ({
        value: c.id,
        name: c.name,
        sub:
          c.type === 'air'
            ? `${c.dimensions_mm.height_z} mm · TDP ${c.cooling_spec.max_tdp_w} W`
            : `${c.radiator_spec.size_mm} mm · ${c.radiator_spec.total_thickness_mm} mm · TDP ${c.cooling_spec.max_tdp_w} W`,
        group: c.type === 'air' ? t('cooler.group.air') : t('cooler.group.aio'),
      }));
    }
    if (key === 'gpu') {
      return data.gpus.map((g) => ({
        value: g.id,
        name: g.name,
        sub: `${g.dimensions_mm.length} mm · ${formatNumber(g.dimensions_mm.slots, 1)} slots · ${g.power_w.gaming}/${g.power_w.stress} W`,
      }));
    }
    if (key === 'psu') {
      return data.psus.map((p) => ({
        value: p.id,
        name: p.name,
        sub: `${p.wattage_w} W · ${p.efficiency_rating} · ${p.efficiency_pct}% · ${p.length_mm} mm`,
      }));
    }
    return [
      { value: 'default', name: t('hw.fanDefault'), sub: t('hw.fanDefaultNote'), group: '' },
      ...data.fans.map((f) => ({ value: f.id, name: f.name, sub: fanSpec(f), group: '' })),
    ];
  };

  const currentValue: Record<HwSelectorKey, string> = {
    case: pcCase.id,
    cpu: cpu.id,
    cooler: cooler.id,
    gpu: gpu.id,
    fan: fanModel ? fanModel.id : 'default',
    psu: psu.id,
  };

  const selectOption = (key: HwSelectorKey, value: string): void => {
    if (key === 'case') onCaseChange(value);
    else if (key === 'cpu') onCpuChange(value);
    else if (key === 'cooler') onCoolerChange(value);
    else if (key === 'gpu') onGpuChange(value);
    else if (key === 'psu') onPsuChange(value);
    else onFanModelChange(value === 'default' ? null : value);
    closeMenu(key);
  };

  if (dims.w === 0) return null;

  const triggerStyle: Record<HwSelectorKey, CSSProperties> = {
    case: { left: 8, top: topBandTop, maxWidth: cornerMaxW },
    fan: { right: 8, top: topBandTop, maxWidth: cornerMaxW },
    cooler: { left: coolerRight, top: coolerTop, transform: 'translateX(-100%)', maxWidth: coolerMaxW },
    cpu: { left: socketX, top: cpuTop, transform: 'translateX(-50%)', maxWidth: cpuMaxW },
    gpu: { left: gpuLeft, top: gpuMidY, transform: 'translateY(-50%)', maxWidth: gpuMaxW },
    psu: { right: psuRight, bottom: psuBottom, maxWidth: psuMaxW },
  };
  const order: HwSelectorKey[] = ['case', 'cpu', 'cooler', 'gpu', 'fan', 'psu'];

  const renderOptions = (key: HwSelectorKey): JSX.Element[] => {
    const items = optionsFor(key);
    const out: JSX.Element[] = [];
    let lastGroup: string | undefined;
    for (const it of items) {
      if (it.group !== undefined && it.group !== lastGroup) {
        lastGroup = it.group;
        if (it.group) {
          const count = items.filter((x) => x.group === it.group).length;
          out.push(
            <div key={`g-${it.group}`} className="px-2 pb-0.5 pt-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-500 first:pt-0.5">
              {it.group} ({count})
            </div>,
          );
        }
      }
      const selected = currentValue[key] === it.value;
      out.push(
        <button
          key={it.value}
          type="button"
          role="option"
          aria-selected={selected}
          data-hw-option={it.value}
          onClick={() => selectOption(key, it.value)}
          className={`flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition ${
            selected ? 'bg-cyan-400/15 text-cyan-50' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11.5px] font-semibold leading-snug">{it.name}</span>
            <span className="block truncate font-mono text-[9.5px] leading-snug text-slate-500">{it.sub}</span>
          </span>
          {selected && <CheckIcon />}
        </button>,
      );
    }
    return out;
  };

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20" data-hw-overlay onKeyDown={onRootKeyDown}>
      {order.map((key) => {
        const open = openKey === key;
        const fieldLabel = catLabel[key];
        return (
          <button
            key={key}
            ref={(el) => {
              btnRefs.current[key] = el;
            }}
            type="button"
            data-hw-btn={key}
            data-hw-current={currentValue[key]}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={`hw-menu-${key}`}
            aria-label={`${t('hw.change', { field: fieldLabel })}: ${fullTitles[key]}`}
            title={`${fieldLabel}: ${fullTitles[key]}`}
            onClick={(e) => openMenu(key, e)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !open) {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
            style={triggerStyle[key]}
            className={`pointer-events-auto absolute inline-flex max-w-full items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold leading-none shadow-lg shadow-black/45 backdrop-blur transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-300/80 ${
              open
                ? 'border-cyan-300/70 bg-[#0a1a2e]/95 text-cyan-50'
                : 'border-cyan-300/25 bg-[#07101f]/85 text-slate-200 hover:border-cyan-300/60 hover:bg-[#0a1a2e]/95 hover:text-cyan-50'
            }`}
          >
            {!narrow && (
              <span className="shrink-0 rounded bg-cyan-400/10 px-1 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wide text-cyan-300/90">
                {fieldLabel}
              </span>
            )}
            <span className="truncate">{values[key]}</span>
            <ChevronIcon />
          </button>
        );
      })}

      {openKey && menu && menu.key === openKey && (
        <div
          className="pointer-events-auto absolute z-30 flex flex-col overflow-hidden rounded-xl border border-cyan-300/25 bg-[#07101f]/95 shadow-2xl shadow-black/70 backdrop-blur-xl"
          data-hw-menu={openKey}
          style={{
            left: menu.left,
            width: menu.width,
            maxHeight: menu.maxHeight,
            ...(menu.below ? { top: menu.top } : { bottom: menu.bottom }),
          }}
        >
          <div
            ref={menuRef}
            id={`hw-menu-${openKey}`}
            role="listbox"
            aria-label={catLabel[openKey]}
            onKeyDown={onMenuKeyDown}
            className="nice-scroll min-h-0 flex-1 overflow-y-auto p-1.5"
          >
            {renderOptions(openKey)}
          </div>
          <p className="shrink-0 border-t border-white/5 bg-black/20 px-2.5 py-1.5 text-[10px] leading-snug text-slate-500">
            {hints[openKey]}
          </p>
        </div>
      )}
    </div>
  );
}
