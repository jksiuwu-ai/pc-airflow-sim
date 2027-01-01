import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
// Engine verification suite (`npm run verify`) — pure Node, no browser needed.
import {
  getCase,
  getCooler,
  getFan,
  getPsu,
  hardwareData,
  validateHardwareData,
} from '../src/data/index';
import type { AioCooler, AirCooler, Cooler, FanModel, FanState, PcCase, Psu, SimConfig, ThermalResult } from '../src/types/hardware';
import { recommendedFanForCase } from '../src/components/SelectedPartsCard';
import {
  checkCompatibility,
  evaluateRadiatorMounts,
  getMountOption,
  pickDefaultMountZone,
} from '../src/engine/compatibility';
import { computeThermal, exhaustRecircWeight } from '../src/engine/thermalCalc';
import {
  changeCase,
  changeCooler,
  createDefaultConfig,
  resetFansToDefaults,
  resolveBuild,
  sanitizeConfig,
  setTopGlassMode,
} from '../src/engine/build';
import { buildGeometry, buildRadiatorTargets, nearestRadiatorTarget } from '../src/engine/geometry';
import { AirflowSimulation, buildFlowField, isSolidAt, sampleFlow, sampleHeat } from '../src/engine/airflowSim';
import { CFD_EXT_MARGIN, CFD_HEAT_PER_WATT, CFD_HEAT_REF_ROWS, buildCfdMask, packCfdSnapshot } from '../src/engine/cfd/maskBuilder';
import { CpuLbmSolver } from '../src/engine/cfd/lbmSolver';
import { CfdClient } from '../src/engine/cfd/cfdClient';
import {
  CFD_HEAT_REF,
  CFD_VEL_TO_SIM,
  DEFAULT_CFD_PARAMS,
  quietNaNCheck,
  type CfdMask,
} from '../src/engine/cfd/cfdTypes';
import { adviseFanConfigs, scoreThermal } from '../src/engine/advisor';
import { decodeShareHash, encodeShareHash } from '../src/utils/shareState';
import { translations } from '../src/i18n/translations';
import { CONTACT_EMAIL, CF_BEACON_TOKEN, OG_IMAGE_PATH, SITE_URL, siteUrl } from '../src/config/site';
import { INFO_PAGES, INFO_PAGE_IDS, formatInfoDate, parseInfoPage, type InfoPageId } from '../src/content/infoPages';
import { getTrackedEvents, initAnalytics, resetAnalyticsForTests, track } from '../src/utils/analytics';
import type { Locale } from '../src/types/hardware';
import {
  ADSENSE_CLIENT,
  ADSENSE_SLOTS,
  AFFILIATE_OFFERS,
  HOUSE_AD_ENABLED,
  getActiveAffiliateOffers,
  isAdsenseConfigured,
  isAdsenseSlotConfigured,
  merchantFromUrl,
  resolveAdPlacement,
  sponsorshipMailto,
} from '../src/config/monetization';
import { ADS_CONSENT_KEY, clearAdsConsent, readAdsConsent, writeAdsConsent } from '../src/utils/consent';
import { LOCALES, LOCALE_HOME, LOCALE_HTML_LANG, LOCALE_PREFIX, OG_LOCALE } from '../src/i18n/locales';
import {
  AMAZON_MARKETPLACE,
  AMAZON_MERCHANT,
  AMAZON_TRACKING_ID,
  HARDWARE_OFFERS,
  buildSelectedBuildOffers,
  buildSelectedPartOffer,
  type HardwareOfferCategory,
} from '../src/config/hardwareOffers';
import { loadAdsenseScript, requestAdsenseFill, resetAdsenseLoaderForTests } from '../src/utils/ads';
import { generateSite } from './content/generate';
import { stripHtml, type HubKind } from './content/html';
import { GUIDES } from './content/guides';
import { evaluateRadiatorMounts } from '../src/engine/compatibility';
import { CANVAS_HUD_TOP, CANVAS_PAD, computeCanvasLayout, tempHudLayout } from '../src/components/canvas/renderer';
import { HOME_EXPLORE } from '../src/content/homeExplore';
import { SAVED_CONFIG_KEY, clearSavedConfig, readSavedConfig, writeSavedConfig } from '../src/utils/savedConfig';

let passed = 0;
function check(name: string, cond: boolean, extra?: string): void {
  assert.ok(cond, `FAILED: ${name}${extra ? ` (${extra})` : ''}`);
  passed++;
  console.log(`  ✓ ${name}${extra ? `  → ${extra}` : ''}`);
}
function section(title: string): void {
  console.log(`\n── ${title} ──`);
}

const data = hardwareData;
const defaultCfg = createDefaultConfig(data);

function make(
  patch: Partial<SimConfig> & { caseId?: string; coolerId?: string },
): { cfg: SimConfig; thermal: ThermalResult; pcCase: PcCase; cooler: Cooler } {
  // Mirror the app's state transitions: switching case/cooler resets fans & mounts to that hardware's defaults.
  let base = defaultCfg;
  if (patch.caseId && patch.caseId !== base.caseId) base = changeCase(base, data, patch.caseId);
  if (patch.coolerId && patch.coolerId !== base.coolerId) base = changeCooler(base, data, patch.coolerId);
  const cfg = sanitizeConfig({ ...base, ...patch }, data);
  const build = resolveBuild(data, cfg);
  const thermal = computeThermal({ ...build, config: cfg });
  return { cfg, thermal, pcCase: build.pcCase, cooler: build.cooler };
}

function tempFormulaCheck(label: string, cfg: SimConfig, thermal: ThermalResult): void {
  const b = resolveBuild(data, cfg);
  const p=thermal.physics;
  assert.ok(Math.abs(p.heatError)<1e-6 && Math.abs(p.residual)<0.1,label+' heat and mass closure');
  for(const [w,target,t,raw,cap,limited] of [
    [thermal.power_cpu_w,p.requestedCpu,thermal.cpu_temp_c,thermal.cpu_temp_raw_c,b.cpu.thermal_spec.tj_max_c,thermal.cpu_throttled],
    [thermal.power_gpu_w,p.requestedGpu,thermal.gpu_temp_c,thermal.gpu_temp_raw_c,b.gpu.thermal_spec.tj_max_c,thermal.gpu_throttled]
  ] as const){
    assert.ok(w<=target&&w>=0&&t<=cap&&t>=cfg.ambientC,label);
    // raw is the full-load baseline. Either chip reducing power can cool the other.
    if(!limited)assert.ok(w===target&&(!thermal.cpu_throttled&&!thermal.gpu_throttled?Math.abs(t-raw)<1e-8:true),label);
    else assert.ok(w<target||t===cap,label);
  }
  passed++;
}

// ===========================================================================
section('1. Data integrity (4 JSON files, 20 entries each)');
const dataIssues = validateHardwareData();
check('validateHardwareData() returns no issues', dataIssues.length === 0);
if (dataIssues.length) console.log(dataIssues);
check('20 cases', data.cases.length === 20);
check('20 coolers (10 air + 10 aio)', data.coolers.length === 20 && data.coolers.filter((c) => c.type === 'air').length === 10 && data.coolers.filter((c) => c.type === 'aio').length === 10);
check('20 CPUs', data.cpus.length === 20);
check('20 GPUs', data.gpus.length === 20);

section('1b. Hardware lists sorted by display name (A → Z)');
{
  const isSorted = (arr: Array<{ name: string }>): boolean => {
    const names = arr.map((x) => x.name);
    return JSON.stringify(names) === JSON.stringify([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  };
  check('cases sorted by name', isSorted(data.cases));
  check('coolers sorted by name', isSorted(data.coolers));
  check('CPUs sorted by name', isSorted(data.cpus));
  check('GPUs sorted by name', isSorted(data.gpus));
  check('air & AIO cooler subgroups each sorted by name', isSorted(data.coolers.filter((c) => c.type === 'air')) && isSorted(data.coolers.filter((c) => c.type === 'aio')));
  const def = createDefaultConfig(data);
  check('default build stays O11 Vision Compact + 9800X3D + LF3 360 + RTX 5080 after sorting', def.caseId === 'lian_li_o11_vision_compact' && def.cpuId === 'amd_9800x3d' && def.coolerId === 'arctic_lf3_360' && def.gpuId === 'rtx_5080');
  console.log(`    first case: "${data.cases[0].name}" · first cooler: "${data.coolers[0].name}" · first CPU: "${data.cpus[0].name}" · first GPU: "${data.gpus[0].name}"`);
}

section('2. i18n dictionary parity (en / zh-HK / ja / ko)');
const enKeys = Object.keys(translations.en).sort();
const zhKeys = Object.keys(translations['zh-HK']).sort();
const jaKeys = Object.keys(translations.ja).sort();
const koKeys = Object.keys(translations.ko).sort();
check(
  'en, zh-HK, ja and ko have identical key sets',
  JSON.stringify(enKeys) === JSON.stringify(zhKeys) && JSON.stringify(enKeys) === JSON.stringify(jaKeys) && JSON.stringify(enKeys) === JSON.stringify(koKeys),
  `${enKeys.length} keys`,
);
check(
  'no empty translations and identical {placeholder} sets across all four dictionaries',
  (['en', 'zh-HK', 'ja', 'ko'] as Locale[]).every((loc) =>
    Object.values(translations[loc]).every((v) => typeof v === 'string' && v.trim().length > 0) &&
    enKeys.every((k) => {
      const ph = (s: string): string => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');
      return ph(translations[loc][k]) === ph(translations.en[k]);
    }),
  ),
);

// ===========================================================================
section('3. Edge case: Antec C5 ARGB + Noctua NH-D15 G2 (height warning)');
{
  const pcCase = getCase('antec_c5_argb')!;
  const cooler = getCooler('noctua_nh_d15_g2') as AirCooler;
  const gpu = data.gpus.find((g) => g.id === 'rtx_5090')!;
  const { cfg, thermal } = make({ caseId: 'antec_c5_argb', coolerId: 'noctua_nh_d15_g2', gpuId: 'rtx_5090', load: 'stress' });
  const compat = checkCompatibility(pcCase, cooler, gpu, [], null);
  console.log('    compat:', JSON.stringify(compat.map((i) => ({ code: i.code, sev: i.severity, ...i.params }))));
  check('height issue emitted', compat.some((i) => i.code === 'compat.cooler_height'));
  check('height issue is yellow warning (over 8mm ≤ 10mm)', compat.find((i) => i.code === 'compat.cooler_height')!.severity === 'warning');
  check('168mm > 160mm by 8mm', compat[0].params.height === 168 && compat[0].params.max === 160 && compat[0].params.over === 8);
  check('thermal computed OK', thermal.cpu_temp_c > 50 && thermal.cpu_temp_c <= 95);
  console.log(`    T_CPU=${thermal.cpu_temp_c.toFixed(1)}°C T_GPU=${thermal.gpu_temp_c.toFixed(1)}°C case=${thermal.case_avg_temp_c.toFixed(1)}°C`);
}

// ===========================================================================
section('4. Edge case: Fractal North + Arctic LF3 360 (top impossible → auto front)');
{
  const north = getCase('fractal_design_north')!;
  const lf3 = getCooler('arctic_lf3_360') as AioCooler;
  const options = evaluateRadiatorMounts(north, lf3, false);
  const top = getMountOption(options, 'top')!;
  const front = getMountOption(options, 'front')!;
  console.log('    mounts:', options.map((o) => `${o.zone}:${o.status}${o.reason ? '(' + o.reason + ')' : ''} over=${o.over_mm} remaining=${o.remaining_mm}`).join(' | '));
  check('top height unsupported (only 240mm)', !top.available && top.reason === 'size_unsupported' && top.supported_sizes_mm.join() === '240');
  check('front available & 360 supported', front.available && front.bound_slot_ids.join() === 'front_1,front_2,front_3');
  check('front is tight fit (63 vs 65 → 2mm left)', front.status === 'tight' && front.remaining_mm === 2);
  check('pickDefaultMountZone → front', pickDefaultMountZone(options, lf3) === 'front');

  const { cfg, thermal } = make({ caseId: 'fractal_design_north', coolerId: 'arctic_lf3_360' });
  const build = resolveBuild(data, cfg);
  const compat = checkCompatibility(build.pcCase, build.cooler, build.gpu, evaluateRadiatorMounts(build.pcCase, build.cooler as AioCooler, cfg.topGlass), cfg.aioZone);
  check('sanitized config mounts radiator at front', cfg.aioZone === 'front');
  check('front slots bound as radiator fans, top slots untouched', thermal.fans.filter((f) => f.is_radiator).map((f) => f.slot.id).join() === 'front_1,front_2,front_3');
  check('top_1 remains a normal exhaust fan', thermal.fans.find((f) => f.slot.id === 'top_1')!.state === 'exhaust' && !thermal.fans.find((f) => f.slot.id === 'top_1')!.is_radiator);
  check('tight-fit compatibility warning present', compat.some((i) => i.code === 'compat.rad_tight' && i.severity === 'warning'));
  console.log(`    front rad CFM=${thermal.radiator_cfm.toFixed(1)} rows="${thermal.fans.filter((f) => f.is_radiator).map((f) => f.slot.id + ':' + f.effective_cfm.toFixed(1)).join(', ')}"`);
  console.log(`    pressure=${thermal.pressure} (${thermal.pressure_pct.toFixed(0)}%) T_CPU=${thermal.cpu_temp_c.toFixed(1)}°C T_GPU=${thermal.gpu_temp_c.toFixed(1)}°C diag=${thermal.diagnostics.map((d) => d.code).join(',')}`);

  // With zero intake the model must report negative pressure + no intake.
  check('no intake detected → no_intake + negative pressure', thermal.diagnostics.some((d) => d.code === 'diag.no_intake') && thermal.pressure === 'negative');

  // Switch radiator to intake → CPU intake near ambient, GPU intake gets CPU waste heat.
  const intakeCfg = sanitizeConfig({ ...cfg, aioFanMode: 'intake' }, data);
  const tIn = computeThermal({ ...resolveBuild(data, intakeCfg), config: intakeCfg });
  check('front intake radiator → CPU intake near ambient', tIn.dT_cpu_intake_c < 0.5);
  check('front intake radiator dumps CPU heat into GPU intake', tIn.cpu_dump_to_gpu_c > 0.5 && tIn.dT_gpu_intake_c > tIn.dT_negative_recirc_c);
  check('aio_intake_heats_gpu diagnostic raised', tIn.diagnostics.some((d) => d.code === 'diag.aio_intake_heats_gpu'));
  console.log(`    intake mode: dT_CPU_in=${tIn.dT_cpu_intake_c.toFixed(2)} dT_GPU_in=${tIn.dT_gpu_intake_c.toFixed(2)} (cpu dump +${tIn.cpu_dump_to_gpu_c.toFixed(2)}) T_CPU=${tIn.cpu_temp_c.toFixed(1)} T_GPU=${tIn.gpu_temp_c.toFixed(1)}`);
}

// ===========================================================================
section('5. Edge case: O11 Vision Compact glass-top mode');
{
  const o11 = getCase('lian_li_o11_vision_compact')!;
  const lf3 = getCooler('arctic_lf3_360') as AioCooler;
  check('default AIO mount is top', defaultCfg.aioZone === 'top');
  const tBefore = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });

  const cfgGlass = setTopGlassMode(defaultCfg, data, true);
  check('glass top enabled', cfgGlass.topGlass === true);
  check('AIO automatically remounted from top → side', cfgGlass.aioZone === 'side');
  const options = evaluateRadiatorMounts(o11, lf3, true);
  const topOpt = getMountOption(options, 'top')!;
  const sideOpt = getMountOption(options, 'side')!;
  check('top mount unavailable due to glass (reason top_glass_disabled)', !topOpt.available && topOpt.reason === 'top_glass_disabled');
  check('side mount available & ok', sideOpt.available && sideOpt.status === 'ok');
  check('bottom mount is conflict (+3mm over 60mm)', getMountOption(options, 'bottom')!.status === 'conflict' && getMountOption(options, 'bottom')!.over_mm === 3);

  const bGlass = resolveBuild(data, cfgGlass);
  const tGlass = computeThermal({ ...bGlass, config: cfgGlass });
  const topFans = tGlass.fans.filter((f) => f.slot.zone === 'top');
  check('all 3 top slots disabled & 0 CFM', topFans.length === 3 && topFans.every((f) => f.disabled && f.effective_cfm === 0));
  check('side slots now bound to radiator', tGlass.fans.filter((f) => f.is_radiator).map((f) => f.slot.id).join() === 'side_1,side_2,side_3');
  check('glass-top diagnostic present', tGlass.diagnostics.some((d) => d.code === 'diag.glass_top_mode'));
  check('temperatures changed vs mesh-top baseline', Math.abs(tGlass.cpu_temp_c - tBefore.cpu_temp_c) > 0.05 || Math.abs(tGlass.gpu_temp_c - tBefore.gpu_temp_c) > 0.05);
  console.log(`    mesh top : CPU ${tBefore.cpu_temp_c.toFixed(1)}°C GPU ${tBefore.gpu_temp_c.toFixed(1)}°C intake ${tBefore.total_intake_cfm.toFixed(1)} exhaust ${tBefore.total_exhaust_cfm.toFixed(1)} ${tBefore.pressure}`);
  console.log(`    glass top: CPU ${tGlass.cpu_temp_c.toFixed(1)}°C GPU ${tGlass.gpu_temp_c.toFixed(1)}°C intake ${tGlass.total_intake_cfm.toFixed(1)} exhaust ${tGlass.total_exhaust_cfm.toFixed(1)} ${tGlass.pressure} (${tGlass.diagnostics.map((d) => d.code).join(',')})`);
  check('tampered state (AIO top + glass) is repaired to side', sanitizeConfig({ ...cfgGlass, aioZone: 'top' }, data).aioZone === 'side');

  // Toggling glass off keeps the AIO where it was remounted (side) — still valid.
  const cfgBack = setTopGlassMode(cfgGlass, data, false);
  check('glass off → top fans re-enabled, AIO stays side', cfgBack.topGlass === false && cfgBack.aioZone === 'side');
  const tBack = computeThermal({ ...resolveBuild(data, cfgBack), config: cfgBack });
  check('top fans active again', tBack.fans.filter((f) => f.slot.zone === 'top').every((f) => !f.disabled && f.effective_cfm > 0));

  // Glass-mode AIO 240 and other cases without glass support
  const cfg240 = setTopGlassMode(sanitizeConfig({ ...defaultCfg, coolerId: 'arctic_lf3_240' }, data), data, true);
  check('LF3 240 on O11 glass top → side (bottom too thick)', cfg240.aioZone === 'side');
  const northCfg = changeCase(defaultCfg, data, 'fractal_design_north');
  check('non-glass case ignores glass flag', setTopGlassMode(northCfg, data, true).topGlass === false);
}

// ===========================================================================
section('6. Radiator thickness conflict matrix (63 mm LF3 vs 55 mm slots etc.)');
{
  const lf3 = getCooler('arctic_lf3_360') as AioCooler;
  const casesToTest: Array<[string, string, string]> = [
    ['antec_c5_argb', 'bottom', 'conflict'],
    ['lian_li_o11_vision_compact', 'bottom', 'conflict'],
    ['nzxt_h6_flow', 'top', 'conflict'],
    ['lian_li_a3_matx', 'top', 'conflict'],
    ['lian_li_a3_matx', 'side', 'conflict'],
    ['lian_li_o11_vision_compact', 'top', 'ok'],
    ['fractal_design_north', 'front', 'tight'],
  ];
  for (const [caseId, zone, expected] of casesToTest) {
    const pcCase = getCase(caseId)!;
    const opt = getMountOption(evaluateRadiatorMounts(pcCase, lf3, false), zone as never)!;
    console.log(`    ${caseId.padEnd(28)} ${zone.padEnd(6)} status=${opt.status.padEnd(9)} over=${opt.over_mm} remaining=${opt.remaining_mm} available=${opt.available}`);
    check(`${caseId} + LF3 360 @${zone} → ${expected}`, opt.status === expected && opt.available);
  }

  // Antec bottom (+8mm over 55) → red danger conflict card when selected
  {
    const b = make({ caseId: 'antec_c5_argb', coolerId: 'arctic_lf3_360', aioZone: 'bottom' });
    const compat = checkCompatibility(b.pcCase, b.cooler, data.gpus.find((g) => g.id === 'rtx_5080')!, evaluateRadiatorMounts(b.pcCase, b.cooler as AioCooler, false), 'bottom');
    console.log('    Antec bottom compat:', JSON.stringify(compat.map((i) => ({ code: i.code, sev: i.severity, over: i.params.over, max: i.params.max }))));
    check('Antec C5 + LF3 360 @bottom → danger rad_conflict (+8mm vs 55mm)', compat.some((i) => i.code === 'compat.rad_conflict' && i.severity === 'danger' && i.params.over === 8 && i.params.max === 55));
    // Antec side: 360 not in [240, 280] → unavailable
    const side = getMountOption(evaluateRadiatorMounts(getCase('antec_c5_argb')!, lf3, false), 'side')!;
    check('Antec C5 side mount rejects 360mm (size)', !side.available && side.reason === 'size_unsupported');
  }
  // O11 bottom +3mm → yellow warning
  {
    const b = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', aioZone: 'bottom' });
    const compat = checkCompatibility(b.pcCase, b.cooler, data.gpus.find((g) => g.id === 'rtx_5080')!, evaluateRadiatorMounts(b.pcCase, b.cooler as AioCooler, false), 'bottom');
    check('O11 + LF3 360 @bottom → warning rad_conflict (+3mm)', compat.some((i) => i.code === 'compat.rad_conflict' && i.severity === 'warning' && i.params.over === 3));
  }
  // H6 Flow + LF3 360: only top, +3 over 60 → selectable with yellow warning
  {
    const cfg = sanitizeConfig({ ...defaultCfg, caseId: 'nzxt_h6_flow', coolerId: 'arctic_lf3_360' }, data);
    check('H6 Flow + LF3 360 auto-picks top (only mount)', cfg.aioZone === 'top');
    const b = resolveBuild(data, cfg);
    const compat = checkCompatibility(b.pcCase, b.cooler, b.gpu, evaluateRadiatorMounts(b.pcCase, b.cooler as AioCooler, false), cfg.aioZone);
    check('H6 Flow top conflict is yellow warning', compat.some((i) => i.code === 'compat.rad_conflict' && i.severity === 'warning'));
    const cfgOk = sanitizeConfig({ ...defaultCfg, caseId: 'nzxt_h6_flow', coolerId: 'nzxt_kraken_elite_360' }, data);
    const bOk = resolveBuild(data, cfgOk);
    const compatOk = checkCompatibility(bOk.pcCase, bOk.cooler, bOk.gpu, evaluateRadiatorMounts(bOk.pcCase, bOk.cooler as AioCooler, false), cfgOk.aioZone);
    check('H6 Flow + Kraken 360 (53mm ≤ 60mm) → no compat issues', compatOk.length === 0);
  }
  // A3-mATX + LF3 360 → side default (5mm over), top 8mm over
  {
    const a3 = getCase('lian_li_a3_matx')!;
    const opts = evaluateRadiatorMounts(a3, lf3, false);
    check('A3-mATX + LF3 360 picks side (smaller overrun 5 < 8)', pickDefaultMountZone(opts, lf3) === 'side' && getMountOption(opts, 'side')!.over_mm === 5);
  }
  // Every 55 mm-limit slot with LF3 360 (63 mm) → over 8 exactly (tolerance boundary, still mountable)
  {
    const tight = evaluateRadiatorMounts(getCase('lian_li_a3_matx')!, lf3, false).filter((o) => o.max_thickness_mm === 55);
    check('63mm in 55mm slot → over 8mm, still available with conflict', tight.length === 1 && tight[0].over_mm === 8 && tight[0].available && tight[0].status === 'conflict');
  }
  // LF3 240 (63mm total, 2 fans) on Antec side: fits (75mm, 240 supported), bound slots side_1..2
  {
    const lf240 = getCooler('arctic_lf3_240') as AioCooler;
    const opt = getMountOption(evaluateRadiatorMounts(getCase('antec_c5_argb')!, lf240, false), 'side')!;
    check('Antec C5 side + LF3 240 fits (63 ≤ 75), binds side_1 & side_2 only', opt.available && opt.status === 'ok' && opt.bound_slot_ids.join() === 'side_1,side_2');
    const b = make({ caseId: 'antec_c5_argb', coolerId: 'arctic_lf3_240', aioZone: 'side', aioRpmPct: 100 });
    const bound = b.thermal.fans.filter((f) => f.is_radiator);
    const side3 = b.thermal.fans.find((f) => f.slot.id === 'side_3')!;
    check('LF3 240 two equal fans, below free flow under radiator load',bound.length===2&&bound.every(f=>f.max_cfm===112.6/2&&f.effective_cfm>0&&f.effective_cfm<f.max_cfm)&&bound[0].effective_cfm===bound[1].effective_cfm);
    check('unbound side_3 keeps its own intake state', !side3.is_radiator && side3.state === 'intake');
    console.log(`    240 side bound CFM=${b.thermal.radiator_cfm.toFixed(1)} side_3 normal CFM=${side3.effective_cfm.toFixed(1)}`);
  }
}

// ===========================================================================
section('7. GPU length clearance matrix (all 20 GPUs × 20 cases)');
{
  const violations: string[] = [];
  const tight: string[] = [];
  for (const c of data.cases) {
    for (const g of data.gpus) {
      const issues = checkCompatibility(c, getCooler('deepcool_ak400')!, g, [], null);
      if (issues.some((i) => i.code === 'compat.gpu_length')) violations.push(`${c.id}+${g.id}`);
      if (issues.some((i) => i.code === 'compat.gpu_length_tight')) tight.push(`${c.id}+${g.id}`);
    }
  }
  console.log('    clearance violations:', violations.sort().join(', ') || '(none)');
  console.log('    tight GPU fits:', tight.sort().join(', ') || '(none)');
  const expectedViolations = ['asus_prime_ap201+rtx_5080', 'asus_prime_ap201+rtx_4090', 'asus_prime_ap201+rtx_5090'].sort();
  check('only ASUS Prime AP201 (338 mm limit) rejects RTX 5090 / 4090 / 5080', JSON.stringify([...violations].sort()) === JSON.stringify(expectedViolations));
  const expectedTight = [
    'asus_prime_ap201+rtx_4080_super',
    'corsair_4000d_airflow+rtx_5090',
    'fractal_design_north+rtx_4090',
    'fractal_design_north+rtx_5090',
  ].sort();
  check('tight-fit warnings: RTX 5090 (5mm left in 4000D) & 4090 (5mm in North), RTX 4080 SUPER (2mm in AP201)', JSON.stringify([...tight].sort()) === JSON.stringify(expectedTight));
  const issuesGpu = checkCompatibility(getCase('fractal_design_north')!, getCooler('deepcool_ak400')!, data.gpus.find((g) => g.id === 'rtx_5090')!, [], null);
  check('North + RTX 5090 → yellow tight GPU warning', issuesGpu.some((i) => i.code === 'compat.gpu_length_tight' && i.severity === 'warning' && i.params.remaining === 0));
  const issuesNew = checkCompatibility(getCase('asus_prime_ap201')!, getCooler('deepcool_ak400')!, data.gpus.find((g) => g.id === 'rtx_4080_super')!, [], null);
  check('AP201 + RTX 4080 SUPER (336 ≤ 338) → yellow tight fit, remaining 2 mm', issuesNew.some((i) => i.code === 'compat.gpu_length_tight' && i.severity === 'warning' && i.params.remaining === 2));
  // Synthetic check: a huge card triggers danger (engine rule itself)
  const bigGpu = { ...data.gpus[0], dimensions_mm: { ...data.gpus[0].dimensions_mm, length: 500 } };
  const bigIssues = checkCompatibility(getCase('nzxt_h6_flow')!, getCooler('deepcool_ak400')!, bigGpu, [], null);
  check('synthetic 500mm GPU → red danger gpu_length', bigIssues.some((i) => i.code === 'compat.gpu_length' && i.severity === 'danger'));
}

// ===========================================================================
section('8. Air-cooler airflow diagnostics & derate');
{
  // O11 default fan layout is tuned for a top exhaust AIO; with an air tower the
  // top_2/top_3 exhausts steal cool intake air → warning is expected.
  const o11AirDefault = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'noctua_nh_d15_g2', load: 'gaming', gpuId: 'rtx_5080' });
  check('O11 default fans + R→L tower → top_steal_tower warning (as designed)', o11AirDefault.thermal.diagnostics.some((d) => d.code === 'diag.top_steal_tower' && d.severity === 'warn'));
  console.log(`    O11 default fans + NH-D15 G2: top_steal p=${o11AirDefault.thermal.derate_breakdown.top_steal.toFixed(3)} derate=${o11AirDefault.thermal.derate_factor.toFixed(3)}`);

  // clean baseline: O11 + NH-D15 G2 right→left, top slots off, default side/bottom intakes + rear exhaust
  const baseCfg = sanitizeConfig({
    ...o11AirDefault.cfg,
    fans: {
      ...o11AirDefault.cfg.fans,
      top_1: { state: 'none', rpm_pct: 0 },
      top_2: { state: 'none', rpm_pct: 0 },
      top_3: { state: 'none', rpm_pct: 0 },
    },
  }, data);
  const base = { cfg: baseCfg, thermal: computeThermal({ ...resolveBuild(data, baseCfg), config: baseCfg }) };
  console.log('    clean baseline diag:', base.thermal.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', '));
  console.log(`    intake=${base.thermal.total_intake_cfm.toFixed(1)} exhaust=${base.thermal.total_exhaust_cfm.toFixed(1)} derate=${base.thermal.derate_factor.toFixed(3)} dT_cpu_in=${base.thermal.dT_cpu_intake_c.toFixed(2)} dT_gpu_in=${base.thermal.dT_gpu_intake_c.toFixed(2)} CPU=${base.thermal.cpu_temp_c.toFixed(1)} GPU=${base.thermal.gpu_temp_c.toFixed(1)}`);
  check('clean baseline: derate=1, positive-pressure green light, all diagnostics ok', base.thermal.derate_factor === 1 && base.thermal.pressure === 'positive' && base.thermal.diagnostics.every((d) => d.severity === 'ok') && base.thermal.diagnostics.some((d) => d.code === 'diag.all_good'));
  check('baseline: GPU flow-through raises CPU intake (ft contribution > 0)', base.thermal.gpu_plume_to_cpu_c > 0.5);

  // top steal: top_2 & top_3 exhaust, top_1 none
  const topStealCfg = sanitizeConfig({
    ...base.cfg,
    fans: {
      ...base.cfg.fans,
      top_1: { state: 'none', rpm_pct: 0 },
      top_2: { state: 'exhaust', rpm_pct: 65 },
      top_3: { state: 'exhaust', rpm_pct: 65 },
    },
  }, data);
  const topSteal = computeThermal({ ...resolveBuild(data, topStealCfg), config: topStealCfg });
  check('top-front exhaust stealing tower intake detected', topSteal.diagnostics.some((d) => d.code === 'diag.top_steal_tower') && topSteal.derate_breakdown.top_steal > 0.01);
  check('top steal lowers derate factor & raises CPU intake', topSteal.derate_factor < base.thermal.derate_factor);
  check('rearward top fan excluded from tower stealing',Math.abs(topSteal.derate_breakdown.top_steal-.18*topSteal.fans.filter(f=>['top_2','top_3'].includes(f.slot.id)).reduce((n,f)=>n+f.effective_cfm,0)/topSteal.total_intake_cfm)<1e-9);
  console.log(`    top steal: breakdown=${topSteal.derate_breakdown.top_steal.toFixed(3)} derate=${topSteal.derate_factor.toFixed(3)} dT_cpu_in=${topSteal.dT_cpu_intake_c.toFixed(2)} (base ${base.thermal.dT_cpu_intake_c.toFixed(2)})`);

  // adjacent short circuit + top steal: top_1 intake, top_2 exhaust
  const shortCfg = sanitizeConfig({
    ...base.cfg,
    fans: {
      ...base.cfg.fans,
      top_1: { state: 'intake', rpm_pct: 65 },
      top_2: { state: 'exhaust', rpm_pct: 65 },
      top_3: { state: 'none', rpm_pct: 0 },
    },
  }, data);
  const shortT = computeThermal({ ...resolveBuild(data, shortCfg), config: shortCfg });
  check('adjacent intake/exhaust short circuit detected', shortT.diagnostics.some((d) => d.code === 'diag.short_circuit' && d.params?.zone === 'top') && shortT.derate_breakdown.short_circuit > 0);
  check('short circuit loses half the lesser flow', Math.abs(shortT.short_circuit_wasted_cfm-0.5*Math.min(...shortT.fans.filter(f=>['top_1','top_2'].includes(f.slot.id)).map(f=>f.effective_cfm)))<0.01);
  console.log(`    short circuit: wasted=${shortT.short_circuit_wasted_cfm.toFixed(2)} CFM p=${shortT.derate_breakdown.short_circuit.toFixed(3)} derate=${shortT.derate_factor.toFixed(3)}`);

  // rear collision: rear_1 intake while tower is R→L
  const rearCfg = sanitizeConfig({ ...base.cfg, fans: { ...base.cfg.fans, rear_1: { state: 'intake', rpm_pct: 70 } } }, data);
  const rearT = computeThermal({ ...resolveBuild(data, rearCfg), config: rearCfg });
  check('rear intake collides with R→L tower exhaust', rearT.diagnostics.some((d) => d.code === 'diag.rear_vs_tower') && Math.abs(rearT.derate_breakdown.rear_collision - 0.084) < 1e-6);
  console.log(`    rear collision: p=${rearT.derate_breakdown.rear_collision.toFixed(3)} derate=${rearT.derate_factor.toFixed(3)}`);

  // side collision: coolers L→R + default side intakes
  const ltrCfg = sanitizeConfig({ ...base.cfg, airDirection: 'left_to_right' }, data);
  const ltrT = computeThermal({ ...resolveBuild(data, ltrCfg), config: ltrCfg });
  check('L→R tower exhaust collides with side intakes', ltrT.diagnostics.some((d) => d.code === 'diag.side_vs_tower') && ltrT.derate_breakdown.side_collision > 0.01);
  check('L→R tower without a rear intake never claims fresh rear air', !ltrT.bracket.feed && !ltrT.diagnostics.some(d=>d.code==='diag.tower_fresh_rear'));
  const conflict=computeThermal({...resolveBuild(data,ltrCfg),config:{...ltrCfg,fans:{...ltrCfg.fans,rear_1:{state:'exhaust',rpm_pct:80}}}});
  check('rear exhaust competes with reversed tower',conflict.bracket.competition>0&&conflict.diagnostics.some(d=>d.code==='diag.rear_competition'));
  const feed=computeThermal({...resolveBuild(data,rearCfg),config:{...rearCfg,airDirection:'left_to_right'}});
  check('rear intake feeds reversed tower and returns PCIe heat',feed.bracket.feed>0&&feed.bracket.returnedW>0&&feed.bracket.impactC>0);
  console.log(`    L→R: side collision p=${ltrT.derate_breakdown.side_collision.toFixed(3)} dT_cpu_in=${ltrT.dT_cpu_intake_c.toFixed(2)} T_CPU=${ltrT.cpu_temp_c.toFixed(1)}`);
  tempFormulaCheck('L→R tower', ltrCfg, ltrT);
}

// ===========================================================================
section('9. AIO thermal coupling: top exhaust radiator vs intake radiator + RTX 5090 stress');
{
  const topRad = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', aioZone: 'top', aioFanMode: 'exhaust' });
  console.log(`    top exhaust (5090 stress): dT_bulk=${topRad.thermal.dT_bulk_c.toFixed(2)} ft_to_cpu=${topRad.thermal.gpu_plume_to_cpu_c.toFixed(2)} dT_cpu_in=${topRad.thermal.dT_cpu_intake_c.toFixed(2)} dT_gpu_in=${topRad.thermal.dT_gpu_intake_c.toFixed(2)} CPU=${topRad.thermal.cpu_temp_c.toFixed(1)} GPU=${topRad.thermal.gpu_temp_c.toFixed(1)}`);
  console.log('    diag:', topRad.thermal.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', '));
  check('GPU flow-through heat hits the top exhaust radiator', topRad.thermal.gpu_plume_to_cpu_c >= 2.0 && topRad.thermal.diagnostics.some((d) => d.code === 'diag.gpu_heat_top_rad' && d.severity === 'warn'));
  check('top exhaust radiator removes CPU heat directly (Q_cpu_to_air = 0)', topRad.thermal.dT_bulk_c < (topRad.thermal.power_gpu_w * (1 - 0.15)) / (0.569 * 30));
  tempFormulaCheck('top rad', topRad.cfg, topRad.thermal);

  const sideIntake = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', aioZone: 'side', aioFanMode: 'intake', aioRpmPct: 70 });
  console.log(`    side intake (5090 stress): dT_bulk=${sideIntake.thermal.dT_bulk_c.toFixed(2)} cpu_dump_to_gpu=${sideIntake.thermal.cpu_dump_to_gpu_c.toFixed(2)} dT_cpu_in=${sideIntake.thermal.dT_cpu_intake_c.toFixed(2)} dT_gpu_in=${sideIntake.thermal.dT_gpu_intake_c.toFixed(2)} CPU=${sideIntake.thermal.cpu_temp_c.toFixed(1)} GPU=${sideIntake.thermal.gpu_temp_c.toFixed(1)}`);
  console.log('    diag:', sideIntake.thermal.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', '));
  check('side intake radiator → CPU intake near ambient', sideIntake.thermal.dT_cpu_intake_c < 0.3);
  check('side intake radiator dumps CPU heat into GPU intake (+ ≥ 0.6°C → warning)', sideIntake.thermal.cpu_dump_to_gpu_c >= 0.6 && sideIntake.thermal.diagnostics.some((d) => d.code === 'diag.aio_intake_heats_gpu'));
  check('side intake → GPU runs hotter than with top exhaust', sideIntake.thermal.gpu_temp_c > topRad.thermal.gpu_temp_c);
  check('side intake → CPU runs cooler than with top exhaust', sideIntake.thermal.cpu_temp_c < topRad.thermal.cpu_temp_c);
  tempFormulaCheck('side intake', sideIntake.cfg, sideIntake.thermal);

  // Top intake radiator: heated air must be transported downwards into the CPU/GPU zones,
  // not just pool in the top zone (regression: top-mount dump used to vanish).
  const topIntake = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', aioZone: 'top', aioFanMode: 'intake', aioRpmPct: 70 });
  check('top intake radiator dumps CPU heat towards the GPU zone (cpu_dump_to_gpu > 0.3°C)', topIntake.thermal.cpu_dump_to_gpu_c > 0.3, `cpu_dump=${topIntake.thermal.cpu_dump_to_gpu_c.toFixed(2)}°C CPU=${topIntake.thermal.cpu_temp_c.toFixed(1)} GPU=${topIntake.thermal.gpu_temp_c.toFixed(1)}`);
  tempFormulaCheck('top intake', topIntake.cfg, topIntake.thermal);

  // Airflow-dependent AIO resistance: 100% radiator speed must beat 50% by a realistic
  // margin (previously the constant resistance made this almost a no-op).
  const rpm50Cfg = sanitizeConfig({ ...topRad.cfg, aioRpmPct: 50 }, data);
  const rpm50T = computeThermal({ ...resolveBuild(data, rpm50Cfg), config: rpm50Cfg });
  const rpm100Cfg = sanitizeConfig({ ...topRad.cfg, aioRpmPct: 100 }, data);
  const rpm100T = computeThermal({ ...resolveBuild(data, rpm100Cfg), config: rpm100Cfg });
  check('AIO RPM 50% → 100% lowers CPU temp by ≥1°C (airflow-scaled resistance)', rpm100T.cpu_temp_c < rpm50T.cpu_temp_c - 1.0, `50%=${rpm50T.cpu_temp_c.toFixed(1)}°C · 100%=${rpm100T.cpu_temp_c.toFixed(1)}°C`);
  tempFormulaCheck('aio rpm100', rpm100Cfg, rpm100T);

  // 5080 gaming default should not raise the high-power GPU warning
  const defaultT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  console.log(`    default (O11+9800X3D+LF3 360 top+5080 gaming): CPU=${defaultT.cpu_temp_c.toFixed(1)} GPU=${defaultT.gpu_temp_c.toFixed(1)} case=${defaultT.case_avg_temp_c.toFixed(1)} ft_to_cpu=${defaultT.gpu_plume_to_cpu_c.toFixed(2)} diag=${defaultT.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', ')}`);
  check('default build: no warnings, all diagnostics green', defaultT.diagnostics.every((d) => d.severity === 'ok'));
  check('default build values in plausible range', defaultT.cpu_temp_c > 40 && defaultT.cpu_temp_c < 75 && defaultT.gpu_temp_c > 45 && defaultT.gpu_temp_c < 80);
  tempFormulaCheck('default', defaultCfg, defaultT);
}

// ===========================================================================
section('10. Pressure states: none / balanced / negative / positive');
{
  // none: every fan off + AIO rpm 0
  const offFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'none' as const, rpm_pct: 0 }]));
  const noneCfg = sanitizeConfig({ ...defaultCfg, fans: offFans, aioRpmPct: 0, gpuId: 'rtx_5090', load: 'stress' }, data);
  const noneT = computeThermal({ ...resolveBuild(data, noneCfg), config: noneCfg });
  console.log(`    none: pressure=${noneT.pressure} intake=${noneT.total_intake_cfm} exhaust=${noneT.total_exhaust_cfm} CPU=${noneT.cpu_temp_c.toFixed(1)} GPU=${noneT.gpu_temp_c.toFixed(1)} case=${noneT.case_avg_temp_c.toFixed(1)} diag=${noneT.diagnostics.map((d) => d.code).join(', ')}`);
  check('no case fans → PCIe exhaust alone', noneT.pressure === 'negative' && noneT.total_intake_cfm === 0 && noneT.total_exhaust_cfm === noneT.bracket.cfm);
  check('no fans → no_fans + airflow_critical dangers', noneT.diagnostics.some((d) => d.code === 'diag.no_fans' && d.severity === 'danger') && noneT.diagnostics.some((d) => d.code === 'diag.airflow_critical' && d.severity === 'danger'));
  check('no fans + 5090 stress → CPU & GPU hit thermal limits (throttled)', noneT.cpu_throttled && noneT.gpu_throttled && noneT.cpu_temp_c === 95 && noneT.gpu_temp_c === 88);
  check('no fans → throttling diagnostics raised', noneT.diagnostics.some((d) => d.code === 'diag.cpu_throttle') && noneT.diagnostics.some((d) => d.code === 'diag.gpu_throttle'));

  // balanced: O11, LF3 360 top exhaust @100%, only side intakes 70%, others off
  const balFans = {
    top_1: { state: 'none' as const, rpm_pct: 0 },
    top_2: { state: 'none' as const, rpm_pct: 0 },
    top_3: { state: 'none' as const, rpm_pct: 0 },
    side_1: { state: 'intake' as const, rpm_pct: 70 },
    side_2: { state: 'intake' as const, rpm_pct: 70 },
    side_3: { state: 'intake' as const, rpm_pct: 70 },
    bot_1: { state: 'none' as const, rpm_pct: 0 },
    bot_2: { state: 'none' as const, rpm_pct: 0 },
    bot_3: { state: 'none' as const, rpm_pct: 0 },
    rear_1: { state: 'none' as const, rpm_pct: 0 },
    rear_2: { state: 'none' as const, rpm_pct: 0 },
  };
  const balCfg = sanitizeConfig({ ...defaultCfg, fans: balFans, aioZone: 'top', aioFanMode: 'exhaust', aioRpmPct: 100 }, data);
  const balT = computeThermal({ ...resolveBuild(data, balCfg), config: balCfg });
  console.log(`    balanced: intake=${balT.total_intake_cfm.toFixed(2)} exhaust=${balT.total_exhaust_cfm.toFixed(2)} ratio=${(Math.abs(balT.pressure_delta_cfm) / Math.max(balT.total_intake_cfm, balT.total_exhaust_cfm) * 100).toFixed(1)}% → ${balT.pressure}`);
  check('≈ balanced intake/exhaust → pressure balanced', balT.pressure === 'balanced' && Math.abs(balT.pressure_delta_cfm / balT.total_intake_cfm) <= 0.08);
  check('balanced pressure diagnostic (ok)', balT.diagnostics.some((d) => d.code === 'diag.balanced_pressure' && d.severity === 'ok'));

  // negative: all fans exhaust
  const allExFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'exhaust' as const, rpm_pct: 70 }]));
  const negCfg = sanitizeConfig({ ...defaultCfg, fans: allExFans, aioFanMode: 'exhaust', aioRpmPct: 70 }, data);
  const negT = computeThermal({ ...resolveBuild(data, negCfg), config: negCfg });
  console.log(`    negative: intake=${negT.total_intake_cfm} exhaust=${negT.total_exhaust_cfm.toFixed(1)} pct=${negT.pressure_pct.toFixed(0)} recirc=+${negT.dT_negative_recirc_c.toFixed(2)} diag=${negT.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', ')}`);
  check('all exhaust → negative pressure 100% + danger', negT.pressure === 'negative' && negT.pressure_pct === 100 && negT.diagnostics.some((d) => d.code === 'diag.negative_pressure' && d.severity === 'danger'));
  check('negative pressure draws makeup air without inventing heat',negT.physics.gap<0 && negT.dT_negative_recirc_c===0&&negT.exhaust_recirc_rise_c===0);

  // positive: default O11
  const posT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  check('default O11 → positive pressure + green diagnostic', posT.pressure === 'positive' && posT.diagnostics.some((d) => d.code === 'diag.positive_pressure' && d.severity === 'ok'));
  console.log(`    positive (default): intake=${posT.total_intake_cfm.toFixed(1)} exhaust=${posT.total_exhaust_cfm.toFixed(1)} pct=${posT.pressure_pct.toFixed(1)}%`);
}

// ===========================================================================
section('11. Low airflow, TDP & ambient / load behaviour');
{
  const weakCfg = sanitizeConfig({
    ...defaultCfg,
    coolerId: 'noctua_nh_d15_g2',
    fans: {
      ...Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'none' as const, rpm_pct: 0 }])),
      rear_1: { state: 'exhaust', rpm_pct: 50 },
    },
  }, data);
  const weakT = computeThermal({ ...resolveBuild(data, weakCfg), config: weakCfg });
  check('single weak exhaust → airflow_critical + no_intake', weakT.diagnostics.some((d) => d.code === 'diag.airflow_critical' && d.severity === 'danger') && weakT.diagnostics.some((d) => d.code === 'diag.no_intake'));
  console.log(`    single rear exhaust 50%: exhaust=${weakT.total_exhaust_cfm.toFixed(1)} effective=${weakT.effective_exchange_cfm.toFixed(1)} CPU=${weakT.cpu_temp_c.toFixed(1)} GPU=${weakT.gpu_temp_c.toFixed(1)}`);

  const tdpCfg = sanitizeConfig({ ...createDefaultConfig(data), cpuId: 'intel_i9_14900k', coolerId: 'deepcool_ak400', load: 'stress', gpuId: 'rtx_5080', caseId: 'lian_li_o11_vision_compact' }, data);
  const tdpT = computeThermal({ ...resolveBuild(data, tdpCfg), config: tdpCfg });
  check('i9-14900K stress 253W + AK400 (220W TDP) → TDP warning raised', tdpT.diagnostics.some((d) => d.code === 'diag.cooler_tdp_exceeded' && d.severity === 'warn'));
  console.log(`    i9-14900K stress + AK400: T_CPU=${tdpT.cpu_temp_c.toFixed(1)}°C diag=${tdpT.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', ')}`);

  // Ambient: +6°C ambient raises CPU/GPU temperatures monotonically and keeps offsets
  const warmCfg = sanitizeConfig({ ...defaultCfg, ambientC: 30 }, data);
  const warmT = computeThermal({ ...resolveBuild(data, warmCfg), config: warmCfg });
  const coolCfg = sanitizeConfig({ ...defaultCfg, ambientC: 18 }, data);
  const coolT = computeThermal({ ...resolveBuild(data, coolCfg), config: coolCfg });
  check('ambient 30 vs 18 → +12°C on CPU, GPU & case air', Math.abs((warmT.cpu_temp_c - coolT.cpu_temp_c) - 12) < 1e-6 && Math.abs((warmT.gpu_temp_c - coolT.gpu_temp_c) - 12) < 1e-6 && Math.abs((warmT.case_avg_temp_c - coolT.case_avg_temp_c) - 12) < 1e-6);
  check('ambient clamps to 15–35', sanitizeConfig({ ...defaultCfg, ambientC: 99 }, data).ambientC === 35 && sanitizeConfig({ ...defaultCfg, ambientC: -5 }, data).ambientC === 15);

  // Load ordering: idle < gaming < stress for CPU & GPU temps
  const idleT = make({ load: 'idle' }).thermal;
  const gameT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  const stressT = make({ load: 'stress' }).thermal;
  check('load ordering idle < gaming < stress', idleT.cpu_temp_c < gameT.cpu_temp_c && gameT.cpu_temp_c < stressT.cpu_temp_c && idleT.gpu_temp_c < gameT.gpu_temp_c && gameT.gpu_temp_c < stressT.gpu_temp_c);
  console.log(`    idle/gaming/stress CPU: ${idleT.cpu_temp_c.toFixed(1)} / ${gameT.cpu_temp_c.toFixed(1)} / ${stressT.cpu_temp_c.toFixed(1)}°C · GPU: ${idleT.gpu_temp_c.toFixed(1)} / ${gameT.gpu_temp_c.toFixed(1)} / ${stressT.gpu_temp_c.toFixed(1)}°C`);
}

// ===========================================================================
section('12. State transitions: case / cooler / reset');
{
  // switch case resets fans but keeps hardware and remounts AIO properly
  let cfg = changeCase(defaultCfg, data, 'fractal_design_north');
  check('changeCase → North fans = North defaults (6 slots, no side/bottom)', Object.keys(cfg.fans).length === 6 && cfg.fans.top_1.state === 'exhaust' && cfg.fans.front_1.state === 'intake');
  check('changeCase → LF3 360 remounted to front', cfg.aioZone === 'front');
  cfg = changeCooler(cfg, data, 'thermalright_ps120_se');
  check('changeCooler → air, aioZone null, default direction right_to_left', cfg.aioZone === null && cfg.airDirection === 'right_to_left');
  cfg = sanitizeConfig({ ...cfg, airDirection: 'left_to_right' }, data);
  const reset = resetFansToDefaults(cfg, data);
  check('reset fans restores case defaults and keeps air direction', reset.fans.top_1.state === 'exhaust' && reset.fans.top_2.state === 'none' && reset.airDirection === 'left_to_right');
  cfg = changeCooler(cfg, data, 'nzxt_kraken_360_elite' as never);
  check('invalid cooler id keeps previous cooler', cfg.coolerId === 'thermalright_ps120_se');
  cfg = changeCooler(cfg, data, 'nzxt_kraken_elite_360');
  check('changeCooler → Kraken AIO on North: top too thick? → picks front', cfg.aioZone === 'front');
  // AIO -> AIO keeps zone if still valid
  const o11Kraken = changeCooler(defaultCfg, data, 'nzxt_kraken_elite_360');
  check('AIO→AIO on O11 keeps top mount', o11Kraken.aioZone === 'top');
  // Changing case re-picks the best radiator mount (A3-mATX + LF3 360 → side, 5mm over instead of 8mm at top)
  const a3Cfg = changeCase(defaultCfg, data, 'lian_li_a3_matx');
  check('changeCase O11→A3-mATX with LF3 360 remounts to side (smallest overrun)', a3Cfg.aioZone === 'side');
  const a3ToO11 = changeCase(a3Cfg, data, 'lian_li_o11_vision_compact');
  check('changeCase A3→O11 remounts back to top (within limit)', a3ToO11.aioZone === 'top');
  // switching AIO on H6 (conflict 63>60) to Kraken (53≤60): clean mount stays top
  const h6Lf3 = sanitizeConfig({ ...defaultCfg, caseId: 'nzxt_h6_flow', coolerId: 'arctic_lf3_360' }, data);
  const h6Kraken = changeCooler(h6Lf3, data, 'nzxt_kraken_elite_360');
  check('H6 Flow LF3 360 → Kraken 360 keeps top and clears conflict', h6Kraken.aioZone === 'top');
  const aioReset = resetFansToDefaults(sanitizeConfig({ ...defaultCfg, aioFanMode: 'intake', aioRpmPct: 33 }, data), data);
  check('reset restores AIO default mode & 70% RPM', aioReset.aioFanMode === 'exhaust' && aioReset.aioRpmPct === 70 && aioReset.aioZone === 'top');
}

// ===========================================================================
section('13. URL share encode / decode round-trip & tamper resistance');
{
  const samples: Array<[string, SimConfig]> = [];
  samples.push(['default', defaultCfg]);
  samples.push(['North air L→R custom', sanitizeConfig({ ...defaultCfg, caseId: 'fractal_design_north', coolerId: 'noctua_nh_d15_g2', airDirection: 'left_to_right', ambientC: 31, load: 'stress', gpuId: 'rx_9070_xt', cpuId: 'intel_i9_14900k', fans: { ...defaultCfg.fans, front_1: { state: 'exhaust', rpm_pct: 42 }, rear_1: { state: 'intake', rpm_pct: 88 }, top_1: { state: 'none', rpm_pct: 0 } } }, data)]);
  samples.push(['O11 glass + side AIO intake 45%', sanitizeConfig({ ...defaultCfg, topGlass: true, aioZone: 'side', aioFanMode: 'intake', aioRpmPct: 45, ambientC: 15, load: 'idle', cpuId: 'amd_7800x3d' }, data)]);
  samples.push(['HYTE Y70 vertical GPU + 5090', sanitizeConfig({ ...defaultCfg, caseId: 'hyte_y70', coolerId: 'corsair_titan_360_rx', gpuId: 'rtx_5090', aioZone: 'side', aioFanMode: 'exhaust', aioRpmPct: 100 }, data)]);
  for (const [name, cfg] of samples) {
    const hash = encodeShareHash(cfg);
    const decoded = decodeShareHash('#' + hash, data);
    assert.ok(decoded, `${name}: decode returned null`);
    check(`${name}: round-trip equality`, JSON.stringify(decoded) === JSON.stringify(cfg));
    check(`${name}: hash length ${hash.length} chars reasonable`, hash.length < 600);
  }
  console.log('    sample hash:', encodeShareHash(defaultCfg));

  check('empty hash → null', decodeShareHash('', data) === null);
  check('garbage hash → null', decodeShareHash('#hello=world', data) === null);
  const tampered = decodeShareHash('#v=1&case=does_not_exist&cpu=zzz&gpu=qqq&cooler=arctic_lf3_360&amb=999&load=warp&glass=1&dir=sideways&aio=bottom.intake.999&fans=ghost:e50,side_1:x200,side_2:i400,rear_1:e-5', data);
  check('tampered hash still yields a valid sanitized config', tampered !== null && tampered.caseId === 'lian_li_o11_vision_compact' && tampered.ambientC === 35 && tampered.load === 'gaming');
  check('tampered values clamped / defaulted / unknown slots dropped', tampered!.fans.side_1.state === 'intake' && tampered!.fans.side_2.rpm_pct === 100 && tampered!.fans.rear_1.rpm_pct === 0 && !('ghost' in tampered!.fans));
  check('tampered glass=1 kept on O11 (supported); AIO bottom (+3mm conflict) kept, rpm clamped 100', tampered!.topGlass === true && tampered!.aioZone === 'bottom' && tampered!.aioFanMode === 'intake' && tampered!.aioRpmPct === 100);
  const glassOnNorth = decodeShareHash('#v=1&case=fractal_design_north&glass=1', data);
  check('glass=1 on non-supporting case is ignored', glassOnNorth !== null && glassOnNorth.topGlass === false);
  const tamperedHtml = decodeShareHash('#v=1&case=%3Cscript%3Ealert(1)%3C/script%3E', data);
  check('case id with HTML falls back to default case (O11 Vision Compact)', tamperedHtml !== null && tamperedHtml.caseId === 'lian_li_o11_vision_compact');
}

// ===========================================================================
section('14. Particle simulation smoke test & performance');
{
  const build = resolveBuild(data, defaultCfg);
  const geo = buildGeometry(build.pcCase, build.cooler, build.gpu, defaultCfg.aioZone, defaultCfg.topGlass);
  const thermal = computeThermal({ ...build, config: defaultCfg });
  const sim = new AirflowSimulation();
  const t0 = performance.now();
  sim.setModel({ geo, thermal, pcCase: build.pcCase, cooler: build.cooler, gpu: build.gpu, config: defaultCfg });
  const buildMs = performance.now() - t0;
  const field = buildFlowField({ geo, thermal, pcCase: build.pcCase, cooler: build.cooler, gpu: build.gpu, config: defaultCfg });
  check('flow field dims sensible (44 rows, cols ≈ 44×aspect)', field.rows === 44 && field.cols >= 30 && field.cols <= 70);
  let finite = true;
  for (let i = 0; i < 600; i++) sim.step(1 / 60);
  let alive = 0;
  for (const p of sim.particles) {
    if (!Number.isFinite(p.x + p.y + p.vx + p.vy + p.heat)) finite = false;
    if (p.alive) alive++;
    if (p.x < -0.001 || p.x > geo.aspect + 0.001 || p.y < -0.001 || p.y > 1.001) finite = false;
    if (p.heat < 0 || p.heat > 1.0001) finite = false;
  }
  check('600 steps: all particle values finite & inside the case', finite);
  check('particles alive & circulating with active intake fans', alive > 200);
  check('particles accumulate heat (some hot particles exist)', sim.particles.some((p) => p.alive && p.heat > 0.45));
  check('particles also include cool intake particles', sim.particles.some((p) => p.alive && p.heat < 0.25));

  // timing: field build + 600 steps
  const t1 = performance.now();
  for (let i = 0; i < 10; i++) buildFlowField({ geo, thermal, pcCase: build.pcCase, cooler: build.cooler, gpu: build.gpu, config: defaultCfg });
  const fieldMs = (performance.now() - t1) / 10;
  const t2 = performance.now();
  for (let i = 0; i < 600; i++) sim.step(1 / 60);
  const stepMs = (performance.now() - t2) / 600;
  console.log(`    build field: ${fieldMs.toFixed(2)} ms · setModel total: ${buildMs.toFixed(2)} ms · per step (250 particles): ${stepMs.toFixed(4)} ms`);
  check('field build < 10ms and per-step sim cost < 1ms', fieldMs < 10 && stepMs < 1);

  // no-fans fallback: wisps only, no crash
  const offFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'none' as const, rpm_pct: 0 }]));
  const offCfg = sanitizeConfig({ ...defaultCfg, fans: offFans, aioRpmPct: 0 }, data);
  const offThermal = computeThermal({ ...build, config: offCfg });
  const sim2 = new AirflowSimulation();
  sim2.setModel({ geo, thermal: offThermal, pcCase: build.pcCase, cooler: build.cooler, gpu: build.gpu, config: offCfg });
  for (let i = 0; i < 240; i++) sim2.step(1 / 60);
  check('no-fan scene still runs with drifting wisps', sim2.particles.some((p) => p.alive) && sim2.particles.every((p) => Number.isFinite(p.x + p.y)));

  // geometry sanity for special cases (vertical GPU, glass top, PSU shroud)
  const y70 = resolveBuild(data, sanitizeConfig({ ...defaultCfg, caseId: 'hyte_y70', coolerId: 'noctua_nh_d15_g2', gpuId: 'rtx_5090' }, data));
  const y70Cfg = sanitizeConfig({ ...defaultCfg, caseId: 'hyte_y70', coolerId: 'noctua_nh_d15_g2', gpuId: 'rtx_5090' }, data);
  const geoY = buildGeometry(y70.pcCase, y70.cooler, y70.gpu, y70Cfg.aioZone, y70Cfg.topGlass);
  check('HYTE Y70 → vertical GPU geometry', geoY.gpu.vertical && geoY.gpu.rect.h > geoY.gpu.rect.w * 3);
  check('HYTE Y70 → vertical GPU stays inside case bounds', geoY.gpu.rect.x >= 0 && geoY.gpu.rect.x + geoY.gpu.rect.w <= geoY.aspect && geoY.gpu.rect.y >= 0 && geoY.gpu.rect.y + geoY.gpu.rect.h <= 1);
  const northGeo = buildGeometry(getCase('fractal_design_north')!, getCooler('noctua_nh_d15_g2')!, data.gpus[0], null, false);
  check('Fractal North → PSU shroud rendered at y=0.80', northGeo.psuShroud !== null && northGeo.psuShroud.y === 0.8);
  check('all geometry rects within bounds for every case × cooler × gpu (spot check)', data.cases.every((c) => data.coolers.every((cool) => data.gpus.every((g) => {
    const gg = buildGeometry(c, cool, g, cool.type === 'aio' ? (cool.type === 'aio' ? evaluateRadiatorMounts(c, cool, false).find((o) => o.available)?.zone ?? null : null) : null, false);
    const rects = [gg.mobo, gg.gpu.rect, gg.psuShroud, gg.radiator?.rect].filter(Boolean) as Array<{ x: number; y: number; w: number; h: number }>;
    return rects.every((r) => r.x >= -0.001 && r.y >= -0.001 && r.x + r.w <= gg.aspect + 0.001 && r.y + r.h <= 1.001) && gg.fans.every((f) => f.rx > 0 && f.ry > 0 && f.cx - f.rx >= -0.001 && f.cx + f.rx <= gg.aspect + 0.001 && f.cy - f.ry >= -0.001 && f.cy + f.ry <= 1.001);
  }))));
}

// ===========================================================================
section('15. Full matrix smoke test: 20 cases × 20 coolers × 3 loads');
{
  let count = 0;
  let invalid = 0;
  let unboundAio = 0;
  let maxCpu = 0;
  let maxGpu = 0;
  for (const pcCase of data.cases) {
    for (const cooler of data.coolers) {
      const mountOptions = cooler.type === 'aio' ? evaluateRadiatorMounts(pcCase, cooler, false) : [];
      const hasMount = cooler.type === 'air' || mountOptions.some((o) => o.available);
      for (const load of ['idle', 'gaming', 'stress'] as const) {
        const cfg = sanitizeConfig({ ...createDefaultConfig(data), caseId: pcCase.id, coolerId: cooler.id, load, gpuId: 'rtx_5090', cpuId: 'intel_i9_14900k' }, data);
        const b = resolveBuild(data, cfg);
        const t = computeThermal({ ...b, config: cfg });
        count++;
        const nums = [t.cpu_temp_c, t.gpu_temp_c, t.case_avg_temp_c, t.total_intake_cfm, t.total_exhaust_cfm, t.derate_factor, t.dT_bulk_c];
        if (nums.some((n) => !Number.isFinite(n))) invalid++;
        maxCpu = Math.max(maxCpu, t.cpu_temp_c);
        maxGpu = Math.max(maxGpu, t.gpu_temp_c);
        // every diagnostic / compat code must have a translation
        for (const d of t.diagnostics) {
          assert.ok(d.code in translations.en && d.code in translations['zh-HK'], `missing translation for ${d.code}`);
        }
        if (cooler.type === 'aio') {
          if (hasMount && !t.aio_bound) invalid++;
          if (hasMount && !t.aio_zone) invalid++;
          if (!hasMount) {
            unboundAio++;
            const compat = checkCompatibility(pcCase, cooler, b.gpu, mountOptions, cfg.aioZone);
            if (cfg.aioZone !== null || t.aio_bound) invalid++;
            if (!t.diagnostics.some((d) => d.code === 'diag.aio_not_mounted' && d.severity === 'danger')) invalid++;
            if (!compat.some((i) => i.code === 'compat.aio_no_mount' && i.severity === 'danger')) invalid++;
            for (const i of compat) {
              assert.ok(i.code in translations.en && i.code in translations['zh-HK'], `missing translation for ${i.code}`);
            }
          }
        }
      }
    }
  }
  console.log(`    ${count} combos evaluated · invalid=${invalid} · AIO unbound combos=${unboundAio} · hottest i9-14900K CPU=${maxCpu.toFixed(1)}°C · hottest 5090 GPU=${maxGpu.toFixed(1)}°C`);
  check('all 1200 combos finite & valid; every mountable AIO binds; unmountable AIOs flagged (no-mount card + diagnostic)', invalid === 0 && count === 1200 && unboundAio > 0);
  check('CPU never exceeds Tj max (≤105) and GPU never exceeds 95°C in this matrix', maxCpu <= 105 && maxGpu <= 95);
}

// ===========================================================================
section('16. Newly added hardware (10 per category → 20 each): spot checks');
{
  const newCases = ['lian_li_o11_dynamic_evo_xl', 'corsair_6500x', 'nzxt_h7_flow_2024', 'phanteks_nv7', 'coolermaster_td500_mesh_v2', 'asus_prime_ap201', 'lian_li_lancool_216', 'montech_air_903_max', 'corsair_4000d_airflow', 'fractal_design_north_xl'];
  check('10 new cases present', newCases.every((id) => data.cases.some((c) => c.id === id)));
  const newCoolers = ['noctua_nh_d15', 'thermalright_ps120_evo', 'bequiet_dark_rock_elite', 'scythe_fuma_3', 'idcooling_se214_xt', 'arctic_lf3_420', 'corsair_nautilus_360_rs', 'coolermaster_masterliquid_360_atmos', 'thermaltake_th360_v2_argb', 'bequiet_pure_loop_2_280'];
  check('10 new coolers present (5 air + 5 AIO → 10 + 10)', newCoolers.every((id) => data.coolers.some((c) => c.id === id)) && data.coolers.filter((c) => c.type === 'air').length === 10 && data.coolers.filter((c) => c.type === 'aio').length === 10);
  const newCpus = ['amd_7950x3d', 'amd_7950x', 'amd_7900x', 'amd_7700x', 'amd_7600x', 'amd_8700g', 'intel_i9_13900k', 'intel_i7_14700k', 'intel_i5_13600k', 'intel_i5_14600k'];
  check('10 new CPUs present', newCpus.every((id) => data.cpus.some((c) => c.id === id)));
  const newGpus = ['rtx_4080_super', 'rtx_4070_ti_super', 'rtx_4070', 'rtx_4060_ti_8g', 'rtx_3080', 'rx_7900_xtx', 'rx_7800_xt', 'rx_7600', 'intel_arc_b580', 'intel_arc_a770'];
  check('10 new GPUs present', newGpus.every((id) => data.gpus.some((g) => g.id === id)));

  // --- AIO 420: only EVO XL / NV7 declare a 420 mm mount -------------------
  const lf420 = getCooler('arctic_lf3_420') as AioCooler;
  const evoXl = getCase('lian_li_o11_dynamic_evo_xl')!;
  const evoOpts = evaluateRadiatorMounts(evoXl, lf420, false);
  check('EVO XL + LF3 420 → top mount available & picked by default', getMountOption(evoOpts, 'top')!.available && pickDefaultMountZone(evoOpts, lf420) === 'top');
  const nv7 = getCase('phanteks_nv7')!;
  check('Phanteks NV7 + LF3 420 → top mount available', getMountOption(evaluateRadiatorMounts(nv7, lf420, false), 'top')!.available);
  const { cfg: cfg420, thermal: t420 } = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_420', load: 'stress', cpuId: 'intel_i9_14900k', gpuId: 'rtx_5080' });
  const b420 = resolveBuild(data, cfg420);
  const compat420 = checkCompatibility(b420.pcCase, b420.cooler, b420.gpu, evaluateRadiatorMounts(b420.pcCase, lf420, false), cfg420.aioZone);
  check('LF3 420 in O11 Vision → aioZone null, no radiator bound, all mounts greyed (size unsupported)', cfg420.aioZone === null && !t420.aio_bound && evaluateRadiatorMounts(b420.pcCase, lf420, false).every((o) => !o.available && o.reason === 'size_unsupported'));
  check('LF3 420 in O11 → danger compat.aio_no_mount + diag.aio_not_mounted', compat420.some((i) => i.code === 'compat.aio_no_mount' && i.severity === 'danger') && t420.diagnostics.some((d) => d.code === 'diag.aio_not_mounted' && d.severity === 'danger'));
  const g420 = buildGeometry(b420.pcCase, b420.cooler, b420.gpu, cfg420.aioZone, cfg420.topGlass);
  check('unbound AIO geometry: pump block drawn, radiator null (no crash in renderer path)', g420.cooler.kind === 'aio' && g420.radiator === null);
  const evoCfg = sanitizeConfig({ ...createDefaultConfig(data), caseId: 'lian_li_o11_dynamic_evo_xl', coolerId: 'arctic_lf3_420', load: 'gaming' }, data);
  const evoT = computeThermal({ ...resolveBuild(data, evoCfg), config: evoCfg });
  check('EVO XL + LF3 420 → binds top_1..3 & produces radiator CFM', evoCfg.aioZone === 'top' && evoT.aio_bound && evoT.fans.filter((f) => f.is_radiator).length === 3 && evoT.radiator_cfm > 40);
  console.log(`    EVO XL + LF3 420: CPU ${evoT.cpu_temp_c.toFixed(1)}°C GPU ${evoT.gpu_temp_c.toFixed(1)}°C rad ${evoT.radiator_cfm.toFixed(1)} CFM · O11 unbound: CPU ${t420.cpu_temp_c.toFixed(1)}°C (${compat420.map((i) => i.code).join(',')})`);

  // --- Pure Loop 2 280: fits everywhere except NZXT H6 Flow ----------------
  const pl280 = getCooler('bequiet_pure_loop_2_280') as AioCooler;
  const mountableIn = data.cases.filter((c) => evaluateRadiatorMounts(c, pl280, false).some((o) => o.available)).map((c) => c.id);
  check('Pure Loop 280 mountable in 19/20 cases (only NZXT H6 Flow lacks a 280 mm mount)', mountableIn.length === 19 && !mountableIn.includes('nzxt_h6_flow'));
  const h6Pl = sanitizeConfig({ ...createDefaultConfig(data), caseId: 'nzxt_h6_flow', coolerId: 'bequiet_pure_loop_2_280' }, data);
  const h6PlT = computeThermal({ ...resolveBuild(data, h6Pl), config: h6Pl });
  check('H6 Flow + Pure Loop 280 → flagged as unmountable (aioZone null + diagnostic)', h6Pl.aioZone === null && !h6PlT.aio_bound && h6PlT.diagnostics.some((d) => d.code === 'diag.aio_not_mounted'));

  // --- New case / cooler / GPU spot checks ---------------------------------
  const ap201 = getCase('asus_prime_ap201')!;
  const ak400 = getCooler('deepcool_ak400') as AirCooler;
  const apBad = checkCompatibility(ap201, ak400, data.gpus.find((g) => g.id === 'rtx_5090')!, [], null);
  check('ASUS Prime AP201 + RTX 5090 (355 > 338) → red GPU length danger (+17 mm)', apBad.some((i) => i.code === 'compat.gpu_length' && i.severity === 'danger' && i.params.over === 17));
  const td500 = getCase('coolermaster_td500_mesh_v2')!;
  const elite = getCooler('bequiet_dark_rock_elite') as AirCooler;
  const tdCompat = checkCompatibility(td500, elite, data.gpus.find((g) => g.id === 'rtx_4070')!, [], null);
  check('TD500 Mesh V2 + Dark Rock Elite (168 > 165) → yellow height warning (+3 mm)', tdCompat.some((i) => i.code === 'compat.cooler_height' && i.severity === 'warning' && i.params.over === 3));
  const northXl = getCase('fractal_design_north_xl')!;
  const lf3 = getCooler('arctic_lf3_360') as AioCooler;
  const nxOpts = evaluateRadiatorMounts(northXl, lf3, false);
  check('North XL + LF3 360 → top is conflict (+3 vs 60), front is clean → default front', getMountOption(nxOpts, 'top')!.status === 'conflict' && pickDefaultMountZone(nxOpts, lf3) === 'front');

  const { cfg: cfgNew, thermal: tNew } = make({ caseId: 'corsair_4000d_airflow', coolerId: 'noctua_nh_d15', gpuId: 'rx_7900_xtx', cpuId: 'amd_7800x3d', load: 'stress', ambientC: 24 });
  check('4000D + NH-D15 + 7800X3D + RX 7900 XTX stress → finite & under Tj limits', tNew.cpu_temp_c < 89 && tNew.gpu_temp_c < 110);
  check('4000D + RX 7900 XTX (287 ≤ 360) → no compatibility issues', checkCompatibility(resolveBuild(data, cfgNew).pcCase, resolveBuild(data, cfgNew).cooler, resolveBuild(data, cfgNew).gpu, [], null).length === 0);
  tempFormulaCheck('4000D + NH-D15 + 7900 XTX', cfgNew, tNew);
  console.log(`    4000D + NH-D15 + 7800X3D + 7900 XTX stress: CPU ${tNew.cpu_temp_c.toFixed(1)}°C GPU ${tNew.gpu_temp_c.toFixed(1)}°C intake ${tNew.total_intake_cfm.toFixed(1)} exhaust ${tNew.total_exhaust_cfm.toFixed(1)} · diag=${tNew.diagnostics.map((d) => `${d.code}:${d.severity}`).join(', ')}`);
}

// ===========================================================================
section('17. Dust ingress index & fan-setup advisor');
{
  const defaultT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  check('positive pressure default → low dust (8/100, no gap leak)', defaultT.dust_level === 'low' && defaultT.dust_index === 8 && defaultT.gap_leak_cfm === 0);

  const offFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'none' as const, rpm_pct: 0 }]));
  const noneCfg = sanitizeConfig({ ...defaultCfg, fans: offFans, aioRpmPct: 0 }, data);
  const noneB = resolveBuild(data, noneCfg);
  const noneT = computeThermal({ ...noneB, config: noneCfg });
  check('bracket suction draws makeup air with no case fans',noneT.gap_leak_cfm===noneT.bracket.cfm && noneT.bracket.cfm>0);
  const passive=computeThermal({...noneB,config:noneCfg,gpu:{...noneB.gpu,thermal_spec:{...noneB.gpu.thermal_spec,rear_bracket_exhaust_ratio:0}}});
  check('no forced flow → natural settling',passive.dust_index===15&&passive.dust_level==='low'&&passive.gap_leak_cfm===0);

  const allExFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'exhaust' as const, rpm_pct: 70 }]));
  const negCfg = sanitizeConfig({ ...defaultCfg, fans: allExFans, aioFanMode: 'exhaust', aioRpmPct: 70 }, data);
  const negB = resolveBuild(data, negCfg);
  const negT = computeThermal({ ...negB, config: negCfg });
  check('all-exhaust negative pressure → high dust (≥90) with full gap leak', negT.dust_level === 'high' && negT.dust_index >= 90 && Math.abs(negT.gap_leak_cfm - negT.total_exhaust_cfm) < 1e-9);

  // partially negative: O11 with side/bottom/rear off, AIO top exhaust 100% and 2 side intakes 70% → some gap leak
  const partialCfg = sanitizeConfig(
    {
      ...defaultCfg,
      aioZone: 'top',
      aioFanMode: 'exhaust',
      aioRpmPct: 100,
      fans: {
        ...offFans,
        side_1: { state: 'intake', rpm_pct: 70 },
        side_2: { state: 'intake', rpm_pct: 70 },
        rear_1: { state: 'exhaust', rpm_pct: 70 },
      },
    },
    data,
  );
  const partialT = computeThermal({ ...resolveBuild(data, partialCfg), config: partialCfg });
  console.log(`    dust: default ${defaultT.dust_index}/100 · no fans ${noneT.dust_index}/100 · all-exhaust ${negT.dust_index}/100 (leak ${negT.gap_leak_cfm.toFixed(1)} CFM) · partial ${partialT.pressure} ${partialT.dust_index}/100 (${partialT.dust_level}, leak ${partialT.gap_leak_cfm.toFixed(1)} CFM)`);
  check('partial negative pressure gives moderate dust (between default & all-exhaust)', partialT.pressure === 'negative' && partialT.dust_level === 'moderate' && partialT.dust_index > defaultT.dust_index && partialT.dust_index < negT.dust_index);

  // ---- Advisor: default O11 build ----
  const defB = resolveBuild(data, defaultCfg);
  const advDefault = adviseFanConfigs({ ...defB, config: defaultCfg }, defaultT);
  const fmtAdvice = (arr: ReturnType<typeof adviseFanConfigs>): string =>
    arr.map((s) => `${s.id} [${s.changes.map((c) => c.type + ':' + ('slotId' in c ? c.slotId : '')).join(',')}] ΔCPU ${s.delta_cpu.toFixed(2)} ΔGPU ${s.delta_gpu.toFixed(2)} Δdust ${s.delta_dust} imp ${s.improvement.toFixed(2)}`).join(' | ') || '(none — already optimal)';
  console.log('    advisor default:', fmtAdvice(advDefault));
  check('advisor returns 3–6 suggestions sorted by improvement', advDefault.length >= 3 && advDefault.length <= 6 && advDefault.every((s, i) => i === 0 || advDefault[i - 1].improvement >= s.improvement));
  let predOk = true;
  for (const s of advDefault) {
    const t = computeThermal({ ...defB, config: s.nextConfig });
    if (Math.abs(t.cpu_temp_c - s.predicted.cpu_temp_c) > 1e-9 || Math.abs(t.gpu_temp_c - s.predicted.gpu_temp_c) > 1e-9 || Math.abs(t.dust_index - s.predicted.dust_index) > 1e-9) predOk = false;
    if (scoreThermal(t) - scoreThermal(defaultT) <= 0) predOk = false;
  }
  check('advisor predictions match re-simulation & every suggestion improves the objective', predOk && advDefault.length > 0);
  check('advisor does not mutate the current config', defaultCfg.aioRpmPct === 70 && defaultCfg.fans.top_1.state === 'exhaust' && defaultCfg.fans.top_3.rpm_pct === 65);

  // ---- Advisor: air cooler on O11 default fans (top-front exhaust stealing) ----
  const airCfg = sanitizeConfig({ ...createDefaultConfig(data), coolerId: 'noctua_nh_d15_g2' }, data);
  const airB = resolveBuild(data, airCfg);
  const airT = computeThermal({ ...airB, config: airCfg });
  const airAdvice = adviseFanConfigs({ ...airB, config: airCfg }, airT);
  console.log('    advisor O11 + NH-D15 G2:', fmtAdvice(airAdvice));
  check('O11 + NH-D15 G2: advisor offers suggestions that meaningfully lower CPU temp', airAdvice.length > 0 && airAdvice[0].delta_cpu < -0.3);
  const applied = computeThermal({ ...airB, config: airAdvice[0].nextConfig });
  check('applying the top suggestion lowers CPU temp & improves the overall objective', applied.cpu_temp_c < airT.cpu_temp_c && scoreThermal(applied) > scoreThermal(airT));

  // ---- Advisor: all-exhaust (negative pressure, high dust) ----
  const advNeg = adviseFanConfigs({ ...negB, config: negCfg }, negT);
  console.log('    advisor all-exhaust:', fmtAdvice(advNeg));
  check('all-exhaust: advisor proposes dust-reducing config (lower dust or big temp/pressure gain)', advNeg.length > 0 && advNeg[0].improvement > 0.5 && advNeg[0].delta_dust < 0);

  // ---- Advisor: no fans at all ----
  const advOff = adviseFanConfigs({ ...noneB, config: noneCfg }, noneT);
  console.log('    advisor no fans:', fmtAdvice(advOff));
  check('no fans: advisor suggests switching fans on (ΔCPU < −5°C, ΔGPU < −5°C)', advOff.length > 0 && advOff[0].delta_cpu < -5 && advOff[0].delta_gpu < -5);
  const offApplied = computeThermal({ ...noneB, config: advOff[0].nextConfig });
  check('applying no-fan suggestion brings temps far below throttling limits', offApplied.cpu_temp_c < 90 && offApplied.gpu_temp_c < 85);

  // ---- Advisor: side-intake radiator heating GPU (RTX 5090 stress) ----
  const sideCfg = sanitizeConfig({ ...defaultCfg, aioZone: 'side', aioFanMode: 'intake', aioRpmPct: 70, gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress' }, data);
  const sideB = resolveBuild(data, sideCfg);
  const sideT = computeThermal({ ...sideB, config: sideCfg });
  const sideAdv = adviseFanConfigs({ ...sideB, config: sideCfg }, sideT);
  console.log('    advisor side-intake rad:', fmtAdvice(sideAdv));
  check('side-intake radiator: advisor offers valid suggestions with matching predictions', sideAdv.length > 0 && sideAdv.every((s) => {
    const t = computeThermal({ ...sideB, config: s.nextConfig });
    return s.improvement >= 0.2 && Math.abs(t.cpu_temp_c - s.predicted.cpu_temp_c) < 1e-9 && Math.abs(t.gpu_temp_c - s.predicted.gpu_temp_c) < 1e-9 && Math.abs(t.ram_temp_c - s.predicted.ram_temp_c) < 1e-9;
  }));
}

// ===========================================================================
section('18. Zonal heat balance (top / cpu / gpu / bottom) & heat-retention ρ');
{
  const defB = resolveBuild(data, defaultCfg);
  const defT = computeThermal({ ...defB, config: defaultCfg });
  const z = defT.zone_rises_c;
  const meanZ = (z.top + z.cpu + z.gpu + z.bottom) / 4;
  check('4 zones solved (all finite, ≥ 0)', [z.top, z.cpu, z.gpu, z.bottom].every((v) => Number.isFinite(v) && v >= 0));
  check('dT_bulk_c = mean of the four zone rises', Math.abs(meanZ - defT.dT_bulk_c) < 1e-9);
  check('hot air pools above: top & GPU zones warmer than bottom zone', z.top > z.bottom && z.gpu > z.bottom);
  check('AIO top exhaust breathes top-zone air: CPU intake = top-zone rise (ρ=0)', Math.abs(defT.dT_cpu_intake_c - z.top) < 1e-9 && defT.recirculation_ratio === 0);
  check('GPU intake = GPU-zone rise', Math.abs(defT.dT_gpu_intake_c - z.gpu) < 1e-9);
  console.log(`    default zones (°C above ambient): top ${z.top.toFixed(2)} · cpu ${z.cpu.toFixed(2)} · gpu ${z.gpu.toFixed(2)} · bottom ${z.bottom.toFixed(2)} · mean ${meanZ.toFixed(2)} · rho ${(defT.recirculation_ratio * 100).toFixed(1)}%`);

  // GPU flow-through heats the CPU/top zone: 5090 stress top-exhaust radiator
  const topRadT = make({ coolerId: 'arctic_lf3_360', gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', aioZone: 'top', aioFanMode: 'exhaust' }).thermal;
  check('5090 stress: GPU flow-through heats the top-zone radiator air (≥ 2°C)', topRadT.gpu_plume_to_cpu_c >= 2.0 && topRadT.zone_rises_c.top > defT.zone_rises_c.top);

  // ---- Heat retention: top intake blowing down (the screenshot scenario) ----
  let ant = changeCase(createDefaultConfig(data), data, 'antec_c5_argb');
  ant = changeCooler(ant, data, 'noctua_nh_d15_g2');
  const caseFans: Record<string, { state: FanState; rpm_pct: number }> = {};
  const fanMap: Record<string, [FanState, number]> = {
    top_1: ['intake', 80],
    top_2: ['intake', 80],
    top_3: ['none', 0],
    side_1: ['intake', 90],
    side_2: ['intake', 90],
    side_3: ['intake', 90],
    bot_1: ['intake', 90],
    bot_2: ['intake', 90],
    bot_3: ['intake', 90],
    rear_1: ['exhaust', 95],
    rear_2: ['none', 0],
  };
  for (const slot of getCase('antec_c5_argb')!.fan_slots) {
    const [state, rpm] = fanMap[slot.id];
    caseFans[slot.id] = { state, rpm_pct: rpm };
  }
  const topIntakeCfg = sanitizeConfig(
    { ...ant, gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'gaming', airDirection: 'left_to_right', fans: caseFans },
    data,
  );
  const topIntakeB = resolveBuild(data, topIntakeCfg);
  const topIntakeT = computeThermal({ ...topIntakeB, config: topIntakeCfg });
  console.log(
    `    top-intake scenario: CPU ${topIntakeT.cpu_temp_c.toFixed(1)}°C GPU ${topIntakeT.gpu_temp_c.toFixed(1)}°C rho ${(topIntakeT.recirculation_ratio * 100).toFixed(1)}% (top ${(topIntakeT.recirculation_breakdown.top_intake * 100).toFixed(1)}%, stagnation ${(topIntakeT.recirculation_breakdown.stagnation * 100).toFixed(1)}%) extra +${topIntakeT.retention_extra_c.toFixed(2)}°C`,
  );
  const topShare=topIntakeT.fans.filter(f=>f.slot.zone==='top'&&f.state==='intake').reduce((n,f)=>n+f.effective_cfm,0)/topIntakeT.total_intake_cfm;
  check('top intake drives retention in proportion to operating flow',Math.abs(topIntakeT.recirculation_ratio-.8*topShare)<.001 && topIntakeT.recirculation_breakdown.stagnation===0);
  check('retention gain includes contested tower supply', topIntakeT.bracket.competition>0 && topIntakeT.retention_extra_c>0 && Math.abs(topIntakeT.retention_extra_c-Math.max(topIntakeT.dT_cpu_intake_c,topIntakeT.dT_gpu_intake_c)*topIntakeT.recirculation_ratio)<1e-6);
  check('top warning reflects resolved flow',topIntakeT.diagnostics.some(d=>d.code==='diag.heat_retention_top'&&d.params?.pct===Math.round(.8*topShare*100)));

  const topIntakeAdv = adviseFanConfigs({ ...topIntakeB, config: topIntakeCfg }, topIntakeT);
  console.log('    top-intake advisor:', topIntakeAdv.map((s) => `${s.id} ΔCPU ${s.delta_cpu.toFixed(2)} ΔGPU ${s.delta_gpu.toFixed(2)} imp ${s.improvement.toFixed(2)}`).join(' | ') || '(none)');
  const fixTop = topIntakeAdv.find(
    (s) =>
      s.changes.some((c) => c.type === 'state' && c.slotId === 'top_1' && c.to !== 'intake') &&
      s.changes.some((c) => c.type === 'state' && c.slotId === 'top_2' && c.to !== 'intake'),
  );
  check('advisor proposes fixing the top-down intakes (off / exhaust)', !!fixTop);
  if (fixTop) {
    const fixedT = computeThermal({ ...topIntakeB, config: fixTop.nextConfig });
    check('fixing top intakes removes retention (ρ = 0), heat-retention diagnostic gone & GPU cools', fixedT.recirculation_ratio === 0 && !fixedT.diagnostics.some((d) => d.code === 'diag.heat_retention_top') && fixedT.gpu_temp_c < topIntakeT.gpu_temp_c);
    check('advisor prediction for the top-intake fix matches re-simulation', Math.abs(fixedT.cpu_temp_c - fixTop.predicted.cpu_temp_c) < 1e-9 && Math.abs(fixedT.gpu_temp_c - fixTop.predicted.gpu_temp_c) < 1e-9);
  }
  const topOffCfg = sanitizeConfig({ ...topIntakeCfg, fans: { ...topIntakeCfg.fans, top_1: { state: 'none', rpm_pct: 0 }, top_2: { state: 'none', rpm_pct: 0 } } }, data);
  const topOffT = computeThermal({ ...topIntakeB, config: topOffCfg });
  check('same build with top fans off → ρ 0, no retention diagnostic, GPU/CPU cooler than top-intake', topOffT.recirculation_ratio === 0 && !topOffT.diagnostics.some((d) => d.code === 'diag.heat_retention_top') && topOffT.gpu_temp_c < topIntakeT.gpu_temp_c && topOffT.cpu_temp_c <= topIntakeT.cpu_temp_c);

  // ---- Stagnation retention (low exchange, no top intake) ----
  const lowCfg = sanitizeConfig(
    {
      ...createDefaultConfig(data),
      coolerId: 'noctua_nh_d15_g2',
      fans: {
        ...Object.fromEntries(getCase('lian_li_o11_vision_compact')!.fan_slots.map((s) => [s.id, { state: 'none' as FanState, rpm_pct: 0 }])),
        side_1: { state: 'intake', rpm_pct: 25 },
        rear_1: { state: 'exhaust', rpm_pct: 30 },
      },
    },
    data,
  );
  const lowT = computeThermal({ ...resolveBuild(data, lowCfg), config: lowCfg });
  console.log(`    low-exchange: E ${lowT.effective_exchange_cfm.toFixed(1)} CFM · rho ${(lowT.recirculation_ratio * 100).toFixed(1)}% (stagnation ${(lowT.recirculation_breakdown.stagnation * 100).toFixed(1)}%) · extra +${lowT.retention_extra_c.toFixed(2)}°C · diag=${lowT.diagnostics.map((d) => d.code).join(',')}`);
  check('low exchange with no top intake → stagnation retention (ρ ≈ 6–8%, general heat-retention diagnostic)', lowT.recirculation_breakdown.top_intake === 0 && lowT.recirculation_ratio > 0.05 && lowT.recirculation_ratio < 0.08 && lowT.diagnostics.some((d) => d.code === 'diag.heat_retention' && d.severity === 'warn'));
  check('stagnation retention raises intake temperature (extra > 0.05°C)', lowT.retention_extra_c > 0.05);
}

// ===========================================================================
section('19. Estimated RAM temperature & expanded advisor choices');
{
  const defB = resolveBuild(data, defaultCfg);
  const defT = computeThermal({ ...defB, config: defaultCfg });
  check('default build: RAM temp estimated in a plausible range (26–32°C) & rise = temp − ambient', defT.ram_temp_c > 26 && defT.ram_temp_c < 32 && Math.abs(defT.ram_rise_c - (defT.ram_temp_c - 24)) < 1e-9);
  const warmer = computeThermal({ ...defB, config: { ...defaultCfg, ambientC: 30 } });
  check('ambient +6°C → RAM temp +6°C', Math.abs(warmer.ram_temp_c - defT.ram_temp_c - 6) < 1e-9);

  const evalCfg = (cfg: SimConfig): ThermalResult => {
    const b = resolveBuild(data, cfg);
    return computeThermal({ ...b, config: cfg });
  };
  const airCfg = sanitizeConfig({ ...createDefaultConfig(data), coolerId: 'noctua_nh_d15_g2' }, data);
  const airB = resolveBuild(data, airCfg);
  const r2l = evalCfg(sanitizeConfig({ ...airCfg, airDirection: 'right_to_left' }, data));
  const l2r = evalCfg(sanitizeConfig({ ...airCfg, airDirection: 'left_to_right' }, data));
  check('L→R tower exhaust heats RAM more than R→L (≥ +1°C)', l2r.ram_temp_c - r2l.ram_temp_c >= 1.0, `R2L ${r2l.ram_temp_c.toFixed(1)}°C vs L2R ${l2r.ram_temp_c.toFixed(1)}°C`);
  const l2rStress = evalCfg(sanitizeConfig({ ...airCfg, airDirection: 'left_to_right', cpuId: 'intel_i9_14900k', load: 'stress' }, data));
  const r2lStress = evalCfg(sanitizeConfig({ ...airCfg, airDirection: 'right_to_left', cpuId: 'intel_i9_14900k', load: 'stress' }, data));
  check('14900K stress: L→R RAM ≥ R→L + 3°C (CPU exhaust stream over DIMMs)', l2rStress.ram_temp_c - r2lStress.ram_temp_c >= 3.0, `${r2lStress.ram_temp_c.toFixed(1)} vs ${l2rStress.ram_temp_c.toFixed(1)}`);

  const offFans = Object.fromEntries(Object.keys(defaultCfg.fans).map((id) => [id, { state: 'none' as const, rpm_pct: 0 }]));
  const noFanCfg = sanitizeConfig({ ...airCfg, airDirection: 'left_to_right', cpuId: 'intel_i9_14900k', load: 'stress', fans: offFans, aioRpmPct: 0 }, data);
  const noFanT = evalCfg(noFanCfg);
  check('stagnant RAM heats up under limited CPU power and reports the appropriate warning', noFanT.ram_temp_c>l2rStress.ram_temp_c && noFanT.ram_temp_c<=95 && noFanT.diagnostics.some(d=>d.code==='diag.ram_hot' && d.severity===(noFanT.ram_temp_c>=72?'danger':'warn')));
  console.log(`    RAM estimates: default ${defT.ram_temp_c.toFixed(1)}°C · NH-D15 R→L gaming ${r2l.ram_temp_c.toFixed(1)}°C · L→R gaming ${l2r.ram_temp_c.toFixed(1)}°C · L→R 14900K stress ${l2rStress.ram_temp_c.toFixed(1)}°C · no-fan stress ${noFanT.ram_temp_c.toFixed(1)}°C`);

  // ---- Expanded advisor: up to 6 options, ≥ 3 for typical builds, incl. preset:max ----
  const defAdv = adviseFanConfigs({ ...defB, config: defaultCfg }, defT);
  check('default build offers at least 3 advisor choices (≤ 6)', defAdv.length >= 3 && defAdv.length <= 6, `${defAdv.length}: ${defAdv.map((s) => s.id).join(', ')}`);
  const pm = defAdv.find((s) => s.id === 'preset:max');
  check('preset:max ("max cooling") offered with headline & hidden change list', !!pm && pm.headlineKey === 'advice.headline.max' && pm.hideChanges === true);
  if (pm) {
    const pmT = computeThermal({ ...defB, config: pm.nextConfig });
    const activeNonRad = pmT.fans.filter((f) => !f.disabled && !f.is_radiator && f.state !== 'none');
    check('preset:max sets every active editable fan & AIO to 100% and matches prediction', activeNonRad.every((f) => f.rpm_pct === 100) && pm.nextConfig.aioRpmPct === 100 && Math.abs(pmT.cpu_temp_c - pm.predicted.cpu_temp_c) < 1e-9 && Math.abs(pmT.ram_temp_c - pm.predicted.ram_temp_c) < 1e-9);
  }
  const airAdv = adviseFanConfigs({ ...airB, config: airCfg }, computeThermal({ ...airB, config: airCfg }));
  check('O11 + NH-D15 G2 also offers ≥ 3 choices', airAdv.length >= 3, airAdv.map((s) => s.id).join(', '));
  const antCfg = changeCooler(changeCase(createDefaultConfig(data), data, 'antec_c5_argb'), data, 'noctua_nh_d15_g2');
  const antAdv = adviseFanConfigs({ ...resolveBuild(data, antCfg), config: antCfg }, computeThermal({ ...resolveBuild(data, antCfg), config: antCfg }));
  check('Antec C5 + NH-D15 G2 also offers ≥ 3 choices', antAdv.length >= 3, antAdv.map((s) => s.id).join(', '));
  check('all advisor suggestions carry RAM prediction & delta fields', [...defAdv, ...airAdv, ...antAdv].every((s) => Number.isFinite(s.predicted.ram_temp_c) && Number.isFinite(s.delta_ram)));
  console.log('    advisor options: default [' + defAdv.map((s) => s.id).join(' | ') + '] · O11+NH-D15 [' + airAdv.map((s) => s.id).join(' | ') + '] · Antec+NH-D15 [' + antAdv.map((s) => s.id).join(' | ') + ']');
}

// ===========================================================================
section('20. Exhaust capture shape, exhaust suction & diffusing heat field');
{
  // Reproduce the reported scenario: Antec C5 + 9800X3D + dual-tower air cooler L→R + RTX 5090 stress,
  // top_1/top_2 exhaust 100%, top_3 none, side/bottom intake 100%, rear_1 intake 100%.
  let cfg = changeCase(createDefaultConfig(data), data, 'antec_c5_argb');
  cfg = changeCooler(cfg, data, 'noctua_nh_d15_g2');
  const antFans: Record<string, { state: FanState; rpm_pct: number }> = {};
  for (const s of getCase('antec_c5_argb')!.fan_slots) antFans[s.id] = { state: 'none', rpm_pct: 0 };
  for (const id of ['top_1', 'top_2']) antFans[id] = { state: 'exhaust', rpm_pct: 100 };
  for (const id of ['side_1', 'side_2', 'side_3', 'bot_1', 'bot_2', 'bot_3', 'rear_1']) antFans[id] = { state: 'intake', rpm_pct: 100 };
  cfg = sanitizeConfig({ ...cfg, gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', ambientC: 27, airDirection: 'left_to_right', fans: antFans }, data);
  const b = resolveBuild(data, cfg);
  const geo = buildGeometry(b.pcCase, b.cooler, b.gpu, cfg.aioZone, cfg.topGlass);
  const thermal = computeThermal({ ...b, config: cfg });
  const field = buildFlowField({ geo, thermal, pcCase: b.pcCase, cooler: b.cooler, gpu: b.gpu, config: cfg });
  const sim = new AirflowSimulation();
  sim.setModel({ geo, thermal, pcCase: b.pcCase, cooler: b.cooler, gpu: b.gpu, config: cfg });

  const top2 = geo.fans.find((f) => f.id === 'top_2')!;
  let probeSum = 0;
  let samples = 0;
  let maxInProbe = 0;
  for (let i = 0; i < 300; i++) {
    sim.step(1 / 60);
    if (i >= 120 && i % 15 === 0) {
      const y0 = top2.cy + top2.ry + 0.025;
      const y1 = top2.cy + top2.ry + 0.155;
      const n = sim.particles.filter((p) => p.alive && Math.abs(p.x - top2.cx) <= top2.rx * 0.85 && p.y >= y0 && p.y <= y1).length;
      probeSum += n;
      samples++;
      maxInProbe = Math.max(maxInProbe, n);
    }
  }
  const avgProbe = probeSum / Math.max(1, samples);
  const nearFace = sim.particles.filter((p) => p.alive && Math.abs(p.x - top2.cx) <= top2.rx * 0.8 && p.y > top2.cy + top2.ry + 0.005 && p.y < top2.cy + top2.ry + 0.05).length;
  console.log(`    exhaust probe under top_2: avg ${avgProbe.toFixed(1)} · max ${maxInProbe} · near-face ${nearFace} · alive ${sim.particles.filter((p) => p.alive).length}`);
  check('particles are visible right below the top-middle exhaust fan (avg ≥ 6, max ≥ 10)', avgProbe >= 6 && maxInProbe >= 10, `avg ${avgProbe.toFixed(1)} · max ${maxInProbe}`);
  check('particles reach the fan face before being captured (near-face count > 0)', nearFace > 0, `${nearFace}`);
  const vyAt = sampleFlow(field, top2.cx, top2.cy + 0.09)[1];
  check('exhaust suction field pulls air upward toward the top fan (vy < -0.1 at 0.09 u below)', vyAt < -0.1, `vy=${vyAt.toFixed(2)}`);

  // ---- Heat spread around GPU & cooler ----
  const gRect = geo.gpu.rect;
  const hBelow = sampleHeat(field, gRect.x + gRect.w * 0.5, gRect.y + gRect.h + 0.045);
  const hLeft = sampleHeat(field, gRect.x - 0.035, gRect.y + gRect.h * 0.5);
  const hRight = sampleHeat(field, gRect.x + gRect.w + 0.035, gRect.y + gRect.h * 0.5);
  const hAbove = sampleHeat(field, gRect.x + gRect.w * 0.55, gRect.y - 0.06);
  const cRect = geo.cooler.kind === 'air' ? geo.cooler.rect : null;
  const hCoolerSide = cRect ? sampleHeat(field, cRect.x + cRect.w * 0.5, cRect.y + cRect.h + 0.04) : 0;
  const hPlumeFar = cRect ? sampleHeat(field, cRect.x + cRect.w + 0.18, cRect.y + cRect.h * 0.55) : 0;
  console.log(`    heat field: GPU below ${hBelow.toFixed(2)} · left ${hLeft.toFixed(2)} · right ${hRight.toFixed(2)} · above ${hAbove.toFixed(2)} · cooler below ${hCoolerSide.toFixed(2)} · far plume ${hPlumeFar.toFixed(2)}`);
  check('GPU heat spreads below, beside and above the card (all > 0.08)', hBelow > 0.08 && hLeft > 0.08 && hRight > 0.08 && hAbove > 0.15);
  check('CPU cooler heat wraps around the tower & widens downstream (> 0.08)', hCoolerSide > 0.08 && hPlumeFar > 0.08);

  const outsideWarm = sim.particles.filter((p) => {
    if (!p.alive || p.heat <= 0.35) return false;
    const inGpu = p.x > gRect.x && p.x < gRect.x + gRect.w && p.y > gRect.y && p.y < gRect.y + gRect.h;
    const inCooler = !!cRect && p.x > cRect.x && p.x < cRect.x + cRect.w && p.y > cRect.y && p.y < cRect.y + cRect.h;
    return !inGpu && !inCooler;
  }).length;
  const warmTotal = sim.particles.filter((p) => p.alive && p.heat > 0.35).length;
  check('warm particles exist outside the GPU/cooler rectangles (heat carried into surrounding air: ≥ 25)', outsideWarm >= 25, `outsideWarm=${outsideWarm} / warmTotal=${warmTotal}`);
  const t0 = performance.now();
  buildFlowField({ geo, thermal, pcCase: b.pcCase, cooler: b.cooler, gpu: b.gpu, config: cfg });
  const fieldMs = performance.now() - t0;
  check('diffused field build still < 10 ms', fieldMs < 10, `${fieldMs.toFixed(2)} ms`);
}

// ===========================================================================
section('21. 2D CFD: LBM solver, mask builder, natural convection & particle tracer');
{
  const buildCfd = (cfg: SimConfig, rows: number) => {
    const build = resolveBuild(data, cfg);
    const thermal = computeThermal({ ...build, config: cfg });
    const geo = buildGeometry(build.pcCase, build.cooler, build.gpu, cfg.aioZone, cfg.topGlass);
    const mask = buildCfdMask(geo, thermal, build.pcCase, build.cooler, build.gpu, cfg, { rows });
    return { ...build, thermal, geo, mask };
  };
  /** Sim-space cell centre (cx, cy) for grid cell (i, j) of a CFD mask (bounds may include exterior). */
  const cellCentre = (mask: CfdMask, i: number, j: number): [number, number] => {
    const b = mask.bounds;
    return [b.xMin + ((i + 0.5) / mask.cols) * (b.xMax - b.xMin), b.yMin + ((j + 0.5) / mask.rows) * (b.yMax - b.yMin)];
  };
  const cellAt = (mask: CfdMask, x: number, y: number): number => {
    const b = mask.bounds;
    const i = Math.min(mask.cols - 1, Math.max(0, Math.floor(((x - b.xMin) / (b.xMax - b.xMin)) * mask.cols)));
    const j = Math.min(mask.rows - 1, Math.max(0, Math.floor(((y - b.yMin) / (b.yMax - b.yMin)) * mask.rows)));
    return j * mask.cols + i;
  };
  /** Case-wall vent openings per side (vent cells are fluid channels between interior and exterior). */
  const ventSides = (mask: CfdMask): { top: number; bottom: number; left: number; right: number; any: number } => {
    let top = 0;
    let bottom = 0;
    let left = 0;
    let right = 0;
    let any = 0;
    for (let k = 0; k < mask.vent.length; k++) {
      if (!mask.vent[k]) continue;
      any++;
      const [x, y] = cellCentre(mask, k % mask.cols, Math.floor(k / mask.cols));
      if (Math.abs(y) <= 0.03) top++;
      else if (Math.abs(y - 1) <= 0.03) bottom++;
      else if (Math.abs(x) <= 0.03) left++;
      else if (Math.abs(x - mask.aspect) <= 0.03) right++;
    }
    return { top, bottom, left, right, any };
  };
  /** Outer grid ring (open ambient reservoir) + total open cells. */
  const outerRing = (mask: CfdMask): { border: number; openOnBorder: number; solidOnBorder: number; openTotal: number } => {
    let border = 0;
    let openOnBorder = 0;
    let solidOnBorder = 0;
    let openTotal = 0;
    for (const v of mask.open) openTotal += v;
    const seen = (k: number): void => {
      border++;
      if (mask.open[k]) openOnBorder++;
      if (mask.solid[k]) solidOnBorder++;
    };
    for (let i = 0; i < mask.cols; i++) {
      seen(i);
      seen((mask.rows - 1) * mask.cols + i);
    }
    for (let j = 1; j < mask.rows - 1; j++) {
      seen(j * mask.cols);
      seen(j * mask.cols + mask.cols - 1);
    }
    return { border, openOnBorder, solidOnBorder, openTotal };
  };
  /** Advective heat flux theta·(u·n) leaving through the outer reservoir ring (lattice units). */
  const outletFlux = (mask: CfdMask, solver: CpuLbmSolver): { top: number; left: number; net: number } => {
    let top = 0;
    let left = 0;
    let net = 0;
    for (let i = 0; i < mask.cols; i++) {
      if (mask.open[i]) {
        const f = solver.theta[i] * solver.uy[i]; // top row: lattice +y points out
        top += f;
        net += f;
      }
      const b = (mask.rows - 1) * mask.cols + i;
      if (mask.open[b]) net += solver.theta[b] * -solver.uy[b];
    }
    for (let j = 0; j < mask.rows; j++) {
      if (mask.open[j * mask.cols]) {
        const f = solver.theta[j * mask.cols] * -solver.ux[j * mask.cols];
        left += f;
        net += f;
      }
      const r = j * mask.cols + mask.cols - 1;
      if (mask.open[r]) net += solver.theta[r] * solver.ux[r];
    }
    return { top, left, net };
  };
  /** Mean temperature rise inside the case only (excludes the exterior halo cells). */
  const interiorMeanTheta = (mask: CfdMask, solver: CpuLbmSolver): number => {
    const b = mask.bounds;
    const dx = (b.xMax - b.xMin) / mask.cols;
    const dy = (b.yMax - b.yMin) / mask.rows;
    let sum = 0;
    let n = 0;
    for (let j = 0; j < mask.rows; j++) {
      for (let i = 0; i < mask.cols; i++) {
        const k = j * mask.cols + i;
        if (mask.solid[k]) continue;
        const x = b.xMin + (i + 0.5) * dx;
        const y = b.yMin + (j + 0.5) * dy;
        if (x < 0 || x > mask.aspect || y < 0 || y > 1) continue;
        sum += solver.theta[k];
        n++;
      }
    }
    return n > 0 ? sum / n : 0;
  };

  // ---- 21a. Mask builder: geometry, solids, vents, porous GPU, heat sources & fan directions ----
  const defScene = buildCfd(defaultCfg, 72);
  const mask = defScene.mask;
  const geo = defScene.geo;
  const ring = ventSides(mask);
  const outer = outerRing(mask);
  const expDomainW = geo.aspect + 2 * CFD_EXT_MARGIN;
  const expDomainH = 1 + 2 * CFD_EXT_MARGIN;
  check(
    'mask grid covers the case + exterior halo (72 rows over 1.24 domain height, square cells; bounds = [-0.12, aspect+0.12] × [-0.12, 1.12])',
    mask.rows === 72 &&
      mask.cols === Math.round(72 * (expDomainW / expDomainH)) &&
      mask.bounds.xMin === -CFD_EXT_MARGIN &&
      mask.bounds.xMax === geo.aspect + CFD_EXT_MARGIN &&
      mask.bounds.yMin === -CFD_EXT_MARGIN &&
      mask.bounds.yMax === 1 + CFD_EXT_MARGIN &&
      mask.vent.length === mask.cols * mask.rows,
    `${mask.cols}×${mask.rows} · bounds [${mask.bounds.xMin.toFixed(2)}, ${mask.bounds.xMax.toFixed(2)}] × [${mask.bounds.yMin.toFixed(2)}, ${mask.bounds.yMax.toFixed(2)}]`,
  );
  check(
    'outer grid ring is the open ambient reservoir (every border cell open, none solid) with fluid exterior halo cells between it and the case wall',
    outer.openOnBorder === outer.border && outer.solidOnBorder === 0 && outer.openTotal < outer.border * 2 && outer.openTotal >= outer.border,
    `${outer.openOnBorder}/${outer.border} border open · ${outer.openTotal} open cells`,
  );
  check('fan slots open the matching case-wall vents (top, bottom, rear, front/side)', ring.top > 8 && ring.bottom > 8 && ring.left > 3 && ring.right > 8, JSON.stringify(ring));

  const glassScene = buildCfd(sanitizeConfig({ ...defaultCfg, topGlass: true }, data), 72);
  const glassRing = ventSides(glassScene.mask);
  check('glass-top mode closes every top vent cell (0 top vents) while side/bottom/rear stay open', glassRing.top === 0 && glassRing.any > 20 && glassRing.bottom > 8 && glassRing.right > 8, `glass top=${glassRing.top} any=${glassRing.any}`);

  if (geo.cooler.kind === 'aio') {
    const p = geo.cooler.pump.rect;
    check('AIO pump block is solid bounce-back (center cell)', mask.solid[cellAt(mask, p.x + p.w / 2, p.y + p.h / 2)] === 1);
  }
  if (geo.radiator) {
    const rr = geo.radiator.rect;
    const rk = cellAt(mask, rr.x + rr.w / 2, rr.y + rr.h / 2);
    check('bound AIO radiator releases CPU heat into the air (heat at radiator center, not solid)', mask.heat[rk] > 0 && mask.solid[rk] === 0, `heat=${mask.heat[rk].toFixed(4)}`);
  }
  const gr = geo.gpu.rect;
  const gk = cellAt(mask, gr.x + gr.w / 2, gr.y + gr.h / 2);
  const rearGk = cellAt(mask, gr.x + gr.w * 0.05, gr.y + gr.h / 2);
  check('GPU is a porous heat source (fluid, heated, anisotropic drag: sideways >> through-flow)', mask.solid[gk] === 0 && mask.heat[gk] > 0 && mask.dragX[gk] > mask.dragY[gk] && mask.dragY[gk] >= 0.02, `heat=${mask.heat[gk].toFixed(4)} dragX=${mask.dragX[gk].toFixed(3)} dragY=${mask.dragY[gk].toFixed(3)}`);
  check('GPU bracket side is more open than the fin stack (rear drag < center dragX)', mask.dragX[rearGk] < mask.dragX[gk], `${mask.dragX[rearGk].toFixed(3)} < ${mask.dragX[gk].toFixed(3)}`);
  let countedHeatCells = 0;
  for (let k = 0; k < mask.heat.length; k++) if (mask.heat[k] > 0) countedHeatCells++;
  const expectedW=defScene.thermal.power_cpu_w+defScene.thermal.power_gpu_w+40+defScene.thermal.psu_heat_w;
  check('heat accounting: mask.heatCells matches scan and totalHeatInput accounts for PSU discharge exactly once', countedHeatCells === mask.heatCells && Math.abs(mask.totalHeatInput - expectedW) < 1e-6, `${mask.heatCells} cells · ${mask.totalHeatInput.toFixed(1)} W`);

  const fanVis = (id: string) => geo.fans.find((f) => f.id === id)!;
  const topVis = fanVis('top_2');
  const botVis = fanVis('bot_2');
  const sideVis = fanVis('side_2');
  const rearVis = fanVis('rear_1');
  const topFk = cellAt(mask, topVis.cx, topVis.cy);
  const botFk = cellAt(mask, botVis.cx, botVis.cy);
  const sideFk = cellAt(mask, sideVis.cx, sideVis.cy);
  const rearFk = cellAt(mask, rearVis.cx, rearVis.cy);
  check('fan forcing directions in the mask: top exhaust ↑, bottom intake ↑, side intake ←, rear exhaust ←',
    mask.fanK[topFk] > 0 && mask.fanUy[topFk] > 0 &&
    mask.fanK[botFk] > 0 && mask.fanUy[botFk] > 0 &&
    mask.fanK[sideFk] > 0 && mask.fanUx[sideFk] < 0 &&
    mask.fanK[rearFk] > 0 && mask.fanUx[rearFk] < 0,
    `top uy=${mask.fanUy[topFk].toFixed(3)} · bottom uy=${mask.fanUy[botFk].toFixed(3)} · side ux=${mask.fanUx[sideFk].toFixed(3)} · rear ux=${mask.fanUx[rearFk].toFixed(3)}`);

  // Air cooler: tower heat + jet direction follows config.airDirection
  const airR2L = buildCfd(sanitizeConfig({ ...changeCooler(defaultCfg, data, 'noctua_nh_d15_g2'), airDirection: 'right_to_left' }, data), 72);
  const airL2R = buildCfd(sanitizeConfig({ ...changeCooler(defaultCfg, data, 'noctua_nh_d15_g2'), airDirection: 'left_to_right' }, data), 72);
  const airCoolRect = airR2L.geo.cooler.kind === 'air' ? airR2L.geo.cooler.rect : null;
  if (airCoolRect) {
    const jk = cellAt(airR2L.mask, airCoolRect.x + airCoolRect.w / 2, airCoolRect.y + airCoolRect.h / 2);
    const jk2 = cellAt(airL2R.mask, airCoolRect.x + airCoolRect.w / 2, airCoolRect.y + airCoolRect.h / 2);
    check('air cooler: tower is heated & fan jet flips with airDirection (R→L negative, L→R positive)',
      airR2L.mask.heat[jk] > 0 && airR2L.mask.fanK[jk] > 0 && airR2L.mask.fanUx[jk] < 0 && airL2R.mask.fanUx[jk2] > 0,
      `R→L ux=${airR2L.mask.fanUx[jk].toFixed(3)} · L→R ux=${airL2R.mask.fanUx[jk2].toFixed(3)}`);
  } else {
    check('air cooler tower build (NH-D15 G2 in O11) resolves to air geometry', false);
  }

  const mask144 = buildCfd(defaultCfg, 144).mask;
  const heatSum = (m: CfdMask) => m.heat.reduce((a, c) => a + c, 0);
  const heatRatio = heatSum(mask) / heatSum(mask144);
  const gpuHeat72 = mask.heat[cellAt(mask, gr.x + gr.w / 2, gr.y + gr.h / 2)];
  const gpuHeat144 = mask144.heat[cellAt(mask144, gr.x + gr.w / 2, gr.y + gr.h / 2)];
  check(
    'per-cell heat is resolution-independent (GPU centre heat at 72 vs 144 rows within 10%) so WebGPU (180 rows) & CPU worker (92 rows) read the same temperature scale; total heat input scales with interior rows² (0.25)',
    Math.abs(gpuHeat72 / gpuHeat144 - 1) < 0.1 && Math.abs(heatRatio - 0.25) < 0.01 && CFD_HEAT_REF_ROWS === 144 && CFD_HEAT_PER_WATT > 0,
    `cell ratio=${(gpuHeat72 / gpuHeat144).toFixed(3)} · total ratio=${heatRatio.toFixed(4)}`,
  );

  // ---- 21b. Synthetic closed cavity: mass conservation + Boussinesq natural convection ----
  const cavity = (): CfdMask => {
    const c = 24;
    const n = c * c;
    const solid = new Uint8Array(n);
    const hArr = new Float32Array(n);
    for (let i = 0; i < c; i++) {
      solid[i] = 1;
      solid[(c - 1) * c + i] = 1;
    }
    for (let j = 0; j < c; j++) {
      solid[j * c] = 1;
      solid[j * c + c - 1] = 1;
    }
    // Heater near the floor (rows 18–19, cols 10–13)
    for (let j = 18; j < 20; j++) for (let i = 10; i < 14; i++) hArr[j * c + i] = 0.06;
    return {
      cols: c, rows: c, aspect: 1, bounds: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 }, solid, open: new Uint8Array(n), vent: new Uint8Array(n),
      fanUx: new Float32Array(n), fanUy: new Float32Array(n), fanK: new Float32Array(n),
      dragX: new Float32Array(n), dragY: new Float32Array(n), heat: hArr, cool: new Float32Array(n),
      totalHeatInput: 0.48, heatCells: 8,
    };
  };
  const cavityStats = (buoyancy: number) => {
    const cm = cavity();
    const solver = new CpuLbmSolver(cm, { buoyancy });
    const massOf = (): number => {
      let m = 0;
      for (let idx = 0; idx < solver.n; idx++) {
        if (cm.solid[idx]) continue;
        for (let k = 0; k < 9; k++) m += solver.f[idx * 9 + k];
      }
      return m;
    };
    const m0 = massOf();
    for (let i = 0; i < 700; i++) solver.step();
    const m1 = massOf();
    let uyAbove = 0;
    let cnt = 0;
    for (let j = 4; j < 9; j++) for (const i of [12, 13]) { uyAbove += solver.uy[j * cm.cols + i]; cnt++; }
    let thUpper = 0;
    let upperN = 0;
    for (let j = 2; j < 7; j++) for (let i = 4; i < 20; i++) { const k = j * cm.cols + i; if (!cm.solid[k]) { thUpper += solver.theta[k]; upperN++; } }
    return { massRel: Math.abs(m1 - m0) / m0, uyAbove: uyAbove / cnt, thUpper: thUpper / upperN, maxSpeed: solver.stats().maxSpeed, finite: quietNaNCheck(solver.rho) && quietNaNCheck(solver.theta) };
  };
  const buoyRun = cavityStats(DEFAULT_CFD_PARAMS.buoyancy);
  const controlRun = cavityStats(0);
  console.log(`    closed cavity: buoyant uy↑ ${buoyRun.uyAbove.toFixed(4)} · upper θ ${buoyRun.thUpper.toFixed(3)} · max|u| ${buoyRun.maxSpeed.toFixed(4)} · Δm/m ${buoyRun.massRel.toExponential(1)} | control uy↑ ${controlRun.uyAbove.toFixed(4)} · upper θ ${controlRun.thUpper.toFixed(3)}`);
  check('closed-cavity LBM conserves mass (|Δm|/m < 1e-4) and stays finite with buoyancy forcing', buoyRun.finite && buoyRun.massRel < 1e-4 && buoyRun.massRel > 0);
  check('Boussinesq buoyancy drives an upward plume above the heater (hot air rises; diffusion-only control has zero flow)',
    buoyRun.uyAbove > 0.001 && buoyRun.maxSpeed > 0.002 && controlRun.maxSpeed < 1e-6 && Math.abs(controlRun.uyAbove) < 1e-6);
  check('convection carries more heat into the upper cavity than pure diffusion (+10% upper θ)', buoyRun.thUpper > controlRun.thUpper * 1.1, `${buoyRun.thUpper.toFixed(3)} vs ${controlRun.thUpper.toFixed(3)}`);

  // ---- 21c. Real scenes: fan-driven through-flow vs buoyancy-only natural convection ----
  const noFanMap: Record<string, { state: FanState; rpm_pct: number }> = {};
  for (const s of defScene.pcCase.fan_slots) noFanMap[s.id] = { state: 'none', rpm_pct: 0 };
  const noFanCfg = sanitizeConfig({ ...defaultCfg, fans: noFanMap, aioRpmPct: 0 }, data);
  const CFD_ROWS = 64;
  const CFD_STEPS = 1500;

  const runScene = (cfg: SimConfig) => {
    const sc = buildCfd(cfg===noFanCfg ? defaultCfg : cfg, CFD_ROWS);
    if(cfg===noFanCfg){
      const off=buildCfd(cfg,CFD_ROWS).mask;
      check('PCIe jet still runs with case fans off',off.fanK.some((k,i)=>k>0&&off.fanUx[i]<0&&off.vent[i]===1));
      // Match wattage and geometry before isolating passive transport.
      // Separate passive reference with the GPU's forced jet also disabled.
      sc.mask.fanK.fill(0);sc.mask.fanUx.fill(0);sc.mask.fanUy.fill(0);
    }
    const solver = new CpuLbmSolver(sc.mask);
    for (let i = 0; i < CFD_STEPS; i++) solver.step();
    return { sc, solver };
  };
  const fanRun = runScene(defaultCfg);
  const calmRun = runScene(noFanCfg);
  const stFan = fanRun.solver.stats();
  const stCalm = calmRun.solver.stats();
  const fanMask = fanRun.sc.mask;
  const calmMask = calmRun.sc.mask;
  const fanFlux = outletFlux(fanMask, fanRun.solver);
  const calmFlux = outletFlux(calmMask, calmRun.solver);
  console.log(`    fans on: meanθ ${stFan.meanTheta.toFixed(2)} · max|u| ${stFan.maxSpeed.toFixed(3)} · vent flux ↑top ${fanFlux.top.toFixed(2)} net ${fanFlux.net.toFixed(2)}`);
  console.log(`    no fans: meanθ ${stCalm.meanTheta.toFixed(2)} · max|u| ${stCalm.maxSpeed.toFixed(3)} · vent flux ↑top ${calmFlux.top.toFixed(2)} net ${calmFlux.net.toFixed(2)}`);

  const fanFinite = quietNaNCheck(fanRun.solver.rho) && quietNaNCheck(fanRun.solver.ux) && quietNaNCheck(fanRun.solver.uy) && quietNaNCheck(fanRun.solver.theta);
  let boundsOk = true;
  for (let k = 0; k < fanRun.solver.n; k++) {
    if (fanMask.solid[k]) { if (fanRun.solver.ux[k] !== 0 || fanRun.solver.uy[k] !== 0) boundsOk = false; continue; }
    if (fanRun.solver.rho[k] < 0.25 || fanRun.solver.rho[k] > 3 || fanRun.solver.theta[k] < 0) { boundsOk = false; break; }
  }
  check('default scene: finite fields, rho∈[0.25,3], θ≥0, solid cells exactly at rest, |u| ≤ uMax', fanFinite && boundsOk && stFan.maxSpeed <= DEFAULT_CFD_PARAMS.uMax + 1e-5 && stFan.maxSpeed > 0.02, `max|u|=${stFan.maxSpeed.toFixed(3)}`);

  const gFan = fanRun.sc.geo;
  const top2 = gFan.fans.find((f) => f.id === 'top_2')!;
  const bot2 = gFan.fans.find((f) => f.id === 'bot_2')!;
  const side2 = gFan.fans.find((f) => f.id === 'side_2')!;
  const atCell = (solver: CpuLbmSolver, m: CfdMask, x: number, y: number) => {
    const k = cellAt(m, x, y);
    return { ux: solver.ux[k], uy: solver.uy[k], theta: solver.theta[k] };
  };
  const belowTop = atCell(fanRun.solver, fanMask, top2.cx, top2.cy + 0.08);
  const aboveBot = atCell(fanRun.solver, fanMask, bot2.cx, bot2.cy - 0.08);
  const frontSide = atCell(fanRun.solver, fanMask, side2.cx - side2.rx - 0.07, side2.cy);
  check('fan-driven flow: top exhaust pulls air upward, bottom intake pushes air upward, side intake blows left',
    belowTop.uy > 0.008 && aboveBot.uy > 0.005 && frontSide.ux < -0.008,
    `below top uy=${belowTop.uy.toFixed(3)} · above bottom uy=${aboveBot.uy.toFixed(3)} · front of side ux=${frontSide.ux.toFixed(3)}`);
  check('heat leaves the CFD domain through the outer reservoir ring: net outward advective flux > 0 (top + rear)', fanFlux.top > 0.04 && fanFlux.left > 0.01 && fanFlux.net > 0.08, `top=${fanFlux.top.toFixed(2)} left=${fanFlux.left.toFixed(2)} net=${fanFlux.net.toFixed(2)}`);

  let calmFanK = 0;
  for (let k = 0; k < calmMask.fanK.length; k++) calmFanK += calmMask.fanK[k];
  const belowTopCalm = atCell(calmRun.solver, calmMask, top2.cx, top2.cy + 0.08);
  check('no-fan state has zero fan forcing; buoyancy alone still drives upward flow below the top vent', calmFanK === 0 && stCalm.maxSpeed > 0.008 && belowTopCalm.uy > 0.003, `max|u|=${stCalm.maxSpeed.toFixed(3)} · below top uy=${belowTopCalm.uy.toFixed(3)}`);
  check('natural convection still exports heat out of the top (outward flux at the outer ring > 0)', calmFlux.top > 0.003 && calmFlux.net > 0.003, `top=${calmFlux.top.toFixed(3)} net=${calmFlux.net.toFixed(3)}`);
  const fanInterior = interiorMeanTheta(fanMask, fanRun.solver);
  const calmInterior = interiorMeanTheta(calmMask, calmRun.solver);
  check('fans remove heat: mean case-interior temperature with fans is >20% lower than with all fans/AIO off', calmInterior > fanInterior * 1.2, `${fanInterior.toFixed(2)} vs ${calmInterior.toFixed(2)} ℃`);

  // ---- 21d. Snapshot packing (lattice → sim space) & CFD-driven particle tracer ----
  const tiny = packCfdSnapshot(
    2, 2, 1,
    new Float32Array([0.1, 0, 0, 0]),
    new Float32Array([0.2, 0, 0, 0]),
    new Float32Array([-1, 0, CFD_HEAT_REF / 2, CFD_HEAT_REF * 4]),
    CFD_VEL_TO_SIM,
    CFD_HEAT_REF,
    { steps: 1, maxSpeed: 0.2, maxTheta: CFD_HEAT_REF * 4, meanTheta: 1, backend: 'cpu', msPerStep: 1 },
    new Uint8Array([1, 0, 0, 0]),
  );
  check('packCfdSnapshot: +uy(lattice up) → −vy(sim down), heat clamps to [0,1], solid mask passes through, default bounds = case rect',
    Math.abs(tiny.vx[0] - 0.1 * CFD_VEL_TO_SIM) < 1e-6 && Math.abs(tiny.vy[0] + 0.2 * CFD_VEL_TO_SIM) < 1e-6 &&
    tiny.heat[0] === 0 && tiny.heat[1] === 0 && Math.abs(tiny.heat[2] - 0.5) < 1e-6 && tiny.heat[3] === 1 &&
    tiny.solid instanceof Uint8Array && tiny.solid[0] === 1 && tiny.solid[1] === 0 &&
    tiny.bounds.xMin === 0 && tiny.bounds.xMax === 1 && tiny.bounds.yMin === 0 && tiny.bounds.yMax === 1);

  const fanStats = fanRun.solver.stats();
  const packed = packCfdSnapshot(
    fanRun.solver.cols, fanRun.solver.rows, fanRun.solver.aspect,
    fanRun.solver.ux, fanRun.solver.uy, fanRun.solver.theta,
    CFD_VEL_TO_SIM, CFD_HEAT_REF,
    { steps: fanRun.solver.steps, ...fanStats, backend: 'cpu', msPerStep: 1 },
    new Uint8Array(fanMask.solid),
    fanMask.bounds,
  );
  const cfdField = { cols: packed.cols, rows: packed.rows, aspect: packed.aspect, bounds: packed.bounds, vx: packed.vx, vy: packed.vy, heat: packed.heat, solid: packed.solid };
  const pumpCell = cellAt(fanMask, gFan.cooler.kind === 'aio' ? gFan.cooler.pump.rect.x + gFan.cooler.pump.rect.w / 2 : 0.5 * fanMask.aspect, gFan.cooler.kind === 'aio' ? gFan.cooler.pump.rect.y + gFan.cooler.pump.rect.h / 2 : 0.5);
  const [pumpCx, pumpCy] = cellCentre(fanMask, pumpCell % fanMask.cols, Math.floor(pumpCell / fanMask.cols));
  check('isSolidAt() recognises solid cells in the CFD snapshot & rejects fluid air cells (using the exterior-aware bounds)',
    isSolidAt(cfdField, pumpCx, pumpCy) &&
    !isSolidAt(cfdField, gFan.gpu.rect.x + gFan.gpu.rect.w / 2, gFan.gpu.rect.y + gFan.gpu.rect.h / 2) &&
    !isSolidAt(cfdField, 0.5 * gFan.aspect, -0.06));

  const sim = new AirflowSimulation();
  sim.setModel({ geo: gFan, thermal: fanRun.sc.thermal, pcCase: fanRun.sc.pcCase, cooler: fanRun.sc.cooler, gpu: fanRun.sc.gpu, config: defaultCfg });
  sim.setExternalField(cfdField);
  const prevPos = new Map<number, [number, number]>();
  for (let i = 0; i < 300; i++) {
    if (i === 299) {
      sim.particles.forEach((p, idx) => { if (p.alive) prevPos.set(idx, [p.x, p.y]); });
    }
    sim.step(1 / 60);
  }
  const alive = sim.particles.filter((p) => p.alive);
  const inSolid = alive.filter((p) => isSolidAt(cfdField, p.x, p.y)).length;
  const warm = alive.filter((p) => p.heat > 0.25).length;
  let moved = 0;
  let tracked = 0;
  sim.particles.forEach((p, idx) => {
    const q = prevPos.get(idx);
    if (!p.alive || !q) return;
    tracked++;
    if (Math.hypot(p.x - q[0], p.y - q[1]) > 0.0005) moved++;
  });
  console.log(`    CFD tracers: alive ${alive.length} · in solid ${inSolid} · warm(>0.25) ${warm} · moving ${moved}/${tracked}`);
  check('CFD field drives particles: ≥240 stay alive, none sit inside solids, and ≥60% advect frame-to-frame', alive.length >= 240 && inSolid === 0 && tracked > 200 && moved / tracked >= 0.6, `${moved}/${tracked}`);
  check('particles pick up heat from the CFD temperature field (≥40 warm tracers, heat carried outside GPU/cooler)', warm >= 40, `${warm} warm`);
  sim.setExternalField(null);
  check('setExternalField(null) restores the built-in heuristic field (no solid mask, fallback intact)', sim.field !== null && sim.field.solid === undefined && !sim.field.heat.some((h) => !Number.isFinite(h)));

  // ---- 21e. All 20 case layouts: mask builds & solver runs cleanly ----
  let cfdValid = 0;
  const cfdFails: string[] = [];
  for (const pcCase of data.cases) {
    try {
      const cfg = sanitizeConfig({ ...createDefaultConfig(data), caseId: pcCase.id, gpuId: 'rtx_5090', load: 'stress' }, data);
      const sc = buildCfd(cfg, 48);
      const solver = new CpuLbmSolver(sc.mask);
      for (let i = 0; i < 12; i++) solver.step();
      const st = solver.stats();
      const finite = quietNaNCheck(solver.rho) && quietNaNCheck(solver.ux) && quietNaNCheck(solver.uy) && quietNaNCheck(solver.theta);
      const vents = ventSides(sc.mask).any;
      const ring = outerRing(sc.mask);
      if (finite && vents > 0 && ring.openOnBorder === ring.border && sc.mask.heatCells > 0 && sc.mask.totalHeatInput > 0 && st.maxSpeed <= solver.params.uMax + 1e-5) cfdValid++;
      else cfdFails.push(pcCase.id);
    } catch (err) {
      cfdFails.push(`${pcCase.id}:${String(err)}`);
    }
  }
  check('all 20 case layouts build a valid CFD mask (case + exterior halo, open reservoir ring, wall vents, heat sources) & run 12 LBM steps (finite, |u|≤uMax)', cfdValid === 20, `${cfdValid}/20${cfdFails.length ? ' ' + cfdFails.join(',') : ''}`);

  // ---- 21f. Exterior halo: hot exhaust leaves the case into the exterior and is pulled back in by a nearby intake ----
  {
    const rowsExt = 64;
    const stepsExt = 1500;
    const airBase = changeCooler(createDefaultConfig(data), data, 'noctua_nh_d15_g2');
    const topOff = { ...airBase.fans, top_3: { state: 'none' as const, rpm_pct: 0 } };
    const extRun = (top1: FanState) => {
      const cfg = sanitizeConfig(
        { ...airBase, fans: { ...topOff, top_1: { state: top1, rpm_pct: top1 === 'none' ? 0 : 65 }, top_2: { state: 'exhaust', rpm_pct: 65 } } },
        data,
      );
      const sc = buildCfd(cfg, rowsExt);
      const solver = new CpuLbmSolver(sc.mask);
      for (let i = 0; i < stepsExt; i++) solver.step();
      const t1 = sc.geo.fans.find((f) => f.id === 'top_1')!;
      const t2 = sc.geo.fans.find((f) => f.id === 'top_2')!;
      const at = (x: number, y: number) => {
        const k = cellAt(sc.mask, x, y);
        return { theta: solver.theta[k], ux: solver.ux[k], uy: solver.uy[k] };
      };
      // Top_1 vent cells (case-wall vent openings above the top_1 fan): average temperature, uy and
      // inward heat flux (theta × view factor into the case; uy < 0 = flow into the case).
      let ventTheta = 0;
      let ventUy = 0;
      let fluxIn = 0;
      let ventN = 0;
      for (let k = 0; k < sc.mask.vent.length; k++) {
        if (!sc.mask.vent[k]) continue;
        const [vx, vy] = cellCentre(sc.mask, k % sc.mask.cols, Math.floor(k / sc.mask.cols));
        if (Math.abs(vy) > 0.03 || Math.abs(vx - t1.cx) > t1.rx) continue;
        ventN++;
        ventTheta += solver.theta[k];
        ventUy += solver.uy[k];
        fluxIn += solver.theta[k] * -solver.uy[k];
      }
      return {
        sc,
        solver,
        outAboveExhaust: at(t2.cx, -0.04),
        outAboveIntake: at(t1.cx, -0.03),
        insideBelowIntake: at(t1.cx, 0.1),
        ventTheta: ventTheta / Math.max(1, ventN),
        ventUy: ventUy / Math.max(1, ventN),
        fluxIn: fluxIn / Math.max(1, ventN),
        ventN,
      };
    };
    const recirc = extRun('intake');
    const intakeOff = extRun('none');
    const intakeExhaust = extRun('exhaust');
    console.log(
      `    exterior halo: above exhaust θ=${recirc.outAboveExhaust.theta.toFixed(2)} uy=${recirc.outAboveExhaust.uy.toFixed(3)} · top_1 intake: outside θ=${recirc.outAboveIntake.theta.toFixed(2)} uy=${recirc.outAboveIntake.uy.toFixed(3)}, vent θ=${recirc.ventTheta.toFixed(2)} fluxIn=${recirc.fluxIn.toFixed(4)} · swap to exhaust: vent fluxIn=${intakeExhaust.fluxIn.toFixed(4)}`,
    );
    check(
      'exterior halo: hot exhaust leaves through the top_2 vent into the exterior (warm plume, upward flow) — visible outside the case',
      recirc.outAboveExhaust.theta > 0.15 && recirc.outAboveExhaust.uy > 0.005 && recirc.ventN > 0,
      `θ=${recirc.outAboveExhaust.theta.toFixed(2)} uy=${recirc.outAboveExhaust.uy.toFixed(3)}`,
    );
    check(
      'nearby intake fan (top_1) pulls that warm exterior air back into the case: inward flow at the vent, warm vent air, positive inward heat flux — while top_1 off/exhaust has outward flow & no inward heat flux',
      recirc.outAboveIntake.uy < -0.004 &&
        recirc.outAboveIntake.theta > 0.03 &&
        recirc.ventUy < -0.004 &&
        recirc.ventTheta > 0.05 &&
        recirc.fluxIn > 0.0005 &&
        intakeOff.ventUy > 0 &&
        intakeOff.fluxIn < 0 &&
        intakeExhaust.ventUy > 0 &&
        intakeExhaust.fluxIn < 0 &&
        recirc.outAboveExhaust.theta > 0.15,
      `intake: uy=${recirc.ventUy.toFixed(3)} θ=${recirc.ventTheta.toFixed(2)} fluxIn=${recirc.fluxIn.toFixed(4)} · off: uy=${intakeOff.ventUy.toFixed(3)} fluxIn=${intakeOff.fluxIn.toFixed(4)} · exhaust: uy=${intakeExhaust.ventUy.toFixed(3)} fluxIn=${intakeExhaust.fluxIn.toFixed(4)}`,
    );
  }
}

// ===========================================================================
section('22. Launch package: SEO metadata, info pages, static assets & analytics');
{
  const root = process.cwd();
  const pub = (name: string): string => resolve(root, 'public', name);
  const html = readFileSync(resolve(root, 'index.html'), 'utf8');

  const pngSize = (file: string): { w: number; h: number } | null => {
    try {
      const buf = readFileSync(file);
      if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG' || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    } catch {
      return null;
    }
  };

  // ---- Site configuration (single source of truth for domain + contact) ----
  check(
    'site config: https SITE_URL (no trailing slash), contact e-mail & OG image path',
    /^https:\/\/[a-z0-9.-]+$/i.test(SITE_URL) &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(CONTACT_EMAIL) &&
      OG_IMAGE_PATH === '/og-image.png' &&
      siteUrl(OG_IMAGE_PATH) === `${SITE_URL}/og-image.png`,
    `${SITE_URL} · ${CONTACT_EMAIL}`,
  );
  if (/@.*\.pages\.dev$/i.test(CONTACT_EMAIL)) {
    console.log('    note: CONTACT_EMAIL still uses a *.pages.dev placeholder — change it in src/config/site.ts before launch');
  }
  if (/^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(SITE_URL)) {
    console.log('    info: SITE_URL uses the free *.pages.dev subdomain (no custom domain attached)');
  }

  // ---- Bilingual info pages (About / Privacy / Disclaimer / Contact) -------
  const pageText = (id: InfoPageId, locale: Locale): string => {
    const content = INFO_PAGES[id][locale];
    return [content.title, ...content.blocks.flatMap((b) => [b.heading, ...(b.paragraphs ?? []), ...(b.bullets ?? [])])].join('\n');
  };
  const locales: Locale[] = ['en', 'zh-HK', 'ja', 'ko'];
  const requiredIds: InfoPageId[] = ['about', 'privacy', 'terms', 'contact'];
  check('all 4 info pages exist (about / privacy / terms / contact)', requiredIds.every((id) => INFO_PAGE_IDS.includes(id)) && INFO_PAGE_IDS.length === 4);
  let infoParity = true;
  for (const id of INFO_PAGE_IDS) {
    const en = INFO_PAGES[id].en;
    if (!en.title.trim() || en.blocks.length < 3) infoParity = false;
    for (const loc of locales) {
      const cur = INFO_PAGES[id][loc];
      if (!cur.title.trim() || !cur.kicker.trim()) infoParity = false;
      if (loc !== 'en' && cur.title === en.title) infoParity = false;
      if (cur.blocks.length !== en.blocks.length) infoParity = false;
      for (let i = 0; i < en.blocks.length && i < cur.blocks.length; i++) {
        const a = en.blocks[i];
        const b = cur.blocks[i];
        if (!b.heading.trim()) infoParity = false;
        if ((a.paragraphs?.length ?? 0) !== (b.paragraphs?.length ?? 0)) infoParity = false;
        if ((a.bullets?.length ?? 0) !== (b.bullets?.length ?? 0)) infoParity = false;
      }
    }
  }
  check('info pages exist in all 4 languages with mirrored block structure (titles, headings, paragraphs, bullets)', infoParity);

  const privacyEn = pageText('privacy', 'en').toLowerCase();
  const privacyZh = pageText('privacy', 'zh-HK');
  const privacyJa = pageText('privacy', 'ja');
  const privacyKo = pageText('privacy', 'ko');
  check(
    'privacy policy covers local storage, cookieless analytics, hosting logs, advertising/consent & contact e-mail in en / zh-HK / ja / ko',
    ['local storage', 'analytics', 'server logs', 'advertising', 'consent', CONTACT_EMAIL.toLowerCase()].every((k) => privacyEn.includes(k.toLowerCase())) &&
      ['本機儲存', '流量分析', '伺服器日誌', '廣告', '同意', CONTACT_EMAIL].every((k) => privacyZh.includes(k)) &&
      ['ローカルストレージ', 'アクセス解析', 'サーバーログ', '広告', '同意', CONTACT_EMAIL].every((k) => privacyJa.includes(k)) &&
      ['로컬 저장소', '트래픽 분석', '서버 로그', '광고', '동의', CONTACT_EMAIL].every((k) => privacyKo.includes(k)),
  );
  const termsEn = pageText('terms', 'en').toLowerCase();
  const termsZh = pageText('terms', 'zh-HK');
  const termsJa = pageText('terms', 'ja');
  const termsKo = pageText('terms', 'ko');
  check(
    'disclaimer states estimates are not lab measurements, explains the 2D CFD limitation, trademarks & affiliate disclosure in all 4 languages',
    ['estimates', 'not laboratory', '2d', 'trademarks', 'affiliate'].every((k) => termsEn.includes(k)) &&
      ['估算', '並非實驗室', '商標', '聯盟'].every((k) => termsZh.includes(k)) &&
      ['推定値', '実験室', '商標', 'アフィリエイト'].every((k) => termsJa.includes(k)) &&
      ['추정치', '실험실', '상표', '어필리에이트'].every((k) => termsKo.includes(k)),
  );
  check(
    'about page explains CFD (Lattice-Boltzmann / WebGPU fallback), the 120-item hardware set (incl. PSU waste heat) & the in-case hardware dropdowns in all 4 languages',
    locales.every((loc) => ['D2Q9', 'D2Q5', 'WebGPU', '120'].every((k) => pageText('about', loc).includes(k))),
  );
  check(
    'contact page shows the contact e-mail in all 4 languages & supports mailto',
    locales.every((loc) => pageText('contact', loc).includes(CONTACT_EMAIL)) &&
      /^[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}$/u.test(CONTACT_EMAIL),
  );
  check('parseInfoPage() accepts ?page= ids and rejects anything else', parseInfoPage('?page=privacy') === 'privacy' && parseInfoPage('foo=1&page=terms') === 'terms' && parseInfoPage('?page=about') === 'about' && parseInfoPage('?page=contact') === 'contact' && parseInfoPage('?page=nope') === null && parseInfoPage('') === null && parseInfoPage('?page=') === null);
  const dateEn = formatInfoDate('en');
  const dateZh = formatInfoDate('zh-HK');
  const dateJa = formatInfoDate('ja');
  const dateKo = formatInfoDate('ko');
  check(
    'info page date formatter produces localised readable dates with the configured year in all 4 locales',
    [dateEn, dateZh, dateJa, dateKo].every((d) => /\d{4}/.test(d)) && dateEn !== dateZh && dateEn !== dateJa && dateZh !== dateKo,
    `${dateEn} / ${dateZh} / ${dateJa} / ${dateKo}`,
  );

  // ---- Launch i18n keys ----
  const launchKeys = ['meta.title', 'meta.description', 'info.about', 'info.privacy', 'info.terms', 'info.contact', 'info.close', 'info.back', 'info.updated', 'info.nav.label', 'info.contactCta', 'error.title', 'error.body', 'error.reload', 'error.reset'];
  check(
    'launch-package translation keys exist & are non-empty in all 4 languages',
    launchKeys.every((k) => locales.every((loc) => typeof translations[loc][k] === 'string' && translations[loc][k].trim().length > 0)),
  );

  // ---- 4 simulator home HTML entries: `/` (English, default), /zh-HK/, /ja/, /ko/ --------
  const homes: Array<{ locale: Locale; file: string; prefix: string; titleRe: RegExp; ogLocale: string; noscriptRe: RegExp }> = [
    { locale: 'en', file: 'index.html', prefix: '', titleRe: /<title>[^<]*PC Airflow[^<]*CFD[^<]*<\/title>/, ogLocale: 'en_US', noscriptRe: /<noscript>[\s\S]*Please enable JavaScript[\s\S]*需要 JavaScript[\s\S]*<\/noscript>/ },
    { locale: 'zh-HK', file: 'zh-HK/index.html', prefix: '/zh-HK', titleRe: /<title>[^<]*溫度模擬器[^<]*CFD[^<]*<\/title>/, ogLocale: 'zh_HK', noscriptRe: /<noscript>[\s\S]*需要 JavaScript[\s\S]*Please enable JavaScript[\s\S]*<\/noscript>/ },
    { locale: 'ja', file: 'ja/index.html', prefix: '/ja', titleRe: /<title>[^<]*シミュレーター[^<]*CFD[^<]*<\/title>/, ogLocale: 'ja_JP', noscriptRe: /<noscript>[\s\S]*JavaScript が必要です[\s\S]*Please enable JavaScript[\s\S]*<\/noscript>/ },
    { locale: 'ko', file: 'ko/index.html', prefix: '/ko', titleRe: /<title>[^<]*시뮬레이터[^<]*CFD[^<]*<\/title>/, ogLocale: 'ko_KR', noscriptRe: /<noscript>[\s\S]*JavaScript가 필요합니다[\s\S]*Please enable JavaScript[\s\S]*<\/noscript>/ },
  ];
  const homeIssues: string[] = [];
  let homeHtml = '';
  for (const h of homes) {
    const p = resolve(root, h.file);
    if (!existsSync(p)) {
      homeIssues.push(`${h.file}: missing`);
      continue;
    }
    const src = readFileSync(p, 'utf8');
    if (h.locale === 'en') homeHtml = src;
    const url = `${h.prefix}/`;
    const ldMatch = src.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    let ld: Record<string, unknown> | null = null;
    try {
      ld = ldMatch ? JSON.parse(ldMatch[1].replaceAll('%SITE_URL%', SITE_URL)) : null;
    } catch {
      ld = null;
    }
    const checks: Array<[string, boolean]> = [
      ['html lang', src.includes(`<html lang="${h.locale}">`)],
      ['title', h.titleRe.test(src)],
      ['description CFD', /<meta\s+name="description"\s+content="[^"]*CFD[^"]*"/.test(src)],
      ['canonical', src.includes(`rel="canonical" href="%SITE_URL%${url}"`)],
      ['og:url', src.includes(`property="og:url" content="%SITE_URL%${url}"`)],
      ['og:locale', src.includes(`property="og:locale" content="${h.ogLocale}"`)],
      ...(['en', 'zh-HK', 'ja', 'ko'] as Locale[])
        .filter((loc) => loc !== h.locale)
        .map((loc): [string, boolean] => [`og alternate ${loc}`, src.includes(`property="og:locale:alternate" content="${OG_LOCALE[loc]}"`)]),
      ['hreflang en', src.includes('rel="alternate" hreflang="en" href="%SITE_URL%/"')],
      ['hreflang zh-HK', src.includes('rel="alternate" hreflang="zh-HK" href="%SITE_URL%/zh-HK/"')],
      ['hreflang ja', src.includes('rel="alternate" hreflang="ja" href="%SITE_URL%/ja/"')],
      ['hreflang ko', src.includes('rel="alternate" hreflang="ko" href="%SITE_URL%/ko/"')],
      ['hreflang x-default → /', src.includes('rel="alternate" hreflang="x-default" href="%SITE_URL%/"')],
      ['root mount + main.tsx', src.includes('<div id="root"></div>') && src.includes('<script type="module" src="/src/main.tsx"></script>')],
      ['manifest/icons', src.includes('rel="manifest" href="/manifest.webmanifest"') && src.includes('sizes="192x192"') && src.includes('/favicon.svg')],
      ['noscript', h.noscriptRe.test(src)],
      [
        'JSON-LD WebApplication',
        !!ld &&
          ld['@context'] === 'https://schema.org' &&
          ld['@type'] === 'WebApplication' &&
          ld.url === `${SITE_URL}${url}` &&
          (ld.offers as { price?: string } | undefined)?.price === '0' &&
          Array.isArray(ld.featureList) &&
          (ld.featureList as unknown[]).length >= 5 &&
          Array.isArray(ld.inLanguage) &&
          (['en', 'zh-HK', 'ja', 'ko'] as string[]).every((l) => (ld!.inLanguage as string[]).includes(l)),
      ],
    ];
    for (const [label, ok] of checks) if (!ok) homeIssues.push(`${h.file}: ${label}`);
  }
  check(
    '4 simulator home entries (/ English default, /zh-HK/, /ja/, /ko/): correct lang, localized title + description with "CFD", self canonical & og:url, og:locale + 3 alternates, 4-language hreflang + x-default → /, manifest/icons, localized noscript and valid 4-language WebApplication JSON-LD',
    homeIssues.length === 0,
    homeIssues.slice(0, 5).join(' · ') || 'index.html · zh-HK/ · ja/ · ko/',
  );
  check(
    'home meta titles differ per locale at runtime (meta.title overridden from the static English default)',
    new Set(locales.map((loc) => translations[loc]['meta.title'])).size === 4 && translations.en['meta.title'].includes('PC Airflow') && translations['zh-HK']['meta.title'].includes('2D CFD'),
  );
  check(
    'legacy English prefix removed from the repo & redirected: en/index.html is gone, public/_redirects sends /en and /en/* to the root',
    !existsSync(resolve(root, 'en/index.html')) &&
      existsSync(pub('_redirects')) &&
      /^\/en \/ 301$/m.test(readFileSync(pub('_redirects'), 'utf8')) &&
      /^\/en\/\* \/:splat 301$/m.test(readFileSync(pub('_redirects'), 'utf8')),
  );
  check('noscript fallback on the English home covers all 4 languages for non-JS crawlers', /<noscript>[\s\S]*Please enable JavaScript[\s\S]*需要 JavaScript[\s\S]*JavaScript が必要です[\s\S]*JavaScript가 필요합니다[\s\S]*<\/noscript>/.test(homeHtml));

  // ---- Static assets in public/ ---------------------------------------------
  const og = pngSize(pub('og-image.png'));
  check('public/og-image.png is a 1200×630 PNG (> 50 kB)', !!og && og.w === 1200 && og.h === 630 && existsSync(pub('og-image.png')) && readFileSync(pub('og-image.png')).length > 50_000, og ? `${og.w}×${og.h} · ${(readFileSync(pub('og-image.png')).length / 1024).toFixed(0)} kB` : 'missing');
  const iconChecks: Array<[string, number]> = [
    ['icons/icon-192.png', 192],
    ['icons/icon-512.png', 512],
    ['icons/icon-maskable-512.png', 512],
    ['icons/apple-touch-icon.png', 180],
  ];
  const iconInfo = iconChecks.map(([file, size]) => {
    const dim = pngSize(pub(file));
    return dim && dim.w === size && dim.h === size;
  });
  check('PWA / touch icons exist at 192, 512, maskable 512 and apple-touch 180 px', iconInfo.every(Boolean), iconChecks.map(([f]) => f).join(', '));
  let manifestOk = false;
  try {
    const mf = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8'));
    manifestOk =
      typeof mf.name === 'string' &&
      mf.display === 'standalone' &&
      mf.start_url === './' &&
      mf.theme_color === '#050912' &&
      Array.isArray(mf.icons) &&
      mf.icons.length === 3 &&
      mf.icons.every((ic: { src: string; sizes: string; purpose: string }) => existsSync(pub(ic.src)) && ic.sizes === (ic.src.includes('192') ? '192x192' : '512x512') && ['any', 'maskable'].includes(ic.purpose));
  } catch {
    manifestOk = false;
  }
  check('manifest.webmanifest is valid, standalone, with 3 existing icons (192 any, 512 any, 512 maskable)', manifestOk);
  const html404 = readFileSync(pub('404.html'), 'utf8');
  check(
    'public/404.html is a self-contained 4-language page (en / zh-HK / ja / ko; noindex, links back to / and the language homes)',
    html404.includes('搵唔到呢一頁') &&
      html404.includes('Page not found') &&
      html404.includes('ページが見つかりません') &&
      html404.includes('페이지를 찾을 수 없습니다') &&
      html404.includes('href="/"') &&
      html404.includes('href="/zh-HK/"') &&
      html404.includes('href="/ja/"') &&
      html404.includes('href="/ko/"') &&
      html404.includes('name="robots" content="noindex"') &&
      html404.includes('<svg'),
  );
  const headers = readFileSync(pub('_headers'), 'utf8');
  check(
    'public/_headers sets security headers + immutable caching for hashed assets',
    headers.includes('X-Content-Type-Options: nosniff') &&
      headers.includes('Referrer-Policy: strict-origin-when-cross-origin') &&
      headers.includes('Permissions-Policy:') &&
      headers.includes('/assets/*') &&
      headers.includes('Cache-Control: public, max-age=31536000, immutable'),
  );

  // ---- Analytics helper (no-op outside a browser, safe when sinks are hostile) ----
  const g = globalThis as { window?: unknown };
  const hadWindow = 'window' in g;
  const prevWindow = g.window;
  let analyticsOk = false;
  try {
    initAnalytics();
    track('verify_without_window', { a: 1 });
    const mock = {
      dataLayer: [] as Array<Record<string, unknown>>,
      dispatchEvent: () => {
        throw new Error('sink failure');
      },
    };
    g.window = mock as never;
    let threw = false;
    try {
      track('verify_with_window', { a: 1, lang: 'zh-HK', skipped: undefined });
    } catch {
      threw = true;
    }
    const entry = mock.dataLayer[0];
    const events = getTrackedEvents();
    analyticsOk =
      !threw &&
      mock.dataLayer.length === 1 &&
      entry.event === 'verify_with_window' &&
      entry.a === 1 &&
      entry.lang === 'zh-HK' &&
      !('skipped' in entry) &&
      events.length === 1 &&
      events[0].event === 'verify_with_window' &&
      events[0].props.a === 1;
  } finally {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
  }
  check('analytics track() is a no-op without window, strips undefined props, buffers events & survives failing sinks', analyticsOk);
}

// ===========================================================================
section('23. Monetization slots: affiliate offers, consent-gated AdSense, house banner & default-off safety');
{
  check(
    'default config ships with ads + affiliate links OFF (no AdSense client/slots, no affiliate URLs)',
    ADSENSE_CLIENT === '' &&
      ADSENSE_SLOTS.footer === '' &&
      ADSENSE_SLOTS.result === '' &&
      Object.values(AFFILIATE_OFFERS).every((o) => o.url === '') &&
      isAdsenseConfigured() === false &&
      isAdsenseSlotConfigured('footer') === false &&
      isAdsenseSlotConfigured('result') === false &&
      getActiveAffiliateOffers().length === 0,
  );
  check(
    'placement plan with default config: footer shows the labelled house banner, result slot renders nothing (even with consent)',
    HOUSE_AD_ENABLED === true &&
      resolveAdPlacement('footer', false) === 'house' &&
      resolveAdPlacement('footer', true) === 'house' &&
      resolveAdPlacement('result', false) === 'none' &&
      resolveAdPlacement('result', true) === 'none',
  );

  const hostCases = ['https://www.Amazon.com/dp/B0ABC?tag=you-20', 'http://www.amazon.com/dp/x', 'javascript:alert(1)', 'not a url', 'https://shop.example.hk/item/1'];
  const hostOut = hostCases.map(merchantFromUrl);
  check(
    'merchantFromUrl: https only, strips www., lower-cases host; rejects http / javascript / garbage',
    hostOut[0] === 'amazon.com' && hostOut[1] === '' && hostOut[2] === '' && hostOut[3] === '' && hostOut[4] === 'shop.example.hk',
    JSON.stringify(hostOut),
  );
  const sampleOffers = {
    fans: { url: 'https://www.amazon.com/dp/B0ABC?tag=you-20' },
    aio: { url: 'http://insecure.example.com/aio' },
    air: { url: 'https://shop.example.hk/cooler/air-1', merchant: 'HK PC Shop' },
  };
  const activeOffers = getActiveAffiliateOffers(sampleOffers);
  check(
    'affiliate offers: only https URLs become active, mapped to item 1/2/3 with merchant override or hostname',
    activeOffers.length === 2 &&
      activeOffers[0].id === 'fans' &&
      activeOffers[0].item === 1 &&
      activeOffers[0].merchant === 'amazon.com' &&
      activeOffers[1].id === 'air' &&
      activeOffers[1].item === 3 &&
      activeOffers[1].merchant === 'HK PC Shop',
    JSON.stringify(activeOffers.map((o) => `${o.id}:${o.item}:${o.merchant}`)),
  );

  const fakeSlots = { footer: '1234567890', result: '9876543210' };
  const fakeClient = 'ca-pub-1234567890123456';
  check(
    'AdSense IDs are validated (ca-pub-… client + numeric slot IDs; bogus IDs stay disabled)',
    isAdsenseSlotConfigured('footer', fakeClient, fakeSlots) &&
      isAdsenseSlotConfigured('result', fakeClient, fakeSlots) &&
      isAdsenseConfigured(fakeClient, fakeSlots) &&
      !isAdsenseConfigured('pub-123', fakeSlots) &&
      !isAdsenseConfigured('ca-pub-123', fakeSlots) &&
      !isAdsenseSlotConfigured('footer', fakeClient, { footer: 'abc', result: '' }) &&
      !isAdsenseSlotConfigured('footer', fakeClient, { footer: '', result: '9876543210' }) &&
      isAdsenseConfigured(fakeClient, { footer: '', result: '9876543210' }),
  );
  check(
    'consent gate: AdSense units render only with valid config AND granted consent; denied → house footer / nothing in result',
    resolveAdPlacement('footer', true, { client: fakeClient, slots: fakeSlots }) === 'adsense' &&
      resolveAdPlacement('result', true, { client: fakeClient, slots: fakeSlots }) === 'adsense' &&
      resolveAdPlacement('footer', false, { client: fakeClient, slots: fakeSlots }) === 'house' &&
      resolveAdPlacement('result', false, { client: fakeClient, slots: fakeSlots }) === 'none' &&
      resolveAdPlacement('result', true, { client: fakeClient, slots: fakeSlots, house: false }) === 'adsense' &&
      resolveAdPlacement('footer', true, { client: 'bad', slots: fakeSlots }) === 'house' &&
      resolveAdPlacement('footer', false, { client: fakeClient, slots: fakeSlots, house: false }) === 'none',
  );
  const mailto = sponsorshipMailto();
  check(
    'house banner mailto targets CONTACT_EMAIL with an encoded sponsorship subject',
    mailto.startsWith(`mailto:${CONTACT_EMAIL}?subject=`) && mailto.includes('Sponsorship%20enquiry') && !/\s/.test(mailto) && mailto.includes('pc-airflow-sim-a7b.pages.dev'),
    mailto.slice(0, 76),
  );

  // ---- Consent persistence + AdSense loader with mocked browser globals ----
  const g = globalThis as { window?: unknown; document?: unknown };
  const hadWindow = 'window' in g;
  const prevWindow = g.window;
  const hadDoc = 'document' in g;
  const prevDoc = g.document;
  try {
    const store = new Map<string, string>();
    const localStorageMock = {
      getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    g.window = { localStorage: localStorageMock } as never;
    const c0 = readAdsConsent();
    store.set(ADS_CONSENT_KEY, 'maybe');
    const cInvalid = readAdsConsent();
    writeAdsConsent('granted');
    const c1 = readAdsConsent();
    writeAdsConsent('denied');
    const c2 = readAdsConsent();
    const rawStored = store.get(ADS_CONSENT_KEY);
    clearAdsConsent();
    const c3 = readAdsConsent();
    check(
      'consent storage: granted/denied round-trip under pc-airflow-consent-ads, invalid values ignored, clear resets to null',
      c0 === null && cInvalid === null && c1 === 'granted' && c2 === 'denied' && rawStored === 'denied' && c3 === null,
    );

    const appended: Array<Record<string, unknown>> = [];
    g.document = {
      querySelector: () => null,
      createElement: () => ({
        setAttribute(this: Record<string, unknown>, k: string, v: string) {
          this[k] = v;
        },
      }),
      head: {
        appendChild: (el: Record<string, unknown>) => {
          appended.push(el);
          return el;
        },
      },
    } as never;
    g.window = { localStorage: localStorageMock, adsbygoogle: [] } as never;
    resetAdsenseLoaderForTests();
    const badLoad = loadAdsenseScript('ca-pub-123');
    const goodLoad = loadAdsenseScript('ca-pub-1234567890123456');
    const againLoad = loadAdsenseScript('ca-pub-1234567890123456');
    requestAdsenseFill();
    requestAdsenseFill();
    const scriptEl = appended[0] ?? {};
    const adsQueue = ((g.window as { adsbygoogle?: unknown[] }).adsbygoogle ?? []) as unknown[];
    check(
      'AdSense loader: rejects invalid client, injects the async script once with the client query, fill pushes to adsbygoogle',
      badLoad === false &&
        goodLoad === true &&
        againLoad === true &&
        appended.length === 1 &&
        scriptEl.src === 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456' &&
        scriptEl.async === true &&
        scriptEl.crossOrigin === 'anonymous' &&
        adsQueue.length === 2,
      `${appended.length} script · queue ${adsQueue.length}`,
    );

    // Cloudflare Web Analytics beacon: injected on the production host only, never on localhost/preview.
    const beaconEls: Array<Record<string, unknown>> = [];
    const beaconDoc = () => ({
      querySelector: () => null,
      createElement: () => ({
        setAttribute(this: Record<string, unknown>, k: string, v: string) {
          this[k] = v;
        },
      }),
      head: {
        appendChild: (el: Record<string, unknown>) => {
          beaconEls.push(el);
          return el;
        },
      },
    });
    resetAnalyticsForTests();
    g.window = { location: { hostname: 'localhost' } } as never;
    g.document = beaconDoc() as never;
    initAnalytics();
    const onLocalhost = beaconEls.length;
    resetAnalyticsForTests();
    g.window = { location: { hostname: new URL(SITE_URL).hostname } } as never;
    g.document = beaconDoc() as never;
    initAnalytics();
    const beaconEl = beaconEls[0] ?? {};
    check(
      'Cloudflare Web Analytics beacon: skipped on localhost/preview, injected on the production host with the configured token',
      onLocalhost === 0 &&
        CF_BEACON_TOKEN.length >= 16 &&
        beaconEls.length === 1 &&
        beaconEl.src === 'https://static.cloudflareinsights.com/beacon.min.js' &&
        beaconEl.defer === true &&
        typeof beaconEl['data-cf-beacon'] === 'string' &&
        (beaconEl['data-cf-beacon'] as string).includes(CF_BEACON_TOKEN),
      `localhost=${onLocalhost} · prod=${beaconEls.length}`,
    );
    resetAnalyticsForTests();
  } finally {
    resetAnalyticsForTests();
    resetAdsenseLoaderForTests();
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
    if (hadDoc) g.document = prevDoc;
    else delete g.document;
  }
  let safeNoop = true;
  try {
    loadAdsenseScript('ca-pub-1234567890123456');
    requestAdsenseFill();
    readAdsConsent();
    writeAdsConsent('granted');
    clearAdsConsent();
  } catch {
    safeNoop = false;
  }
  check('ads/consent helpers are safe no-ops without window/document (Node/SSR)', safeNoop);

  const commerceKeys = ['ad.label', 'ad.house.title', 'ad.house.body', 'ad.house.cta', 'consent.title', 'consent.body', 'consent.accept', 'consent.decline', 'consent.manage', 'affiliate.via', 'affiliate.note', 'affiliate.cta', 'affiliate.badge'];
  check(
    'monetization translation keys exist in both en & zh-HK and old footer.ad placeholder key is gone',
    commerceKeys.every((k) => typeof translations.en[k] === 'string' && translations.en[k].trim().length > 0 && typeof translations['zh-HK'][k] === 'string' && translations['zh-HK'][k].trim().length > 0) &&
      !('footer.ad' in translations.en) &&
      !('footer.ad' in translations['zh-HK']),
  );
  const privacyFlat = (['en', 'zh-HK'] as Locale[])
    .map((loc) => INFO_PAGES.privacy[loc].blocks.map((b) => [b.heading, ...(b.paragraphs ?? []), ...(b.bullets ?? [])].join(' ')).join(' '))
    .join(' ');
  check(
    'privacy policy documents the pc-airflow-consent-ads key, AdSense consent gate & EEA CMP note in both languages',
    (privacyFlat.match(/pc-airflow-consent-ads/g) ?? []).length >= 2 &&
      /Google AdSense/.test(privacyFlat) &&
      /consent banner/.test(privacyFlat) &&
      /同意聲明/.test(privacyFlat) &&
      /CMP/.test(privacyFlat),
  );
  // public/ads.txt must exist, list a valid DIRECT google.com seller line, and authorise ADSENSE_CLIENT once ads are on.
  const adsTxtPath = resolve(process.cwd(), 'public', 'ads.txt');
  const adsTxt = existsSync(adsTxtPath) ? readFileSync(adsTxtPath, 'utf8') : '';
  const pubIdMatch = /^ca-pub-(\d{10,})$/.exec(ADSENSE_CLIENT);
  const adsLineMatch = /^google\.com,\s*(pub-\d{16}),\s*DIRECT,\s*f08c47fec0942fa0\s*$/m.exec(adsTxt);
  check(
    'public/ads.txt lists a valid DIRECT google.com seller line and matches ADSENSE_CLIENT once ads are switched on',
    !!adsLineMatch && (!pubIdMatch || adsLineMatch[1] === `pub-${pubIdMatch[1]}`),
    adsLineMatch ? `${adsLineMatch[1]} · ADSENSE_CLIENT ${pubIdMatch ? 'matched' : 'not set yet (review pending)'}` : 'ads.txt missing/invalid',
  );
}

// ===========================================================================
section('24. Content engine: 120 hardware pages × 4 languages, guides, hubs, hreflang, link mesh & sitemap');
{
  const site = generateSite({ siteUrl: SITE_URL, builtAt: '2026-12-25' });
  const pages = new Map(site.pages.map((p) => [p.path, p]));
  const L4: Locale[] = ['en', 'zh-HK', 'ja', 'ko'];
  const lp = (enPath: string, locale: Locale): string => `${locale === 'en' ? '' : LOCALE_PREFIX[locale]}${enPath}`;

  // ---- 24a. Coverage ----
  const expected = new Set<string>();
  for (const locale of L4) {
    for (const c of data.cases) expected.add(lp(`/cases/${c.id}/`, locale));
    for (const c of data.coolers) expected.add(lp(`/coolers/${c.id}/`, locale));
    for (const c of data.cpus) expected.add(lp(`/cpus/${c.id}/`, locale));
    for (const g of data.gpus) expected.add(lp(`/gpus/${g.id}/`, locale));
    for (const f of data.fans) expected.add(lp(`/fans/${f.id}/`, locale));
    for (const p of data.psus) expected.add(lp(`/psus/${p.id}/`, locale));
    for (const g of GUIDES) expected.add(lp(`/guides/${g.slug}/`, locale));
    for (const h of ['guides', 'cases', 'coolers', 'cpus', 'gpus', 'fans', 'psus']) expected.add(lp(`/${h}/`, locale));
  }
  for (const locale of L4) {
    expected.add(lp('/lab/', locale));
    expected.add(lp('/methodology/', locale));
    const links = [...pages.get(lp('/lab/',locale))!.html.matchAll(/class="card" href="([^"]+)"/g)];
    assert.equal(links.length,10);
    for (const link of links) expected.add(link[1]);
    for (const link of links) {
      const image = pages.get(link[1])!.html.match(/src="(\/lab-[a-z0-9-]+\.webp)"/)?.[1];
      assert.ok(image && existsSync(resolve('public',image.slice(1))), link[1]);
    }
    const runs = [...links.map(link => link[1]), ...data.cases.map(c=>lp(`/cases/${c.id}/`,locale))];
    for (const path of runs) {
      const configs = [...pages.get(path)!.html.matchAll(/class="lab-run" href="([^"]+)"/g)];
      assert.equal(configs.length,path.includes('/cases/') ? 4 : 3, path);
      for (const [,url] of configs) {
        const [root, hash] = url.replaceAll('&amp;', '&').split('#');
        assert.equal(root,LOCALE_HOME[locale]);
        const decoded = decodeShareHash('#'+hash,data);
        assert.ok(decoded && encodeShareHash(decoded) === hash);
        if (path.includes('/cases/')) assert.ok(path.endsWith('/'+decoded.caseId+'/'));
      }
    }
  }
  const missingPaths = [...expected].filter((p) => !pages.has(p));
  check(
    'generator emits 588 content pages: 480 hardware (20 cases + 20 coolers + 20 CPUs + 20 GPUs + 20 fans + 20 PSUs, ×4) + 32 guide + 28 hub + 48 lab/method, covering every item and guide in English (root), zh-HK, ja and ko (the 4 simulator homes are SPA entries at /, /zh-HK/, /ja/, /ko/)',
    site.pages.length === 588 && site.stats.items === 480 && site.stats.guides === GUIDES.length * 4 && site.stats.hubs === 28 && GUIDES.length >= 8 && expected.size === 588 && missingPaths.length === 0,
    `${site.pages.length} pages · ${GUIDES.length} guides × 4 · missing=${missingPaths.length}`,
  );
  check(
    'page paths are unique, lowercase (except the /zh-HK/ prefix) and end with a slash (clean canonical URLs)',
    new Set(site.pages.map((p) => p.path)).size === site.pages.length &&
      site.pages.every((p) => {
        const rest = p.path.replace(/^\/zh-HK(?=\/|$)/, '');
        return p.path.startsWith('/') && p.path.endsWith('/') && !p.path.includes('//') && rest === rest.toLowerCase();
      }),
  );

  // ---- 24b. Head / SEO / hreflang for every page ----
  const seoIssues: string[] = [];
  const titlesByLocale = new Map<string, Set<string>>();
  const descsByLocale = new Map<string, Set<string>>();
  const homeSet = new Set<string>(L4.map((loc) => LOCALE_HOME[loc]));
  for (const page of site.pages) {
    const h = page.html;
    if (!h.includes(`<html lang="${LOCALE_HTML_LANG[page.locale]}">`)) seoIssues.push(`${page.path}: lang`);
    const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] ?? '';
    const desc = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] ?? '';
    if (title.length < 15 || desc.length < 30 || desc.length > 240) seoIssues.push(`${page.path}: title/desc length`);
    const canonical = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    if (canonical !== `${SITE_URL}${page.path}`) seoIssues.push(`${page.path}: canonical`);
    const enPath = page.locale === 'en' ? page.path : page.path.slice(LOCALE_PREFIX[page.locale].length);
    for (const loc of L4) {
      const targetPath = lp(enPath, loc);
      const targetExists = homeSet.has(targetPath) || pages.has(targetPath);
      const href = `${SITE_URL}${targetPath}`;
      if (!targetExists) seoIssues.push(`${page.path}: hreflang target ${loc} missing (${targetPath})`);
      if (!h.includes(`hreflang="${LOCALE_HTML_LANG[loc]}" href="${href}"`)) seoIssues.push(`${page.path}: hreflang ${loc}`);
    }
    if (!h.includes(`hreflang="x-default" href="${SITE_URL}${enPath}"`)) seoIssues.push(`${page.path}: x-default`);
    if (!h.includes(`property="og:locale" content="${OG_LOCALE[page.locale]}"`)) seoIssues.push(`${page.path}: og:locale`);
    for (const loc of L4) {
      if (loc !== page.locale && !h.includes(`property="og:locale:alternate" content="${OG_LOCALE[loc]}"`)) seoIssues.push(`${page.path}: og alternate ${loc}`);
    }
    if (!h.includes(`rel="canonical" href="${SITE_URL}${page.path}"`) || !h.includes(`property="og:url" content="${SITE_URL}${page.path}"`)) seoIssues.push(`${page.path}: canonical/og:url`);
    if (!h.includes(`property="og:image" content="${SITE_URL}/og-image.png"`) || !h.includes('name="twitter:card" content="summary_large_image"')) seoIssues.push(`${page.path}: og/twitter`);
    if (!h.includes('href="/content.css"')) seoIssues.push(`${page.path}: css`);
    if ((h.match(/<h1[\s>]/g) ?? []).length !== 1) seoIssues.push(`${page.path}: h1 count`);
    const ldBlocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (ldBlocks.length === 0) seoIssues.push(`${page.path}: no json-ld`);
    for (const m of ldBlocks) {
      try {
        const ld = JSON.parse(m[1]);
        if (ld['@context'] !== 'https://schema.org') seoIssues.push(`${page.path}: ld context`);
      } catch {
        seoIssues.push(`${page.path}: ld json`);
      }
    }
    if (/^\/(?:(?:zh-HK|ja|ko)\/)?(cases|coolers|cpus|gpus|fans|psus|guides)\/[^/]+\/$/.test(page.path)) {
      if (!titlesByLocale.has(page.locale)) {
        titlesByLocale.set(page.locale, new Set());
        descsByLocale.set(page.locale, new Set());
      }
      titlesByLocale.get(page.locale)!.add(title);
      descsByLocale.get(page.locale)!.add(desc);
    }
  }
  const itemGuidePageCount = (data.cases.length + data.coolers.length + data.cpus.length + data.gpus.length + data.fans.length + data.psus.length + GUIDES.length) * 4;
  const uniqueTitles = L4.reduce((sum, loc) => sum + (titlesByLocale.get(loc)?.size ?? 0), 0);
  const uniqueDescs = L4.reduce((sum, loc) => sum + (descsByLocale.get(loc)?.size ?? 0), 0);
  check(
    'every page: correct html lang, title/description lengths, self canonical, 4-language hreflang (en / zh-HK / ja / ko) + x-default → English, og:locale + 3 alternates, OG/Twitter, one h1, /content.css and valid JSON-LD',
    seoIssues.length === 0,
    seoIssues.slice(0, 4).join(' | ') || `${site.pages.length} pages`,
  );
  check(
    'all 512 item + guide pages (128 × 4 languages) have unique titles and unique meta descriptions within each language',
    uniqueTitles === itemGuidePageCount && uniqueDescs === itemGuidePageCount && itemGuidePageCount === 512,
    `${uniqueTitles} titles / ${uniqueDescs} descriptions of ${itemGuidePageCount}`,
  );

  // ---- 24c. Internal link mesh ----
  const pubDir = resolve(process.cwd(), 'public');
  const pubFiles = new Set<string>();
  const walkPub = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const full = resolve(dir, f);
      if (statSync(full).isDirectory()) walkPub(full);
      else pubFiles.add('/' + relative(pubDir, full).replace(/\\/g, '/'));
    }
  };
  walkPub(pubDir);
  const {benchmarkReport}=await import('./benchmarks');
  const report=benchmarkReport(data);
  assert.equal(report.rows.filter(r=>r.role==='holdout').length,2);
  assert.ok(report.rows.every(r=>Number.isFinite(r.error)&&r.source.startsWith('https://')));
  assert.ok(readFileSync('scripts/content/build.ts','utf8').includes("resolve(outDir,'benchmarks.json')"));
  pubFiles.add('/benchmarks.json');
  const validTargets = new Set<string>([...pages.keys(), ...homeSet, ...pubFiles]);
  let totalLinks = 0;
  const brokenLinks: string[] = [];
  const noSimulatorLink: string[] = [];
  const textArtifacts: string[] = [];
  for (const page of site.pages) {
    let hasSim = false;
    for (const m of page.html.matchAll(/href="([^"]+)"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      totalLinks++;
      const clean = href.split('#')[0].split('?')[0] || '/';
      if (/#v=1/.test(href) || homeSet.has(clean)) hasSim = true;
      if (!validTargets.has(clean)) brokenLinks.push(`${page.path} → ${href}`);
    }
    if (!hasSim) noSimulatorLink.push(page.path);
    if (/NaN|undefined|\[object Object\]|\{brand\}|\{name\}/.test(stripHtml(page.html))) textArtifacts.push(page.path);
  }
  check(
    'internal link mesh: every site-absolute href across all 588 content pages resolves to a generated page, a simulator home (/, /zh-HK/, /ja/, /ko/) or a real public asset (0 broken links)',
    totalLinks > 10000 && brokenLinks.length === 0,
    `${totalLinks} links · broken=${brokenLinks.length}${brokenLinks.length ? ' ' + brokenLinks.slice(0, 3).join(' | ') : ''}`,
  );
  check(
    'every content page links back to the simulator and no page leaks NaN / undefined / [object Object] into visible text',
    noSimulatorLink.length === 0 && textArtifacts.length === 0,
    `missingSimulatorLink=${noSimulatorLink.length} · artifacts=${textArtifacts.length}`,
  );

  // ---- 24d. Hardware item pages: key numbers + decodable simulator deep links ----
  const bodyProblems: string[] = [];
  for (const locale of L4) {
    for (const c of data.cases) {
      const h = pages.get(lp(`/cases/${c.id}/`, locale))!.html;
      if (!h.includes(`${c.clearances_mm.max_gpu_length} mm`) || !h.includes(`${c.clearances_mm.max_cooler_height} mm`)) bodyProblems.push(`case:${locale}:${c.id}`);
    }
    for (const g of data.gpus) {
      const h = pages.get(lp(`/gpus/${g.id}/`, locale))!.html;
      if (!h.includes(`${g.dimensions_mm.length} mm`)) bodyProblems.push(`gpu:${locale}:${g.id}`);
    }
    for (const c of data.cpus) {
      const h = pages.get(lp(`/cpus/${c.id}/`, locale))!.html;
      if (!h.includes(c.socket) || !h.includes(`${c.power_w.stress} W`) || !h.includes(`${c.thermal_spec.tj_max_c}°C`)) bodyProblems.push(`cpu:${locale}:${c.id}`);
    }
    for (const c of data.coolers) {
      const h = pages.get(lp(`/coolers/${c.id}/`, locale))!.html;
      const res = c.cooling_spec.thermal_resistance_c_per_w.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
      if (!h.includes(`${c.cooling_spec.max_tdp_w} W`) || !h.includes(`${res} °C/W`)) bodyProblems.push(`cooler:${locale}:${c.id}`);
    }
    for (const f of data.fans) {
      const h = pages.get(lp(`/fans/${f.id}/`, locale))!.html;
      if (!h.includes(`${f.size_mm} mm`) || !h.includes(`${f.airflow_cfm} CFM`) || !h.includes(`${f.max_rpm} RPM`) || !h.includes(`${f.noise_dba} dB(A)`)) {
        bodyProblems.push(`fan:${locale}:${f.id}`);
      }
    }
    for (const p of data.psus) {
      const h = pages.get(lp(`/psus/${p.id}/`, locale))!.html;
      if (!h.includes(`${p.wattage_w} W`) || !h.includes(p.efficiency_rating) || !h.includes(`${p.efficiency_pct}%`) || !h.includes(`${p.length_mm} mm`)) {
        bodyProblems.push(`psu:${locale}:${p.id}`);
      }
      if (!/\d+(?:\.\d+)? W<\/span>/.test(h) || !h.includes('data-buy-box')) bodyProblems.push(`psu-heat:${locale}:${p.id}`);
    }
  }
  check(
    'item pages surface each product’s defining numbers (case clearances, GPU length, CPU socket/stress power/Tj max, cooler TDP & thermal resistance, fan size/airflow/RPM/noise, PSU wattage/rating/efficiency/length & heat table) in all 4 languages (480 pages)',
    bodyProblems.length === 0,
    bodyProblems.slice(0, 6).join(', ') || '480/480 pages',
  );
  const itemKinds: Array<{ kind: HubKind; field: 'caseId' | 'coolerId' | 'cpuId' | 'gpuId' | 'fanModelId' | 'psuId'; list: Array<{ id: string }> }> = [
    { kind: 'cases', field: 'caseId', list: data.cases },
    { kind: 'coolers', field: 'coolerId', list: data.coolers },
    { kind: 'cpus', field: 'cpuId', list: data.cpus },
    { kind: 'gpus', field: 'gpuId', list: data.gpus },
    { kind: 'fans', field: 'fanModelId', list: data.fans },
    { kind: 'psus', field: 'psuId', list: data.psus },
  ];
  const deepLinkFailures: string[] = [];
  let deepLinksChecked = 0;
  let unsafePresets = 0;
  for (const { kind, field, list } of itemKinds) {
    for (const item of list) {
      for (const locale of L4) {
        const path = lp(`/${kind}/${item.id}/`, locale);
        const page = pages.get(path);
        if (!page) {
          deepLinkFailures.push(`${path}: missing`);
          continue;
        }
        const links = [...page.html.matchAll(/href="([^"]*#v=1[^"]*)"/g)].map((m) => m[1]);
        if (links.length === 0) {
          deepLinkFailures.push(`${path}: no deep link`);
          continue;
        }
        const primary = links[0];
        const hashIdx = primary.indexOf('#');
        const prefix = primary.slice(0, hashIdx);
        const decoded = decodeShareHash(primary.slice(hashIdx), data);
        deepLinksChecked++;
        if (prefix !== LOCALE_HOME[locale] || !decoded || (decoded as unknown as Record<string, string>)[field] !== item.id) {
          deepLinkFailures.push(`${path}: ${primary.slice(0, 48)}`);
        }
        if (decoded && kind === 'cases') {
          const pc = data.cases.find((c) => c.id === item.id)!;
          const cooler = data.coolers.find((c) => c.id === decoded.coolerId)!;
          const gpu = data.gpus.find((g) => g.id === decoded.gpuId)!;
          const coolerClean =
            cooler.type === 'air'
              ? cooler.dimensions_mm.height_z <= pc.clearances_mm.max_cooler_height
              : evaluateRadiatorMounts(pc, cooler, false).some((o) => o.available && o.over_mm <= 0);
          if (!coolerClean || gpu.dimensions_mm.length > pc.clearances_mm.max_gpu_length) unsafePresets++;
        }
      }
    }
  }
  check(
    'all 480 hardware pages carry a simulator deep link whose share hash decodes to a config containing that exact item (fan pages set fan=<id>, PSU pages set psu=<id>), in the matching language home (/, /zh-HK/, /ja/, /ko/)',
    deepLinksChecked === 480 && deepLinkFailures.length === 0,
    `${deepLinksChecked} links · failures=${deepLinkFailures.length}${deepLinkFailures.length ? ' ' + deepLinkFailures.slice(0, 3).join(' | ') : ''}`,
  );
  check(
    'case presets are conflict-free: the auto-picked cooler fits the case cleanly and the GPU fits within the length limit for all 20 cases',
    unsafePresets === 0,
    `unsafe presets=${unsafePresets}`,
  );

  // ---- 24d2. Amazon Associates purchase blocks on static pages ----
  {
    const itemPages = new Map<string, string>();
    const guideBuyPages = new Set<string>();
    const affiliateIssues: string[] = [];
    const disclosureByLocale: Record<Locale, string> = {
      en: 'As an Amazon Associate I earn from qualifying purchases.',
      'zh-HK': '作為 Amazon Associate',
      ja: 'Amazon のアソシエイトとして',
      ko: 'Amazon 어소시에이트로서',
    };
    const AMAZON_HREF_RE = /href="https:\/\/www\.amazon\.com\/(?:dp\/[A-Z0-9]{10}\?tag=pcairflowsim-20|s\?k=[^"]+(?:&amp;|&)tag=pcairflowsim-20)"/;
    let totalBuyLinks = 0;
    let totalAmazonHrefs = 0;
    for (const page of site.pages) {
      const itemMatch = page.path.match(/^\/(?:(?:zh-HK|ja|ko)\/)?(cases|coolers|cpus|gpus|fans|psus)\/([^/]+)\/$/);
      const guideMatch = page.path.match(/^\/(?:(?:zh-HK|ja|ko)\/)?guides\/([^/]+)\/$/);
      if (!itemMatch && !guideMatch) {
        if (/data-buy-link=|data-buy-box/.test(page.html)) affiliateIssues.push(`${page.path}: buy block on a hub/guide-hub page`);
        continue;
      }
      const locale = page.locale;
      const links = [...page.html.matchAll(/<a [^>]*data-buy-link="[^"]+"[^>]*>/g)].map((m) => m[0]);
      totalAmazonHrefs += (page.html.match(/href="https:\/\/www\.amazon\.com\//g) ?? []).length;
      if (links.length === 0) {
        affiliateIssues.push(`${page.path}: no buy links`);
        continue;
      }
      if (!page.html.includes(`data-affiliate-disclosure`) || !page.html.includes(disclosureByLocale[locale])) {
        affiliateIssues.push(`${page.path}: missing disclosure`);
      }
      if (!/<p class="affiliate-note">/.test(page.html)) affiliateIssues.push(`${page.path}: no visible affiliate note`);
      for (const a of links) {
        totalBuyLinks++;
        if (!AMAZON_HREF_RE.test(a)) affiliateIssues.push(`${page.path}: bad amazon href`);
        if (!a.includes('target="_blank"')) affiliateIssues.push(`${page.path}: missing target=_blank`);
        if (!/rel="sponsored nofollow noopener noreferrer"/.test(a)) affiliateIssues.push(`${page.path}: bad rel`);
        if (!/data-buy-kind="(?:product|search)"/.test(a)) affiliateIssues.push(`${page.path}: bad kind`);
        if (!/data-buy-id="[a-z0-9_]+"/.test(a)) affiliateIssues.push(`${page.path}: bad id`);
      }
      if (itemMatch) {
        const kindToCat: Record<string, string> = { cases: 'case', coolers: 'cooler', cpus: 'cpu', gpus: 'gpu', fans: 'fan', psus: 'psu' };
        const cat = kindToCat[itemMatch[1]];
        const id = itemMatch[2];
        const mainBox = page.html.match(/<section class="buy-box"[\s\S]*?<\/section>/);
        if (!mainBox) {
          affiliateIssues.push(`${page.path}: no main buy box`);
        } else {
          const box = mainBox[0];
          if (
            !box.includes(`data-buy-box data-buy-id="${id}"`) ||
            !box.includes(`data-buy-link="${cat}"`) ||
            !box.includes(`data-buy-id="${id}"`) ||
            !box.includes('target="_blank"') ||
            !box.includes('rel="sponsored nofollow noopener noreferrer"') ||
            !box.includes('tag=pcairflowsim-20')
          ) {
            affiliateIssues.push(`${page.path}: main buy box mismatch`);
          }
        }
        itemPages.set(`${locale}:${cat}:${id}`, page.html);
      } else if (guideMatch) {
        if (!page.html.includes('data-related-hardware')) affiliateIssues.push(`${page.path}: guide buy box missing`);
        guideBuyPages.add(`${locale}:${guideMatch[1]}`);
      }
    }
    check(
      'affiliate blocks: all 480 hardware item pages carry a main "Where to buy" box for that exact item + all 32 guide pages carry a related-hardware box; every buy link is a direct tagged amazon.com URL with rel="sponsored nofollow noopener noreferrer" & target="_blank" (no untagged Amazon links)',
      itemPages.size === 480 && guideBuyPages.size === 32 && totalBuyLinks > 1200 && totalBuyLinks === totalAmazonHrefs && affiliateIssues.length === 0,
      `${itemPages.size} item pages · ${guideBuyPages.size} guide pages · ${totalBuyLinks} buy links (amazon hrefs ${totalAmazonHrefs}) · issues=${affiliateIssues.length}${affiliateIssues.length ? ' ' + affiliateIssues.slice(0, 3).join(' | ') : ''}`,
    );
    check(
      'affiliate disclosure: every item/guide page shows the localized Amazon Associate sentence in its own language (footer data-affiliate-disclosure + visible affiliate-note)',
      (
        [
          ['case', data.cases[0].id],
          ['cooler', data.coolers[0].id],
          ['cpu', data.cpus[0].id],
          ['gpu', data.gpus[0].id],
          ['fan', data.fans[0].id],
          ['psu', data.psus[0].id],
        ] as const
      ).every(([cat, first]) =>
        L4.every((loc) => {
          const html = itemPages.get(`${loc}:${cat}:${first}`) ?? '';
          return html.includes(disclosureByLocale[loc]) && html.includes('data-affiliate-disclosure');
        }),
      ),
    );
  }

  // ---- 24e. Guides ----
  const guideProblems: string[] = [];
  const guideMinChars: Record<Locale, number> = { en: 3000, 'zh-HK': 1200, ja: 1600, ko: 1600 };
  for (const guide of GUIDES) {
    for (const loc of L4) {
      if (guide[loc].sections.length !== guide.en.sections.length || guide[loc].faqs.length !== guide.en.faqs.length || guide[loc].faqs.length < 3) {
        guideProblems.push(`${guide.slug}:${loc} language parity`);
      }
    }
    for (const locale of L4) {
      const path = lp(`/guides/${guide.slug}/`, locale);
      const page = pages.get(path);
      if (!page) {
        guideProblems.push(`${path}: missing`);
        continue;
      }
      const article = page.html.slice(page.html.indexOf('<article'), page.html.indexOf('</article>'));
      const text = stripHtml(article);
      const minChars = guideMinChars[locale];
      if (text.length < minChars) guideProblems.push(`${path}: only ${text.length} chars`);
      if (!page.html.includes('"@type":"Article"') || !page.html.includes('"@type":"FAQPage"') || !page.html.includes('"@type":"BreadcrumbList"')) guideProblems.push(`${path}: json-ld types`);
      if (!page.html.includes(`"inLanguage":"${LOCALE_HTML_LANG[locale]}"`)) guideProblems.push(`${path}: article language`);
      if ((page.html.match(/<details>/g) ?? []).length !== guide[locale].faqs.length) guideProblems.push(`${path}: faq count`);
      const sim = page.html.match(/href="([^"]*#v=1[^"]*)"/);
      if (!sim || !sim[1].startsWith(`${LOCALE_HOME[locale]}#v=1`) || !decodeShareHash(sim[1].slice(sim[1].indexOf('#')), data)) {
        guideProblems.push(`${path}: simulator cta`);
      }
    }
  }
  check(
    'quadrilingual guides: ≥ 3000 EN / ≥ 1200 ZH / ≥ 1600 JA / ≥ 1600 KO characters of article text each, ≥ 3 FAQs, Article (matching inLanguage) + FAQPage + BreadcrumbList JSON-LD, mirrored section structure and a valid simulator CTA',
    guideProblems.length === 0,
    guideProblems.slice(0, 5).join(' | ') || `${GUIDES.length} guides × 4`,
  );

  // ---- 24f. Sitemap, robots & determinism ----
  const locs = [...site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const locSet = new Set(locs);
  const wantUrls = new Set<string>([...L4.map((loc) => `${SITE_URL}${LOCALE_HOME[loc]}`), ...site.pages.map((p) => `${SITE_URL}${p.path}`)]);
  const missingUrls = [...wantUrls].filter((u) => !locSet.has(u));
  const altLinkCount = (site.sitemap.match(/<xhtml:link rel="alternate"/g) ?? []).length;
  check(
    'sitemap.xml lists all 592 URLs (4 simulator homes /, /zh-HK/, /ja/, /ko/ + 588 content pages) with 5 hreflang alternates per URL (en, zh-HK, ja, ko, x-default → English) in the xhtml namespace',
    locs.length === 592 && locSet.size === 592 && missingUrls.length === 0 && altLinkCount === 592 * 5 && site.sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'),
    `${locs.length} URLs · ${altLinkCount} alternates`,
  );
  check(
    'robots.txt points at sitemap.xml and the generated file map contains sitemap.xml + robots.txt (written into dist by npm run build)',
    site.robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`) && site.files.get('sitemap.xml') === site.sitemap && site.files.get('robots.txt') === site.robots,
  );
  const again = generateSite({ siteUrl: SITE_URL, builtAt: '2026-12-25' });
  check(
    'generator output is deterministic for a fixed date (same paths, page count and sitemap bytes)',
    again.pages.length === site.pages.length && again.sitemap === site.sitemap && again.pages.every((p, i) => p.path === site.pages[i].path && p.html.length === site.pages[i].html.length),
  );

  // ---- 24g. Simulator home pages, home-page content & UI helpers ----
  const rootDir = process.cwd();
  const homeFiles = ['index.html', 'zh-HK/index.html', 'ja/index.html', 'ko/index.html'].map((f) => readFileSync(resolve(rootDir, f), 'utf8'));
  const hubTargets = new Set([...pages.keys(), ...homeSet]);
  const exploreParity = L4.every((loc) => {
    const c = HOME_EXPLORE[loc];
    const en = HOME_EXPLORE.en;
    return (
      c.stats.length === en.stats.length && c.stats.length === 4 && c.stats[0].value === '120' &&
      c.database.length === en.database.length && c.database.length === 6 && c.database.some((d) => d.kind === 'fans') && c.database.some((d) => d.kind === 'psus') &&
      c.guides.length === en.guides.length && c.guides.length === 6 &&
      c.faqs.length === en.faqs.length && c.faqs.length === 4 &&
      c.inside.length === en.inside.length && c.inside.length === 4 &&
      c.guides.every((g) => {
        const guide = GUIDES.find((x) => x.slug === g.slug);
        return !!guide && guide[loc].title === g.title && guide[loc].description === g.desc;
      }) &&
      c.faqs.every((f) => f.q.trim().length >= 4 && f.a.trim().length >= 20) &&
      c.inside.every((i) => i.label.trim().length >= 3 && i.text.trim().length >= 20)
    );
  });
  check(
    'home pages: all 4 simulator homes are SPA entries (/ English default, /zh-HK/, /ja/, /ko/), all HomeExplore hub links resolve, and its 4 FAQs / 6 guides mirror the guide metadata in all 4 languages',
    homeFiles.every((h) => h.includes('<div id="root"></div>') && h.includes('<script type="module" src="/src/main.tsx"></script>') && h.includes('<link rel="canonical" href="%SITE_URL%')) &&
      exploreParity &&
      L4.every((loc) => HOME_EXPLORE[loc].database.every((d) => hubTargets.has(lp(`/${d.kind}/`, loc)))) &&
      L4.every((loc) => HOME_EXPLORE[loc].guides.every((g) => hubTargets.has(lp(`/guides/${g.slug}/`, loc)))),
  );

  // CPU/GPU temperature HUD layout: in the band ABOVE the case (pure helper used by the canvas renderer)
  const hudLayouts = [760, 420, 340].map((w) => {
    const l = computeCanvasLayout(w, 447.5 / 446.4);
    return { l, hud: tempHudLayout(l, 130, 130, 19) };
  });
  check(
    'CPU/GPU temperature HUD sits ABOVE the case (top band, y = CANVAS_HUD_TOP) with ≥ 30 px gap below it for external recirculation arrows; adaptive exterior margins leave room for the loops at desktop & mobile widths',
    hudLayouts.every(
      ({ l, hud }) =>
        Math.abs(hud.cx - (l.caseX + l.caseW / 2)) < 1e-9 &&
        hud.x === hud.cx - hud.w / 2 &&
        hud.y === CANVAS_HUD_TOP &&
        hud.y === hud.cy - hud.h / 2 &&
        hud.w === hud.cellW * 2 &&
        hud.x >= l.caseX &&
        hud.x + hud.w <= l.caseX + l.caseW &&
        hud.y + hud.h <= l.caseY - 30 &&
        hud.cy < l.caseY &&
        CANVAS_PAD >= 20 &&
        l.caseX >= .12*l.caseH && l.cssH === l.caseY + l.caseH + l.caseX,
    ),
    hudLayouts.map(({ l, hud }) => `hud ${Math.round(hud.y)}–${Math.round(hud.y + hud.h)} / case top ${Math.round(l.caseY)}`).join(' · '),
  );

  // Every AIO exposes both fan directions, and flipping the radiator bank moves its CFM between intake & exhaust.
  const aioModesOk = data.coolers
    .filter((c): c is AioCooler => c.type === 'aio')
    .every((c) => c.airflow_options.fan_modes.includes('exhaust') && c.airflow_options.fan_modes.includes('intake'));
  const baseCfg = createDefaultConfig(data);
  const baseCase = data.cases.find((c) => c.id === baseCfg.caseId)!;
  const baseCpu = data.cpus.find((c) => c.id === baseCfg.cpuId)!;
  const baseGpu = data.gpus.find((g) => g.id === baseCfg.gpuId)!;
  const baseCooler = data.coolers.find((c) => c.id === baseCfg.coolerId)!;
  const radExhaust = computeThermal({ pcCase: baseCase, cpu: baseCpu, gpu: baseGpu, cooler: baseCooler, config: { ...baseCfg, aioFanMode: 'exhaust' } });
  const radIntake = computeThermal({ pcCase: baseCase, cpu: baseCpu, gpu: baseGpu, cooler: baseCooler, config: { ...baseCfg, aioFanMode: 'intake' } });
  check(
    'radiator fan direction is adjustable for every AIO: both modes exist and flipping exhaust → intake shifts the radiator CFM from exhaust to intake',
    aioModesOk &&
      radExhaust.radiator_cfm > 0.5 &&
      radExhaust.total_exhaust_cfm > radIntake.total_exhaust_cfm + 10 &&
      radIntake.physics.radiatorOut === 0 && radExhaust.physics.radiatorOut > 0 &&
      radIntake.radiator_cfm>0 && radIntake.physics.pressure>radExhaust.physics.pressure,
    `exhaust ${Math.round(radExhaust.total_exhaust_cfm)} / intake ${Math.round(radIntake.total_intake_cfm)} CFM`,
  );
  console.log(`    content: ${site.stats.pages} pages · ${locs.length} sitemap URLs · ${totalLinks} internal links · ${GUIDES.length} guides`);
}

// ===========================================================================
section('25. Thermal mechanisms & canvas helpers: exhaust recirculation, radiator drag targets');
{
  // ---- 25a. Radiator drag targets (legal mounts only) ----
  const o11 = data.cases.find((c) => c.id === 'lian_li_o11_vision_compact')!;
  const h6 = data.cases.find((c) => c.id === 'nzxt_h6_flow')!;
  const north = data.cases.find((c) => c.id === 'fractal_design_north')!;
  const lf3 = data.coolers.find((c) => c.id === 'arctic_lf3_360')!;
  const gpu = data.gpus.find((g) => g.id === 'rtx_5080')!;
  const o11Geo = buildGeometry(o11, lf3, gpu, 'top', false);
  const o11Targets = buildRadiatorTargets(o11Geo, evaluateRadiatorMounts(o11, lf3 as AioCooler, false));
  const sideTarget = o11Targets.find((t) => t.zone === 'side')!;
  const topTarget = o11Targets.find((t) => t.zone === 'top')!;
  const glassTargets = buildRadiatorTargets(o11Geo, evaluateRadiatorMounts(o11, lf3 as AioCooler, true));
  const northGeo = buildGeometry(north, lf3, gpu, 'front', false);
  const northTargets = buildRadiatorTargets(northGeo, evaluateRadiatorMounts(north, lf3 as AioCooler, false));
  check(
    'radiator drag targets cover exactly the legal mounts: top/side/bottom on O11 (top excluded in glass-top mode) and only front on North; dropping picks the zone under the pointer and cancels in the middle of the case',
    o11Targets.map((t) => t.zone).join() === 'top,side,bottom' &&
      glassTargets.map((t) => t.zone).join() === 'side,bottom' &&
      northTargets.map((t) => t.zone).join() === 'front' &&
      o11Targets.every((t) => t.rect.w > 0.1 && t.rect.h > 0.05 && t.center.x > 0 && t.center.x < o11Geo.aspect + 0.05) &&
      nearestRadiatorTarget(o11Targets, topTarget.center.x, topTarget.center.y, 0.1)?.zone === 'top' &&
      nearestRadiatorTarget(o11Targets, sideTarget.center.x, sideTarget.center.y, 0.1)?.zone === 'side' &&
      nearestRadiatorTarget(o11Targets, 0.5, 0.5, 0.1) === null,
    `O11: ${o11Targets.map((t) => t.zone).join('/')} · glass: ${glassTargets.map((t) => t.zone).join('/')} · North: ${northTargets.map((t) => t.zone).join('/')}`,
  );

  // ---- 25b. Exhaust recirculation geometry weights ----
  const slotOf = (c: PcCase, id: string) => c.fan_slots.find((s) => s.id === id)!;
  const o11Aspect = o11.dimensions_mm.depth / o11.dimensions_mm.height;
  const h6Aspect = h6.dimensions_mm.depth / h6.dimensions_mm.height;
  const wTopAdj = exhaustRecircWeight(slotOf(o11, 'top_2'), slotOf(o11, 'top_1'), o11Aspect, o11.dimensions_mm.height);
  const wRearPair = exhaustRecircWeight(slotOf(o11, 'rear_1'), slotOf(o11, 'rear_2'), o11Aspect, o11.dimensions_mm.height);
  const wCorner = exhaustRecircWeight(slotOf(o11, 'top_1'), slotOf(o11, 'rear_1'), o11Aspect, o11.dimensions_mm.height);
  const wH6Corner = exhaustRecircWeight(slotOf(h6, 'top_3'), slotOf(h6, 'front_1'), h6Aspect, h6.dimensions_mm.height);
  const wSideCross = exhaustRecircWeight(slotOf(o11, 'top_3'), slotOf(o11, 'side_1'), o11Aspect, o11.dimensions_mm.height);
  const wOpposite = exhaustRecircWeight(slotOf(h6, 'rear_1'), slotOf(h6, 'front_1'), h6Aspect, h6.dimensions_mm.height);
  const wFar = exhaustRecircWeight(slotOf(o11, 'top_1'), slotOf(o11, 'side_3'), o11Aspect, o11.dimensions_mm.height);
  check(
    'exhaust recirculation coupling: adjacent same-panel vents are strong (top_2↔top_1, rear_1↔rear_2), in-plane corner vents are weaker (top_1↔rear_1, H6 top_3↔front_1), while opposite faces / side↔top / far vents stay at zero',
    wTopAdj > 0.6 && wTopAdj < 0.68 &&
      wRearPair > 0.7 &&
      wCorner > 0.15 && wCorner < 0.3 &&
      wH6Corner > 0.45 && wH6Corner < 0.6 &&
      wSideCross === 0 && wOpposite === 0 && wFar === 0,
    `top_2→top_1 ${wTopAdj.toFixed(2)} · rear_1→rear_2 ${wRearPair.toFixed(2)} · top_1→rear_1 ${wCorner.toFixed(2)} · H6 top_3→front_1 ${wH6Corner.toFixed(2)}`,
  );

  // ---- 25c. Hot exhaust pulled back in by a nearby intake fan ----
  const airCfg = changeCooler(createDefaultConfig(data), data, 'noctua_nh_d15_g2');
  const topOff = { ...airCfg.fans, top_3: { state: 'none' as const, rpm_pct: 0 } };
  const recircCfg = sanitizeConfig(
    { ...airCfg, fans: { ...topOff, top_1: { state: 'intake', rpm_pct: 65 }, top_2: { state: 'exhaust', rpm_pct: 65 } } },
    data,
  );
  const recircT = computeThermal({ ...resolveBuild(data, recircCfg), config: recircCfg });
  const cleanCfg = sanitizeConfig(
    { ...airCfg, fans: { ...topOff, top_1: { state: 'none', rpm_pct: 0 }, top_2: { state: 'exhaust', rpm_pct: 65 } } },
    data,
  );
  const cleanT = computeThermal({ ...resolveBuild(data, cleanCfg), config: cleanCfg });
  const exhaustCfg = sanitizeConfig(
    { ...airCfg, fans: { ...topOff, top_1: { state: 'exhaust', rpm_pct: 65 }, top_2: { state: 'exhaust', rpm_pct: 65 } } },
    data,
  );
  const exhaustT = computeThermal({ ...resolveBuild(data, exhaustCfg), config: exhaustCfg });
  const recircDiag = recircT.diagnostics.find((d) => d.code === 'diag.exhaust_recirc');
  const strongCfg = sanitizeConfig(
    {
      ...airCfg,
      gpuId: 'rtx_5090',
      cpuId: 'amd_9800x3d',
      load: 'stress',
      fans: { ...topOff, top_1: { state: 'intake', rpm_pct: 100 }, top_2: { state: 'exhaust', rpm_pct: 100 } },
    },
    data,
  );
  const strongT = computeThermal({ ...resolveBuild(data, strongCfg), config: strongCfg });
  check(
    'hot exhaust recirculation: an intake fan beside an exhaust fan gains real intake heat (top_2→top_1), warns at ≥ 0.4 °C, escalates to danger under RTX 5090 stress, and disappears when the intake is switched off or flipped to exhaust',
    recircT.exhaust_recirc_rise_c > 1.2 &&
      recircT.exhaust_recirc_share > 0.05 &&
      recircT.exhaust_recirc_cfm > 5 &&
      recircT.exhaust_recirc_pairs.some((p) => p.exhaust_slot_id === 'top_2' && p.intake_slot_id === 'top_1') &&
      recircT.dT_cpu_intake_c > cleanT.dT_cpu_intake_c + 0.4 &&
      recircT.cpu_temp_c > cleanT.cpu_temp_c + 0.3 &&
      recircDiag?.severity === (recircT.exhaust_recirc_rise_c >= 2.5 ? 'danger' : 'warn') &&
      recircDiag.params?.delta === Math.round(recircT.exhaust_recirc_rise_c * 10) / 10 &&
      cleanT.exhaust_recirc_rise_c === 0 &&
      cleanT.exhaust_recirc_pairs.length === 0 &&
      !cleanT.diagnostics.some((d) => d.code === 'diag.exhaust_recirc') &&
      exhaustT.exhaust_recirc_rise_c === 0 &&
      exhaustT.exhaust_recirc_pairs.length===0 && exhaustT.total_exhaust_cfm>cleanT.total_exhaust_cfm &&
      strongT.exhaust_recirc_rise_c > 2.5 &&
      strongT.diagnostics.some((d) => d.code === 'diag.exhaust_recirc' && d.severity === 'danger'),
    `recirc +${recircT.exhaust_recirc_rise_c.toFixed(2)} °C · ΔCPU +${(recircT.cpu_temp_c - cleanT.cpu_temp_c).toFixed(2)} °C · stress +${strongT.exhaust_recirc_rise_c.toFixed(2)} °C`,
  );
  // Default O11 stays clean (same 56/62/26 °C); the compact H6 Flow top-exhaust / front-intake corner shows mild recirculation.
  const defT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  const h6Cfg = changeCooler(sanitizeConfig({ ...defaultCfg, caseId: 'nzxt_h6_flow' }, data), data, 'nzxt_kraken_elite_360');
  const h6T = computeThermal({ ...resolveBuild(data, h6Cfg), config: h6Cfg });
  check(
    'exhaust recirculation leaves the default O11 build untouched (0 °C, no pair, no diagnostic, 56/62/26 °C display) while the compact H6 Flow top-exhaust / front-intake corner registers a mild warning',
    defT.exhaust_recirc_rise_c === 0 &&
      defT.exhaust_recirc_pairs.length === 0 &&
      !defT.diagnostics.some((d) => d.code === 'diag.exhaust_recirc') &&
      !defT.cpu_throttled && !defT.gpu_throttled && defT.case_avg_temp_c>defT.ambient_c &&
      h6T.exhaust_recirc_rise_c > 0.4 &&
      h6T.exhaust_recirc_pairs.some((p) => p.exhaust_slot_id === 'top_3' && p.intake_slot_id === 'front_1') &&
      h6T.diagnostics.some((d) => d.code === 'diag.exhaust_recirc' && d.severity === 'warn'),
    `O11 0 °C · H6 +${h6T.exhaust_recirc_rise_c.toFixed(2)} °C`,
  );
}

// ===========================================================================
section('26. Home UX: auto-saved visitor build, privacy disclosure & intro/fan copy');
{
  // ---- Auto-save helper with a mocked localStorage ----
  const g = globalThis as { window?: unknown };
  const hadWindow = 'window' in g;
  const prevWindow = g.window;
  try {
    const store = new Map<string, string>();
    const localStorageMock = {
      getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    g.window = { localStorage: localStorageMock } as never;
    const empty = readSavedConfig(data);
    const custom = sanitizeConfig(
      {
        ...defaultCfg,
        caseId: 'antec_c5_argb',
        cpuId: 'intel_i9_14900k',
        gpuId: 'rtx_5090',
        coolerId: 'noctua_nh_d15_g2',
        load: 'stress',
        ambientC: 30,
        fans: { ...defaultCfg.fans, side_1: { state: 'intake', rpm_pct: 55 } },
      },
      data,
    );
    writeSavedConfig(custom);
    const rawKeyOk = store.has(SAVED_CONFIG_KEY) && SAVED_CONFIG_KEY === 'pc-airflow-config-v1';
    const restored = readSavedConfig(data);
    store.set(SAVED_CONFIG_KEY, '{not json');
    const corrupt = readSavedConfig(data);
    store.set(
      SAVED_CONFIG_KEY,
      JSON.stringify({ caseId: 'ghost_case', gpuId: 'ghost_gpu', coolerId: 'ghost_cooler', cpuId: 'ghost_cpu', fans: { ghost: { state: 'exhaust', rpm_pct: 9 } } }),
    );
    const ghost = readSavedConfig(data);
    clearSavedConfig();
    const cleared = readSavedConfig(data);
    g.window = {
      localStorage: {
        getItem() {
          throw new Error('blocked');
        },
        setItem() {
          throw new Error('blocked');
        },
        removeItem() {
          throw new Error('blocked');
        },
      },
    } as never;
    let blockedSafe = false;
    try {
      writeSavedConfig(custom);
      clearSavedConfig();
      blockedSafe = readSavedConfig(data) === null;
    } catch {
      blockedSafe = false;
    }
    check(
      'auto-save helper: pc-airflow-config-v1 round-trips the whole build, ignores empty/corrupt/unknown IDs (sanitized), clears cleanly and never throws when storage is blocked',
      empty === null &&
        rawKeyOk &&
        !!restored &&
        restored.caseId === 'antec_c5_argb' &&
        restored.cpuId === 'intel_i9_14900k' &&
        restored.gpuId === 'rtx_5090' &&
        restored.coolerId === 'noctua_nh_d15_g2' &&
        restored.load === 'stress' &&
        restored.ambientC === 30 &&
        restored.fans.side_1.rpm_pct === 55 &&
        corrupt === null &&
        !!ghost &&
        ghost.caseId === defaultCfg.caseId &&
        ghost.gpuId === defaultCfg.gpuId &&
        !('ghost' in ghost.fans) &&
        cleared === null &&
        blockedSafe,
      `key=${SAVED_CONFIG_KEY}`,
    );
  } finally {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
  }

  // ---- Privacy policy discloses the auto-saved build key ----
  const privacyEn = JSON.stringify(INFO_PAGES.privacy.en);
  const privacyZh = JSON.stringify(INFO_PAGES.privacy['zh-HK']);
  check(
    'privacy policy discloses the auto-saved build (pc-airflow-config-v1) alongside locale & ads-consent keys in both languages',
    privacyEn.includes('pc-airflow-config-v1') &&
      privacyEn.includes('pc-airflow-locale') &&
      privacyEn.includes('pc-airflow-consent-ads') &&
      privacyZh.includes('pc-airflow-config-v1') &&
      privacyZh.includes('pc-airflow-locale') &&
      privacyZh.includes('pc-airflow-consent-ads'),
  );

  // ---- New home-UX copy exists in both languages ----
  const uiKeys = [
    'intro.open',
    'intro.openTitle',
    'intro.title',
    'intro.kicker',
    'intro.close',
    'fans.allTitle',
    'fans.allNote',
    'fans.mixed',
    'fans.detailsShow',
    'fans.detailsHide',
    'aio.speedHint',
    'footer.autosave',
    'canvas.recircBadge',
    'canvas.recircArc',
    'canvas.recircHint',
  ];
  check(
    'new home-UX copy exists in both en & zh-HK (intro popup button/title, master fan bar, fine-tune toggle, auto-save footer note)',
    uiKeys.every(
      (k) =>
        typeof translations.en[k] === 'string' &&
        translations.en[k].trim().length > 0 &&
        typeof translations['zh-HK'][k] === 'string' &&
        translations['zh-HK'][k].trim().length > 0,
    ) &&
      translations.en['intro.open'] !== translations['zh-HK']['intro.open'] &&
      translations.en['fans.allTitle'] !== translations['zh-HK']['fans.allTitle'],
  );
}

section('27. Pause simulation: top-centre button, deferred CFD work & zero-work pause state');
{
  // ---- Pause / resume copy exists in both languages ----
  const pauseKeys = ['pause.pause', 'pause.resume', 'pause.pauseTitle', 'pause.resumeTitle', 'pause.pausedTitle', 'pause.pausedHint'];
  check(
    'pause / resume copy exists in both en & zh-HK and is translated (button labels, tooltips, canvas paused badge)',
    pauseKeys.every(
      (k) =>
        typeof translations.en[k] === 'string' &&
        translations.en[k].trim().length > 0 &&
        typeof translations['zh-HK'][k] === 'string' &&
        translations['zh-HK'][k].trim().length > 0 &&
        translations.en[k] !== translations['zh-HK'][k],
    ),
    `${translations['zh-HK']['pause.pause']} / ${translations.en['pause.pause']}`,
  );

  // ---- CfdClient: pausing before the debounced scene starts defers ALL work until resume ----
  {
    const sc = (() => {
      const b = resolveBuild(data, defaultCfg);
      const th = computeThermal({ ...b, config: defaultCfg });
      return { geo: buildGeometry(b.pcCase, b.cooler, b.gpu, defaultCfg.aioZone, defaultCfg.topGlass), thermal: th, ...b, config: defaultCfg };
    })();
    const statuses: string[] = [];
    const client = new CfdClient({ onSnapshot: () => {}, onStatus: (s) => statuses.push(s.backend) });
    const prevWarn = console.warn;
    console.warn = () => {};
    try {
      client.setScene(sc);
      client.setPaused(true);
      await new Promise((r) => setTimeout(r, 170));
      const whilePaused = statuses.length;
      client.setPaused(false);
      await new Promise((r) => setTimeout(r, 30));
      const afterResume = statuses.slice();
      client.setPaused(true);
      await new Promise((r) => setTimeout(r, 20));
      const pausedAt = statuses.length;
      await new Promise((r) => setTimeout(r, 120));
      const pausedSettled = statuses.length;
      client.setPaused(false);
      client.stop();
      check(
        'CfdClient: pausing cancels / defers the pending scene (no solver starts while paused); resuming starts the deferred scene once',
        whilePaused === 0 && afterResume[0] === 'init' && afterResume.length >= 2 && pausedSettled === pausedAt,
        `while paused=${whilePaused} · after resume=${afterResume.join('→')} · extra while paused again=${pausedSettled - pausedAt}`,
      );
    } finally {
      console.warn = prevWarn;
    }
  }

  // ---- CfdWorker: pause clears its timer; resume continues; stop ends the run ----
  {
    const g = globalThis as unknown as { self?: unknown };
    const hadSelf = 'self' in g;
    const prevSelf = g.self;
    const snaps: number[] = [];
    const workerGlobal = {
      onmessage: null as ((ev: { data: unknown }) => void) | null,
      postMessage: (msg: { type?: string; field?: { stats?: { steps?: number } } }) => {
        if (msg?.type === 'snapshot') snaps.push(msg.field?.stats?.steps ?? 0);
      },
    };
    g.self = workerGlobal;
    try {
      await import('../src/engine/cfd/cfdWorker');
      const b = resolveBuild(data, defaultCfg);
      const th = computeThermal({ ...b, config: defaultCfg });
      const geo = buildGeometry(b.pcCase, b.cooler, b.gpu, defaultCfg.aioZone, defaultCfg.topGlass);
      workerGlobal.onmessage?.({
        data: {
          type: 'init',
          runId: 1,
          geo,
          thermal: th,
          pcCase: b.pcCase,
          cooler: b.cooler,
          gpu: b.gpu,
          config: defaultCfg,
          rows: 48,
        },
      });
      await new Promise((r) => setTimeout(r, 70));
      const beforePause = snaps.length;
      workerGlobal.onmessage?.({ data: { type: 'pause' } });
      await new Promise((r) => setTimeout(r, 25));
      const pausedAt = snaps.length;
      await new Promise((r) => setTimeout(r, 80));
      const whilePaused = snaps.length;
      workerGlobal.onmessage?.({ data: { type: 'resume' } });
      await new Promise((r) => setTimeout(r, 70));
      const afterResume = snaps.length;
      workerGlobal.onmessage?.({ data: { type: 'stop' } });
      await new Promise((r) => setTimeout(r, 20));
      const stoppedAt = snaps.length;
      await new Promise((r) => setTimeout(r, 60));
      const afterStop = snaps.length;
      check(
        'CfdWorker: pause clears its timer (zero snapshots / solver steps while paused), resume continues the same run and stop ends it',
        beforePause >= 2 && whilePaused === pausedAt && afterResume > whilePaused && afterStop === stoppedAt,
        `before pause=${beforePause} · paused for 80ms=${whilePaused - pausedAt} extra · after resume=+${afterResume - whilePaused} · after stop=+${afterStop - stoppedAt}`,
      );
    } finally {
      if (hadSelf) g.self = prevSelf;
      else delete g.self;
    }
  }

  // ---- Wiring audit: header button, App state, CaseCanvas loop gating & paused overlay ----
  {
    const headerSrc = readFileSync(resolve(process.cwd(), 'src/components/Header.tsx'), 'utf8');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const canvasSrc = readFileSync(resolve(process.cwd(), 'src/components/CaseCanvas.tsx'), 'utf8');
    const clientSrc = readFileSync(resolve(process.cwd(), 'src/engine/cfd/cfdClient.ts'), 'utf8');
    const workerSrc = readFileSync(resolve(process.cwd(), 'src/engine/cfd/cfdWorker.ts'), 'utf8');
    const linked =
      headerSrc.includes('data-pause-toggle') &&
      headerSrc.includes('aria-pressed={paused}') &&
      headerSrc.includes('lg:absolute lg:left-1/2 lg:top-1/2 lg:w-auto lg:-translate-x-1/2 lg:-translate-y-1/2') &&
      appSrc.includes('const [paused, setPaused] = useState(false)') &&
      appSrc.includes("track('sim_pause'") &&
      appSrc.includes('paused={paused}') &&
      canvasSrc.includes('data-canvas-paused') &&
      canvasSrc.includes('data-paused={paused') &&
      canvasSrc.includes('data-cfd-steps={cfdStatus.steps}') &&
      canvasSrc.includes('cfdRef.current?.setPaused(paused)') &&
      canvasSrc.includes('renderCanvasFrame(canvas, scene, sim, now, dt)') &&
      canvasSrc.includes('renderCanvasFrame(canvas, scene, sim, performance.now(), null)') &&
      clientSrc.includes('setPaused(paused: boolean)') &&
      clientSrc.includes('this.paused || this.solver !== solver') &&
      clientSrc.includes("type: 'pause'") &&
      workerSrc.includes("msg.type === 'pause'") &&
      workerSrc.includes("msg.type === 'resume'");
    check(
      'pause wiring: top-centre header button (aria-pressed + data-pause-toggle) ↔ App paused state (sim_pause event) ↔ CaseCanvas RAF/CFD gating + paused overlay ↔ CfdClient/CfdWorker pause-resume protocol',
      linked,
    );
  }
}

section('28. Selected-parts purchase card: Amazon Associates links (hybrid ASIN + search fallback)');
{
  check(
    'Amazon tracking config: tracking ID pcairflowsim-20, marketplace www.amazon.com, merchant label amazon.com',
    AMAZON_TRACKING_ID === 'pcairflowsim-20' && AMAZON_MARKETPLACE === 'www.amazon.com' && AMAZON_MERCHANT === 'amazon.com',
    `${AMAZON_TRACKING_ID} · ${AMAZON_MARKETPLACE}`,
  );

  // ---- URL builder: valid ASIN → product page; missing / invalid ASIN → tagged search fallback; empty tag → off ----
  const customOffers: Record<HardwareOfferCategory, Record<string, { asin?: string }>> = {
    case: { good_case: { asin: 'B0DKFMSMYK' }, short_asin: { asin: 'B0DK' }, blank_asin: { asin: '   ' } },
    cooler: {},
    cpu: {},
    gpu: {},
    fan: {},
    psu: {},
  };
  const asinOffer = buildSelectedPartOffer('case', 'good_case', 'Test Case', { offers: customOffers });
  const shortOffer = buildSelectedPartOffer('case', 'short_asin', 'Test Case Short', { offers: customOffers });
  const missingOffer = buildSelectedPartOffer('case', 'unknown_case', 'Test Case & Cooler', { offers: customOffers });
  const blankOffer = buildSelectedPartOffer('case', 'blank_asin', 'Test Case Blank', { offers: customOffers });
  const offOffer = buildSelectedPartOffer('case', 'good_case', 'Test Case', { offers: customOffers, trackingId: '' });
  const badTagOffer = buildSelectedPartOffer('case', 'good_case', 'Test Case', { offers: customOffers, trackingId: 'bad tag!' });
  const blankNameOffer = buildSelectedPartOffer('case', 'good_case', '   ', { offers: customOffers });
  const customTagOffer = buildSelectedPartOffer('case', 'good_case', 'Test Case', { offers: customOffers, trackingId: 'othertag-20' });
  check(
    'link builder: verified ASIN → https://www.amazon.com/dp/<ASIN>?tag=…; missing / invalid ASIN → tagged /s?k=<encoded name> fallback; empty / invalid tracking ID or blank name → null; custom tag honoured',
    asinOffer?.kind === 'product' &&
      asinOffer.url === 'https://www.amazon.com/dp/B0DKFMSMYK?tag=pcairflowsim-20' &&
      asinOffer.asin === 'B0DKFMSMYK' &&
      asinOffer.merchant === 'amazon.com' &&
      shortOffer?.kind === 'search' &&
      shortOffer.url === 'https://www.amazon.com/s?k=Test%20Case%20Short&tag=pcairflowsim-20' &&
      !('asin' in shortOffer) &&
      missingOffer?.kind === 'search' &&
      missingOffer.url === 'https://www.amazon.com/s?k=Test%20Case%20%26%20Cooler&tag=pcairflowsim-20' &&
      blankOffer?.kind === 'search' &&
      offOffer === null &&
      badTagOffer === null &&
      blankNameOffer === null &&
      customTagOffer?.url === 'https://www.amazon.com/dp/B0DKFMSMYK?tag=othertag-20',
    `product=${asinOffer?.url} · search=${missingOffer?.url}`,
  );

  // ---- Every hardware item in all five categories resolves to a valid, tagged Amazon https link ----
  const itemLists: Record<HardwareOfferCategory, Array<{ id: string; name: string }>> = {
    case: hardwareData.cases,
    cooler: hardwareData.coolers,
    cpu: hardwareData.cpus,
    gpu: hardwareData.gpus,
    fan: hardwareData.fans,
    psu: hardwareData.psus,
  };
  let totalItems = 0;
  let productLinks = 0;
  let searchLinks = 0;
  const badItems: string[] = [];
  for (const category of ['case', 'cooler', 'cpu', 'gpu', 'fan', 'psu'] as HardwareOfferCategory[]) {
    for (const item of itemLists[category]) {
      totalItems++;
      const offer = buildSelectedPartOffer(category, item.id, item.name);
      if (!offer) {
        badItems.push(`${category}:${item.id}:null`);
        continue;
      }
      const okHttps = offer.url.startsWith('https://www.amazon.com/') && offer.url.includes('tag=pcairflowsim-20') && offer.merchant === 'amazon.com';
      if (offer.kind === 'product') {
        productLinks++;
        if (!okHttps || !/^https:\/\/www\.amazon\.com\/dp\/[A-Z0-9]{10}\?tag=pcairflowsim-20$/.test(offer.url)) badItems.push(`${category}:${item.id}:product`);
      } else {
        searchLinks++;
        const expected = `https://www.amazon.com/s?k=${encodeURIComponent(item.name)}&tag=pcairflowsim-20`;
        if (!okHttps || offer.url !== expected) badItems.push(`${category}:${item.id}:search`);
      }
    }
  }
  check(
    'all 120 hardware items (20 cases / 20 coolers / 20 CPUs / 20 GPUs / 20 fans / 20 PSUs) resolve to valid tagged Amazon https links: verified ASIN product pages where available, tagged search fallback otherwise (both kinds present)',
    totalItems === 120 && productLinks > 0 && searchLinks > 0 && badItems.length === 0,
    `${productLinks} product (ASIN) + ${searchLinks} search fallback · ${badItems.slice(0, 4).join(',') || 'no bad links'}`,
  );

  // ---- Mapping hygiene: keys exist in the hardware DB, ASINs are 10 valid chars, no duplicates ----
  const knownIds: Record<HardwareOfferCategory, Set<string>> = {
    case: new Set(hardwareData.cases.map((x) => x.id)),
    cooler: new Set(hardwareData.coolers.map((x) => x.id)),
    cpu: new Set(hardwareData.cpus.map((x) => x.id)),
    gpu: new Set(hardwareData.gpus.map((x) => x.id)),
    fan: new Set(hardwareData.fans.map((x) => x.id)),
    psu: new Set(hardwareData.psus.map((x) => x.id)),
  };
  const mapProblems: string[] = [];
  const seenAsins = new Map<string, string>();
  for (const category of ['case', 'cooler', 'cpu', 'gpu', 'fan', 'psu'] as HardwareOfferCategory[]) {
    for (const [id, entry] of Object.entries(HARDWARE_OFFERS[category] ?? {})) {
      if (!knownIds[category].has(id)) mapProblems.push(`unknown ${category}:${id}`);
      const asin = (entry?.asin ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9]{10}$/.test(asin)) {
        mapProblems.push(`bad asin ${category}:${id}`);
      } else if (seenAsins.has(asin)) {
        mapProblems.push(`dup asin ${asin} (${seenAsins.get(asin)} & ${category}:${id})`);
      } else {
        seenAsins.set(asin, `${category}:${id}`);
      }
    }
  }
  check(
    'HARDWARE_OFFERS mapping hygiene: every key is a real hardware id, every ASIN is 10 alphanumerics and no ASIN is reused across items',
    mapProblems.length === 0,
    mapProblems.slice(0, 4).join(', ') || `${seenAsins.size} unique ASINs`,
  );

  // ---- Default build → 6 offers in display order (case, cooler, CPU, GPU, recommended fan, PSU) ----
  const defaultBuild = resolveBuild(data, defaultCfg);
  const recFan = recommendedFanForCase(defaultBuild.pcCase);
  const buildOffers = buildSelectedBuildOffers([
    { category: 'case', id: defaultBuild.pcCase.id, name: defaultBuild.pcCase.name },
    { category: 'cooler', id: defaultBuild.cooler.id, name: defaultBuild.cooler.name },
    { category: 'cpu', id: defaultBuild.cpu.id, name: defaultBuild.cpu.name },
    { category: 'gpu', id: defaultBuild.gpu.id, name: defaultBuild.gpu.name },
    ...(recFan ? [{ category: 'fan' as const, id: recFan.id, name: recFan.name }] : []),
    { category: 'psu', id: defaultBuild.psu.id, name: defaultBuild.psu.name },
  ]);
  check(
    'default build yields 6 selected-part offers in order (case → cooler → CPU → GPU → recommended 120 mm fan → PSU Corsair RM850x), each on amazon.com with tag=pcairflowsim-20',
    buildOffers.length === 6 &&
      buildOffers.map((o) => o.category).join(',') === 'case,cooler,cpu,gpu,fan,psu' &&
      buildOffers[0].hardwareId === defaultBuild.pcCase.id &&
      buildOffers[1].hardwareId === defaultBuild.cooler.id &&
      buildOffers[2].hardwareId === defaultBuild.cpu.id &&
      buildOffers[3].hardwareId === defaultBuild.gpu.id &&
      !!recFan &&
      recFan.size_mm === 120 &&
      buildOffers[4].hardwareId === recFan.id &&
      buildOffers[5].hardwareId === 'corsair_rm850x' &&
      buildOffers.every((o) => o.url.startsWith('https://www.amazon.com/') && o.url.includes('tag=pcairflowsim-20')),
    buildOffers.map((o) => `${o.category}:${o.kind}`).join(' · '),
  );
  check(
    'recommended fan matches the case slot size: 120 mm cases get a 120 mm fan, 140 mm-dominant cases get a 140 mm fan',
    recommendedFanForCase(getCase('lian_li_o11_vision_compact')!)?.size_mm === 120 &&
      recommendedFanForCase(getCase('fractal_design_north')!)?.size_mm === 120 &&
      recommendedFanForCase(getCase('corsair_4000d_airflow')!)?.name.length! > 0,
  );

  // ---- Disclosure copy + legal pages mention Amazon Associates (both languages) ----
  const buyKeys = [
    'buy.title',
    'buy.badge',
    'buy.cta',
    'buy.cat.case',
    'buy.cat.cooler',
    'buy.cat.cpu',
    'buy.cat.gpu',
    'buy.cat.fan',
    'buy.cat.psu',
    'buy.productTitle',
    'buy.searchTitle',
    'buy.disclosure',
    'footer.affiliate',
  ];
  const privacyAll = JSON.stringify(INFO_PAGES.privacy);
  const termsAll = JSON.stringify(INFO_PAGES.terms);
  check(
    'Amazon disclosure: buy.* + footer.affiliate copy exists in all 4 languages; card + footer include the Amazon Associates statement; privacy policy & terms mention Amazon Associates / amazon.com',
    buyKeys.every((k) => (['en', 'zh-HK', 'ja', 'ko'] as Locale[]).every((loc) => typeof translations[loc][k] === 'string' && translations[loc][k].trim().length > 0)) &&
      translations.en['buy.disclosure'].includes('As an Amazon Associate I earn from qualifying purchases') &&
      translations.en['footer.affiliate'].includes('As an Amazon Associate I earn from qualifying purchases') &&
      translations['zh-HK']['buy.disclosure'].includes('作為 Amazon Associate') &&
      translations['zh-HK']['footer.affiliate'].includes('作為 Amazon Associate') &&
      (privacyAll.match(/Amazon Associates/g) ?? []).length >= 2 &&
      privacyAll.includes('amazon.com') &&
      (termsAll.match(/Amazon Associates/g) ?? []).length >= 2 &&
      termsAll.includes('As an Amazon Associate I earn from qualifying purchases') &&
      termsAll.includes('作為 Amazon Associate'),
    `en: ${translations.en['footer.affiliate']}`,
  );

  // ---- Wiring audit: bottom-of-page section, link rel/target, click tracking, footer disclosure ----
  const partsSrc = readFileSync(resolve(process.cwd(), 'src/components/SelectedPartsCard.tsx'), 'utf8');
  const resultSrc = readFileSync(resolve(process.cwd(), 'src/components/ResultPanel.tsx'), 'utf8');
  const configSrc = readFileSync(resolve(process.cwd(), 'src/components/ConfigPanel.tsx'), 'utf8');
  const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const partsIdx = appSrc.indexOf('<SelectedPartsCard');
  const afterPanelsIdx = appSrc.indexOf('{mobileTab === \'config\' ? configPanel : resultPanel}');
  const mainCloseIdx = appSrc.indexOf('</main>');
  const wiringOk =
    partsSrc.includes('data-selected-parts-card') &&
    partsSrc.includes('data-buy-link={offer.category}') &&
    partsSrc.includes('data-buy-kind={offer.kind}') &&
    partsSrc.includes('data-buy-id={offer.hardwareId}') &&
    partsSrc.includes('rel="sponsored nofollow noopener noreferrer"') &&
    partsSrc.includes('target="_blank"') &&
    partsSrc.includes("track('buy_click'") &&
    partsSrc.includes("t('buy.disclosure')") &&
    partsSrc.includes('recommendedFanForCase') &&
    partsSrc.includes('xl:grid-cols-6') &&
    appSrc.includes('fan={fanModel}') &&
    appSrc.includes('psu={psu}') &&
    appSrc.includes('id="sel-psu"') &&
    partsIdx > afterPanelsIdx &&
    partsIdx < mainCloseIdx &&
    !resultSrc.includes('data-selected-parts-card') &&
    !resultSrc.includes('data-buy-link') &&
    !configSrc.includes('data-selected-parts-card') &&
    !configSrc.includes('data-buy-link') &&
    appSrc.includes('data-affiliate-disclosure') &&
    appSrc.includes("t('footer.affiliate')");
  check(
    'selected-parts section wiring: full-width SelectedPartsCard pinned at the very bottom of <main> (after the desktop grid / mobile tabs, before the footer), 6 rows incl. the selected/recommended fan & selected PSU, with data-selected-parts-card / data-buy-link / data-buy-kind / data-buy-id, target=_blank + rel="sponsored nofollow noopener noreferrer", buy_click tracking, disclosure, footer Amazon statement — removed from ResultPanel & absent from ConfigPanel',
    wiringOk,
  );
}

section('29. Case fans (20 models), fan-aware thermal engine & in-canvas hardware selector');
{
  // ---- 29a. Data ----
  const fans = data.fans as FanModel[];
  const fanIds = new Set(fans.map((f) => f.id));
  const sorted = fans.every((f, i) => i === 0 || fans[i - 1].name.localeCompare(f.name, 'en', { sensitivity: 'base' }) <= 0);
  const n120 = fans.filter((f) => f.size_mm === 120).length;
  const n140 = fans.filter((f) => f.size_mm === 140).length;
  const fanFieldOk = fans.every(
    (f) =>
      f.id &&
      f.name &&
      f.brand &&
      f.category === 'case_fan' &&
      (f.size_mm === 120 || f.size_mm === 140) &&
      f.airflow_cfm >= 30 &&
      f.airflow_cfm <= 100 &&
      f.static_pressure_mmh2o >= 1 &&
      f.static_pressure_mmh2o <= 5 &&
      f.max_rpm >= 1000 &&
      f.max_rpm <= 3500 &&
      f.noise_dba >= 10 &&
      f.noise_dba <= 40 &&
      f.connector.includes('PWM'),
  );
  check(
    'fan database: 20 case fans sorted A → Z (14 × 120 mm + 6 × 140 mm) with airflow CFM, static pressure, max RPM, noise, PWM connector & RGB flag; validateHardwareData() accepts all five categories',
    fans.length === 20 && fanIds.size === 20 && sorted && n120 === 14 && n140 === 6 && fanFieldOk && fans.some((f) => f.rgb) && fans.some((f) => !f.rgb) && dataIssues.length === 0,
    `120 mm=${n120} · 140 mm=${n140} · rgb=${fans.filter((f) => f.rgb).length}`,
  );
  check(
    'fan model helpers: getFan() resolves ids, recommendedFanForCase() picks the Arctic value fan matching the case slot size',
    getFan('noctua_nf_a12x25_pwm')?.name === 'Noctua NF-A12x25 PWM' && getFan('ghost') === undefined && recommendedFanForCase(getCase('lian_li_o11_vision_compact')!)?.id === 'arctic_p12_pwm_pst',
  );

  // ---- 29b. Default behaviour is unchanged (fanModelId null = each case slot keeps its own rated CFM) ----
  check('default build keeps fanModelId = null (case-default fan profile) and share hash omits fan=', defaultCfg.fanModelId === null && !encodeShareHash(defaultCfg).includes('fan='));
  const baseT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg });
  const sameT = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg, fanModel: null });
  check(
    'omitting / null fanModel reproduces the exact default thermal result (no hidden drift)',
    Math.abs(baseT.cpu_temp_c - sameT.cpu_temp_c) < 1e-12 &&
      Math.abs(baseT.gpu_temp_c - sameT.gpu_temp_c) < 1e-12 &&
      Math.abs(baseT.total_intake_cfm - sameT.total_intake_cfm) < 1e-12 &&
      Math.abs(baseT.dust_index - sameT.dust_index) < 1e-12,
    `CPU ${baseT.cpu_temp_c.toFixed(2)}°C · intake ${baseT.total_intake_cfm.toFixed(1)} CFM`,
  );

  // ---- 29c. 120 mm fan on the default O11 build: replaces 120 mm case slots, radiator untouched ----
  const p12max = getFan('arctic_p12_max')!;
  const cfgMax = sanitizeConfig({ ...defaultCfg, fanModelId: 'arctic_p12_max' }, data);
  const tMax = computeThermal({ ...resolveBuild(data, cfgMax), config: cfgMax, fanModel: p12max });
  const baseNonRad = baseT.fans.filter((f) => !f.is_radiator && !f.disabled);
  const maxNonRad = tMax.fans.filter((f) => !f.is_radiator && !f.disabled);
  const radUnchanged = tMax.fans.filter((f) => f.is_radiator).every((f) => {
    const b = baseT.fans.find((x) => x.slot.id === f.slot.id)!;
    return f.rpm_pct===b.rpm_pct && Math.abs(f.max_cfm - b.max_cfm) < 1e-12;
  });
  check(
    'Arctic P12 Max on O11 (120 mm slots): every free 120 mm slot adopts the 81.04 CFM rating, intake airflow rises and radiator fans stay bound to the AIO',
    cfgMax.fanModelId === 'arctic_p12_max' &&
      maxNonRad.length > 0 &&
      maxNonRad.every((f) => f.max_cfm === p12max.airflow_cfm && f.slot.size_mm === 120) &&
      baseNonRad.every((f) => f.max_cfm === f.slot.max_cfm) &&
      tMax.total_intake_cfm > baseT.total_intake_cfm + 30 &&
      tMax.total_exhaust_cfm > baseT.total_exhaust_cfm &&
      radUnchanged &&
      tMax.cpu_temp_c <= baseT.cpu_temp_c + 1e-9 &&
      tMax.gpu_temp_c <= baseT.gpu_temp_c + 1e-9,
    `intake ${baseT.total_intake_cfm.toFixed(1)} → ${tMax.total_intake_cfm.toFixed(1)} CFM · CPU ${baseT.cpu_temp_c.toFixed(1)} → ${tMax.cpu_temp_c.toFixed(1)}°C · GPU ${baseT.gpu_temp_c.toFixed(1)} → ${tMax.gpu_temp_c.toFixed(1)}°C`,
  );
  const p14 = getFan('arctic_p14_pwm_pst')!;
  const cfgP14 = sanitizeConfig({ ...defaultCfg, fanModelId: 'arctic_p14_pwm_pst' }, data);
  const tP14OnO11 = computeThermal({ ...resolveBuild(data, cfgP14), config: cfgP14, fanModel: p14 });
  check(
    'size matching: a 140 mm fan does nothing in the all-120 mm O11 (same CFM & temperatures as default)',
    Math.abs(tP14OnO11.total_intake_cfm - baseT.total_intake_cfm) < 1e-12 && Math.abs(tP14OnO11.cpu_temp_c - baseT.cpu_temp_c) < 1e-12,
  );

  // 140 mm case slot + 160/170 mm slots keep their own rating
  const c140 = data.cases.find((c) => c.fan_slots.some((s) => s.size_mm === 140))!;
  const s140 = c140.fan_slots.find((s) => s.size_mm === 140)!;
  let cfg140 = changeCase(createDefaultConfig(data), data, c140.id);
  cfg140 = changeCooler(cfg140, data, 'deepcool_ak400'); // air cooler → no radiator-bound slots
  cfg140 = sanitizeConfig({ ...cfg140, fanModelId: 'arctic_p14_pwm_pst', fans: { ...cfg140.fans, [s140.id]: { state: 'intake', rpm_pct: 70 } } }, data);
  const t140 = computeThermal({ ...resolveBuild(data, cfg140), config: cfg140, fanModel: p14 });
  const slot140 = t140.fans.find((f) => f.slot.id === s140.id)!;
  const other120 = t140.fans.find((f) => !f.is_radiator && !f.disabled && f.slot.size_mm === 120);
  check(
    'a 140 mm fan applies to 140 mm case slots only (effective CFM = 72.8 × 70% × static-pressure-aware panel factor); 120 mm slots on the same case keep their own CFM',
    !slot140.is_radiator &&
      slot140.max_cfm === p14.airflow_cfm &&
      slot140.effective_cfm>0 && slot140.effective_cfm<=p14.airflow_cfm*.7 &&
      (!other120 || other120.max_cfm === other120.slot.max_cfm),
    `${c140.id}/${s140.id} max ${slot140.max_cfm} CFM · eff ${slot140.effective_cfm.toFixed(2)}`,
  );
  const bigSlotCase = data.cases.find((c) => c.fan_slots.some((s) => s.size_mm >= 160));
  let bigSlotOk = true;
  let bigSlotInfo = 'none';
  if (bigSlotCase) {
    const bs = bigSlotCase.fan_slots.find((s) => s.size_mm >= 160)!;
    let cfgBig = changeCase(createDefaultConfig(data), data, bigSlotCase.id);
    cfgBig = changeCooler(cfgBig, data, 'deepcool_ak400');
    cfgBig = sanitizeConfig({ ...cfgBig, fanModelId: 'arctic_p14_pwm_pst', fans: { ...cfgBig.fans, [bs.id]: { state: 'intake', rpm_pct: 70 } } }, data);
    const tBig = computeThermal({ ...resolveBuild(data, cfgBig), config: cfgBig, fanModel: p14 });
    const fc = tBig.fans.find((f) => f.slot.id === bs.id)!;
    bigSlotOk = fc.max_cfm === bs.max_cfm;
    bigSlotInfo = `${bigSlotCase.id}/${bs.id} (${bs.size_mm} mm) max ${fc.max_cfm} vs slot ${bs.max_cfm}`;
  }
  check('160 / 170 mm slots never adopt a 120 / 140 mm fan model (they keep the case slot rating)', bigSlotOk, bigSlotInfo);

  // Glass-top disabled top slots keep 0 CFM
  const glassCfg = sanitizeConfig({ ...defaultCfg, topGlass: true, fanModelId: 'arctic_p12_max' }, data);
  const tGlass = computeThermal({ ...resolveBuild(data, glassCfg), config: glassCfg, fanModel: p12max });
  check('glass-top disabled top slots stay at 0 CFM even with a fan model selected', tGlass.fans.filter((f) => f.slot.zone === 'top').every((f) => f.disabled && f.effective_cfm === 0));

  // Advisor keeps the fan model & predicts consistently
  const advMax = adviseFanConfigs({ ...resolveBuild(data, cfgMax), config: cfgMax, fanModel: p12max }, tMax);
  const advOk =
    advMax.length > 0 &&
    advMax.every((s) => {
      const pred = computeThermal({ ...resolveBuild(data, s.nextConfig), config: s.nextConfig, fanModel: p12max });
      return (
        s.nextConfig.fanModelId === 'arctic_p12_max' &&
        Math.abs(pred.cpu_temp_c - s.predicted.cpu_temp_c) < 1e-6 &&
        Math.abs(pred.gpu_temp_c - s.predicted.gpu_temp_c) < 1e-6 &&
        Math.abs(pred.dust_index - s.predicted.dust_index) < 1e-6
      );
    });
  check('fan advisor: suggestions keep the selected fan model and their predicted temperatures / dust match a fresh simulation with that fan', advOk, `${advMax.length} suggestions`);

  // ---- 29d. Share hash, sanitisation & selectors ----
  const fanHash = `#${encodeShareHash({ ...defaultCfg, fanModelId: 'arctic_p12_max' })}`;
  const round = decodeShareHash(fanHash, data);
  const ghost = decodeShareHash('#v=1&case=lian_li_o11_vision_compact&fan=ghost_fan', data);
  check(
    'share hash: fan=<id> is written only when a fan model is chosen, round-trips through decodeShareHash(), and unknown fan ids sanitise to null',
    fanHash.includes('fan=arctic_p12_max') &&
      round?.fanModelId === 'arctic_p12_max' &&
      round.caseId === defaultCfg.caseId &&
      round.cpuId === defaultCfg.cpuId &&
      ghost?.fanModelId === null &&
      sanitizeConfig({ ...defaultCfg, fanModelId: 'not_a_fan' }, data).fanModelId === null &&
      sanitizeConfig({ ...defaultCfg, fanModelId: 'noctua_nf_a12x25_pwm' }, data).fanModelId === 'noctua_nf_a12x25_pwm',
  );

  // ---- 29e. UI wiring: in-canvas dropdown buttons + hidden native selects ----
  const overlaySrc = readFileSync(resolve(process.cwd(), 'src/components/HardwareSelectorOverlay.tsx'), 'utf8');
  const canvasSrc = readFileSync(resolve(process.cwd(), 'src/components/CaseCanvas.tsx'), 'utf8');
  const panelSrc = readFileSync(resolve(process.cwd(), 'src/components/ConfigPanel.tsx'), 'utf8');
  const appSrc2 = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const thermalSrc = readFileSync(resolve(process.cwd(), 'src/engine/thermalCalc.ts'), 'utf8');
  const selectorOk =
    overlaySrc.includes('data-hw-overlay') &&
    overlaySrc.includes('data-hw-btn={key}') &&
    overlaySrc.includes('data-hw-menu={openKey}') &&
    overlaySrc.includes('data-hw-option={it.value}') &&
    overlaySrc.includes('role="listbox"') &&
    overlaySrc.includes('role="option"') &&
    overlaySrc.includes('aria-haspopup="listbox"') &&
    overlaySrc.includes('aria-expanded={open}') &&
    overlaySrc.includes("e.key === 'ArrowDown'") &&
    overlaySrc.includes("e.key === 'ArrowUp'") &&
    overlaySrc.includes("e.key === 'Home'") &&
    overlaySrc.includes("e.key === 'End'") &&
    overlaySrc.includes("e.key === 'Escape'") &&
    overlaySrc.includes("addEventListener('pointerdown'") &&
    overlaySrc.includes("const order: HwSelectorKey[] = ['case', 'cpu', 'cooler', 'gpu', 'fan', 'psu']") &&
    canvasSrc.includes("import HardwareSelectorOverlay from './HardwareSelectorOverlay'") &&
    canvasSrc.includes('<HardwareSelectorOverlay') &&
    canvasSrc.includes('data-case-canvas-wrap') &&
    !panelSrc.includes('<select') &&
    !panelSrc.includes('sel-case') &&
    !panelSrc.includes('onCaseChange') &&
    appSrc2.includes('data-legacy-hardware-selects') &&
    ['sel-case', 'sel-cpu', 'sel-cooler', 'sel-gpu', 'sel-fan'].every((id) => appSrc2.includes(`id="${id}"`)) &&
    appSrc2.includes('handleFanModelChange') &&
    appSrc2.includes('fanModel={fanModel}') &&
    appSrc2.includes('const input = { pcCase, cpu, gpu, cooler, config, fanModel, psu }') &&
    appSrc2.includes('computeThermal(input)') &&
    thermalSrc.includes('resolveFan(slot,fanModel)?.airflow_cfm??slot.max_cfm');
  check(
    'in-canvas hardware selector: 6 floating dropdown pills (case / CPU / cooler / GPU / fan / PSU) with listbox ARIA, keyboard navigation, Esc & outside-click close; visible sidebar selects removed from ConfigPanel; hidden #sel-* native selects kept in sync for automation',
    selectorOk,
  );
  const i18nKeys = ['field.fan', 'hw.change', 'hw.fanDefault', 'hw.fanDefaultNote', 'hw.fanHint', 'hw.fanSpec', 'hw.cat.case', 'hw.cat.cpu', 'hw.cat.cooler', 'hw.cat.gpu', 'hw.cat.fan', 'buy.cat.fan', 'explore.fans'];
  check(
    'fan & selector UI copy exists in all 4 dictionaries with identical {placeholder} sets (hw.fanSpec: size / cfm / pressure / rpm / db)',
    i18nKeys.every((k) => (['en', 'zh-HK', 'ja', 'ko'] as Locale[]).every((loc) => typeof translations[loc][k] === 'string' && translations[loc][k].trim().length > 0)) &&
      ['{size}', '{cfm}', '{pressure}', '{rpm}', '{db}'].every((ph) => (['en', 'zh-HK', 'ja', 'ko'] as Locale[]).every((loc) => translations[loc]['hw.fanSpec'].includes(ph))),
  );
}

section('30. Power supplies (20 models), PSU waste-heat model, selector pill & PSU pages');
{
  // ---- 30a. Data ----
  const psus = data.psus as Psu[];
  const psuIds = new Set(psus.map((p) => p.id));
  const psuSorted = psus.every((p, i) => i === 0 || psus[i - 1].name.localeCompare(p.name, 'en', { sensitivity: 'base' }) <= 0);
  const psuFieldOk = psus.every(
    (p) =>
      p.id &&
      p.name &&
      p.brand &&
      p.wattage_w >= 450 &&
      p.wattage_w <= 2000 &&
      /80 PLUS/.test(p.efficiency_rating) &&
      p.efficiency_pct >= 80 &&
      p.efficiency_pct <= 96 &&
      ['full', 'semi', 'non'].includes(p.modular) &&
      typeof p.atx3 === 'boolean' &&
      p.length_mm >= 100 &&
      p.length_mm <= 250 &&
      [120, 130, 135, 140].includes(p.fan_size_mm),
  );
  check(
    'PSU database: 20 ATX power supplies sorted A → Z with wattage, 80 PLUS rating, efficiency %, modular type, ATX 3 flag, length & fan size; validateHardwareData() accepts all six categories',
    psus.length === 20 &&
      psuIds.size === 20 &&
      psuSorted &&
      psuFieldOk &&
      dataIssues.length === 0 &&
      psus.some((p) => p.atx3) &&
      psus.some((p) => !p.atx3) &&
      new Set(psus.map((p) => p.efficiency_pct)).size >= 3 &&
      new Set(psus.map((p) => p.efficiency_rating)).size >= 3,
    `watt ${Math.min(...psus.map((p) => p.wattage_w))}–${Math.max(...psus.map((p) => p.wattage_w))} W · eff ${Math.min(...psus.map((p) => p.efficiency_pct))}–${Math.max(...psus.map((p) => p.efficiency_pct))}%`,
  );
  check(
    'PSU helpers: getPsu() resolves ids, default build uses Corsair RM850x (2024) at 90% efficiency and the share hash omits psu=',
    getPsu('corsair_rm850x')?.name === 'Corsair RM850x (2024)' &&
      getPsu('ghost') === undefined &&
      defaultCfg.psuId === 'corsair_rm850x' &&
      !encodeShareHash(defaultCfg).includes('psu='),
  );

  // ---- 30b. Total PSU heat is separate from heat entering the main chamber ----
  const rm850x = getPsu('corsair_rm850x')!;
  const tDef = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg, psu: rm850x });
  const noPsu = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg, psu: null });
  const frontConfig = changeCase(defaultCfg, data, 'lian_li_a3_matx');
  const frontBuild = resolveBuild(data, frontConfig);
  const frontThermal = computeThermal({ ...frontBuild, config: frontConfig, psu: rm850x });
  const frontNoPsu = computeThermal({ ...frontBuild, config: frontConfig, psu: null });
  const expDc = tDef.power_cpu_w + tDef.power_gpu_w + 40;
  const expInput = expDc / (rm850x.efficiency_pct / 100);
  const expHeat = expInput - expDc;
  check(
    'PSU heat formula at the default gaming build: DC load = CPU + GPU + 40 W (430 W), AC input = DC / 90% (477.8 W), waste heat = 47.8 W, load = 50.6% of the 850 W rating; all PSU result fields populated',
    Math.abs(tDef.psu_dc_load_w - expDc) < 1e-9 &&
      Math.abs(expDc - 430) < 1e-9 &&
      Math.abs(tDef.psu_input_w - expInput) < 1e-9 &&
      Math.abs(tDef.psu_heat_w - expHeat) < 1e-9 &&
      Math.abs(tDef.psu_heat_w - 47.7778) < 0.01 &&
      Math.abs(tDef.psu_load_pct - (expDc / rm850x.wattage_w) * 100) < 1e-9 &&
      tDef.psu_wattage_w === 850 &&
      typeof noPsu.psu_heat_w === 'number',
    `DC ${tDef.psu_dc_load_w} W · AC ${tDef.psu_input_w.toFixed(1)} W · heat ${tDef.psu_heat_w.toFixed(2)} W · ${tDef.psu_load_pct.toFixed(1)}%`,
  );
  check(
    'PSU waste heat: the O11 rear chamber vents outside; the front-mounted A3 PSU warms the top zone of the main chamber',
    tDef.psu_case_heat_w === 0 &&
      tDef.case_avg_temp_c === noPsu.case_avg_temp_c &&
      frontThermal.psu_case_heat_w === frontThermal.psu_heat_w &&
      frontThermal.zone_rises_c.top > frontNoPsu.zone_rises_c.top,
  );

  // ---- 30c. Efficiency & load response ----
  const titanium = getPsu('bequiet_dark_power_13_1000w')!;
  const cfgTi = sanitizeConfig({ ...defaultCfg, psuId: titanium.id }, data);
  const tTi = computeThermal({ ...resolveBuild(data, cfgTi), config: cfgTi, psu: titanium });
  check(
    'efficiency matters: the 94% Titanium Dark Power 13 (same 430 W DC) produces less waste heat than the 90% Gold RM850x even when both vent directly outside',
    titanium.efficiency_pct > rm850x.efficiency_pct &&
      Math.abs(tTi.psu_dc_load_w - expDc) < 1e-9 &&
      tTi.psu_heat_w < tDef.psu_heat_w - 15 &&
      Math.abs(tTi.psu_heat_w - expDc * (100 / titanium.efficiency_pct - 1)) < 1e-9 &&
      tTi.case_avg_temp_c === tDef.case_avg_temp_c,
    `Gold ${tDef.psu_heat_w.toFixed(1)} W → Titanium ${tTi.psu_heat_w.toFixed(1)} W`,
  );
  const tIdle = computeThermal({ ...resolveBuild(data, { ...defaultCfg, load: 'idle' }), config: { ...defaultCfg, load: 'idle' }, psu: rm850x });
  const tStress = computeThermal({ ...resolveBuild(data, { ...defaultCfg, load: 'stress' }), config: { ...defaultCfg, load: 'stress' }, psu: rm850x });
  check(
    'PSU heat scales with load: idle 80 W DC (≈8.9 W heat) < gaming 430 W (≈47.8 W) < stress 525 W (≈58.3 W); load % tracks DC / wattage',
    tIdle.psu_dc_load_w === 80 &&
      tStress.psu_dc_load_w === 525 &&
      tIdle.psu_heat_w < tDef.psu_heat_w &&
      tDef.psu_heat_w < tStress.psu_heat_w &&
      Math.abs(tIdle.psu_heat_w - 8.8889) < 0.01 &&
      Math.abs(tStress.psu_heat_w - 58.3333) < 0.01 &&
      Math.abs(tIdle.psu_load_pct - (80 / 850) * 100) < 1e-9 &&
      Math.abs(tStress.psu_load_pct - (525 / 850) * 100) < 1e-9,
    `idle ${tIdle.psu_heat_w.toFixed(1)} W · gaming ${tDef.psu_heat_w.toFixed(1)} W · stress ${tStress.psu_heat_w.toFixed(1)} W`,
  );

  const psuHeatVisualized = [defaultCfg, frontConfig].every((config) => {
    const build = resolveBuild(data, config);
    const thermal = computeThermal({ ...build, config });
    const noPsuHeat = { ...thermal, psu_heat_w: 0, psu_case_heat_w: 0 };
    const { pcCase, cooler, gpu } = build;
    const geo = buildGeometry(pcCase, cooler, gpu, config.aioZone, config.topGlass);
    const mask = buildCfdMask(geo, thermal, pcCase, cooler, gpu, config, { rows: 64 });
    const baseline = buildCfdMask(geo, noPsuHeat, pcCase, cooler, gpu, config, { rows: 64 });
    const region = geo.psu.heatRegion;
    const { xMin, xMax, yMin, yMax } = mask.bounds;
    let addedHeat = 0;
    for (let idx = 0; idx < mask.heat.length; idx++) {
      const delta = mask.heat[idx] - baseline.heat[idx];
      if (delta === 0) continue;
      const x = xMin + ((idx % mask.cols + 0.5) / mask.cols) * (xMax - xMin);
      const y = yMin + ((Math.floor(idx / mask.cols) + 0.5) / mask.rows) * (yMax - yMin);
      if(delta<0||mask.solid[idx])return false;
      if(region?(x<region.x||x>region.x+region.w||y<region.y||y>region.y+region.h):x>=0)return false;
      addedHeat += delta;
    }
    const heatPerWatt = CFD_HEAT_PER_WATT * (mask.rows / (yMax - yMin) / CFD_HEAT_REF_ROWS) ** 2;
    const field = buildFlowField({ geo, thermal, pcCase, cooler, gpu, config });
    const fallbackBaseline = buildFlowField({ geo, thermal: noPsuHeat, pcCase, cooler, gpu, config });
    if (!region) return Math.abs(addedHeat/heatPerWatt-thermal.psu_heat_w)<1e-3 && field.heat.every((heat, i) => heat === fallbackBaseline.heat[i]);
    const cx = region.x + region.w / 2;
    const cy = region.y + region.h / 2;
    return Math.abs(addedHeat / heatPerWatt - thermal.psu_case_heat_w) < 1e-3 &&
      sampleHeat(field, cx, cy) > sampleHeat(fallbackBaseline, cx, cy);
  });
  check('PSU heat enters its actual outlet region, rear jets stay outside', psuHeatVisualized);
  const psuLayouts = new Map(data.cases.map((pcCase) => [
    pcCase.id,
    buildGeometry(pcCase, frontBuild.cooler, frontBuild.gpu, null, false).psu,
  ]));
  const o11Psu = psuLayouts.get('lian_li_o11_vision_compact')!;
  const c5Psu = psuLayouts.get('antec_c5_argb')!;
  const northPsu = psuLayouts.get('fractal_design_north')!;
  const a3Psu = psuLayouts.get('lian_li_a3_matx')!;
  const ap201Psu = psuLayouts.get('asus_prime_ap201')!;
  check('PSU geometry follows rear chamber high/low, bottom shroud and front brackets, with distinct intake and outlet faces',
    o11Psu.projected && c5Psu.projected && c5Psu.rect.y < o11Psu.rect.y &&
    o11Psu.intakeFace === 'side' && northPsu.intakeFace === 'bottom' &&
    northPsu.exhaust.x === northPsu.rect.x && a3Psu.intakeFace === 'front' &&
    a3Psu.rect.x > o11Psu.rect.x && ap201Psu.rect.y > a3Psu.rect.y &&
    a3Psu.exhaust.y === a3Psu.rect.y && a3Psu.heatRegion !== null,
  );

  // ---- 30d. Overload diagnostic ----
  const lowPsu = getPsu('msi_mag_a750gl_pcie5')!;
  let cfgOver = changeCase(defaultCfg, data, 'lian_li_o11_vision_compact');
  cfgOver = sanitizeConfig({ ...cfgOver, cpuId: 'intel_i9_14900k', gpuId: 'rtx_5090', load: 'stress', psuId: lowPsu.id }, data);
  const tOver = computeThermal({ ...resolveBuild(data, cfgOver), config: cfgOver, psu: lowPsu });
  const overDiag = tOver.diagnostics.find((d) => d.code === 'diag.psu_overload');
  const cfgOk = sanitizeConfig({ ...cfgOver, psuId: 'corsair_hx1200i' }, data);
  const tOk = computeThermal({ ...resolveBuild(data, cfgOk), config: cfgOk, psu: getPsu('corsair_hx1200i')! });
  check(
    'overload diagnostic: Core i9-14900K + RTX 5090 stress load on the 750 W MSI MAG A750GL raises diag.psu_overload (danger) with load/watt params; the 1200 W HX1200i clears it',
    tOver.psu_dc_load_w > 750 &&
      overDiag?.severity === 'danger' &&
      overDiag.params?.watt === 750 &&
      overDiag.params?.load === Math.round(tOver.psu_dc_load_w) &&
      tOver.psu_load_pct > 100 &&
      tOk.psu_dc_load_w === tOver.psu_dc_load_w &&
      tOk.psu_load_pct < 100 &&
      !tOk.diagnostics.some((d) => d.code === 'diag.psu_overload'),
    `DC ${tOver.psu_dc_load_w} W → 750 W: ${tOver.psu_load_pct.toFixed(0)}% · 1200 W: ${tOk.psu_load_pct.toFixed(0)}%`,
  );

  // ---- 30e. Share hash & sanitisation ----
  const psuHash = `#${encodeShareHash({ ...defaultCfg, psuId: 'seasonic_prime_tx_1000' })}`;
  const psuRound = decodeShareHash(psuHash, data);
  const psuGhost = decodeShareHash('#v=1&case=lian_li_o11_vision_compact&psu=ghost_psu', data);
  const psuDefault = decodeShareHash(`#${encodeShareHash(defaultCfg)}`, data);
  check(
    'share hash: psu=<id> is written only for a non-default PSU, round-trips through decodeShareHash(), and unknown PSU ids sanitise back to corsair_rm850x',
    psuHash.includes('psu=seasonic_prime_tx_1000') &&
      psuRound?.psuId === 'seasonic_prime_tx_1000' &&
      psuRound.caseId === defaultCfg.caseId &&
      psuGhost?.psuId === 'corsair_rm850x' &&
      psuDefault?.psuId === 'corsair_rm850x' &&
      sanitizeConfig({ ...defaultCfg, psuId: 'not_a_psu' }, data).psuId === 'corsair_rm850x' &&
      sanitizeConfig({ ...defaultCfg, psuId: 'corsair_hx1200i' }, data).psuId === 'corsair_hx1200i',
  );

  // ---- 30f. UI wiring & copy ----
  const appSrc3 = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const overlaySrc3 = readFileSync(resolve(process.cwd(), 'src/components/HardwareSelectorOverlay.tsx'), 'utf8');
  const resultSrc3 = readFileSync(resolve(process.cwd(), 'src/components/ResultPanel.tsx'), 'utf8');
  const partsSrc3 = readFileSync(resolve(process.cwd(), 'src/components/SelectedPartsCard.tsx'), 'utf8');
  const shareSrc3 = readFileSync(resolve(process.cwd(), 'src/utils/shareState.ts'), 'utf8');
  const psuUiOk =
    appSrc3.includes('const { pcCase, cpu, gpu, cooler, psu } = useMemo(() => resolveBuild(hardwareData, config)') &&
    appSrc3.includes('const input = { pcCase, cpu, gpu, cooler, config, fanModel, psu }') &&
    appSrc3.includes('computeThermal(input)') &&
    appSrc3.includes('onPsuChange={handlePsuChange}') &&
    appSrc3.includes('psu={psu}') &&
    appSrc3.includes('id="sel-psu"') &&
    appSrc3.includes('hardwareData.psus.map') &&
    overlaySrc3.includes("'psu'") &&
    overlaySrc3.includes("psu: t('hw.cat.psu')") &&
    overlaySrc3.includes('data.psus.map') &&
    overlaySrc3.includes('const order: HwSelectorKey[] = [\'case\', \'cpu\', \'cooler\', \'gpu\', \'fan\', \'psu\']') &&
    overlaySrc3.includes('!narrow') &&
    resultSrc3.includes('data-psu-heat') &&
    resultSrc3.includes('data-psu-id') &&
    resultSrc3.includes('data-psu-load-w') &&
    resultSrc3.includes('psu_heat_w') &&
    resultSrc3.includes('psu_input_w') &&
    resultSrc3.includes('psu_dc_load_w') &&
    resultSrc3.includes("t('psu.title')") &&
    partsSrc3.includes("'psu'") &&
    partsSrc3.includes('xl:grid-cols-6') &&
    shareSrc3.includes("params.get('psu')") &&
    (shareSrc3.includes("'psu'") || shareSrc3.includes('psu='));
  check(
    'PSU UI wiring: resolved PSU passed to computeThermal / advisor / ResultPanel / SelectedPartsCard, in-canvas PSU pill (6th data-hw-btn pill, hidden on narrow cat chip), hidden #sel-psu select, ResultPanel waste-heat card (data-psu-heat / -id / -load-w), share hash psu param',
    psuUiOk,
  );
  const sidebarSrc = readFileSync(resolve(process.cwd(), 'src/components/SidebarSection.tsx'), 'utf8');
  check(
    'balanced sidebars & collapsible classification sections: equal var(--sidebar-width) desktop columns; cooling/airflow/power/diagnostics/advice start collapsed while environment/temperatures start open; section buttons expose aria-expanded + alert state',
    appSrc3.includes('grid-cols-[var(--sidebar-width)_minmax(0,1fr)_var(--sidebar-width)]') &&
      appSrc3.includes('[--sidebar-width:clamp(270px,23vw,380px)]') &&
      sidebarSrc.includes("cooling: false") &&
      sidebarSrc.includes("environment: true") &&
      sidebarSrc.includes("temperatures: true") &&
      sidebarSrc.includes("airflow: false") &&
      sidebarSrc.includes("power: false") &&
      sidebarSrc.includes("diagnostics: false") &&
      sidebarSrc.includes("advice: false") &&
      sidebarSrc.includes('aria-expanded={expanded}') &&
      sidebarSrc.includes("data-sidebar-alert={alert ?? 'none'}") &&
      resultSrc3.includes("section=\"power\"") &&
      resultSrc3.includes("section=\"diagnostics\""),
  );
  const i18nKeys2 = ['field.psu', 'psu.title', 'psu.desc', 'hw.psuHint', 'hw.cat.psu', 'buy.cat.psu', 'explore.psus', 'diag.psu_overload'];
  const phOf = (s: string) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join(',');
  const locales4: Locale[] = ['en', 'zh-HK', 'ja', 'ko'];
  const phOk = (k: string) => {
    const p = locales4.map((loc) => phOf(translations[loc][k]));
    return p.every((x) => x === p[0]);
  };
  check(
    'PSU UI copy exists in all 4 dictionaries with identical {placeholder} sets (psu.desc: {load} {eff} {input} {heat} {watt} {pct}; diag.psu_overload: {load} {watt})',
    i18nKeys2.every((k) => locales4.every((loc) => typeof translations[loc][k] === 'string' && translations[loc][k].trim().length > 0)) &&
      phOk('psu.desc') &&
      translations.en['psu.desc'].includes('{inside}') &&
      phOk('diag.psu_overload') &&
      ['{load}', '{eff}', '{input}', '{heat}', '{watt}', '{pct}'].every((ph) => translations.en['psu.desc'].includes(ph)) &&
      ['{load}', '{watt}'].every((ph) => translations.en['diag.psu_overload'].includes(ph)),
  );

  // ---- 30g. Static PSU pages ----
  const site30 = generateSite({ siteUrl: SITE_URL, builtAt: '2026-12-25' });
  const pages = new Map(site30.pages.map((p) => [p.path, p]));
  const lp = (enPath: string, locale: Locale): string => `${locale === 'en' ? '' : LOCALE_PREFIX[locale]}${enPath}`;
  const psuHubOk = locales4.every((loc) => {
    const hub = pages.get(lp('/psus/', loc))?.html ?? '';
    return (
      psus.every((p) => hub.includes(`href="${lp(`/psus/${p.id}/`, loc)}"`)) &&
      (hub.includes('waste heat') || hub.includes('廢熱') || hub.includes('廃熱') || hub.includes('폐열'))
    );
  });
  const psuPagesList = [...pages.values()].filter((p) => /^\/(?:(?:zh-HK|ja|ko)\/)?psus\/[^/]+\/$/.test(p.path));
  const psuPageIssues: string[] = [];
  for (const p of psus) {
    for (const loc of locales4) {
      const html = pages.get(lp(`/psus/${p.id}/`, loc))?.html ?? '';
      if (!html) psuPageIssues.push(`missing:${loc}:${p.id}`);
      else {
        if (!html.includes('data-buy-box')) psuPageIssues.push(`buy:${loc}:${p.id}`);
        // the default PSU (RM850x) is implicit in the share hash, every other PSU is written as psu=<id>
        if (p.id === defaultCfg.psuId ? html.includes('psu=') : !html.includes(`psu=${p.id}`)) psuPageIssues.push(`cta:${loc}:${p.id}`);
        if (!html.includes('PSU load &amp; waste heat') && !/電源負載與廢熱|電源負荷と廃熱|파워 부하 및 폐열/.test(html)) psuPageIssues.push(`heat:${loc}:${p.id}`);
        if (!html.includes('"@type":"FAQPage"')) psuPageIssues.push(`faq:${loc}:${p.id}`);
      }
    }
  }
  check(
    'static PSU pages: /psus/ hub in 4 languages lists all 20 PSUs; 80 PSU item pages (20 × 4) carry the waste-heat table, 3-question FAQ schema, Where-to-buy box and a simulator deep link (psu=<id> for every non-default PSU; the default RM850x is implicit)',
    psuHubOk && psuPagesList.length === 80 && psuPageIssues.length === 0,
    `${psuPagesList.length} PSU pages${psuPageIssues.length ? ' · ' + psuPageIssues.slice(0, 4).join(', ') : ''}`,
  );
  const navOk = locales4.every((loc) => {
    const html = pages.get(lp('/guides/', loc))?.html ?? '';
    return html.includes(`href="${lp('/psus/', loc)}"`);
  });
  check('static pages link to the PSU hub (localized /psus/ path) from the header/footer navigation', navOk);
}

// ===========================================================================
section('31. Calibration benchmarks vs published references (delta-over-ambient)');
{
  // Hardware & Co (LF3 360, Intel 253 W): 50% PWM delta 56.7 vs 100% PWM delta 50.1 → −6.6°C.
  const lf3Base = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', cpuId: 'intel_i9_14900k', gpuId: 'rx_7600', load: 'stress', aioZone: 'top', aioFanMode: 'exhaust' });
  const rpm50 = computeThermal({ ...resolveBuild(data, sanitizeConfig({ ...lf3Base.cfg, aioRpmPct: 50 }, data)), config: sanitizeConfig({ ...lf3Base.cfg, aioRpmPct: 50 }, data) });
  const rpm100 = computeThermal({ ...resolveBuild(data, sanitizeConfig({ ...lf3Base.cfg, aioRpmPct: 100 }, data)), config: sanitizeConfig({ ...lf3Base.cfg, aioRpmPct: 100 }, data) });
  const rpmDrop = rpm50.cpu_temp_c - rpm100.cpu_temp_c;
  check('LF3 360 @253W: model RPM 50%→100% drop in published band (measured −6.6°C)', rpmDrop > 3 && rpmDrop < 10, `model −${rpmDrop.toFixed(1)}°C (50%=${rpm50.cpu_temp_c.toFixed(1)} · 100%=${rpm100.cpu_temp_c.toFixed(1)})`);

  // Club386 (NH-D15 G2, Intel 253W, max fan): CPU 87.0°C absolute ≈65°C over ~22°C ambient, open bench.
  // Simulator runs in-case at 24°C ambient, so allow +9°C of headroom.
  const nhd = make({ caseId: 'corsair_4000d_airflow', coolerId: 'noctua_nh_d15_g2', cpuId: 'intel_i9_14900k', gpuId: 'rx_7600', load: 'stress' });
  const nhdDelta = nhd.thermal.cpu_temp_c - nhd.thermal.ambient_c;
  check('NH-D15 G2 @253W Intel: model delta-over-ambient within published band (~65°C open bench)', nhdDelta > 56 && nhdDelta < 74, `model Δ=${nhdDelta.toFixed(1)}°C (CPU ${nhd.thermal.cpu_temp_c.toFixed(1)}°C)`);
  tempFormulaCheck('nhd15 intel', nhd.cfg, nhd.thermal);

  // Igor's Lab (PS120 SE, 7900X, 200W, 40 dB(A), open bench): Die-average delta 69.3°C.
  // Simulator reports a hotspot-style reading in-case, so allow a −7/+9°C band.
  const ps = make({ caseId: 'corsair_4000d_airflow', coolerId: 'thermalright_ps120_se', cpuId: 'amd_7900x', gpuId: 'rx_7600', load: 'stress' });
  const psDelta = ps.thermal.cpu_temp_c - ps.thermal.ambient_c;
  check('PS120 SE @200W AMD: model delta-over-ambient within published band (~69°C open bench)', psDelta > 62 && psDelta < 78, `model Δ=${psDelta.toFixed(1)}°C (CPU ${ps.thermal.cpu_temp_c.toFixed(1)}°C)`);
  tempFormulaCheck('ps120 amd', ps.cfg, ps.thermal);

  // Bottom-mount intake radiator must also dump CPU heat towards the GPU zone.
  const botIn = make({ caseId: 'lian_li_o11_vision_compact', coolerId: 'arctic_lf3_360', gpuId: 'rtx_5090', cpuId: 'amd_9800x3d', load: 'stress', aioZone: 'bottom', aioFanMode: 'intake', aioRpmPct: 70 });
  check('bottom intake radiator dumps CPU heat (cpu_dump_to_gpu > 0.3°C)', botIn.thermal.aio_bound && botIn.thermal.cpu_dump_to_gpu_c > 0.3, `cpu_dump=${botIn.thermal.cpu_dump_to_gpu_c.toFixed(2)}°C`);

  // Static-pressure retention: at the same marked RPM, a high-SP fan keeps more of its
  // rated flow through the same panel impedance than a low-SP fan.
  const retentionOf = (fanId: string): number => {
    const fm = getFan(fanId)!;
    const t = computeThermal({ ...resolveBuild(data, defaultCfg), config: defaultCfg, fanModel: fm });
    const f = t.fans.find((x) => x.slot.id === 'side_1')!;
    return f.effective_cfm / (fm.airflow_cfm * (f.rpm_pct / 100));
  };
  check('high-static-pressure fan retains more flow through panel impedance than a low-SP fan', retentionOf('arctic_p12_max') > retentionOf('corsair_af120_elite'), `P12 Max=${retentionOf('arctic_p12_max').toFixed(3)} vs AF120 Elite=${retentionOf('corsair_af120_elite').toFixed(3)}`);
}

{
  const {AutoDensity,FrameClock}=await import('../src/engine/animation');
  const auto=new AutoDensity();
  let count=360;
  for(let i=0;i<10;i++)count=auto.update(count,38,16);
  check('Density floor under load',count===180);
  for(let i=0;i<60;i++)count=auto.update(count,60,4);
  check('Density ceiling with spare time',count===500);
  for(const hz of [30,60,90,120,144,360]){
    for(const cap of [30,60,120]){
      const clock=new FrameClock(cap);
      let frames=0;
      for(let i=0;i<hz*5;i++)if(clock.due(i*1000/hz))frames++;
      check('Frame pacing '+hz+' Hz / '+cap,frames===5*Math.min(hz,cap));
    }
  }
}

section('32. Local CFD coupling and paired temperature references');
await import('./localHeat');

console.log(`\nALL CHECKS PASSED: ${passed} assertions ✓`);
