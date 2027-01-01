import {Sheet,Icon,type Panel} from './Sheet';
import { AutoDensity, FrameClock, modes, type Quality } from '../engine/animation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSX, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type {
  AioFanMode,
  Cooler,
  Cpu,
  FanModel,
  FanState,
  Gpu,
  Locale,
  MountOption,
  PcCase,
  Psu,
  RadiatorZone,
  SimConfig,
  ThermalResult,
} from '../types/hardware';
import type { HardwareData } from '../data';
import SlotMenus from './SlotMenus';
import {optimizerLabels} from '../engine/optimizerLabels';
import HardwareSelectorOverlay from './HardwareSelectorOverlay';
import { buildGeometry, buildRadiatorTargets, hitTest, nearestRadiatorTarget } from '../engine/geometry';
import type { HitTarget } from '../engine/geometry';
import { AirflowSimulation } from '../engine/airflowSim';
import { CfdClient, type CfdStatus } from '../engine/cfd/cfdClient';
import { track } from '../utils/analytics';
import { computeCanvasLayout, drawScene } from './canvas/renderer';
import type { RenderScene } from './canvas/renderer';
import { fanLabel, formatNumber, translate } from '../i18n/translations';

export interface CaseCanvasProps {
  panel:Panel;setPanel:(v:Panel)=>void;desktop:boolean;focus:boolean;setFocus:(v:boolean)=>void;
  pause:()=>void;share:()=>void;
  score?:number;
  delta?:{cpu:number;gpu:number};
  onSlotFan:(fc:ThermalResult['fans'][number],value:string)=>void;
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  data: HardwareData;
  pcCase: PcCase;
  cpu: Cpu;
  gpu: Gpu;
  cooler: Cooler;
  fanModel: FanModel | null;
  psu: Psu;
  config: SimConfig;
  thermal: ThermalResult;
  flowThermal: ThermalResult;
  locale: Locale;
  /** True while the simulation (CFD solver, particles, canvas loop) is paused to save CPU / GPU. */
  paused: boolean;
  selectedFanId: string | null;
  /** Mount options for the selected AIO (only `available` zones can be drag targets). */
  mountOptions: MountOption[];
  onSelectFan: (id: string | null) => void;
  onCycleFan: (id: string) => void;
  onSetFanState: (id: string, state: FanState) => void;
  onSetFanRpm: (id: string, rpm: number) => void;
  /** Master fan bar: sets every case fan's speed and the radiator fan speed together. */
  onSetAllFansRpm: (rpm: number) => void;
  onSetAioRpm: (rpm: number) => void;
  onSetAioFanMode: (mode: AioFanMode) => void;
  onAioZoneChange: (zone: RadiatorZone) => void;
  onToggleAirDirection: () => void;
  onResetFans: () => void;
  /** In-canvas hardware selector dropdowns (case / CPU / cooler / GPU / fan). */
  onCaseChange: (id: string) => void;
  onCpuChange: (id: string) => void;
  onCoolerChange: (id: string) => void;
  onGpuChange: (id: string) => void;
  onFanModelChange: (id: string | null) => void;
  onPsuChange: (id: string) => void;
}

const FAN_STATES: FanState[] = ['none', 'intake', 'exhaust'];
/** Pointer travel (CSS px) before a press on the radiator turns into a drag instead of a click. */
const DRAG_START_PX = 6;
/** How close (sim units of case height; 0.10 ≈ 45 mm) the pointer must be to a mount zone to drop there. */
const DRAG_DROP_TOLERANCE = 0.1;

function HeatIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M10 3v9" />
      <circle cx="10" cy="14" r="2.2" />
      <path d="M5 5l1.4 1.4M15 5l-1.4 1.4M3 10h1.8M15.2 10H17" />
    </svg>
  );
}

function VectorIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h8M8 3l3 3-3 3" />
      <path d="M17 14h-8M12 11l-3 3 3 3" />
      <path d="M3 13h4M13 7h4" />
    </svg>
  );
}

function ResetIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10a6 6 0 1 0 1.8-4.3" />
      <path d="M4 4v3.2h3.2" />
    </svg>
  );
}

function LockIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <rect x="4.5" y="9" width="11" height="8" rx="2" />
      <path d="M7 9V6.8a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

/** Draw one canvas frame; when `dt` is non-null the particle simulation advances by dt seconds. */
function renderCanvasFrame(canvas: HTMLCanvasElement, scene: RenderScene, sim: AirflowSimulation, now: number, dt: number | null): void {
  const cssW = canvas.clientWidth;
  if (cssW <= 0) return;
  const layout = computeCanvasLayout(cssW, scene.geo.aspect);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.round(layout.cssW * dpr);
  const bh = Math.round(layout.cssH * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const expectedH = `${Math.round(layout.cssH)}px`;
  if (canvas.style.height !== expectedH) canvas.style.height = expectedH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (dt !== null) sim.step(dt);
  drawScene(ctx, layout, scene, sim, now);
}

export default function CaseCanvas(props: CaseCanvasProps) {
  const {
    canvasRef: externalCanvasRef,
    data,
    pcCase,
    cpu,
    gpu,
    cooler,
    fanModel,
    psu,
    config,
    thermal,
    flowThermal,
    locale,
    paused,
    selectedFanId,
    mountOptions,
    onSelectFan,
    onCycleFan,
    onSetFanState,
    onSetFanRpm,
    onSetAllFansRpm,
    onSetAioRpm,
    onSetAioFanMode,
    onAioZoneChange,
    onToggleAirDirection,
    onResetFans,
    onCaseChange,
    onCpuChange,
    onCoolerChange,
    onGpuChange,
    onFanModelChange,
    onPsuChange,
  } = props;
  const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const {l}=optimizerLabels(locale);
  const {panel,setPanel,desktop,focus,setFocus}=props;
  const display=l('Display','顯示設定','表示設定','화면 설정');
  const prefKey=desktop?'airflow.desktop':'airflow.mobile';
  const [prefs,updatePrefs]=useState(()=>{
    const defaults={full:desktop,labels:desktop,pro:desktop,cfd:desktop,recirc:true};
    try{return {...defaults,...JSON.parse(localStorage.getItem(prefKey)||'{}')} as typeof defaults}
    catch{return defaults}
  });
  const change=(p:Partial<typeof prefs>)=>{
    const next={...prefs,...p};
    updatePrefs(next);
    try{localStorage.setItem(prefKey,JSON.stringify(next))}catch{/* private browsing */}
  };
  const [tip,setTip]=useState(()=>{try{return !localStorage.getItem('airflow.tip2')}catch{return true}});
  const dismiss=()=>{setTip(false);try{localStorage.setItem('airflow.tip2','1')}catch{/* private browsing */}};
  const summary='CPU '+thermal.cpu_temp_c.toFixed(1)+'°C   ·   GPU '+thermal.gpu_temp_c.toFixed(1)+'°C';
  const [quality,setQuality]=useState<Quality>(()=>{
    try{
      const value=localStorage.getItem('airflow.quality');
      if(value && Object.prototype.hasOwnProperty.call(modes,value))return value as Quality;
    }catch{ /* Private storage may be unavailable. */ }
    return 'auto';
  });
  const [showFps,setShowFps]=useState(()=>{
    try{return localStorage.getItem('airflow.fps')==='1'}catch{return false}
  });
  useEffect(()=>{
    try{
      localStorage.setItem('airflow.quality',quality);
      localStorage.setItem('airflow.fps',showFps?'1':'0');
    }catch{ /* Keep session settings in memory. */ }
  },[quality,showFps]);
  const meter=useRef<HTMLSpanElement>(null);
  const autoCount=useRef(modes.auto.count);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showVectors, setShowVectors] = useState(false);
  const [draggingRadiator, setDraggingRadiator] = useState(false);
  const [dragTargetZone, setDragTargetZone] = useState<RadiatorZone | null>(null);
  const [fanDetailsOpen, setFanDetailsOpen] = useState(false);
  const dragStateRef = useRef<{ pointerId: number; startX: number; startY: number; dragging: boolean } | null>(null);
  const dragTargetRef = useRef<RadiatorZone | null>(null);
  const suppressClickRef = useRef(false);
  const [cfdStatus, setCfdStatus] = useState<CfdStatus>({ backend: 'init', cols: 0, rows: 0, msPerStep: 0, steps: 0 });
  const cfdStatusMeta = useRef<{ key: string; time: number }>({ key: '', time: 0 });
  const cfdTrackedKey = useRef('');
  const pushCfdStatus = useCallback((status: CfdStatus, force = false): void => {
    const key = `${status.backend}:${status.cols}x${status.rows}`;
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const meta = cfdStatusMeta.current;
    if (force || key !== meta.key || now - meta.time > 1500) {
      cfdStatusMeta.current = { key, time: now };
      setCfdStatus(status);
    }
    // Anonymous product event: which CFD backend actually resolved for this scene.
    if (status.backend !== 'init' && cfdTrackedKey.current !== key) {
      cfdTrackedKey.current = key;
      track('cfd_backend', { backend: status.backend, cols: status.cols, rows: status.rows });
    }
  }, []);

  const localCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef: RefObject<HTMLCanvasElement | null> = externalCanvasRef ?? localCanvasRef;
  const simRef = useRef<AirflowSimulation | null>(null);
  if (!simRef.current) simRef.current = new AirflowSimulation();
  const cfdRef = useRef<CfdClient | null>(null);
  const hoveredRef = useRef<HitTarget>(null);
  const sceneRef = useRef<RenderScene | null>(null);

  const geo = useMemo(
    () => buildGeometry(pcCase, cooler, gpu, config.aioZone, config.topGlass, psu.length_mm),
    [pcCase, cooler, gpu, config.aioZone, config.topGlass, psu.length_mm],
  );
  const radiatorTargets = useMemo(
    () => (cooler.type === 'aio' ? buildRadiatorTargets(geo, mountOptions) : []),
    [geo, mountOptions, cooler.type],
  );

  // Fit the entire case, including the exterior halo, in landscape and portrait.
  useEffect(()=>{
    const wrap=canvasWrapRef.current;
    const host=wrap?.parentElement;
    if(!focus||!wrap||!host)return;
    const controls=host.querySelector<HTMLElement>('.sim-controls')!;
    const fit=()=>{
      let lo=120,hi=host.clientWidth;
      const css=getComputedStyle(host);
      const available=host.clientHeight-controls.offsetHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-4;
      while(hi>lo){
        const mid=Math.ceil((lo+hi)/2);
        if(computeCanvasLayout(mid,geo.aspect).cssH>available)hi=mid-1;
        else lo=mid;
      }
      wrap.style.width=lo+'px';
    };
    const observer=new ResizeObserver(fit);
    observer.observe(host);observer.observe(controls);fit();
    return ()=>{observer.disconnect();wrap.style.removeProperty('width')};
  },[focus,geo.aspect]);

  // Keep the renderer's scene description in sync with React state each render.
  sceneRef.current = {
    minimal:focus||!prefs.pro,labels:!focus&&prefs.labels,
    delta:props.delta,
    geo,
    thermal,
    pcCase,
    cpu,
    gpu,
    cooler,
    psu,
    config,
    locale,
    selectedFanId,
    hovered: hoveredRef.current,
    radiatorTargets,
    dragTargetZone,
    draggingRadiator,
    showHeatmap,
    showVectors,
  };

  // Rebuild particle sources + hand the scene to the 2D CFD pipeline whenever the model changes.
  // (The built-in heuristic field is created immediately as a fallback; CFD snapshots override it.)
  useEffect(() => {
    simRef.current?.setModel({ geo, thermal: flowThermal, pcCase, cooler, gpu, config });
    if (!cfdRef.current) {
      cfdRef.current = new CfdClient({
        onSnapshot: (field, status) => {
          simRef.current?.setExternalField(field);
          pushCfdStatus(status);
        },
        onStatus: (status) => {
          if(status.backend==='heuristic')simRef.current?.setExternalField(null);
          pushCfdStatus(status, true);
        },
      });
    }
    cfdRef.current.setScene({ geo, thermal: flowThermal, pcCase, cooler, gpu, config });
  }, [geo, flowThermal, pcCase, cooler, gpu, config, pushCfdStatus]);

  useEffect(
    () => () => {
      cfdRef.current?.stop();
      cfdRef.current = null;
    },
    [],
  );

  // Pause / resume the CFD solver together with the canvas loop below. Changing the build while
  // paused defers the new CFD scene until resume (the 2D cross-section still updates instantly).
  useEffect(() => {
    cfdRef.current?.setPaused(paused);
  }, [paused]);

  // Independent display and simulation clocks. While paused no animation frame is scheduled at all: no particle
  // step, no canvas redraw, and the CFD solver is paused too — a paused page does zero sim work.
  useEffect(() => {
    const mode=modes[quality];
    simRef.current?.setParticleCount(quality==='auto'?autoCount.current:mode.count);
    if(meter.current)meter.current.textContent=paused?'0 FPS':'…';
    if (paused) {
      const canvas = canvasRef.current;
      const scene = sceneRef.current;
      const sim = simRef.current;
      if (canvas && scene && sim) renderCanvasFrame(canvas, scene, sim, performance.now(), null);
      return;
    }
    let raf = 0;
    const clock=new FrameClock(mode.fps);
    const density=new AutoDensity();
    let last = performance.now();
    let start:number|undefined,frames=0,work=0;
    const loop = (now: number): void => {
      raf = requestAnimationFrame(loop);
      if(!clock.due(now))return;
      const canvas = canvasRef.current;
      const scene = sceneRef.current;
      const sim = simRef.current;
      if (!canvas || !scene || !sim) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const before=performance.now();
      renderCanvasFrame(canvas, scene, sim, now, dt);
      if(start===undefined){
        start=now;
        return;
      }
      work+=performance.now()-before;
      frames++;
      if(now-start>=1000){
        const fps=frames*1000/(now-start);
        if(meter.current)meter.current.textContent=Math.round(fps)+' FPS · '+sim.particles.length;
        if(quality==='auto' && now-start<1500){
          autoCount.current=density.update(sim.particles.length,fps,work/frames);
          sim.setParticleCount(autoCount.current);
        }
        frames=work=0;
        start=now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, canvasRef, quality]);

  // While paused, redraw one static frame whenever the visible build / overlay toggles change so the
  // frozen canvas still reflects config edits (thermal HUD, hardware, heatmap/arrow toggles).
  useEffect(() => {
    if (!paused) return;
    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    const sim = simRef.current;
    if (!canvas || !scene || !sim) return;
    const redraw=()=>renderCanvasFrame(canvas, scene, sim, performance.now(), null);
    redraw();
    const observer=new ResizeObserver(redraw);
    observer.observe(canvas);
    return ()=>observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, canvasRef, prefs, focus, geo, thermal, pcCase, cpu, gpu, cooler, psu, config, locale, selectedFanId, showHeatmap, showVectors, radiatorTargets, dragTargetZone, draggingRadiator]);

  const eventToCanvas = (e: { clientX: number; clientY: number }): { sx: number; sy: number; scale: number } | null => {
    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    if (!canvas || !scene) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const layout = computeCanvasLayout(rect.width, scene.geo.aspect);
    const px = ((e.clientX - rect.left) / rect.width) * layout.cssW;
    const py = ((e.clientY - rect.top) / rect.height) * layout.cssH;
    return { sx: (px - layout.caseX) / layout.scale, sy: (py - layout.caseY) / layout.scale, scale: layout.scale };
  };

  const eventToHit = (e: { clientX: number; clientY: number }): HitTarget => {
    const scene = sceneRef.current;
    const c = eventToCanvas(e);
    if (!scene || !c) return null;
    if (c.sx < 0 || c.sy < 0 || c.sx > scene.geo.aspect || c.sy > 1) return null;
    return hitTest(scene.geo, c.sx, c.sy, 7 / c.scale);
  };

  /** True when the pointer is on the radiator plate or on one of its bound fans (AIO only). */
  const isRadiatorGrabPoint = (sx: number, sy: number, hit: HitTarget): boolean => {
    if (cooler.type !== 'aio') return false;
    const scene = sceneRef.current;
    if (!scene) return false;
    if (hit && hit.type === 'fan') {
      const fc = thermal.fans.find((f) => f.slot.id === hit.id);
      if (fc && fc.is_radiator && !fc.disabled) return true;
    }
    const rad = scene.geo.radiator;
    if (!rad) return false;
    const r = rad.rect;
    const pad = 0.012;
    return sx >= r.x - pad && sx <= r.x + r.w + pad && sy >= r.y - pad && sy <= r.y + r.h + pad;
  };

  const findDragTarget = (sx: number, sy: number): RadiatorZone | null => {
    const target = nearestRadiatorTarget(radiatorTargets, sx, sy, DRAG_DROP_TOLERANCE);
    return target ? target.zone : null;
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    if (dragStateRef.current) return;
    const hit = eventToHit(e);
    const c = eventToCanvas(e);
    hoveredRef.current = hit;
    if (sceneRef.current) sceneRef.current.hovered = hit;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (c && cooler.type === 'aio' && isRadiatorGrabPoint(c.sx, c.sy, hit)) canvas.style.cursor = 'grab';
    else canvas.style.cursor = hit ? 'pointer' : 'default';
  };

  const handleMouseLeave = (): void => {
    if (dragStateRef.current) return; // pointer capture keeps the drag alive outside the canvas
    hoveredRef.current = null;
    if (sceneRef.current) sceneRef.current.hovered = null;
    if (canvasRef.current) canvasRef.current.style.cursor = 'default';
  };

  // ---- Drag the AIO radiator to another mount zone ---------------------------
  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    // A new press always clears any stale click-suppression flag from a previous drag.
    suppressClickRef.current = false;
    if (e.button !== 0 || cooler.type !== 'aio') return;
    const c = eventToCanvas(e);
    if (!c) return;
    const hit = eventToHit(e);
    if (!isRadiatorGrabPoint(c.sx, c.sy, hit)) return;
    dragStateRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture unavailable (e.g. synthetic events) */
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (!state.dragging) {
      if (Math.hypot(e.clientX - state.startX, e.clientY - state.startY) < DRAG_START_PX) return;
      state.dragging = true;
      setDraggingRadiator(true);
      hoveredRef.current = null;
      if (sceneRef.current) sceneRef.current.hovered = null;
    }
    const c = eventToCanvas(e);
    const next = c ? findDragTarget(c.sx, c.sy) : null;
    if (next !== dragTargetRef.current) {
      dragTargetRef.current = next;
      setDragTargetZone(next);
    }
    if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
  };

  const endRadiatorDrag = (e: ReactPointerEvent<HTMLCanvasElement>, commit: boolean): void => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (state.dragging) {
      // Suppress the click that follows pointerup so a drag never also flips the fan direction.
      suppressClickRef.current = true;
      const c = eventToCanvas(e);
      const target = commit && c ? findDragTarget(c.sx, c.sy) : null;
      if (target && target !== config.aioZone) onAioZoneChange(target);
    }
    dragTargetRef.current = null;
    setDragTargetZone(null);
    setDraggingRadiator(false);
    if (canvasRef.current) canvasRef.current.style.cursor = 'default';
  };

  const handleClick = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const hit = eventToHit(e);
    if (!hit) {
      onSelectFan(null);
      return;
    }
    if (hit.type === 'cooler') {
      if (cooler.type === 'air') onToggleAirDirection();
      return;
    }
    const fc = thermal.fans.find((f) => f.slot.id === hit.id);
    if (!fc || fc.disabled) return;
    onSelectFan(hit.id);
    if(desktop)setFanDetailsOpen(true);
    if (fc.is_radiator) {
      // Radiator fans are linked: clicking any of them flips the whole radiator bank's direction.
      onSetAioFanMode(config.aioFanMode === 'exhaust' ? 'intake' : 'exhaust');
    } else {
      onCycleFan(hit.id);
    }
  };

  const handleContextMenu = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    e.preventDefault();
    const hit = eventToHit(e);
    if (hit && hit.type === 'fan') {
      onSelectFan(hit.id);
      if(desktop)setFanDetailsOpen(true);else setPanel("fans");
    }
  };

  const selected = selectedFanId ? thermal.fans.find((f) => f.slot.id === selectedFanId) ?? null : null;
  const selectedSetting = selected ? config.fans[selected.slot.id] : undefined;

  // Master fan bar: average speed of every active case fan + the radiator bank (counted once).
  // Mixed speeds show their average with a "mixed" badge; moving the bar sets them all together.
  const masterSpeeds: number[] = [];
  let radiatorCounted = false;
  for (const fc of thermal.fans) {
    if (fc.disabled) continue;
    if (fc.is_radiator) {
      if (!radiatorCounted) {
        radiatorCounted = true;
        masterSpeeds.push(config.aioRpmPct);
      }
      continue;
    }
    if (fc.state === 'none') continue;
    masterSpeeds.push(config.fans[fc.slot.id]?.rpm_pct ?? fc.rpm_pct);
  }
  if (cooler.type === 'aio' && !radiatorCounted) masterSpeeds.push(config.aioRpmPct);
  const masterValue =
    masterSpeeds.length > 0 ? Math.round(masterSpeeds.reduce((sum, v) => sum + v, 0) / masterSpeeds.length) : 0;
  const masterMixed = masterSpeeds.length > 1 && Math.max(...masterSpeeds) - Math.min(...masterSpeeds) > 0.5;
  // Legend pill that explains the dashed external recirculation loops drawn on the canvas.
  const recircOverlayActive = thermal.exhaust_recirc_pairs.some((p) => p.intake_rise_c >= 0.15);

  return (
    <section className="panel overflow-hidden sim-panel" data-pro={prefs.pro} data-paused={paused ? '1' : '0'}>
      {tip&&!focus&&<p data-canvas-fan-tip className="flex items-center gap-2 border-b border-cyan-300/15 bg-cyan-400/5 px-3 py-2 text-xs font-medium leading-snug text-cyan-100 sm:px-4">
        <span className="shrink-0 text-cyan-300" aria-hidden="true"><VectorIcon /></span>
        <span>{l('Tap a fan to switch direction. Use ▾ to edit.','撳風扇轉風向，撳 ▾ 揀型號同轉速。','ファンで風向、▾ で設定を変更。','팬을 눌러 방향 변경 · ▾ 설정')}</span>
        <button onClick={dismiss} aria-label={l('Dismiss','知道了','閉じる','닫기')}>×</button>
      </p>}
      <div className="relative simulation" ref={canvasWrapRef}>
      <div className="relative" data-case-canvas-wrap>
        <canvas
          ref={canvasRef}
          className="block w-full touch-manipulation select-none"
          style={{ height: 320, touchAction: 'pan-y' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => endRadiatorDrag(e, true)}
          onPointerCancel={(e) => endRadiatorDrag(e, false)}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
          aria-label={t('app.title')}
          aria-description={t('canvas.psuHeat', { watts: formatNumber(thermal.psu_heat_w, 1) })}
          data-thermal-stage={thermal.local_heat?'cfd':'instant'}
          data-temp-delta={props.delta?JSON.stringify(props.delta):undefined}
          data-temps={`CPU ${thermal.cpu_temp_c.toFixed(1)}°C · GPU ${thermal.gpu_temp_c.toFixed(1)}°C`}
          data-dragging-radiator={draggingRadiator ? '1' : undefined}
          data-drag-target={dragTargetZone ?? undefined}
        />
        {paused && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-4" data-canvas-paused>
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-2xl border border-amber-300/40 bg-[#081120]/85 px-4 py-2.5 shadow-2xl shadow-black/50 backdrop-blur"
            >
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-amber-300/40 bg-amber-400/15 text-amber-200"
                aria-hidden="true"
              >
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor">
                  <rect x="5" y="4" width="3.4" height="12" rx="1" />
                  <rect x="11.6" y="4" width="3.4" height="12" rx="1" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-extrabold tracking-tight text-amber-100">{t('pause.pausedTitle')}</span>
                <span className="block text-[10.5px] leading-snug text-amber-200/75">{t('pause.pausedHint')}</span>
              </span>
            </div>
          </div>
        )}
        {!thermal.local_heat&&<span className="pointer-events-none absolute inset-x-0 top-[49px] text-center text-[9px] font-semibold leading-none text-cyan-200" data-instant>
          {optimizerLabels(locale).l('Quick estimate','即時估算','速報値','즉시 추정')}
        </span>}
        {!focus&&<SlotMenus desktop={desktop} onDirection={onSetFanState} onSpeed={onSetFanRpm}
          onAioSpeed={onSetAioRpm} onAioDirection={onSetAioFanMode} onSelect={onSelectFan}
          geo={geo} config={config} thermal={thermal} locale={locale} fanModel={fanModel}
          summary={summary} onChoose={props.onSlotFan} />}
      </div>
        {!focus&&<HardwareSelectorOverlay full={prefs.full}
          wrapRef={canvasWrapRef}
          data={data}
          pcCase={pcCase}
          cpu={cpu}
          gpu={gpu}
          cooler={cooler}
          fanModel={fanModel}
          psu={psu}
          locale={locale}
          onCaseChange={onCaseChange}
          onCpuChange={onCpuChange}
          onCoolerChange={onCoolerChange}
          onGpuChange={onGpuChange}
          onFanModelChange={onFanModelChange}
          onPsuChange={onPsuChange}
        />}
      </div>

      <div className="sim-controls">
        <div className="view-tools">
          <button
            type="button"
            className={`tool-btn ${showHeatmap ? 'tool-btn-active' : ''}`}
            aria-pressed={showHeatmap}
            onClick={() => setShowHeatmap((v) => !v)}
          >
            <HeatIcon />
            {desktop?t('canvas.heatmap'):l('Heat','熱力圖','温度','온도')}
          </button>
          <button
            type="button"
            className={`tool-btn ${showVectors ? 'tool-btn-active' : ''}`}
            data-flow-vectors
            aria-pressed={showVectors}
            onClick={() => setShowVectors((v) => !v)}
          >
            <VectorIcon />
            {desktop?t('canvas.vectors'):l('Flow','氣流','気流','기류')}
          </button>

          {!focus?<><button className="tool-btn" title={display} aria-label={display} data-display onClick={()=>setPanel('display')}><Icon name="display"/></button>
          <button className="tool-btn" title={t('canvas.resetFans')} aria-label={t('canvas.resetFans')} onClick={onResetFans}><ResetIcon/></button></>:
          <><button className="tool-btn" onClick={props.pause}>{t(paused?'pause.resume':'pause.pause')}</button>
          <button className="tool-btn" onClick={props.share}>{l('Share','分享','共有','공유')}</button></>}
          <button className="tool-btn" data-expand aria-pressed={focus} aria-label={focus?l('Exit full screen','離開全螢幕','全画面を終了','전체 화면 종료'):l('Full screen','全螢幕','全画面','전체 화면')}
            onClick={()=>setFocus(!focus)}>{focus?'✕':<Icon name="expand"/>}</button>
        </div>
        <div className="sim-stats" hidden={focus}>
          {props.score!==undefined&&<span className="tool-btn">{l('Airflow','氣流評分','気流','기류')} {props.score}/100</span>}
          <div hidden={!prefs.cfd}>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] font-semibold ${
              cfdStatus.backend === 'webgpu'
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                : cfdStatus.backend === 'cpu'
                  ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                  : cfdStatus.backend === 'init'
                    ? 'border-cyan-300/25 bg-cyan-400/10 text-cyan-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
            }`}
            title={t('cfd.title')}
            data-cfd-backend={cfdStatus.backend}
            data-cfd-steps={cfdStatus.steps}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                cfdStatus.backend === 'webgpu'
                  ? 'bg-emerald-400'
                  : cfdStatus.backend === 'cpu'
                    ? 'bg-amber-400'
                    : cfdStatus.backend === 'init'
                      ? 'animate-pulse bg-cyan-300'
                      : 'bg-slate-500'
              }`}
            />
            {t('cfd.badge')} ·{' '}
            {cfdStatus.backend === 'webgpu'
              ? 'WebGPU'
              : cfdStatus.backend === 'cpu'
                ? 'CPU Worker'
                : cfdStatus.backend === 'init'
                  ? t('cfd.init')
                  : t('cfd.fallback')}
            {cfdStatus.cols > 0 ? ` · ${cfdStatus.cols}×${cfdStatus.rows}` : ''}
          </span>
          </div>
          <div hidden={!showFps}>
          <button type="button" data-fps-toggle className={showFps?'tool-btn tool-btn-active':'tool-btn'}
            aria-pressed={showFps} onClick={()=>setShowFps(v=>!v)}
            title={l('Frames per second · particle count','每秒幀數 · 粒子數','毎秒フレーム数 · 粒子数','초당 프레임 · 입자 수')}>
            {showFps?<span className="font-mono" ref={meter}>{paused?'0 FPS':'…'}</span>:'FPS'}
          </button>
          </div>
          {prefs.recirc&&recircOverlayActive && (
            <span
              className="inline-flex items-center gap-1.5 rounded-md border border-orange-400/35 bg-orange-400/10 px-2 py-1 font-mono text-[10px] font-semibold text-orange-200"
              title={t('canvas.recircHint')}
              data-canvas-recirc={thermal.exhaust_recirc_rise_c.toFixed(2)}
            >
              <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4.5 12.5A6.5 6.5 0 0 1 16 7" />
                <path d="M13.2 4.6 16.2 7l-3.2 1.6" />
                <path d="M15.5 7.5A6.5 6.5 0 0 1 4 13" />
                <path d="M6.8 15.4 3.8 13l3.2-1.6" />
              </svg>
              {t('canvas.recircBadge', { delta: formatNumber(thermal.exhaust_recirc_rise_c, 1) })}
            </span>
          )}
        </div>
        <Sheet open={panel==='display'} title={display} close={()=>setPanel(null)}>
          <div className="display-options">
            <div className="mode-switch">
              {[false,true].map(pro=><button key={String(pro)} aria-pressed={prefs.pro===pro}
                onClick={()=>change({pro,labels:pro,full:pro,cfd:pro})}>
                {pro?l('Pro','專業','詳細','전문가'):l('Simple','簡潔','シンプル','간단')}</button>)}
            </div>
          <label className="tool-btn">
            {l('Particles','粒子','粒子','입자')}
            <select data-quality className="bg-slate-950 text-slate-100" value={quality}
              onChange={e=>setQuality(e.target.value as Quality)}>
              <option value="auto">{l('Auto','自動','自動','자동')}</option>
              <option value="eco">{l('Eco','省電','省電力','절전')}</option>
              <option value="standard">{l('Standard','標準','標準','표준')}</option>
              <option value="high">{l('High','高','高','높음')}</option>
              <option value="ultra">{l('Ultra','極高','最高','최고')}</option>
            </select>
          </label>

            <label>FPS<input type="checkbox" checked={showFps} onChange={()=>setShowFps(!showFps)}/></label>
            {([['full',l('Model names','完整硬件名稱','モデル名','모델명')],
              ['labels',l('Fan speeds','風扇轉速標籤','ファン回転数','팬 속도')],
              ['cfd',t('cfd.badge')],['recirc',l('Exhaust recirculation','熱風回吸','排気の再循環','배기 재순환')]] as const).map(([key,label])=>
              <label key={key}>{label}<input type="checkbox" checked={prefs[key]} onChange={()=>change({[key]:!prefs[key]})}/></label>)}
            <button onClick={()=>{setTip(true);setPanel(null)}}>{l('Show controls tutorial','重新顯示操作提示','操作ガイドを表示','조작 도움말 보기')}</button>
            {desktop&&<p>{t('canvas.hint')}</p>}
          </div>
        </Sheet>
        {/* Fan speed: one master bar for every fan; per-fan fine-tuning sits behind the toggle */}
        <div className="speed-area" hidden={focus}>
          <div
            className="space-y-2 rounded-xl border border-cyan-300/15 bg-cyan-400/[0.035] px-3 py-2.5"
            data-fan-master
            data-all-fans-mixed={masterMixed ? '1' : '0'}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="all-fans-rpm" className="text-xs font-semibold text-slate-100">
                {t('fans.allTitle')}
              </label>
              <span className="flex items-center gap-2">
                {masterMixed && (
                  <span className="rounded border border-cyan-300/25 bg-cyan-400/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-cyan-200">
                    {t('fans.mixed')}
                  </span>
                )}
                <span className="font-mono text-xs font-semibold text-cyan-200" data-all-fans-value>
                  {masterValue}%
                </span>
              </span>
            </div>
            <input
              id="all-fans-rpm"
              type="range"
              min={0}
              max={100}
              step={1}
              value={masterValue}
              onChange={(e) => onSetAllFansRpm(Number(e.target.value))}
              className="slider w-full"
              aria-label={t('fans.allTitle')}
            />
            <div className="fine-tune" hidden={!desktop}>
              <p className="min-w-0 flex-1 basis-48 text-[11px] leading-relaxed text-slate-500">{t('fans.allNote')}</p>
              <button
                type="button"
                data-fan-details-toggle
                aria-expanded={fanDetailsOpen}
                aria-controls="fan-details-panel"
                onClick={() => setFanDetailsOpen((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-300/40 hover:bg-white/[0.06] hover:text-cyan-100"
              >
                {fanDetailsOpen ? t('fans.detailsHide') : t('fans.detailsShow')}
                <svg
                  viewBox="0 0 20 20"
                  className={`h-3 w-3 transition-transform ${fanDetailsOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 7.5 5 5 5-5" />
                </svg>
              </button>
            </div>
          </div>

          <Sheet inline={desktop} open={desktop?fanDetailsOpen:panel==='fans'} summary={summary} title={t('fans.title')}
            close={()=>{setFanDetailsOpen(false);setPanel(null)}}>
          {(fanDetailsOpen||panel==='fans') && (
            <div id="fan-details-panel" data-fan-details className="space-y-2.5">
          <div hidden={!desktop} className="flex items-baseline justify-between gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              {t('fans.title')}
            </h3>
            <span className="hidden text-[11px] text-slate-500 sm:inline">{t('fans.hint')}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {thermal.fans.map((fc) => {
              const isSelected = fc.slot.id === selectedFanId;
              const dotColor = fc.disabled
                ? '#475569'
                : fc.state === 'intake'
                  ? '#22d3ee'
                  : fc.state === 'exhaust'
                    ? '#fb923c'
                    : fc.is_radiator
                      ? '#a78bfa'
                      : '#64748b';
              return (
                <button
                  key={fc.slot.id}
                  type="button"
                  onClick={() => onSelectFan(fc.slot.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                    isSelected
                      ? 'border-cyan-400/70 bg-cyan-400/10 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.25)]'
                      : 'border-white/8 bg-white/[0.03] text-slate-300 hover:border-white/15 hover:bg-white/[0.06]'
                  } ${fc.disabled ? 'opacity-50' : ''}`}
                  title={fc.is_radiator ? t('fans.linked') : undefined}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
                  <span className={fc.disabled ? 'line-through' : ''}>{fanLabel(locale, fc.slot)}</span>
                  {fc.disabled ? (
                    <span className="text-[9.5px] text-slate-500">{t('fans.glassDisabled')}</span>
                  ) : fc.state === 'none' ? (
                    <span className="text-[9.5px] text-slate-500">—</span>
                  ) : (
                    <span className="font-mono text-[10px]" style={{ color: fc.is_radiator ? '#c4b5fd' : dotColor }}>
                      {Math.round(fc.rpm_pct)}%
                    </span>
                  )}
                  {fc.is_radiator && (
                    <span className="rounded bg-violet-400/15 px-1 text-[8.5px] font-bold tracking-wide text-violet-300">
                      AIO
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            className="rounded-xl border border-white/5 bg-black/25 px-3 py-2.5"
            data-selected-fan={selected && !selected.disabled ? selected.slot.id : undefined}
          >
            {!selected && <p className="text-xs text-slate-500">{desktop?t('fans.selectedNone'):l('Select a fan to adjust it.','揀一把風扇調整設定。','ファンを選択してください。','팬을 선택하세요.')}</p>}

            {selected && selected.disabled && (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <LockIcon />
                <span className="font-semibold text-slate-300">{fanLabel(locale, selected.slot)}</span>
                <span>{t('fans.glassDisabledNote')}</span>
              </div>
            )}

            {selected && !selected.disabled && selected.is_radiator && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-100">{fanLabel(locale, selected.slot)}</span>
                  <span className="inline-flex items-center gap-1 rounded-md border border-violet-400/30 bg-violet-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                    {t('fans.linked')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-slate-400">{t('aio.directionLabel')}</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('aio.directionLabel')}>
                    {(['exhaust', 'intake'] as AioFanMode[]).map((mode) => {
                      const active = config.aioFanMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          data-aio-direction={mode}
                          onClick={() => onSetAioFanMode(mode)}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                            active
                              ? mode === 'exhaust'
                                ? 'border-orange-400/60 bg-orange-400/15 text-orange-200'
                                : 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                              : 'border-white/8 bg-white/[0.02] text-slate-400 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: mode === 'exhaust' ? '#fb923c' : '#22d3ee' }}
                          />
                          {t('aio.' + mode)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-[11px] text-slate-400" htmlFor="selected-fan-rpm">
                    {t('fans.linkedRpm')}
                  </label>
                  <input
                    id="selected-fan-rpm"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={config.aioRpmPct}
                    onChange={(e) => onSetAioRpm(Number(e.target.value))}
                    className="slider flex-1"
                  />
                  <span className="w-11 text-right font-mono text-xs text-violet-200">{config.aioRpmPct}%</span>
                </div>
                <p className="text-[11px] text-slate-500">{t('fans.linkedNote')}</p>
              </div>
            )}

            {selected && !selected.disabled && !selected.is_radiator && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-xs font-semibold text-slate-100">{fanLabel(locale, selected.slot)}</span>
                  {FAN_STATES.map((st) => {
                    const active = (selectedSetting?.state ?? selected.state) === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onSetFanState(selected.slot.id, st)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                          active
                            ? st === 'intake'
                              ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                              : st === 'exhaust'
                                ? 'border-orange-400/60 bg-orange-400/15 text-orange-200'
                                : 'border-slate-500/60 bg-slate-500/15 text-slate-200'
                            : 'border-white/8 bg-white/[0.02] text-slate-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        {t('fanState.' + st)}
                      </button>
                    );
                  })}
                </div>
                {(selectedSetting?.state ?? selected.state) === 'none' ? (
                  <p className="text-[11px] text-slate-500">{t('fans.noFanHint')}</p>
                ) : (
                  <div className="flex items-center gap-3">
                    <label className="text-[11px] text-slate-400" htmlFor="selected-fan-rpm">
                      {t('fans.speed')}
                    </label>
                    <input
                      id="selected-fan-rpm"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={selectedSetting?.rpm_pct ?? 0}
                      onChange={(e) => onSetFanRpm(selected.slot.id, Number(e.target.value))}
                      className="slider flex-1"
                    />
                    <span className="w-11 text-right font-mono text-xs text-cyan-200">
                      {selectedSetting?.rpm_pct ?? 0}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
            </div>
          )}
          </Sheet>
        </div>
      </div>
    </section>
  );
}
