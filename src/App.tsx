import {Sheet,Icon,type Panel} from './components/Sheet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalHeat } from './useLocalHeat';
import { Optimizer } from './components/Optimizer';
import { optimizerLabels } from './engine/optimizerLabels';
import { Learn } from './components/Learn';
import Header from './components/Header';
import ConfigPanel from './components/ConfigPanel';
import CaseCanvas from './components/CaseCanvas';
import ResultPanel from './components/ResultPanel';
import SelectedPartsCard from './components/SelectedPartsCard';
import { DEFAULT_SIDEBAR_SECTIONS, type SidebarSections } from './components/SidebarSection';
import { getFan, hardwareData } from './data';
import type {
  AirflowDirection,
  AioFanMode,
  FanState,
  LoadMode,
  Locale,
  RadiatorZone,
  SimConfig,
} from './types/hardware';
import {
  changeCase,
  changeCooler,
  createDefaultConfig,
  resetFansToDefaults,
  resolveBuild,
  sanitizeConfig,
  setTopGlassMode,
} from './engine/build';
import { checkCompatibility, evaluateRadiatorMounts } from './engine/compatibility';
import { computeThermal } from './engine/thermalCalc';
import { selectSlotFan } from './engine/build';
import { decodeShareHash, encodeShareHash } from './utils/shareState';
import { downloadDiagnosticCard } from './utils/exportImage';
import { translate } from './i18n/translations';
import InfoPage from './components/InfoPage';
import IntroPopup from './components/IntroPopup';
import AdsConsent from './components/AdsConsent';
import AdSlot from './components/AdSlot';
import { INFO_PAGE_IDS, parseInfoPage, type InfoPageId } from './content/infoPages';
import { applyDocumentMeta } from './utils/seo';
import { track } from './utils/analytics';
import { isAdsenseConfigured } from './config/monetization';
import { AMAZON_TRACKING_ID } from './config/hardwareOffers';
import { clearAdsConsent, readAdsConsent, writeAdsConsent, type AdsConsent as AdsConsentValue } from './utils/consent';
import { readSavedConfig, writeSavedConfig } from './utils/savedConfig';
import {
  DEFAULT_LOCALE,
  LOCALE_HOME,
  LOCALE_PREFIX,
  isLocale,
  isSimulatorHomePath,
  localeFromPathname,
  parseLocaleParam,
} from './i18n/locales';

const NEXT_FAN_STATE: Record<FanState, FanState> = {
  none: 'intake',
  intake: 'exhaust',
  exhaust: 'none',
};

function detectLocale(): Locale {
  try {
    // Explicit override: ?lang=en|zh-HK|ja|ko (legacy deep links, shared URLs).
    const param = parseLocaleParam(new URLSearchParams(window.location.search).get('lang'));
    if (param) return param;
  } catch {
    /* ignore malformed URLs */
  }
  try {
    // Prefixed paths win over stored preferences: `/zh-HK/`, `/ja/`, `/ko/` (+ legacy `/en/`).
    const fromPath = localeFromPathname(window.location.pathname);
    if (fromPath) return fromPath;
  } catch {
    /* ignore */
  }
  try {
    // Root `/`: restore this visitor's saved language; new visitors default to English.
    const saved = window.localStorage.getItem('pc-airflow-locale');
    if (isLocale(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_LOCALE;
}

function loadInitialConfig(): SimConfig {
  try {
    // A shared URL hash always wins over the build saved in this browser.
    const decoded = decodeShareHash(window.location.hash, hardwareData);
    if (decoded) return decoded;
  } catch {
    /* corrupted hash → fall through to the saved build */
  }
  // Restore this visitor's auto-saved build (sanitized) when there is no share hash.
  return readSavedConfig(hardwareData) ?? createDefaultConfig(hardwareData);
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : true,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (): void => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export default function App() {
  const [config, setConfig] = useState<SimConfig>(loadInitialConfig);
  const [locale, setLocale] = useState<Locale>(detectLocale);
  const [selectedFanId, setSelectedFanId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [panel,setPanel]=useState<Panel>(null);
  const [focus,setFocus]=useState(false);
  const {l}=optimizerLabels(locale);
  const [expandedSections, setExpandedSections] = useState(DEFAULT_SIDEBAR_SECTIONS);
  const [introOpen, setIntroOpen] = useState(false);
  // Pause / resume the live simulation (CFD solver + particles + canvas loop) to save CPU / GPU.
  const [paused, setPaused] = useState(false);
  const [infoPage, setInfoPage] = useState<InfoPageId | null>(() =>
    typeof window !== 'undefined' ? parseInfoPage(window.location.search) : null,
  );
  // Advertising consent only matters once AdSense is configured; default config never shows the banner or stores anything.
  const [adsConsent, setAdsConsent] = useState<AdsConsentValue>(() => (typeof window !== 'undefined' ? readAdsConsent() : null));
  const adsConfigured = isAdsenseConfigured();
  const adsGranted = adsConsent === 'granted';
  const showAdsConsent = adsConfigured && adsConsent === null;
  const infoPageRef = useRef<InfoPageId | null>(infoPage);
  infoPageRef.current = infoPage;
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  useEffect(()=>setPanel(null),[isDesktop]);
  useEffect(()=>{
    if(!focus)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setFocus(false)};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[focus]);
  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => translate(locale, key, params),
    [locale],
  );

  // ---- Locale persistence + document metadata ------------------------------
  useEffect(() => {
    try {
      window.localStorage.setItem('pc-airflow-locale', locale);
    } catch {
      /* ignore */
    }
  }, [locale]);

  // Keep the home URL in sync with the active language (`/` = English default, `/zh-HK/`, `/ja/`, `/ko/`;
  // legacy `/en/` is rewritten to `/`). Explicit ?lang= deep links are left untouched until the visitor switches.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang') || !isSimulatorHomePath(url.pathname)) return;
      const want = LOCALE_HOME[locale];
      if (url.pathname !== want) {
        url.pathname = want;
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      /* history API unavailable */
    }
  }, [locale]);

  // Title / description / Open Graph / canonical follow the active locale & info page.
  useEffect(() => {
    applyDocumentMeta(locale, infoPage);
  }, [locale, infoPage]);

  // ---- URL hash sync (debounced) + external hash changes --------------------
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const hash = `#${encodeShareHash(config)}`;
      if (window.location.hash !== hash) {
        try {
          // Keep any unrelated query parameters (e.g. ?page=privacy) intact.
          window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${hash}`);
        } catch {
          /* history API unavailable (e.g. sandboxed iframe) */
        }
      }
    }, 250);
    return () => window.clearTimeout(handle);
  }, [config]);

  // ---- Auto-save this visitor's build (localStorage, debounced) -------------
  // Each browser profile keeps its own build and gets it back on the next visit (unless a
  // shared #v=1 URL is opened, which takes precedence). Storage failures are ignored.
  useEffect(() => {
    const handle = window.setTimeout(() => writeSavedConfig(config), 200);
    return () => window.clearTimeout(handle);
  }, [config]);

  useEffect(() => {
    const onHashChange = (): void => {
      try {
        const decoded = decodeShareHash(window.location.hash, hardwareData);
        if (decoded) setConfig(decoded);
      } catch {
        /* ignore invalid hash */
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // ---- Information pages (?page=about|privacy|terms|contact) ----------------
  useEffect(() => {
    const onPopState = (): void => {
      setInfoPage(parseInfoPage(window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openInfo = useCallback((id: InfoPageId): void => {
    setInfoPage(id);
    track('info_open', { page: id });
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('page', id);
      window.history.pushState({ page: id }, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* ignore */
    }
  }, []);

  const closeInfo = useCallback((): void => {
    const closing = infoPageRef.current;
    if (closing) track('info_close', { page: closing });
    setInfoPage(null);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('page')) {
        url.searchParams.delete('page');
        window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // ---- Intro popup (top-right button → description, database, guides, FAQ) ---
  const openIntro = useCallback((): void => {
    setIntroOpen(true);
    track('intro_open');
  }, []);

  const closeIntro = useCallback((): void => {
    setIntroOpen(false);
    track('intro_close');
  }, []);

  // ---- Pause / resume the simulation (top-centre button) --------------------
  const handleTogglePause = useCallback((): void => {
    const next = !paused;
    setPaused(next);
    track('sim_pause', { paused: next });
  }, [paused]);

  const handleLocaleChange = useCallback(
    (next: Locale): void => {
      if (next === locale) return;
      track('language_switch', { from: locale, to: next });
      try {
        // Drop any explicit ?lang= override and move the home path to the matching language URL.
        const url = new URL(window.location.href);
        url.searchParams.delete('lang');
        if (isSimulatorHomePath(url.pathname)) url.pathname = LOCALE_HOME[next];
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        /* ignore */
      }
      setLocale(next);
    },
    [locale],
  );

  // ---- Advertising consent (only used when AdSense is configured) -----------
  const handleAdsConsent = useCallback((choice: 'granted' | 'denied'): void => {
    writeAdsConsent(choice);
    setAdsConsent(choice);
    track('ads_consent', { choice });
  }, []);

  const handleAdsConsentReset = useCallback((): void => {
    clearAdsConsent();
    setAdsConsent(null);
    track('ads_consent', { choice: 'reset' });
  }, []);

  // ---- Toast auto-dismiss ---------------------------------------------------
  useEffect(() => {
    if (!toast) return;
    const handle = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(handle);
  }, [toast]);

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);

  // ---- Derived model --------------------------------------------------------
  const { pcCase, cpu, gpu, cooler, psu } = useMemo(() => resolveBuild(hardwareData, config), [config]);
  const fanModel = useMemo(() => (config.fanModelId ? getFan(config.fanModelId) ?? null : null), [config.fanModelId]);
  const mountOptions = useMemo(
    () => (cooler.type === 'aio' ? evaluateRadiatorMounts(pcCase, cooler, config.topGlass) : []),
    [pcCase, cooler, config.topGlass],
  );
  const job = useMemo(() => {
    const input = { pcCase, cpu, gpu, cooler, config, fanModel, psu };
    const thermal = computeThermal(input);
    return { input, thermal };
  }, [pcCase, cpu, gpu, cooler, config, fanModel, psu]);
  const { thermal, advice, delta, pending } = useLocalHeat(job, paused);
  const compatIssues = useMemo(
    () => checkCompatibility(pcCase, cooler, gpu, mountOptions, config.aioZone),
    [pcCase, cooler, gpu, mountOptions, config.aioZone],
  );
  // Clamp the selected fan if the case layout no longer has the slot.
  useEffect(() => {
    if (selectedFanId && !pcCase.fan_slots.some((s) => s.id === selectedFanId)) {
      setSelectedFanId(null);
    }
  }, [pcCase, selectedFanId]);

  // ---- Hardware handlers ----------------------------------------------------
  const handleCaseChange = (caseId: string): void => {
    setConfig((c) => changeCase(c, hardwareData, caseId));
  };
  const handleCpuChange = (cpuId: string): void => {
    setConfig((c) => sanitizeConfig({ ...c, cpuId,cpuW:undefined }, hardwareData));
  };
  const handleGpuChange = (gpuId: string): void => {
    setConfig((c) => sanitizeConfig({ ...c, gpuId,gpuW:undefined }, hardwareData));
  };
  const handleCoolerChange = (coolerId: string): void => {
    setConfig((c) => changeCooler(c, hardwareData, coolerId));
  };
  const handleFanModelChange = (fanModelId: string | null): void => {
    setConfig((c) => sanitizeConfig({ ...c, fanModelId }, hardwareData));
  };
  const handlePsuChange = (psuId: string): void => {
    setConfig((c) => sanitizeConfig({ ...c, psuId }, hardwareData));
  };
  const handleTopGlassChange = (on: boolean): void => {
    setConfig((c) => setTopGlassMode(c, hardwareData, on));
  };
  const handleAirDirectionChange = (dir: AirflowDirection): void => {
    setConfig((c) => sanitizeConfig({ ...c, airDirection: dir }, hardwareData));
  };
  const handleAioZoneChange = (zone: RadiatorZone): void => {
    setConfig((c) => sanitizeConfig({ ...c, aioZone: zone }, hardwareData));
  };
  const handleAioFanModeChange = (mode: AioFanMode): void => {
    setConfig((c) => sanitizeConfig({ ...c, aioFanMode: mode }, hardwareData));
  };
  const handleAioRpmChange = (rpm: number): void => {
    const value = Math.max(0, Math.min(100, Math.round(rpm)));
    setConfig((c) => ({ ...c, aioRpmPct: value }));
  };
  const handleAmbientChange = (value: number): void => {
    const ambientC = Math.max(15, Math.min(35, Math.round(value)));
    setConfig((c) => ({ ...c, ambientC }));
  };
  const handleLoadChange = (load: LoadMode): void => {
    setConfig((c) => ({ ...c, load,cpuW:undefined,gpuW:undefined }));
  };

  // ---- Fan handlers ---------------------------------------------------------
  const handleCycleFan = (id: string): void => {
    const slot = pcCase.fan_slots.find((s) => s.id === id);
    if (!slot) return;
    setConfig((c) => {
      const cur = c.fans[id] ?? { state: slot.default_state, rpm_pct: slot.default_rpm_pct };
      const state = NEXT_FAN_STATE[cur.state];
      let rpm = cur.rpm_pct;
      if (state !== 'none' && rpm <= 0) rpm = slot.default_rpm_pct > 0 ? slot.default_rpm_pct : 60;
      return { ...c, fans: { ...c.fans, [id]: { state, rpm_pct: rpm } } };
    });
  };

  const handleSetFanState = (id: string, state: FanState): void => {
    const slot = pcCase.fan_slots.find((s) => s.id === id);
    if (!slot) return;
    setConfig((c) => {
      const cur = c.fans[id] ?? { state: slot.default_state, rpm_pct: slot.default_rpm_pct };
      let rpm = cur.rpm_pct;
      if (state !== 'none' && rpm <= 0) rpm = slot.default_rpm_pct > 0 ? slot.default_rpm_pct : 60;
      return { ...c, fans: { ...c.fans, [id]: { state, rpm_pct: rpm } } };
    });
  };

  const handleSetFanRpm = (id: string, rpm: number): void => {
    const value = Math.max(0, Math.min(100, Math.round(rpm)));
    setConfig((c) => {
      const cur = c.fans[id] ?? { state: pcCase.fan_slots.find((s) => s.id === id)?.default_state ?? 'intake', rpm_pct: value };
      return { ...c, fans: { ...c.fans, [id]: { ...cur, rpm_pct: value } } };
    });
  };

  /** Master fan bar: one slider sets every case fan's speed and the radiator fan speed together. */
  const handleSetAllFansRpm = (rpm: number): void => {
    const value = Math.max(0, Math.min(100, Math.round(rpm)));
    setConfig((c) => {
      const fans: SimConfig['fans'] = {};
      for (const [id, setting] of Object.entries(c.fans)) {
        fans[id] = { ...setting, rpm_pct: value };
      }
      return { ...c, fans, aioRpmPct: value };
    });
  };

  const handleToggleAirDirection = (): void => {
    if (cooler.type !== 'air') return;
    setConfig((c) =>
      sanitizeConfig(
        { ...c, airDirection: c.airDirection === 'right_to_left' ? 'left_to_right' : 'right_to_left' },
        hardwareData,
      ),
    );
  };

  const handleResetFans = (): void => {
    setConfig((c) => resetFansToDefaults(c, hardwareData));
    track('reset_fans', { case: config.caseId });
    showToast(t('canvas.resetToast'));
  };

  const handleApplySuggestion = (next: SimConfig, suggestionId: string): void => {
    setConfig(sanitizeConfig(next, hardwareData));
    track('apply_advice', { suggestion: suggestionId, case: next.caseId, load: next.load });
    showToast(t('advice.applied'));
  };

  // ---- Share / export -------------------------------------------------------
  const handleShare = async (): Promise<void> => {
    const hash = `#${encodeShareHash(config)}`;
    const clean = new URL(window.location.href);
    clean.searchParams.delete('page');
    clean.searchParams.delete('lang');
    // Share links use the language-matched home path (`/`, `/zh-HK/`, `/ja/`, `/ko/`), even after a legacy ?lang= visit.
    if (isSimulatorHomePath(clean.pathname)) clean.pathname = LOCALE_HOME[locale];
    const url = `${clean.origin}${clean.pathname}${clean.search}${hash}`;
    try {
      window.history.replaceState(null, '', `${clean.pathname}${clean.search}${hash}`);
    } catch {
      /* ignore */
    }
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }
    track('share_copy', { copied, case: config.caseId, cooler: config.coolerId, load: config.load });
    showToast(copied ? t('header.copied') : t('header.copyFailed'));
  };

  const handleExport = async (): Promise<void> => {
    const source = canvasElRef.current;
    if (!source || exporting) return;
    setExporting(true);
    try {
      await downloadDiagnosticCard({
        sourceCanvas: source,
        config,
        pcCase,
        cpu,
        gpu,
        cooler,
        thermal,
        compatibility: compatIssues,
        locale,
      });
      track('export_png', { case: config.caseId, cooler: config.coolerId, load: config.load, locale });
      showToast(t('header.exported'));
    } catch (err) {
      console.error('Export failed', err);
      showToast(t('header.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  // ---- Panels ---------------------------------------------------------------
  const sidebarSections: SidebarSections = {
    expanded: expandedSections,
    toggle: (section) => setExpandedSections((previous) => ({ ...previous, [section]: !previous[section] })),
  };
  const configPanel = (
    <ConfigPanel
      config={config}
      pcCase={pcCase}
      cpu={cpu}
      gpu={gpu}
      cooler={cooler}
      mountOptions={mountOptions}
      sections={sidebarSections}
      locale={locale}
      onTopGlassChange={handleTopGlassChange}
      onAirDirectionChange={handleAirDirectionChange}
      onAioZoneChange={handleAioZoneChange}
      onAioFanModeChange={handleAioFanModeChange}
      onRearChange={p=>setConfig(c=>sanitizeConfig({...c,...p},hardwareData))}
      onAmbientChange={handleAmbientChange}
      onLoadChange={handleLoadChange}
    />
  );

  const mobileTab=panel;
  const tabs={
    config:l('Hardware','硬件','パーツ','부품'),fans:l('Fans','風扇','ファン','팬'),
    results:l('Analysis','分析','分析','분석'),optimize:l('Optimize','最佳化','最適化','최적화')
  };
  const summary='CPU '+thermal.cpu_temp_c.toFixed(1)+'°C   ·   GPU '+thermal.gpu_temp_c.toFixed(1)+'°C';
  const controls=(
    <div hidden={panel!=="config"} data-legacy-hardware-selects>
        <label htmlFor="sel-case">{t('field.case')}</label>
        <select id="sel-case" value={pcCase.id} onChange={(e) => handleCaseChange(e.target.value)}>
          {hardwareData.cases.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label htmlFor="sel-cpu">{t('field.cpu')}</label>
        <select id="sel-cpu" value={cpu.id} onChange={(e) => handleCpuChange(e.target.value)}>
          {hardwareData.cpus.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label htmlFor="sel-cooler">{t('field.cooler')}</label>
        <select id="sel-cooler" value={cooler.id} onChange={(e) => handleCoolerChange(e.target.value)}>
          <optgroup label={t('cooler.group.air')}>
            {hardwareData.coolers.filter((c) => c.type === 'air').map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </optgroup>
          <optgroup label={t('cooler.group.aio')}>
            {hardwareData.coolers.filter((c) => c.type === 'aio').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.radiator_spec.size_mm}mm / {c.radiator_spec.total_thickness_mm}mm
              </option>
            ))}
          </optgroup>
        </select>
        <label htmlFor="sel-gpu">{t('field.gpu')}</label>
        <select id="sel-gpu" value={gpu.id} onChange={(e) => handleGpuChange(e.target.value)}>
          {hardwareData.gpus.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <label htmlFor="sel-fan">{t('field.fan')}</label>
        <select id="sel-fan" value={fanModel?.id ?? ''} onChange={(e) => handleFanModelChange(e.target.value || null)}>
          <option value="">{t('hw.fanDefault')}</option>
          {hardwareData.fans.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
        <label htmlFor="sel-psu">{t('field.psu')}</label>
        <select id="sel-psu" value={psu.id} onChange={(e) => handlePsuChange(e.target.value)}>
          {hardwareData.psus.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
  );
  const optimizer=<Optimizer input={job.input} locale={locale} apply={(c,id)=>{handleApplySuggestion(c,id);setPanel(null)}} />;
  const jump = <button className="ao-jump" onClick={()=>isDesktop?document.getElementById('optimizer')?.scrollIntoView({block:'start'}):setPanel('optimize')}>{!isDesktop&&<Icon name="optimize"/>}{optimizerLabels(locale).run}{isDesktop?' ↓':''}</button>;
  const canvasPanel = (
    <CaseCanvas
      panel={panel} setPanel={setPanel} desktop={isDesktop} focus={focus} setFocus={setFocus}
      share={handleShare} pause={handleTogglePause}
      canvasRef={canvasElRef}
      data={hardwareData}
      pcCase={pcCase}
      cpu={cpu}
      gpu={gpu}
      cooler={cooler}
      fanModel={fanModel}
      psu={psu}
      config={config}
      flowThermal={job.thermal}
      thermal={thermal}
      locale={locale}
      paused={paused}
      selectedFanId={selectedFanId}
      mountOptions={mountOptions}
      onSelectFan={setSelectedFanId}
      delta={delta}
      onSlotFan={(fc,value)=>setConfig(c=>selectSlotFan(c,hardwareData,fc,value))}
      onCycleFan={handleCycleFan}
      onSetFanState={handleSetFanState}
      onSetFanRpm={handleSetFanRpm}
      onSetAllFansRpm={handleSetAllFansRpm}
      onSetAioRpm={handleAioRpmChange}
      onSetAioFanMode={handleAioFanModeChange}
      onAioZoneChange={handleAioZoneChange}
      onToggleAirDirection={handleToggleAirDirection}
      onResetFans={handleResetFans}
      onCaseChange={handleCaseChange}
      onCpuChange={handleCpuChange}
      onCoolerChange={handleCoolerChange}
      onGpuChange={handleGpuChange}
      onFanModelChange={handleFanModelChange}
      onPsuChange={handlePsuChange}
    />
  );

  const resultPanel = (
    <ResultPanel
      pcCase={pcCase}
      cpu={cpu}
      gpu={gpu}
      cooler={cooler}
      psu={psu}
      config={config}
      thermal={thermal}
      compatIssues={compatIssues}
      pending={pending}
      advice={advice}
      sections={sidebarSections}
      onApplySuggestion={handleApplySuggestion}
      locale={locale}
      adsGranted={adsGranted}
    />
  );

  return (
    <div className="studio relative flex min-h-screen flex-col" data-focus={focus}>
      {isDesktop&&controls}
      <Header panel={panel} setPanel={setPanel} desktop={isDesktop}
        locale={locale}
        onLocaleChange={handleLocaleChange}
        onOpenIntro={openIntro}
        onShare={() => void handleShare()}
        onExport={() => void handleExport()}
        exporting={exporting}
        paused={paused}
        onTogglePause={handleTogglePause}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 sm:px-5 lg:py-6">
        {isDesktop ? (
          <div className="grid grid-cols-[var(--sidebar-width)_minmax(0,1fr)_var(--sidebar-width)] items-start gap-4 [--sidebar-width:clamp(270px,23vw,380px)] xl:gap-5">
            <div className="nice-scroll sticky top-[76px] max-h-[calc(100vh-96px)] overflow-y-auto [scrollbar-gutter:stable]">{configPanel}</div>
            <div className="mx-auto w-full min-w-0 max-w-[780px]">{jump}{canvasPanel}</div>
            <div className="nice-scroll sticky top-[76px] max-h-[calc(100vh-96px)] overflow-y-auto [scrollbar-gutter:stable]">{resultPanel}</div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[780px] space-y-3">
            {canvasPanel}{jump}
            <nav className="dock" aria-label={t('config.title')}>
              {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key=>
                <button key={key} data-tab={key} aria-haspopup="dialog" onClick={()=>setPanel(key)}>
                  <Icon name={key}/>{tabs[key]}
                  {key==='results'&&thermal.diagnostics.some(d=>d.severity==='danger')&&<i/>}
                </button>)}
            </nav>
            <Sheet open={panel==='config'||panel==='results'} close={()=>setPanel(null)}
              title={panel==='config'?tabs.config:tabs.results} summary={summary}>
              {controls}
              {mobileTab === 'config' ? configPanel : resultPanel}
            </Sheet>
            <Sheet open={panel==='optimize'} close={()=>setPanel(null)} title={tabs.optimize} summary={summary}>
              {optimizer}
            </Sheet>
          </div>
        )}
        {isDesktop&&optimizer}
        <Learn locale={locale} />
        {/* Selected-parts purchase links: only at the very bottom of the page (full width, above the footer). */}
        <SelectedPartsCard slots={thermal.fans} pcCase={pcCase} cpu={cpu} gpu={gpu} cooler={cooler} fan={fanModel} psu={psu} locale={locale} />
      </main>

      <footer className="mt-2">
        <div className="mx-auto w-full max-w-[1600px] px-3 pb-4 sm:px-5">
          <AdSlot slot="footer" locale={locale} adsGranted={adsGranted} />
          <nav
            aria-label={t('explore.label')}
            className="mt-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-medium"
          >
            {(
              [
                ['guides', 'explore.guides', '/guides/'],
                ['cases', 'explore.cases', '/cases/'],
                ['coolers', 'explore.coolers', '/coolers/'],
                ['cpus', 'explore.cpus', '/cpus/'],
                ['gpus', 'explore.gpus', '/gpus/'],
                ['fans', 'explore.fans', '/fans/'],
                ['psus', 'explore.psus', '/psus/'],
              ] as const
            ).map(([id, key, href]) => (
              <a
                key={id}
                href={`${LOCALE_PREFIX[locale]}${href}`}
                data-explore-link={id}
                className="rounded px-0.5 py-0.5 text-slate-400 underline-offset-4 transition-colors hover:text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300/70"
              >
                {t(key)}
              </a>
            ))}
          </nav>
          <nav
            aria-label={t('info.nav.label')}
            className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-medium"
          >
            {INFO_PAGE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                data-info-page={id}
                onClick={() => openInfo(id)}
                className="rounded px-0.5 py-0.5 text-slate-500 underline-offset-4 transition-colors hover:text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300/70"
              >
                {t(`info.${id}`)}
              </button>
            ))}
            {adsConfigured && (
              <button
                type="button"
                data-consent-manage
                onClick={handleAdsConsentReset}
                className="rounded px-0.5 py-0.5 text-slate-500 underline-offset-4 transition-colors hover:text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-cyan-300/70"
              >
                {t('consent.manage')}
              </button>
            )}
          </nav>
          <p className="mt-1.5 text-center text-[10.5px] text-slate-600">{t('footer.disclaimer')}</p>
          <p className="mt-0.5 text-center text-[10px] text-slate-700" data-autosave-note>
            {t('footer.autosave')}
          </p>
          {AMAZON_TRACKING_ID.trim().length > 0 && (
            <p className="mt-0.5 text-center text-[10px] text-slate-700" data-affiliate-disclosure>
              {t('footer.affiliate')}
            </p>
          )}
        </div>
      </footer>

      <IntroPopup open={introOpen} locale={locale} onClose={closeIntro} />

      {infoPage && <InfoPage page={infoPage} locale={locale} onClose={closeInfo} />}

      {showAdsConsent && (
        <AdsConsent locale={locale} onChoose={handleAdsConsent} onOpenPrivacy={() => openInfo('privacy')} />
      )}

      {toast && (
        <div
          key={toast.id}
          role="status"
          className="toast-pop flex max-w-[92vw] items-center gap-2 rounded-full border border-cyan-300/30 bg-[#0a1628]/95 px-4 py-2.5 text-[13px] font-medium text-cyan-50 shadow-2xl shadow-black/60 backdrop-blur"
        >
          <span className="grid h-4 w-4 place-items-center rounded-full bg-cyan-400/20 text-cyan-300">
            <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 10.5 8.3 14l7.2-8" />
            </svg>
          </span>
          {toast.text}
        </div>
      )}

    </div>
  );
}
