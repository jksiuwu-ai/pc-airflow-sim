import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fanLabel } from '../../src/i18n/translations.ts';
import { hardwareData, type HardwareData } from '../../src/data/index.ts';
import type {
  AioCooler,
  AirCooler,
  Cooler,
  Cpu,
  FanSlot,
  Gpu,
  LoadMode,
  Locale,
  PcCase,
  SimConfig,
  ThermalResult,
} from '../../src/types/hardware.ts';
import { changeCase, changeCooler, createDefaultConfig, resolveBuild, sanitizeConfig } from '../../src/engine/build.ts';
import { computeThermal } from '../../src/engine/thermalCalc.ts';
import { evaluateRadiatorMounts } from '../../src/engine/compatibility.ts';
import { encodeShareHash } from '../../src/utils/shareState.ts';
import { GUIDES, GUIDE_CATEGORY_LABEL, getGuide, type Guide } from './guides.ts';
import {
  KIND_KICKER,
  KIND_LABEL,
  KIND_LABEL_SHORT,
  alternatePath,
  brandName,
  breadcrumbJsonLd,
  crumbsHtml,
  ctaBandHtml,
  esc,
  faqHtml,
  faqJsonLd,
  guidePath,
  guidesHubPath,
  homePath,
  hubPath,
  infoPath,
  itemPath,
  renderPage,
  simLink,
  simPath,
  tableHtml,
  tr,
  type HubKind,
} from './html.ts';

/**
 * Static SEO content generator: 80 hardware profile pages + editorial guides + hub pages, each in
 * zh-HK (default paths) and English (/en/...), wired together with internal links, hreflang
 * alternates, JSON-LD, sitemap entries and simulator deep links preloaded with share hashes.
 *
 * Run via `npm run build` (after `vite build`) or `npm run content`.
 */

export interface GenerateOptions {
  siteUrl: string;
  /** ISO date (YYYY-MM-DD) used for sitemap lastmod. Defaults to today (UTC). */
  builtAt?: string;
  data?: HardwareData;
}

export interface GeneratedPage {
  /** URL path, always with leading + trailing slash. */
  path: string;
  locale: Locale;
  html: string;
}

export interface GeneratedSite {
  pages: GeneratedPage[];
  files: Map<string, string>;
  sitemap: string;
  robots: string;
  stats: { pages: number; items: number; guides: number; hubs: number };
}

const LOCALES: Locale[] = ['zh-HK', 'en'];
const HUB_KINDS: HubKind[] = ['cases', 'coolers', 'cpus', 'gpus'];

const fmt = (n: number, digits = 0): string => n.toFixed(digits);
const fmt1 = (n: number): string => n.toFixed(1);
const fmtRes = (n: number): string => n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
const round = (n: number): number => Math.round(n);

// ---------------------------------------------------------------------------
// Translation helpers
// ---------------------------------------------------------------------------

function zoneName(locale: Locale, zone: string): string {
  const map: Record<string, [string, string]> = {
    top: ['Top', '頂部'],
    side: ['Side', '側面'],
    bottom: ['Bottom', '底部'],
    front: ['Front', '前面'],
    rear: ['Rear', '機尾'],
  };
  const pair = map[zone] ?? [zone, zone];
  return tr(locale, pair[0], pair[1]);
}

function slotLabel(locale: Locale, slot: FanSlot): string {
  return fanLabel(locale, slot);
}

const CASE_CATEGORY: Record<string, [string, string]> = {
  dual_chamber: ['Dual-chamber', '雙艙式'],
  airflow_mid_tower: ['Airflow mid-tower', '風道中塔'],
  compact_matx: ['Compact mATX', '緊湊 mATX'],
  panoramic_mid_tower: ['Panoramic mid-tower', '全景中塔'],
  showcase_full_tower: ['Showcase full-tower', '展示型全塔'],
};

function caseCategory(locale: Locale, category: string): string {
  const pair = CASE_CATEGORY[category] ?? [category.replace(/_/g, ' '), category.replace(/_/g, ' ')];
  return tr(locale, pair[0], pair[1]);
}

const COOLER_STYLE: Record<string, [string, string]> = {
  dual_tower: ['Dual-tower air', '雙塔風冷'],
  single_tower: ['Single-tower air', '單塔風冷'],
  aio_240: ['240 mm AIO', '240 mm 一體式水冷'],
  aio_280: ['280 mm AIO', '280 mm 一體式水冷'],
  aio_360: ['360 mm AIO', '360 mm 一體式水冷'],
  aio_420: ['420 mm AIO', '420 mm 一體式水冷'],
};

function coolerStyle(locale: Locale, style: string): string {
  const pair = COOLER_STYLE[style] ?? [style.replace(/_/g, ' '), style.replace(/_/g, ' ')];
  return tr(locale, pair[0], pair[1]);
}

const LOAD_EN: Record<LoadMode, string> = { idle: 'Idle', gaming: 'Gaming', stress: 'Stress' };
const LOAD_ZH: Record<LoadMode, string> = { idle: '待機', gaming: '打機', stress: '滿載' };
const loadName = (locale: Locale, load: LoadMode): string => tr(locale, LOAD_EN[load], LOAD_ZH[load]);

function tempBadge(locale: Locale, tempC: number, tjMax: number, throttled: boolean): string {
  if (throttled) return `<span class="t-no">${esc(tr(locale, `Tj max ${tjMax}°C — throttling`, `觸及 ${tjMax}°C 上限，會降頻`))}</span>`;
  const headroom = Math.max(0, tjMax - tempC);
  return `<span class="t-fit">${esc(tr(locale, `${fmt(headroom)}°C below Tj max`, `距上限 ${fmt(headroom)}°C`))}</span>`;
}

// ---------------------------------------------------------------------------
// Presets & reference simulations
// ---------------------------------------------------------------------------

type PresetSnapshot = {
  cfg: SimConfig;
  hash: string;
  pcCase: PcCase;
  cooler: Cooler;
  gpu: Gpu;
  cpu: Cpu;
  thermal: ThermalResult;
};

function thermalMemo(): (data: HardwareData, cfg: SimConfig) => ThermalResult {
  const cache = new Map<string, ThermalResult>();
  return (data, cfg) => {
    const key = encodeShareHash(cfg);
    let value = cache.get(key);
    if (!value) {
      value = computeThermal({ ...resolveBuild(data, cfg), config: cfg });
      cache.set(key, value);
    }
    return value;
  };
}

function cleanMountFor(data: HardwareData, pcCase: PcCase, cooler: Cooler, topGlass = false): boolean {
  if (cooler.type === 'air') return cooler.dimensions_mm.height_z <= pcCase.clearances_mm.max_cooler_height;
  return evaluateRadiatorMounts(pcCase, cooler, topGlass).some((o) => o.available && o.over_mm <= 0);
}

function bestCoolerForCase(data: HardwareData, pcCase: PcCase): Cooler {
  const preferred = data.coolers.find((c) => c.id === 'arctic_lf3_360');
  if (preferred && cleanMountFor(data, pcCase, preferred)) return preferred;
  const aios = data.coolers
    .filter((c): c is AioCooler => c.type === 'aio' && cleanMountFor(data, pcCase, c))
    .sort((a, b) => a.cooling_spec.thermal_resistance_c_per_w - b.cooling_spec.thermal_resistance_c_per_w);
  if (aios.length > 0) return aios[0];
  const airs = data.coolers
    .filter((c): c is AirCooler => c.type === 'air' && cleanMountFor(data, pcCase, c))
    .sort((a, b) => a.cooling_spec.thermal_resistance_c_per_w - b.cooling_spec.thermal_resistance_c_per_w);
  if (airs.length > 0) return airs[0];
  // Every case fits at least the tiny stock-class air coolers; fall back to the shortest air cooler.
  return [...data.coolers].sort((a, b) => {
    const ha = a.type === 'air' ? a.dimensions_mm.height_z : 999;
    const hb = b.type === 'air' ? b.dimensions_mm.height_z : 999;
    return ha - hb;
  })[0];
}

function bestGpuForCase(data: HardwareData, pcCase: PcCase): Gpu {
  const sorted = [...data.gpus].sort((a, b) => b.power_w.gaming - a.power_w.gaming);
  return sorted.find((g) => g.dimensions_mm.length <= pcCase.clearances_mm.max_gpu_length) ?? sorted[sorted.length - 1];
}

function referenceCaseForCooler(data: HardwareData, cooler: Cooler): PcCase {
  const preferred = data.cases.find((c) => c.id === 'lian_li_o11_vision_compact');
  if (preferred && cleanMountFor(data, preferred, cooler) && bestGpuForCase(data, preferred).dimensions_mm.length <= preferred.clearances_mm.max_gpu_length) {
    return preferred;
  }
  const fit = data.cases.find((c) => cleanMountFor(data, c, cooler));
  return fit ?? data.cases[0];
}

const REFERENCE_CASE_ID = 'corsair_3500x';

function buildPreset(
  data: HardwareData,
  thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult,
  pcCase: PcCase,
  coolerId: string,
  overrides: Partial<SimConfig> = {},
): PresetSnapshot {
  let cfg = createDefaultConfig(data);
  cfg = changeCase(cfg, data, pcCase.id);
  cfg = changeCooler(cfg, data, coolerId);
  const gpu = bestGpuForCase(data, pcCase);
  cfg = sanitizeConfig({ ...cfg, gpuId: gpu.id, ambientC: 24, load: 'gaming', ...overrides }, data);
  const resolved = resolveBuild(data, cfg);
  return {
    cfg,
    hash: encodeShareHash(cfg),
    pcCase: resolved.pcCase,
    cooler: resolved.cooler,
    gpu: resolved.gpu,
    cpu: resolved.cpu,
    thermal: thermalOf(data, cfg),
  };
}

// ---------------------------------------------------------------------------
// Shared HTML fragments
// ---------------------------------------------------------------------------

function statsHtml(items: Array<{ label: string; value: string; note?: string }>): string {
  return `<div class="stats">${items
    .map(
      (it) =>
        `<div class="stat"><span>${esc(it.label)}</span><b>${esc(it.value)}</b>${it.note ? `<small>${esc(it.note)}</small>` : ''}</div>`,
    )
    .join('')}</div>`;
}

function kvTable(locale: Locale, rows: Array<[string, string]>): string {
  return tableHtml([tr(locale, 'Specification', '項目'), tr(locale, 'Value', '數值')], rows.map(([k, v]) => ({ cells: [`<span class="t-muted">${esc(k)}</span>`, `<strong>${v}</strong>`] })));
}

function relatedGuidesHtml(locale: Locale, slugs: string[]): string {
  const guides = slugs.map((s) => getGuide(s)).filter((g): g is Guide => !!g);
  if (guides.length === 0) return '';
  return `<section class="section">
  <h2 class="sec">${esc(tr(locale, 'Recommended guides', '推薦指南'))}</h2>
  <div class="cards">${guides
    .map(
      (g) => `<a class="card" href="${guidePath(locale, g.slug)}">
      <div class="card-top"><span class="pill pill-cyan">${esc(GUIDE_CATEGORY_LABEL[g.category][locale])}</span></div>
      <h3>${esc(g[locale].title)}</h3>
      <p>${esc(g[locale].description)}</p>
      <span class="card-meta">${esc(tr(locale, `${g.readMinutes} min read →`, `閱讀約 ${g.readMinutes} 分鐘 →`))}</span>
    </a>`,
    )
    .join('')}</div>
</section>`;
}

function chipsHtml(items: Array<{ href: string; label: string }>): string {
  return `<div class="chip-row">${items.map((it) => `<a class="chip" href="${it.href}">${esc(it.label)}</a>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Case pages
// ---------------------------------------------------------------------------

function gpuFitCell(locale: Locale, pcCase: PcCase, gpu: Gpu): string {
  const remaining = pcCase.clearances_mm.max_gpu_length - gpu.dimensions_mm.length;
  if (remaining < 0) return `<span class="t-no">${esc(tr(locale, `✗ exceeds by ${-remaining} mm`, `✗ 超出 ${-remaining} mm`))}</span>`;
  if (remaining < 10) return `<span class="t-tight">${esc(tr(locale, `△ ${remaining} mm left (tight)`, `△ 剩 ${remaining} mm（緊湊）`))}</span>`;
  return `<span class="t-fit">${esc(tr(locale, `✓ fits — ${remaining} mm left`, `✓ 裝得落，剩 ${remaining} mm`))}</span>`;
}

function coolerFitCell(locale: Locale, pcCase: PcCase, cooler: Cooler): string {
  if (cooler.type === 'air') {
    const remaining = pcCase.clearances_mm.max_cooler_height - cooler.dimensions_mm.height_z;
    if (remaining >= 0) return `<span class="t-fit">${esc(tr(locale, `✓ fits — ${remaining} mm left`, `✓ 裝得落，剩 ${remaining} mm`))}</span>`;
    return `<span class="t-no">${esc(tr(locale, `✗ exceeds by ${-remaining} mm`, `✗ 超出 ${-remaining} mm`))}</span>`;
  }
  const options = evaluateRadiatorMounts(pcCase, cooler, false);
  const clean = options.filter((o) => o.available && o.over_mm <= 0);
  const over = options.filter((o) => o.available && o.over_mm > 0);
  if (clean.length > 0) {
    const zones = clean.map((o) => zoneName(locale, o.zone)).join(tr(locale, ', ', '、'));
    return `<span class="t-fit">${esc(tr(locale, `✓ ${zones}`, `✓ ${zones}`))}</span>`;
  }
  if (over.length > 0) {
    const zones = over.map((o) => `${zoneName(locale, o.zone)} (+${o.over_mm} mm)`).join(tr(locale, ', ', '、'));
    return `<span class="t-tight">${esc(tr(locale, `△ ${zones}`, `△ ${zones}`))}</span>`;
  }
  return `<span class="t-no">${esc(tr(locale, '✗ no compatible mount', '✗ 冇相容安裝位'))}</span>`;
}

function caseTitle(locale: Locale, pcCase: PcCase): string {
  return tr(
    locale,
    `${pcCase.name}: Airflow, Clearances & Fan Slots`,
    `${pcCase.name}：風道、限高、風扇槽位與相容性`,
  );
}

function caseDescription(locale: Locale, pcCase: PcCase): string {
  const d = pcCase.dimensions_mm;
  const slots = pcCase.fan_slots.length;
  return tr(
    locale,
    `${pcCase.name} (${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm, ${fmt1(pcCase.volume_liters)} L): up to ${pcCase.clearances_mm.max_gpu_length} mm GPU, ${pcCase.clearances_mm.max_cooler_height} mm CPU cooler, ${slots} fan slots. Radiator mounts, GPU/cooler fit tables and estimated temperatures.`,
    `${pcCase.name}（${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm，${fmt1(pcCase.volume_liters)} L）：顯示卡限長 ${pcCase.clearances_mm.max_gpu_length} mm、CPU 散熱器限高 ${pcCase.clearances_mm.max_cooler_height} mm、${slots} 個風扇槽位。睇齊冷排安裝位、GPU／散熱器相容表同溫度估算。`,
  );
}

function caseFaqs(locale: Locale, data: HardwareData, pcCase: PcCase): Array<{ q: string; a: string }> {
  const maxGpu = pcCase.clearances_mm.max_gpu_length;
  const gpu5090 = data.gpus.find((g) => g.id === 'rtx_5090')!;
  const gpuFit = maxGpu - gpu5090.dimensions_mm.length;
  const maxCool = pcCase.clearances_mm.max_cooler_height;
  const nh = data.coolers.find((c) => c.id === 'noctua_nh_d15_g2') as AirCooler;
  const nhFit = maxCool - nh.dimensions_mm.height_z;

  const mounts360 = pcCase.radiator_mounts.filter((m) => m.sizes_mm.includes(360));
  let aio360: string;
  if (mounts360.length === 0) {
    const maxSize = Math.max(0, ...pcCase.radiator_mounts.flatMap((m) => m.sizes_mm));
    aio360 = tr(
      locale,
      `No. Its mounts top out at ${maxSize} mm radiators, so a 360 mm AIO does not fit.`,
      `唔支援。呢款機箱最大支援 ${maxSize} mm 冷排，裝唔落 360 mm 一體式水冷。`,
    );
  } else {
    const parts = mounts360.map((m) => `${zoneName(locale, m.zone)} (≤ ${m.max_thickness_mm} mm)`);
    const lf3 = data.coolers.find((c) => c.id === 'arctic_lf3_360') as AioCooler;
    const clean = evaluateRadiatorMounts(pcCase, lf3, false).filter((o) => o.available && o.over_mm <= 0).map((o) => zoneName(locale, o.zone));
    aio360 = tr(
      locale,
      `Yes — 360 mm mounts: ${parts.join(', ')}. A 63 mm-thick Arctic Liquid Freezer III 360 fits cleanly at: ${clean.length > 0 ? clean.join(', ') : 'no mount without a thickness warning'}.`,
      `支援 360 mm 冷排安裝位：${parts.join('、')}。以 63 mm 總厚度嘅 Arctic Liquid Freezer III 360 為例，完全符合厚度限制嘅位置：${clean.length > 0 ? clean.join('、') : '冇（會有厚度警告）'}。`,
    );
  }

  const faqs = [
    {
      q: tr(locale, `Does the RTX 5090 fit in the ${pcCase.name}?`, `${pcCase.name} 裝得落 RTX 5090 嗎？`),
      a:
        gpuFit >= 0
          ? tr(
              locale,
              `Yes. The ${pcCase.name} allows graphics cards up to ${maxGpu} mm long; the RTX 5090 is ${gpu5090.dimensions_mm.length} mm, leaving ${gpuFit} mm to spare.`,
              `裝得落。${pcCase.name} 顯示卡限長 ${maxGpu} mm，RTX 5090 長 ${gpu5090.dimensions_mm.length} mm，仲剩 ${gpuFit} mm。`,
            )
          : tr(
              locale,
              `No. The ${pcCase.name} allows up to ${maxGpu} mm, while the RTX 5090 is ${gpu5090.dimensions_mm.length} mm — ${-gpuFit} mm too long.`,
              `裝唔落。${pcCase.name} 限長 ${maxGpu} mm，RTX 5090 長 ${gpu5090.dimensions_mm.length} mm，超出 ${-gpuFit} mm。`,
            ),
    },
    {
      q: tr(locale, `What is the maximum CPU cooler height in the ${pcCase.name}?`, `${pcCase.name} 的 CPU 散熱器限高是多少？`),
      a: tr(
        locale,
        `${maxCool} mm. For reference, the Noctua NH-D15 G2 is ${nh.dimensions_mm.height_z} mm tall, so it ${nhFit >= 0 ? `fits with ${nhFit} mm to spare` : `is ${-nhFit} mm too tall`}.`,
        `${maxCool} mm。以 Noctua NH-D15 G2（高 ${nh.dimensions_mm.height_z} mm）為例，${nhFit >= 0 ? `裝得落，仲剩 ${nhFit} mm` : `超出 ${-nhFit} mm`}。`,
      ),
    },
    {
      q: tr(locale, `Does the ${pcCase.name} support a 360 mm liquid cooler?`, `${pcCase.name} 支援 360 mm 一體式水冷嗎？`),
      a: aio360,
    },
  ];
  if (pcCase.layout.supports_top_glass_mode) {
    faqs.push({
      q: tr(locale, `Can I use a glass top panel on the ${pcCase.name}?`, `${pcCase.name} 可以用玻璃頂面板嗎？`),
      a: tr(
        locale,
        'Yes. Glass-top mode disables every top fan slot and top radiator mount; the simulator automatically remounts an AIO to the best remaining position and shows the temperature impact.',
        '可以。玻璃頂模式會停用所有頂部風扇槽位同頂部冷排安裝位；模擬器會自動將水冷排改掛去最佳剩餘位置，並顯示對溫度嘅影響。',
      ),
    });
  }
  if (pcCase.layout.vertical_gpu_only) {
    faqs.push({
      q: tr(locale, `Does the ${pcCase.name} support vertical graphics card mounting?`, `${pcCase.name} 支援豎裝顯示卡嗎？`),
      a: tr(
        locale,
        'Yes, this case is modelled with a vertical GPU layout. The 2D CFD slice and clearance checks account for the vertical card position.',
        '支援，呢款機箱以豎裝顯示卡佈局建模；2D CFD 切片同空間檢查都會按豎裝位置計算。',
      ),
    });
  }
  return faqs;
}

function caseBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, pcCase: PcCase): string {
  const preset = buildPreset(data, thermalOf, pcCase, bestCoolerForCase(data, pcCase).id);
  const d = pcCase.dimensions_mm;
  const cta = simLink(locale, preset.hash);
  const faqs = caseFaqs(locale, data, pcCase);
  const path = itemPath(locale, 'cases', pcCase.id);
  const alt = alternatePath(locale, path);

  const stats = statsHtml([
    { label: tr(locale, 'Dimensions (D×W×H)', '尺寸（深×闊×高）'), value: `${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm`, note: `${fmt1(pcCase.volume_liters)} L · ${caseCategory(locale, pcCase.category)}` },
    { label: tr(locale, 'Max GPU length', '顯示卡限長'), value: `${pcCase.clearances_mm.max_gpu_length} mm`, note: tr(locale, 'Rear bracket to front', '機尾擋板至前面板') },
    { label: tr(locale, 'Max CPU cooler height', 'CPU 散熱器限高'), value: `${pcCase.clearances_mm.max_cooler_height} mm`, note: tr(locale, 'Air coolers', '風冷散熱器') },
    { label: tr(locale, 'Fan slots', '風扇槽位'), value: `${pcCase.fan_slots.length}`, note: pcCase.fan_slots.map((s) => s.size_mm).filter((v, i, a) => a.indexOf(v) === i).map((s) => `${s} mm`).join(' / ') },
    { label: tr(locale, 'Radiator mounts', '冷排安裝位'), value: `${pcCase.radiator_mounts.length}`, note: pcCase.radiator_mounts.map((m) => zoneName(locale, m.zone)).join(tr(locale, ', ', '、')) },
  ]);

  const lead = tr(
    locale,
    `The ${pcCase.name} is a ${caseCategory(locale, pcCase.category).toLowerCase()} case measuring ${fmt(d.depth)} × ${fmt(d.width)} × ${fmt(d.height)} mm (${fmt1(pcCase.volume_liters)} L). It accepts graphics cards up to ${pcCase.clearances_mm.max_gpu_length} mm and CPU air coolers up to ${pcCase.clearances_mm.max_cooler_height} mm, with ${pcCase.fan_slots.length} fan slots and ${pcCase.radiator_mounts.length} radiator mount zones.`,
    `${pcCase.name} 係一款${caseCategory(locale, pcCase.category)}機箱，尺寸 ${fmt(d.depth)} × ${fmt(d.width)} × ${fmt(d.height)} mm（${fmt1(pcCase.volume_liters)} L）。顯示卡限長 ${pcCase.clearances_mm.max_gpu_length} mm、CPU 風冷限高 ${pcCase.clearances_mm.max_cooler_height} mm，設有 ${pcCase.fan_slots.length} 個風扇槽位同 ${pcCase.radiator_mounts.length} 個冷排安裝區。`,
  );

  const specRows: Array<[string, string]> = [
    [tr(locale, 'Brand', '品牌'), esc(pcCase.brand)],
    [tr(locale, 'Category', '類型'), esc(caseCategory(locale, pcCase.category))],
    [tr(locale, 'Dimensions', '尺寸'), `${fmt(d.depth)} × ${fmt(d.width)} × ${fmt(d.height)} mm`],
    [tr(locale, 'Volume', '容積'), `${fmt1(pcCase.volume_liters)} L`],
    [tr(locale, 'Motherboard support', '主板支援'), esc(pcCase.category === 'compact_matx' ? tr(locale, 'Compact mATX builds', '緊湊 mATX 配置') : tr(locale, 'Standard ATX / mATX builds (modelled)', '標準 ATX／mATX 配置（模型）'))],
    [tr(locale, 'Top glass mode', '玻璃頂模式'), pcCase.layout.supports_top_glass_mode ? esc(tr(locale, 'Supported — disables all top slots and top mounts', '支援——停用所有頂部槽位同頂部冷排位')) : esc(tr(locale, 'Not available', '不支援'))],
    [tr(locale, 'Vertical GPU layout', '豎裝顯示卡'), pcCase.layout.vertical_gpu_only ? esc(tr(locale, 'Yes — modelled as a vertical mount', '是——以豎裝建模')) : esc(tr(locale, 'No — standard horizontal mount', '否——標準橫裝'))],
  ];

  const radRows = pcCase.radiator_mounts.map((m) => ({
    cells: [
      `<strong>${esc(zoneName(locale, m.zone))}</strong>`,
      m.sizes_mm.map((s) => `${s}`).join(' / ') + ' mm',
      `${m.max_thickness_mm} mm`,
      esc(m.slot_ids.map((id) => {
        const slot = pcCase.fan_slots.find((s) => s.id === id);
        return slot ? slotLabel(locale, slot) : id;
      }).join(tr(locale, ', ', '、'))),
    ],
    numeric: [1, 2],
  }));
  const radTable = tableHtml(
    [tr(locale, 'Zone', '位置'), tr(locale, 'Radiator sizes', '支援冷排尺寸'), tr(locale, 'Max thickness', '厚度上限'), tr(locale, 'Bound fan slots', '聯動風扇槽位')],
    radRows,
  );

  const fanRows = pcCase.fan_slots.map((s) => ({
    cells: [
      `<strong>${esc(slotLabel(locale, s))}</strong>`,
      esc(zoneName(locale, s.zone)),
      `${s.size_mm} mm`,
      `${fmt(round(s.panel_impedance * 100))}%`,
      esc(`${translateFanState(locale, s.default_state)} · ${s.default_rpm_pct}%`),
      `${fmt1(s.max_cfm)}`,
    ],
    numeric: [2, 3, 5],
  }));
  const fanTable = tableHtml(
    [tr(locale, 'Slot', '槽位'), tr(locale, 'Zone', '位置'), tr(locale, 'Fan size', '風扇尺寸'), tr(locale, 'Panel impedance', '面板風阻'), tr(locale, 'Default state', '預設狀態'), tr(locale, 'Rated CFM', '額定 CFM')],
    fanRows,
  );

  const gpuRows = data.gpus.map((g) => ({
    cells: [`<a href="${itemPath(locale, 'gpus', g.id)}">${esc(g.name)}</a>`, `${g.dimensions_mm.length} mm`, gpuFitCell(locale, pcCase, g)],
    numeric: [1],
    nameCol: true,
  }));
  const gpuTable = tableHtml([tr(locale, 'Graphics card', '顯示卡'), tr(locale, 'Length', '長度'), tr(locale, 'Fit in this case', '相容性')], gpuRows);

  const airRows = data.coolers
    .filter((c): c is AirCooler => c.type === 'air')
    .map((c) => ({
      cells: [`<a href="${itemPath(locale, 'coolers', c.id)}">${esc(c.name)}</a>`, `${c.dimensions_mm.height_z} mm`, coolerFitCell(locale, pcCase, c)],
      numeric: [1],
      nameCol: true,
    }));
  const airTable = tableHtml([tr(locale, 'Air cooler', '風冷散熱器'), tr(locale, 'Height', '高度'), tr(locale, 'Fit by height', '限高相容性')], airRows);

  const aioRows = data.coolers
    .filter((c): c is AioCooler => c.type === 'aio')
    .map((c) => ({
      cells: [`<a href="${itemPath(locale, 'coolers', c.id)}">${esc(c.name)}</a>`, `${c.radiator_spec.size_mm} mm / ${c.radiator_spec.total_thickness_mm} mm`, coolerFitCell(locale, pcCase, c)],
      numeric: [1],
      nameCol: true,
    }));
  const aioTable = tableHtml([tr(locale, 'AIO liquid cooler', '一體式水冷'), tr(locale, 'Size / thickness', '尺寸／總厚度'), tr(locale, 'Compatible mounts', '相容安裝位')], aioRows);

  const t = preset.thermal;
  const refStats = statsHtml([
    { label: tr(locale, 'CPU', 'CPU'), value: `${round(t.cpu_temp_c)}°C`, note: `${preset.cpu.name} · ${fmt(preset.thermal.power_cpu_w)} W` },
    { label: tr(locale, 'GPU', 'GPU'), value: `${round(t.gpu_temp_c)}°C`, note: `${preset.gpu.name} · ${fmt(preset.thermal.power_gpu_w)} W` },
    { label: tr(locale, 'Case air average', '機箱平均氣溫'), value: `${fmt1(t.case_avg_temp_c)}°C`, note: tr(locale, 'ambient 24°C', '室溫 24°C') },
    { label: tr(locale, 'RAM estimate', 'RAM 估算'), value: `${round(t.ram_temp_c)}°C`, note: tr(locale, 'DIMM zone estimate', '記憶體區估算') },
    { label: tr(locale, 'Pressure', '氣壓'), value: pressureName(locale, t.pressure), note: `${t.pressure_pct >= 0 ? '+' : ''}${fmt1(t.pressure_pct)}% · ${fmt1(t.effective_exchange_cfm)} CFM` },
    { label: tr(locale, 'Dust index', '入塵指數'), value: `${t.dust_index}/100`, note: dustLevelName(locale, t.dust_level) },
  ]);

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL.cases[locale], href: hubPath(locale, 'cases') },
    { label: pcCase.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.cases[locale])}</p>
  <h1>${esc(pcCase.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated', '最後更新'))} ${esc(tr(locale, '25 December 2026', '2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${esc(caseCategory(locale, pcCase.category))}</span>${pcCase.layout.supports_top_glass_mode ? `<span class="pill pill-amber">${esc(tr(locale, 'Glass-top option', '可選玻璃頂'))}</span>` : ''}${pcCase.layout.vertical_gpu_only ? `<span class="pill pill-orange">${esc(tr(locale, 'Vertical GPU', '豎裝 GPU'))}</span>` : ''}</div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this case →', '用呢個機箱開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'cases')}">${esc(tr(locale, 'All cases', '所有機箱'))}</a>
  </div>
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Radiator mounts', '冷排安裝位'))}</h2>
    ${radTable}
    <p class="note">${esc(tr(locale, 'Max thickness is the total radiator-plus-fan thickness the mount accepts. Radiators exceeding it by a few millimetres are flagged as conflicts in the simulator.', '厚度上限係安裝位容納嘅「冷排＋風扇」總厚度；超出幾 mm 會喺模擬器標示為衝突。'))}</p>
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Fan slots', '風扇槽位'))}</h2>
    ${fanTable}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Compatibility', '相容性'))}</h2>
    <div class="prose">
      <h3>${esc(tr(locale, `Graphics cards (${data.gpus.length})`, `顯示卡（${data.gpus.length} 款）`))}</h3>
    </div>
    ${gpuTable}
    <div class="prose">
      <h3>${esc(tr(locale, `Air coolers (${airRows.length})`, `風冷散熱器（${airRows.length} 款）`))}</h3>
    </div>
    ${airTable}
    <div class="prose">
      <h3>${esc(tr(locale, `All-in-one liquid coolers (${aioRows.length})`, `一體式水冷（${aioRows.length} 款）`))}</h3>
    </div>
    ${aioTable}
    <p class="note">${esc(tr(locale, '✓ fits within the maker’s limit · △ tight clearance or thickness overrun · ✗ does not fit. Always confirm with official specifications before buying.', '✓ 符合上限 · △ 空間緊湊或厚度超出 · ✗ 唔相容。購買前請以官方規格為準。'))}</p>
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Reference build estimate', '預設配置溫度估算'))}</h2>
    <div class="panel">
      <p class="mt-0">${esc(
        tr(
          locale,
          `Reference configuration loaded by the button above: ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name}, default fan profile, 24°C ambient, ${loadName(locale, 'gaming').toLowerCase()} load.`,
          `上面按鈕載入嘅參考配置：${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}，預設風扇設定，室溫 24°C，打機負載。`,
        ),
      )}</p>
      ${refStats}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['case-airflow-basics', pcCase.layout.supports_top_glass_mode ? 'glass-top-vs-mesh-top' : 'positive-vs-negative-pressure', 'fan-count-rpm-and-noise-tradeoff'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${pcCase.name} in the simulator`, `喺模擬器試下 ${pcCase.name}`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: caseTitle(locale, pcCase),
      description: caseDescription(locale, pcCase),
      alt,
      path,
      name: pcCase.name,
      brand: pcCase.brand,
      kind: 'case' as const,
      faqs,
    },
  });
}

function translateFanState(locale: Locale, state: string): string {
  const map: Record<string, [string, string]> = { intake: ['Intake', '入風'], exhaust: ['Exhaust', '出風'], none: ['Off', '無風扇'] };
  const pair = map[state] ?? [state, state];
  return tr(locale, pair[0], pair[1]);
}

function pressureName(locale: Locale, p: string): string {
  const map: Record<string, [string, string]> = { positive: ['Positive', '正壓'], balanced: ['Balanced', '平衡'], negative: ['Negative', '負壓'], none: ['None', '無氣流'] };
  const pair = map[p] ?? [p, p];
  return tr(locale, pair[0], pair[1]);
}

function dustLevelName(locale: Locale, level: string): string {
  const map: Record<string, [string, string]> = { low: ['Low', '低'], moderate: ['Moderate', '中等'], high: ['High', '高'] };
  const pair = map[level] ?? [level, level];
  return tr(locale, pair[0], pair[1]);
}

// ---------------------------------------------------------------------------
// Cooler pages
// ---------------------------------------------------------------------------

function coolerTitle(locale: Locale, cooler: Cooler): string {
  return cooler.type === 'air'
    ? tr(locale, `${cooler.name}: Height, Case Fit & CPU Temps`, `${cooler.name}：高度、機箱相容性與 CPU 溫度`)
    : tr(locale, `${cooler.name}: Radiator Size, Case Fit & CPU Temps`, `${cooler.name}：冷排尺寸、機箱相容性與 CPU 溫度`);
}

function coolerDescription(locale: Locale, cooler: Cooler): string {
  const cs = cooler.cooling_spec;
  const size = cooler.type === 'air' ? `${cooler.dimensions_mm.height_z} mm tall` : `${cooler.radiator_spec.size_mm} mm radiator, ${cooler.radiator_spec.total_thickness_mm} mm thick`;
  const sizeZh = cooler.type === 'air' ? `高 ${cooler.dimensions_mm.height_z} mm` : `${cooler.radiator_spec.size_mm} mm 冷排、總厚 ${cooler.radiator_spec.total_thickness_mm} mm`;
  return tr(
    locale,
    `${cooler.name} (${coolerStyle(locale, cooler.style)}, ${size}): ${cs.max_tdp_w} W TDP rating, ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W, ${cs.fan_count}× ${cs.fan_size_mm} mm fans. Case compatibility and estimated CPU temperatures.`,
    `${cooler.name}（${coolerStyle(locale, cooler.style)}，${sizeZh}）：TDP 評級 ${cs.max_tdp_w} W、熱阻 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W、${cs.fan_count} 把 ${cs.fan_size_mm} mm 風扇。睇齊機箱相容性同 CPU 溫度估算。`,
  );
}

function coolerFaqs(locale: Locale, data: HardwareData, cooler: Cooler, temps: Array<{ cpu: Cpu; loadMode: LoadMode; thermal: ThermalResult }>, fitCases: PcCase[]): Array<{ q: string; a: string }> {
  const stress14900 = temps.find((x) => x.cpu.id === 'intel_i9_14900k' && x.loadMode === 'stress');
  const tdp = cooler.cooling_spec.max_tdp_w;
  const sizeText = cooler.type === 'air'
    ? tr(locale, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y}×${cooler.dimensions_mm.height_z} mm (W×D×H)`, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y}×${cooler.dimensions_mm.height_z} mm（闊×深×高）`)
    : tr(locale, `${cooler.radiator_spec.size_mm} mm radiator, ${cooler.radiator_spec.radiator_thickness_mm} mm rad + fans = ${cooler.radiator_spec.total_thickness_mm} mm total`, `${cooler.radiator_spec.size_mm} mm 冷排，冷排 ${cooler.radiator_spec.radiator_thickness_mm} mm＋風扇 = 總厚 ${cooler.radiator_spec.total_thickness_mm} mm`);

  return [
    {
      q: tr(locale, `Can the ${cooler.name} handle an Intel Core i9-14900K?`, `${cooler.name} 壓得住 Intel Core i9-14900K 嗎？`),
      a: stress14900
        ? tr(
            locale,
            `In our reference build (Corsair 3500X, RTX 5080, 24°C ambient, 253 W stress load) the model estimates ${round(stress14900.thermal.cpu_temp_c)}°C on the i9-14900K (Tj max 100°C)${stress14900.thermal.cpu_throttled ? ' — it reaches the thermal limit and throttles.' : `, leaving about ${fmt(100 - round(stress14900.thermal.cpu_temp_c))}°C of headroom.`} The ${cooler.name} is rated to ${tdp} W.`,
            `喺參考平台（Corsair 3500X、RTX 5080、室溫 24°C、253 W 滿載）之下，模型估算 i9-14900K（Tj 上限 100°C）約 ${round(stress14900.thermal.cpu_temp_c)}°C${stress14900.thermal.cpu_throttled ? '，會觸及溫度上限並降頻。' : `，距離上限仲有約 ${fmt(100 - round(stress14900.thermal.cpu_temp_c))}°C 空間。`}${cooler.name} 嘅 TDP 評級係 ${tdp} W。`,
          )
        : '',
    },
    {
      q: tr(locale, `Which cases fit the ${cooler.name}?`, `邊啲機箱裝得落 ${cooler.name}？`),
      a: tr(
        locale,
        `${fitCases.length} of the ${data.cases.length} cases in our database fit it without a warning${fitCases.length > 0 ? `, including ${fitCases.slice(0, 3).map((c) => c.name).join(', ')}` : ''}. See the full compatibility table above or open the cooler page for the other radiator sizes.`,
        `資料庫 20 款機箱入面有 ${fitCases.length} 款完全相容${fitCases.length > 0 ? `，例如 ${fitCases.slice(0, 3).map((c) => c.name).join('、')}` : ''}。完整清單可以睇上面嘅相容表。`,
      ),
    },
    {
      q: tr(locale, `What are the dimensions of the ${cooler.name}?`, `${cooler.name} 尺寸係幾多？`),
      a: tr(
        locale,
        `${sizeText}. ${cooler.type === 'air' ? `Default airflow direction: ${cooler.airflow_options.default_direction === 'right_to_left' ? 'right → left' : 'left → right'}.` : `Radiator fan modes: ${cooler.airflow_options.fan_modes.join(' / ')}; preferred mounts: ${cooler.airflow_options.mount_preference.join(', ')}.`}`,
        `${sizeText}。${cooler.type === 'air' ? `預設吹風方向：${cooler.airflow_options.default_direction === 'right_to_left' ? '右→左' : '左→右'}。` : `冷排風扇模式：${cooler.airflow_options.fan_modes.map((m) => (m === 'exhaust' ? '出風' : '入風')).join('／')}；偏好安裝位：${cooler.airflow_options.mount_preference.map((z) => zoneName(locale, z)).join('、')}。`}`,
      ),
    },
  ];
}

function coolerBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, cooler: Cooler): string {
  const refCase = referenceCaseForCooler(data, cooler);
  const preset = buildPreset(data, thermalOf, refCase, cooler.id);
  const cta = simLink(locale, preset.hash);
  const cs = cooler.cooling_spec;

  // Case compatibility rows
  const caseRows = data.cases.map((c) => ({
    cells: [`<a href="${itemPath(locale, 'cases', c.id)}">${esc(c.name)}</a>`, `${c.clearances_mm.max_cooler_height} mm`, coolerFitCell(locale, c, cooler)],
    numeric: [1],
    nameCol: true,
  }));
  const caseTable = tableHtml(
    [tr(locale, 'Case', '機箱'), tr(locale, 'Max cooler height', '散熱器限高'), tr(locale, 'Fit', '相容性')],
    caseRows,
  );
  const fitCases = data.cases.filter((c) => cleanMountFor(data, c, cooler));

  // Reference temperature table: 3 CPU / load scenarios on the reference case
  const scenarios: Array<{ cpuId: string; loadMode: LoadMode }> = [
    { cpuId: 'amd_9800x3d', loadMode: 'gaming' },
    { cpuId: 'intel_i9_14900k', loadMode: 'stress' },
    { cpuId: 'amd_9950x3d', loadMode: 'stress' },
  ];
  const refCpuConfigs = scenarios.map((s) => {
    let cfg = createDefaultConfig(data);
    cfg = changeCase(cfg, data, refCase.id);
    cfg = changeCooler(cfg, data, cooler.id);
    const gpu = bestGpuForCase(data, refCase);
    cfg = sanitizeConfig({ ...cfg, cpuId: s.cpuId, gpuId: gpu.id, load: s.loadMode, ambientC: 24 }, data);
    const resolved = resolveBuild(data, cfg);
    return { cpu: resolved.cpu, loadMode: s.loadMode, thermal: computeThermal({ ...resolved, config: cfg }), cfg };
  });
  const tempRows = refCpuConfigs.map((r) => ({
    cells: [
      `<a href="${itemPath(locale, 'cpus', r.cpu.id)}">${esc(r.cpu.name)}</a>`,
      `${loadName(locale, r.loadMode)} · ${fmt(r.thermal.power_cpu_w)} W`,
      `${round(r.thermal.cpu_temp_c)}°C`,
      tempBadge(locale, r.thermal.cpu_temp_c, r.cpu.thermal_spec.tj_max_c, r.thermal.cpu_throttled),
    ],
    numeric: [1, 2],
    nameCol: true,
  }));
  const tempTable = tableHtml(
    [tr(locale, 'CPU', '處理器'), tr(locale, 'Load', '負載'), tr(locale, 'Estimated CPU temp', '估算 CPU 溫度'), tr(locale, 'Headroom', '距上限')],
    tempRows,
  );

  const air = cooler.type === 'air';
  const lead = air
    ? tr(
        locale,
        `The ${cooler.name} is a ${coolerStyle(locale, cooler.style).toLowerCase()} CPU cooler rated for ${cs.max_tdp_w} W TDP, with a thermal resistance of ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W from ${cs.fan_count}× ${cs.fan_size_mm} mm fan${cs.fan_count > 1 ? 's' : ''}. It stands ${cooler.dimensions_mm.height_z} mm tall, which fits ${fitCases.length} of our ${data.cases.length} cases.`,
        `${cooler.name} 係一款${coolerStyle(locale, cooler.style)}處理器散熱器，TDP 評級 ${cs.max_tdp_w} W、熱阻 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W，配 ${cs.fan_count} 把 ${cs.fan_size_mm} mm 風扇。高度 ${cooler.dimensions_mm.height_z} mm，資料庫 20 款機箱入面有 ${fitCases.length} 款裝得落。`,
      )
    : tr(
        locale,
        `The ${cooler.name} is a ${cooler.radiator_spec.size_mm} mm all-in-one liquid cooler with a ${cooler.radiator_spec.total_thickness_mm} mm radiator-plus-fan stack and a ${cs.max_tdp_w} W TDP rating. It fits ${fitCases.length} of our ${data.cases.length} cases cleanly at its preferred mounts.`,
        `${cooler.name} 係一款 ${cooler.radiator_spec.size_mm} mm 一體式水冷，冷排連風扇總厚 ${cooler.radiator_spec.total_thickness_mm} mm，TDP 評級 ${cs.max_tdp_w} W。喺資料庫 20 款機箱入面，有 ${fitCases.length} 款可以完全符合厚度限制咁安裝。`,
      );

  const stats = statsHtml([
    { label: tr(locale, 'Type', '類型'), value: coolerStyle(locale, cooler.style) },
    { label: tr(locale, 'TDP rating', 'TDP 評級'), value: `${cs.max_tdp_w} W` },
    { label: tr(locale, 'Thermal resistance', '熱阻'), value: `${fmtRes(cs.thermal_resistance_c_per_w)} °C/W` },
    air
      ? { label: tr(locale, 'Height', '高度'), value: `${cooler.dimensions_mm.height_z} mm`, note: `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y} mm footprint` }
      : { label: tr(locale, 'Radiator', '冷排'), value: `${cooler.radiator_spec.size_mm} mm`, note: tr(locale, `${cooler.radiator_spec.total_thickness_mm} mm total thickness`, `總厚 ${cooler.radiator_spec.total_thickness_mm} mm`) },
    { label: tr(locale, 'Fans', '風扇'), value: `${cs.fan_count}× ${cs.fan_size_mm} mm`, note: `${fmt1(cs.max_cfm_total)} CFM` },
    { label: tr(locale, 'Clean-fit cases', '完全相容機箱'), value: `${fitCases.length} / ${data.cases.length}`, note: tr(locale, 'within maker limits', '符合官方上限') },
  ]);

  const specRows: Array<[string, string]> = air
    ? [
        [tr(locale, 'Brand', '品牌'), esc(cooler.brand)],
        [tr(locale, 'Type', '類型'), esc(coolerStyle(locale, cooler.style))],
        [tr(locale, 'Dimensions (W×D×H)', '尺寸（闊×深×高）'), `${cooler.dimensions_mm.width_x} × ${cooler.dimensions_mm.depth_y} × ${cooler.dimensions_mm.height_z} mm`],
        [tr(locale, 'Fans', '風扇'), `${cs.fan_count}× ${cs.fan_size_mm} mm`],
        [tr(locale, 'Max airflow', '最大風量'), `${fmt1(cs.max_cfm_total)} CFM`],
        [tr(locale, 'TDP rating', 'TDP 評級'), `${cs.max_tdp_w} W`],
        [tr(locale, 'Thermal resistance', '熱阻'), `${fmtRes(cs.thermal_resistance_c_per_w)} °C/W`],
        [tr(locale, 'Airflow directions', '吹風方向'), cooler.airflow_options.directions.map((x) => airDirName(locale, x)).join(tr(locale, ', ', '、'))],
        [tr(locale, 'Default direction', '預設方向'), airDirName(locale, cooler.airflow_options.default_direction)],
      ]
    : [
        [tr(locale, 'Brand', '品牌'), esc(cooler.brand)],
        [tr(locale, 'Type', '類型'), esc(coolerStyle(locale, cooler.style))],
        [tr(locale, 'Radiator size', '冷排尺寸'), `${cooler.radiator_spec.size_mm} mm`],
        [tr(locale, 'Radiator thickness', '冷排厚度'), `${cooler.radiator_spec.radiator_thickness_mm} mm (${cooler.radiator_spec.total_thickness_mm} mm with fans)`],
        [tr(locale, 'Pump block', '冷頭尺寸'), `${cooler.radiator_spec.pump_block_mm.w} × ${cooler.radiator_spec.pump_block_mm.h} mm`],
        [tr(locale, 'Fans', '風扇'), `${cs.fan_count}× ${cs.fan_size_mm} mm`],
        [tr(locale, 'Max airflow', '最大風量'), `${fmt1(cs.max_cfm_total)} CFM`],
        [tr(locale, 'TDP rating', 'TDP 評級'), `${cs.max_tdp_w} W`],
        [tr(locale, 'Thermal resistance', '熱阻'), `${fmtRes(cs.thermal_resistance_c_per_w)} °C/W`],
        [tr(locale, 'Fan modes', '冷排風扇模式'), cooler.airflow_options.fan_modes.map((m) => (m === 'exhaust' ? tr(locale, 'Exhaust', '出風') : tr(locale, 'Intake', '入風'))).join(tr(locale, ', ', '、'))],
        [tr(locale, 'Preferred mounts', '偏好安裝位'), cooler.airflow_options.mount_preference.map((z) => zoneName(locale, z)).join(tr(locale, ', ', '、'))],
      ];

  const faqs = coolerFaqs(locale, data, cooler, refCpuConfigs, fitCases);
  const path = itemPath(locale, 'coolers', cooler.id);
  const alt = alternatePath(locale, path);
  const relatedSlugs = air
    ? ['air-cooler-direction-and-clearance', 'case-airflow-basics', 'fan-count-rpm-and-noise-tradeoff']
    : ['aio-radiator-placement', 'glass-top-vs-mesh-top', 'gpu-flow-through-and-case-airflow'];

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL.coolers[locale], href: hubPath(locale, 'coolers') },
    { label: cooler.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.coolers[locale])}</p>
  <h1>${esc(cooler.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill ${air ? 'pill-cyan' : 'pill-orange'}">${esc(coolerStyle(locale, cooler.style))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this cooler →', '用呢款散熱器開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'coolers')}">${esc(tr(locale, 'All coolers', '所有散熱器'))}</a>
  </div>
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, `Case compatibility (${data.cases.length} cases)`, `機箱相容性（${data.cases.length} 款）`))}</h2>
    ${caseTable}
    <p class="note">${esc(
      air
        ? tr(locale, '✓ height within the case limit · ✗ taller than the case allows. RAM clearance and PCIe reach are not included in the model — check the official cooler specification.', '✓ 高度符合機箱上限 · ✗ 高過機箱容許。模型未包括記憶體限高同 PCIe 距離，請查官方散熱器規格。')
        : tr(locale, '✓ mount zone where radiator + fans fit within the thickness limit · △ mount exists but the radiator exceeds its thickness limit · ✗ no mount supports this radiator size.', '✓ 冷排＋風扇總厚度符合上限嘅安裝位 · △ 有安裝位但厚度超出上限 · ✗ 冇安裝位支援呢個冷排尺寸。'),
    )}</p>
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Estimated CPU temperatures', 'CPU 溫度估算'))}</h2>
    <div class="panel">
      <p class="mt-0">${esc(
        tr(
          locale,
          `Reference platform: ${refCase.name}, RTX 5080, default fan profile, 24°C ambient. Same cooler, three CPU workloads.`,
          `參考平台：${refCase.name}、RTX 5080、預設風扇設定、室溫 24°C。同一款散熱器，配三個處理器負載情境。`,
        ),
      )}</p>
      ${tempTable}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, relatedSlugs)}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${cooler.name} in the simulator`, `喺模擬器試下 ${cooler.name}`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: coolerTitle(locale, cooler),
      description: coolerDescription(locale, cooler),
      alt,
      path,
      name: cooler.name,
      brand: cooler.brand,
      category: air ? 'CPU air cooler' : 'All-in-one liquid CPU cooler',
      kind: 'cooler' as const,
      faqs,
    },
  });
}

function airDirName(locale: Locale, dir: string): string {
  return dir === 'left_to_right' ? tr(locale, 'Left → right', '左→右') : tr(locale, 'Right → left', '右→左');
}

// ---------------------------------------------------------------------------
// CPU pages
// ---------------------------------------------------------------------------

const CPU_COOLER_SAMPLES: Array<{ id: string; label: [string, string] }> = [
  { id: 'idcooling_se214_xt', label: ['budget 120 mm air', '入門 120 mm 風冷'] },
  { id: 'noctua_nh_d15_g2', label: ['premium dual-tower air', '高階雙塔風冷'] },
  { id: 'arctic_lf3_360', label: ['360 mm AIO', '360 mm 一體式水冷'] },
];

function cpuTitle(locale: Locale, cpu: Cpu): string {
  return tr(locale, `${cpu.name}: Power, Cooling & Estimated Temps`, `${cpu.name}：功耗、散熱建議與溫度估算`);
}

function cpuDescription(locale: Locale, cpu: Cpu): string {
  return tr(
    locale,
    `${cpu.name} (${cpu.socket}): ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W idle/gaming/stress, Tj max ${cpu.thermal_spec.tj_max_c}°C. Estimated temperatures with air and 360 mm AIO coolers.`,
    `${cpu.name}（${cpu.socket}）：待機／打機／滿載功耗 ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W，Tj 上限 ${cpu.thermal_spec.tj_max_c}°C。比較風冷同 360 mm 水冷嘅 CPU 溫度估算。`,
  );
}

function cpuBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, cpu: Cpu): string {
  const path = itemPath(locale, 'cpus', cpu.id);
  const alt = alternatePath(locale, path);
  const refCase = data.cases.find((c) => c.id === REFERENCE_CASE_ID)!;

  const rows = CPU_COOLER_SAMPLES.map((sample) => {
    const cooler = data.coolers.find((c) => c.id === sample.id)!;
    const run = (loadMode: LoadMode) => {
      let cfg = createDefaultConfig(data);
      cfg = changeCase(cfg, data, refCase.id);
      cfg = changeCooler(cfg, data, cooler.id);
      const gpu = bestGpuForCase(data, refCase);
      cfg = sanitizeConfig({ ...cfg, cpuId: cpu.id, gpuId: gpu.id, load: loadMode, ambientC: 24 }, data);
      return thermalOf(data, cfg);
    };
    return { cooler, sample, gaming: run('gaming'), stress: run('stress') };
  });

  const bestAio = rows[rows.length - 1];
  const stressPower = cpu.power_w.stress;
  const reqCooler = stressPower >= 200
    ? tr(locale, 'a high-end dual-tower air cooler or a 280–360 mm AIO', '高階雙塔風冷或 280–360 mm 水冷')
    : stressPower >= 150
      ? tr(locale, 'a strong dual-tower air cooler or a 240–360 mm AIO', '中高階雙塔風冷或 240–360 mm 水冷')
      : stressPower >= 100
        ? tr(locale, 'a mid-range tower air cooler or a 240 mm AIO', '中階塔式風冷或 240 mm 水冷')
        : tr(locale, 'a basic tower air cooler or a 240 mm AIO', '基本塔式風冷或 240 mm 水冷');

  const presetCfg = sanitizeConfig({ ...changeCooler(createDefaultConfig(data), data, 'arctic_lf3_360'), cpuId: cpu.id, ambientC: 24, load: 'gaming' }, data);
  const cta = simLink(locale, encodeShareHash(presetCfg));

  const stats = statsHtml([
    { label: tr(locale, 'Socket', '插座'), value: cpu.socket },
    { label: tr(locale, 'Power (gaming / stress)', '功耗（打機／滿載）'), value: `${cpu.power_w.gaming} / ${cpu.power_w.stress} W`, note: tr(locale, `idle ${cpu.power_w.idle} W`, `待機 ${cpu.power_w.idle} W`) },
    { label: tr(locale, 'Tj max', '溫度上限'), value: `${cpu.thermal_spec.tj_max_c}°C` },
    { label: tr(locale, 'Die → IHS resistance', '晶片至頂蓋熱阻'), value: `${cpu.thermal_spec.die_to_ihs_resistance_c_per_w} °C/W` },
    { label: tr(locale, 'Base hotspot offset', '基礎熱點偏移'), value: `${cpu.thermal_spec.base_hotspot_offset_c}°C` },
    { label: tr(locale, '360 AIO stress temp', '360 水冷滿載估算'), value: `${round(bestAio.stress.cpu_temp_c)}°C`, note: `${bestAio.sample.label[locale === 'en' ? 0 : 1]}` },
  ]);

  const lead = tr(
    locale,
    `The ${cpu.name} is a ${cpu.socket} processor with a ${cpu.power_w.idle} W idle, ${cpu.power_w.gaming} W gaming and ${stressPower} W stress power profile, and a ${cpu.thermal_spec.tj_max_c}°C thermal limit. For sustained loads the model pairs it with ${reqCooler}.`,
    `${cpu.name} 係 ${cpu.socket} 平台處理器，待機功耗 ${cpu.power_w.idle} W、打機 ${cpu.power_w.gaming} W、滿載 ${stressPower} W，溫度上限 ${cpu.thermal_spec.tj_max_c}°C。長時間滿載下，模型建議配搭${reqCooler}。`,
  );

  const specRows: Array<[string, string]> = [
    [tr(locale, 'Brand', '品牌'), esc(cpu.brand)],
    [tr(locale, 'Socket', '插座'), esc(cpu.socket)],
    [tr(locale, 'Power — idle', '功耗 — 待機'), `${cpu.power_w.idle} W`],
    [tr(locale, 'Power — gaming', '功耗 — 打機'), `${cpu.power_w.gaming} W`],
    [tr(locale, 'Power — stress', '功耗 — 滿載'), `${cpu.power_w.stress} W`],
    [tr(locale, 'Tj max', '溫度上限'), `${cpu.thermal_spec.tj_max_c}°C`],
    [tr(locale, 'Die → IHS resistance', '晶片至頂蓋熱阻'), `${cpu.thermal_spec.die_to_ihs_resistance_c_per_w} °C/W`],
    [tr(locale, 'Base hotspot offset', '基礎熱點偏移'), `${cpu.thermal_spec.base_hotspot_offset_c}°C`],
  ];

  const coolerRows = rows.map((r) => ({
    cells: [
      `<a href="${itemPath(locale, 'coolers', r.cooler.id)}">${esc(r.cooler.name)}</a><br><span class="small muted">${esc(r.sample.label[locale === 'en' ? 0 : 1])} · ${r.cooler.cooling_spec.max_tdp_w} W TDP</span>`,
      `${round(r.gaming.cpu_temp_c)}°C`,
      `${round(r.stress.cpu_temp_c)}°C`,
      tempBadge(locale, r.stress.cpu_temp_c, cpu.thermal_spec.tj_max_c, r.stress.cpu_throttled),
    ],
    numeric: [1, 2],
    nameCol: true,
  }));
  const coolerTable = tableHtml(
    [tr(locale, 'Cooler', '散熱器'), tr(locale, 'Gaming estimate', '打機估算'), tr(locale, 'Stress estimate', '滿載估算'), tr(locale, 'Stress vs Tj max', '滿載距上限')],
    coolerRows,
  );

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(locale, `Which socket does the ${cpu.name} use?`, `${cpu.name} 用邊個插座？`),
      a: tr(locale, `It uses the ${cpu.socket} socket. Check your motherboard and cooler mounting kit support ${cpu.socket} before buying.`, `佢使用 ${cpu.socket} 插座。購買前請確認主板同散熱器扣具支援 ${cpu.socket}。`),
    },
    {
      q: tr(locale, `How much power does the ${cpu.name} draw?`, `${cpu.name} 功耗幾多？`),
      a: tr(
        locale,
        `The model uses ${cpu.power_w.idle} W at idle, ${cpu.power_w.gaming} W for gaming and ${cpu.power_w.stress} W under a stress load. With ${stressPower} W under stress, plan for ${reqCooler}.`,
        `模型採用待機 ${cpu.power_w.idle} W、打機 ${cpu.power_w.gaming} W、滿載 ${cpu.power_w.stress} W。滿載 ${stressPower} W 之下，建議配搭${reqCooler}。`,
      ),
    },
    {
      q: tr(locale, `What temperature will the ${cpu.name} reach with a 360 mm AIO?`, `${cpu.name} 配 360 mm 水冷會幾多度？`),
      a: tr(
        locale,
        `On the reference platform (${refCase.name}, RTX 5080, ${bestAio.cooler.name}, 24°C ambient) the model estimates ${round(bestAio.gaming.cpu_temp_c)}°C while gaming and ${round(bestAio.stress.cpu_temp_c)}°C under a stress load${bestAio.stress.cpu_throttled ? ' (it reaches the thermal limit and throttles)' : `, about ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C below the ${cpu.thermal_spec.tj_max_c}°C limit`}.`,
        `喺參考平台（${refCase.name}、RTX 5080、${bestAio.cooler.name}、室溫 24°C）之下，模型估算打機約 ${round(bestAio.gaming.cpu_temp_c)}°C、滿載約 ${round(bestAio.stress.cpu_temp_c)}°C${bestAio.stress.cpu_throttled ? '（會觸及溫度上限並降頻）' : `，距離 ${cpu.thermal_spec.tj_max_c}°C 上限約 ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C`}。`,
      ),
    },
  ];

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL.cpus[locale], href: hubPath(locale, 'cpus') },
    { label: cpu.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.cpus[locale])}</p>
  <h1>${esc(cpu.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${esc(cpu.socket)}</span><span class="pill pill-orange">${esc(tr(locale, `${stressPower} W stress`, `滿載 ${stressPower} W`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this CPU →', '用呢粒 CPU 開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'cpus')}">${esc(tr(locale, 'All CPUs', '所有處理器'))}</a>
  </div>
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Cooler pairing estimates', '散熱器配對估算'))}</h2>
    <div class="panel">
      <p class="mt-0">${esc(
        tr(
          locale,
          `Reference platform: ${refCase.name}, RTX 5080, default fan profile, 24°C ambient. The same ${cpu.name} is simulated with three coolers at gaming and stress loads.`,
          `參考平台：${refCase.name}、RTX 5080、預設風扇設定、室溫 24°C。同一粒 ${cpu.name} 分別配三款散熱器，計打機同滿載兩個負載。`,
        ),
      )}</p>
      ${coolerTable}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements. Use the simulator to try your own case, fans and ambient temperature.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。想試自己嘅機箱、風扇同室溫，請用模擬器。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['how-the-simulator-works', 'air-cooler-direction-and-clearance', 'fan-count-rpm-and-noise-tradeoff'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${cpu.name} in the simulator`, `喺模擬器試下 ${cpu.name}`))}
</article>`;

  return JSON.stringify({
    body,
    meta: { title: cpuTitle(locale, cpu), description: cpuDescription(locale, cpu), alt, path, name: cpu.name, brand: cpu.brand, kind: 'cpu' as const, faqs },
  });
}

// ---------------------------------------------------------------------------
// GPU pages
// ---------------------------------------------------------------------------

function gpuTitle(locale: Locale, gpu: Gpu): string {
  return tr(locale, `${gpu.name}: Length, Power & Case Fit`, `${gpu.name}：長度、功耗、機箱相容性與溫度`);
}

function gpuDescription(locale: Locale, gpu: Gpu): string {
  return tr(
    locale,
    `${gpu.name} (${gpu.architecture}): ${gpu.dimensions_mm.length} mm long, ${gpu.power_w.gaming}/${gpu.power_w.stress} W gaming/stress, Tj max ${gpu.thermal_spec.tj_max_c}°C. Case fit table for 20 cases and estimated temperatures.`,
    `${gpu.name}（${gpu.architecture}）：長 ${gpu.dimensions_mm.length} mm、打機／滿載功耗 ${gpu.power_w.gaming}/${gpu.power_w.stress} W、Tj 上限 ${gpu.thermal_spec.tj_max_c}°C。20 款機箱相容表同溫度估算。`,
  );
}

function gpuBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, gpu: Gpu): string {
  const path = itemPath(locale, 'gpus', gpu.id);
  const alt = alternatePath(locale, path);
  const preset = buildPreset(data, thermalOf, data.cases.find((c) => c.id === 'lian_li_o11_vision_compact')!, 'arctic_lf3_360', { gpuId: gpu.id, load: 'gaming' });
  const cta = simLink(locale, preset.hash);
  const t = preset.thermal;
  const tStress = thermalOf(data, { ...preset.cfg, load: 'stress' });

  const fitCases = data.cases.filter((c) => c.clearances_mm.max_gpu_length >= gpu.dimensions_mm.length);
  const tightCases = fitCases.filter((c) => c.clearances_mm.max_gpu_length - gpu.dimensions_mm.length < 10);

  const stats = statsHtml([
    { label: tr(locale, 'Length', '長度'), value: `${gpu.dimensions_mm.length} mm`, note: tr(locale, `fits ${fitCases.length} / ${data.cases.length} cases`, `${fitCases.length} / ${data.cases.length} 款機箱裝得落`) },
    { label: tr(locale, 'Thickness', '厚度'), value: `${fmt1(gpu.dimensions_mm.slots)} slots`, note: `${gpu.dimensions_mm.thickness_mm} mm` },
    { label: tr(locale, 'Power (gaming)', '功耗（打機）'), value: `${gpu.power_w.gaming} W`, note: tr(locale, `stress ${gpu.power_w.stress} W · idle ${gpu.power_w.idle} W`, `滿載 ${gpu.power_w.stress} W · 待機 ${gpu.power_w.idle} W`) },
    { label: tr(locale, 'Tj max', '溫度上限'), value: `${gpu.thermal_spec.tj_max_c}°C` },
    { label: tr(locale, 'Flow-through share', '吹透比例'), value: `${fmt(round(gpu.thermal_spec.flow_through_ratio * 100))}%`, note: tr(locale, 'heat rising into CPU zone', '熱量升上 CPU 區') },
    { label: tr(locale, 'Rear bracket exhaust', '機尾擋板排風'), value: `${fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100))}%`, note: tr(locale, 'exits straight out the back', '直接由機尾排出') },
  ]);

  const lead = tr(
    locale,
    `The ${gpu.name} is an ${gpu.architecture} graphics card measuring ${gpu.dimensions_mm.length} mm long and ${fmt1(gpu.dimensions_mm.slots)} slots thick. It draws ${gpu.power_w.gaming} W while gaming and ${gpu.power_w.stress} W under stress, with a ${gpu.thermal_spec.tj_max_c}°C limit. It fits ${fitCases.length} of our ${data.cases.length} cases, ${tightCases.length} of them with less than 10 mm to spare.`,
    `${gpu.name} 係 ${gpu.architecture} 架構顯示卡，長 ${gpu.dimensions_mm.length} mm、厚 ${fmt1(gpu.dimensions_mm.slots)} 槽；打機功耗 ${gpu.power_w.gaming} W、滿載 ${gpu.power_w.stress} W，溫度上限 ${gpu.thermal_spec.tj_max_c}°C。資料庫 20 款機箱入面有 ${fitCases.length} 款裝得落，其中 ${tightCases.length} 款剩餘空間少過 10 mm。`,
  );

  const specRows: Array<[string, string]> = [
    [tr(locale, 'Brand', '品牌'), esc(gpu.brand)],
    [tr(locale, 'Architecture', '架構'), esc(gpu.architecture)],
    [tr(locale, 'Length', '長度'), `${gpu.dimensions_mm.length} mm`],
    [tr(locale, 'Thickness', '厚度'), `${gpu.dimensions_mm.thickness_mm} mm (${fmt1(gpu.dimensions_mm.slots)} slots)`],
    [tr(locale, 'Power — idle', '功耗 — 待機'), `${gpu.power_w.idle} W`],
    [tr(locale, 'Power — gaming', '功耗 — 打機'), `${gpu.power_w.gaming} W`],
    [tr(locale, 'Power — stress', '功耗 — 滿載'), `${gpu.power_w.stress} W`],
    [tr(locale, 'Tj max', '溫度上限'), `${gpu.thermal_spec.tj_max_c}°C`],
    [tr(locale, 'Flow-through ratio', '吹透比例'), `${fmt(round(gpu.thermal_spec.flow_through_ratio * 100))}%`],
    [tr(locale, 'Rear bracket exhaust ratio', '機尾擋板排風比例'), `${fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100))}%`],
  ];

  const caseRows = data.cases.map((c) => ({
    cells: [`<a href="${itemPath(locale, 'cases', c.id)}">${esc(c.name)}</a>`, `${c.clearances_mm.max_gpu_length} mm`, gpuFitCell(locale, c, gpu)],
    numeric: [1],
    nameCol: true,
  }));
  const caseTable = tableHtml([tr(locale, 'Case', '機箱'), tr(locale, 'Max GPU length', '顯示卡限長'), tr(locale, 'Fit', '相容性')], caseRows);

  const tempStats = statsHtml([
    { label: tr(locale, 'Gaming — GPU', '打機 — GPU'), value: `${round(t.gpu_temp_c)}°C`, note: `${fmt(t.power_gpu_w)} W · ${tr(locale, 'headroom', '距上限')} ${fmt(gpu.thermal_spec.tj_max_c - round(t.gpu_temp_c))}°C` },
    { label: tr(locale, 'Gaming — CPU', '打機 — CPU'), value: `${round(t.cpu_temp_c)}°C`, note: `${preset.cpu.name}` },
    { label: tr(locale, 'Stress — GPU', '滿載 — GPU'), value: `${round(tStress.gpu_temp_c)}°C`, note: `${fmt(tStress.power_gpu_w)} W · ${tStress.gpu_throttled ? tr(locale, 'throttling', '降頻') : `${tr(locale, 'headroom', '距上限')} ${fmt(gpu.thermal_spec.tj_max_c - round(tStress.gpu_temp_c))}°C`}` },
    { label: tr(locale, 'Stress — CPU', '滿載 — CPU'), value: `${round(tStress.cpu_temp_c)}°C`, note: `${preset.cpu.name}` },
    { label: tr(locale, 'Case air average', '機箱平均氣溫'), value: `${fmt1(tStress.case_avg_temp_c)}°C`, note: tr(locale, 'stress load, 24°C ambient', '滿載、室溫 24°C') },
    { label: tr(locale, 'Pressure', '氣壓'), value: pressureName(locale, tStress.pressure), note: `${tStress.pressure_pct >= 0 ? '+' : ''}${fmt1(tStress.pressure_pct)}%` },
  ]);

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(locale, `How long is the ${gpu.name} and which cases fit it?`, `${gpu.name} 有幾長？邊啲機箱裝得落？`),
      a: tr(
        locale,
        `It is ${gpu.dimensions_mm.length} mm long. ${fitCases.length} of the ${data.cases.length} cases in our database have enough GPU clearance${fitCases.length > 0 ? `, from ${fitCases[0].name} (${fitCases[0].clearances_mm.max_gpu_length} mm limit) upward` : ''}. See the full table above for clearance per case.`,
        `佢長 ${gpu.dimensions_mm.length} mm，資料庫 20 款機箱中有 ${fitCases.length} 款嘅顯示卡限長足夠${fitCases.length > 0 ? `，由 ${fitCases[0].name}（限長 ${fitCases[0].clearances_mm.max_gpu_length} mm）起` : ''}。每款機箱嘅剩餘空間可以睇上面嘅完整表格。`,
      ),
    },
    {
      q: tr(locale, `How much power does the ${gpu.name} use?`, `${gpu.name} 功耗係幾多？`),
      a: tr(
        locale,
        `The model uses ${gpu.power_w.idle} W at idle, ${gpu.power_w.gaming} W while gaming and ${gpu.power_w.stress} W under a stress load. About ${fmt(round(gpu.thermal_spec.flow_through_ratio * 100))}% of its air heat rises into the CPU zone and ${fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100))}% leaves through the rear bracket.`,
        `模型採用待機 ${gpu.power_w.idle} W、打機 ${gpu.power_w.gaming} W、滿載 ${gpu.power_w.stress} W。佢嘅空氣廢熱約 ${fmt(round(gpu.thermal_spec.flow_through_ratio * 100))}% 會升上 CPU 區，約 ${fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100))}% 經機尾擋板排出。`,
      ),
    },
    {
      q: tr(locale, `What temperature will the ${gpu.name} reach?`, `${gpu.name} 會跑到幾多度？`),
      a: tr(
        locale,
        `On the default Lian Li O11 Vision Compact build (Ryzen 7 9800X3D, Arctic Liquid Freezer III 360, default fan profile, 24°C ambient) the model estimates ${round(t.gpu_temp_c)}°C while gaming and ${round(tStress.gpu_temp_c)}°C under a stress load against a ${gpu.thermal_spec.tj_max_c}°C limit.`,
        `喺預設 Lian Li O11 Vision Compact 配置（Ryzen 7 9800X3D、Arctic Liquid Freezer III 360、預設風扇、室溫 24°C）之下，模型估算打機約 ${round(t.gpu_temp_c)}°C、滿載約 ${round(tStress.gpu_temp_c)}°C，上限 ${gpu.thermal_spec.tj_max_c}°C。`,
      ),
    },
  ];

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL.gpus[locale], href: hubPath(locale, 'gpus') },
    { label: gpu.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.gpus[locale])}</p>
  <h1>${esc(gpu.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${esc(gpu.architecture)}</span><span class="pill pill-orange">${esc(tr(locale, `${gpu.power_w.stress} W stress`, `滿載 ${gpu.power_w.stress} W`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this GPU →', '用呢張顯示卡開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'gpus')}">${esc(tr(locale, 'All GPUs', '所有顯示卡'))}</a>
  </div>
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, `Case compatibility (${data.cases.length} cases)`, `機箱相容性（${data.cases.length} 款）`))}</h2>
    ${caseTable}
    <p class="note">${esc(tr(locale, '✓ at least 10 mm of length clearance · △ fits with under 10 mm to spare · ✗ longer than the case allows. Thickness in slots and PCIe power clearance are not modelled — check the case and card documentation.', '✓ 剩餘 10 mm 或以上 · △ 裝得落但剩餘少過 10 mm · ✗ 長過機箱上限。槽位厚度同 PCIe 供電線空間未有建模，請查機箱同顯示卡文件。'))}</p>
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Reference build estimate', '預設配置溫度估算'))}</h2>
    <div class="panel">
      <p class="mt-0">${esc(
        tr(
          locale,
          `Reference configuration: Lian Li O11 Vision Compact, ${preset.cpu.name}, ${preset.cooler.name}, default fan profile, 24°C ambient — gaming and stress loads.`,
          `參考配置：Lian Li O11 Vision Compact、${preset.cpu.name}、${preset.cooler.name}、預設風扇、室溫 24°C，分別計打機同滿載負載。`,
        ),
      )}</p>
      ${tempStats}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['gpu-flow-through-and-case-airflow', 'case-airflow-basics', 'aio-radiator-placement'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${gpu.name} in the simulator`, `喺模擬器試下 ${gpu.name}`))}
</article>`;

  return JSON.stringify({
    body,
    meta: { title: gpuTitle(locale, gpu), description: gpuDescription(locale, gpu), alt, path, name: gpu.name, brand: gpu.brand, kind: 'gpu' as const, faqs },
  });
}

// ---------------------------------------------------------------------------
// Guide pages, hubs and the English landing page
// ---------------------------------------------------------------------------

function guideSimLink(locale: Locale, guide: Guide, data: HardwareData): string {
  const cfg = sanitizeConfig({ ...createDefaultConfig(data), ambientC: 24, load: 'gaming', ...(guide.simPatch ?? {}) }, data);
  return simLink(locale, encodeShareHash(cfg));
}

function guideMetaTitle(locale: Locale, guide: Guide): string {
  return `${guide[locale].title} · ${brandName(locale)}`;
}

function guideBody(locale: Locale, data: HardwareData, guide: Guide): string {
  const g = guide[locale];
  const path = guidePath(locale, guide.slug);
  const alt = alternatePath(locale, path);
  const cta = guideSimLink(locale, guide, data);
  const sectionsHtml = g.sections
    .map((s) => {
      const parts: string[] = [`<h2>${esc(s.heading)}</h2>`];
      for (const p of s.paragraphs ?? []) parts.push(`<p>${esc(p)}</p>`);
      if (s.bullets && s.bullets.length > 0) parts.push(`<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`);
      if (s.callout) parts.push(`<div class="callout"><p>${esc(s.callout)}</p></div>`);
      // Put the callout right after the first paragraph when both exist, otherwise keep order.
      if (s.callout && (s.paragraphs?.length ?? 0) > 0) {
        const idx = parts.indexOf(`<p>${esc(s.paragraphs![0])}</p>`);
        parts.splice(idx + 1, 0, parts.pop()!);
      }
      return parts.join('\n');
    })
    .join('\n');

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: tr(locale, 'Guides', '指南'), href: guidesHubPath(locale) },
    { label: g.title },
  ])}
<article class="prose">
  <p class="kicker">${esc(GUIDE_CATEGORY_LABEL[guide.category][locale])}</p>
  <h1>${esc(g.title)}</h1>
  <p class="lead guide-lead">${esc(g.lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span>${esc(tr(locale, `${guide.readMinutes} min read`, `閱讀時間約 ${guide.readMinutes} 分鐘`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →'))}</a>
    <a class="btn" href="${guidesHubPath(locale)}">${esc(tr(locale, 'All guides', '所有指南'))}</a>
  </div>
  <div class="panel" style="margin-top:22px">
${sectionsHtml}
  </div>
  ${faqHtml(locale, g.faqs)}
  ${relatedGuidesHtml(locale, guide.related)}
  ${ctaBandHtml(locale, cta)}
</article>`;

  return JSON.stringify({ body, meta: { path, alt, title: guideMetaTitle(locale, guide), description: g.description } });
}

function hubCards(locale: Locale, kind: HubKind, data: HardwareData): string {
  if (kind === 'cases') {
    return `<div class="cards">${data.cases
      .map((c) => {
        const d = c.dimensions_mm;
        return `<a class="card" href="${itemPath(locale, 'cases', c.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(caseCategory(locale, c.category))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(tr(locale, `${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm · ${fmt1(c.volume_liters)} L`, `${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm · ${fmt1(c.volume_liters)} L`))}<br>${esc(tr(locale, `GPU ≤ ${c.clearances_mm.max_gpu_length} mm · Cooler ≤ ${c.clearances_mm.max_cooler_height} mm`, `顯示卡 ≤ ${c.clearances_mm.max_gpu_length} mm · 散熱器 ≤ ${c.clearances_mm.max_cooler_height} mm`))}</p>
        <span class="card-meta">${esc(tr(locale, `${c.fan_slots.length} fan slots · ${c.radiator_mounts.length} radiator mounts →`, `${c.fan_slots.length} 個風扇槽位 · ${c.radiator_mounts.length} 個冷排安裝區 →`))}</span>
      </a>`;
      })
      .join('')}</div>`;
  }
  if (kind === 'coolers') {
    return `<div class="cards">${data.coolers
      .map((c) => {
        const fit = data.cases.filter((pc) => cleanMountFor(data, pc, c)).length;
        const spec = c.type === 'air'
          ? tr(locale, `${c.dimensions_mm.height_z} mm tall`, `高 ${c.dimensions_mm.height_z} mm`)
          : tr(locale, `${c.radiator_spec.size_mm} mm rad · ${c.radiator_spec.total_thickness_mm} mm total`, `${c.radiator_spec.size_mm} mm 冷排 · 總厚 ${c.radiator_spec.total_thickness_mm} mm`);
        return `<a class="card" href="${itemPath(locale, 'coolers', c.id)}">
        <div class="card-top"><span class="tag ${c.type === 'air' ? 'tag-air' : 'tag-aio'}">${esc(coolerStyle(locale, c.style))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(spec)}<br>${esc(tr(locale, `${c.cooling_spec.max_tdp_w} W TDP · ${fmtRes(c.cooling_spec.thermal_resistance_c_per_w)} °C/W`, `${c.cooling_spec.max_tdp_w} W TDP · ${fmtRes(c.cooling_spec.thermal_resistance_c_per_w)} °C/W`))}</p>
        <span class="card-meta">${esc(tr(locale, `Fits ${fit}/${data.cases.length} cases cleanly →`, `${fit}/${data.cases.length} 款機箱完全相容 →`))}</span>
      </a>`;
      })
      .join('')}</div>`;
  }
  if (kind === 'cpus') {
    return `<div class="cards">${data.cpus
      .map(
        (c) => `<a class="card" href="${itemPath(locale, 'cpus', c.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(c.socket)}</span><span class="pill pill-orange">${esc(tr(locale, `${c.power_w.stress} W stress`, `滿載 ${c.power_w.stress} W`))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(tr(locale, `Idle ${c.power_w.idle} W · gaming ${c.power_w.gaming} W · stress ${c.power_w.stress} W. Tj max ${c.thermal_spec.tj_max_c}°C.`, `待機 ${c.power_w.idle} W · 打機 ${c.power_w.gaming} W · 滿載 ${c.power_w.stress} W；Tj 上限 ${c.thermal_spec.tj_max_c}°C。`))}</p>
        <span class="card-meta">${esc(tr(locale, 'Power, cooler pairing & temps →', '功耗、散熱配對同溫度 →'))}</span>
      </a>`,
      )
      .join('')}</div>`;
  }
  return `<div class="cards">${data.gpus
    .map((g) => {
      const fit = data.cases.filter((c) => c.clearances_mm.max_gpu_length >= g.dimensions_mm.length).length;
      return `<a class="card" href="${itemPath(locale, 'gpus', g.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(g.architecture)}</span><span class="pill pill-orange">${esc(tr(locale, `${g.power_w.stress} W stress`, `滿載 ${g.power_w.stress} W`))}</span></div>
        <h3>${esc(g.name)}</h3>
        <p>${esc(tr(locale, `${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} slots · ${g.power_w.gaming} W gaming`, `長 ${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} 槽 · 打機 ${g.power_w.gaming} W`))}</p>
        <span class="card-meta">${esc(tr(locale, `Fits ${fit}/${data.cases.length} cases →`, `${fit}/${data.cases.length} 款機箱裝得落 →`))}</span>
      </a>`;
    })
    .join('')}</div>`;
}

function guidesCards(locale: Locale, guides: Guide[]): string {
  return `<div class="cards">${guides
    .map(
      (g) => `<a class="card" href="${guidePath(locale, g.slug)}">
      <div class="card-top"><span class="pill pill-cyan">${esc(GUIDE_CATEGORY_LABEL[g.category][locale])}</span><span class="pill">${esc(tr(locale, `${g.readMinutes} min`, `${g.readMinutes} 分鐘`))}</span></div>
      <h3>${esc(g[locale].title)}</h3>
      <p>${esc(g[locale].description)}</p>
      <span class="card-meta">${esc(tr(locale, 'Read guide →', '閱讀指南 →'))}</span>
    </a>`,
    )
    .join('')}</div>`;
}

function hubBody(locale: Locale, data: HardwareData, kind: HubKind): string {
  const info: Record<HubKind, { h1: [string, string]; lead: [string, string]; title: [string, string]; desc: [string, string] }> = {
    cases: {
      title: ['PC Case Database: 20 Cases Compared', '機箱資料庫：20 款機箱風道、限高與相容性'],
      desc: ['Browse 20 PC cases with GPU length limits, CPU cooler height clearance, fan slot counts, radiator mounts and full compatibility tables.', '瀏覽 20 款 PC 機箱嘅顯示卡限長、CPU 散熱器限高、風扇槽位、冷排安裝位同完整相容性表。'],
      h1: ['PC Case Database', '機箱資料庫'],
      lead: ['Every case in the simulator, from compact mATX boxes to dual-chamber showcases. Open any case for clearance tables, radiator mounts, GPU and cooler fit lists and a reference temperature estimate.', '模擬器收錄嘅所有機箱，由緊湊 mATX 到雙艙展示型都有。打開任何一款可以睇到空間表、冷排安裝位、GPU 同散熱器相容清單，以及參考溫度估算。'],
    },
    coolers: {
      title: ['CPU Cooler Database: 10 Air + 10 AIO Coolers', 'CPU 散熱器資料庫：10 風冷＋10 一體式水冷'],
      desc: ['Compare 20 CPU coolers by TDP rating, thermal resistance, height or radiator thickness, case compatibility and estimated CPU temperatures.', '比較 20 款 CPU 散熱器嘅 TDP 評級、熱阻、高度或冷排厚度、機箱相容性同 CPU 溫度估算。'],
      h1: ['CPU Cooler Database', 'CPU 散熱器資料庫'],
      lead: ['Ten air coolers and ten all-in-one liquid coolers with dimensions, TDP ratings, fan specs, case fit tables and estimated temperatures on three reference CPU loads.', '十款風冷同十款一體式水冷嘅尺寸、TDP 評級、風扇規格、機箱相容表，以及三個參考 CPU 負載嘅溫度估算。'],
    },
    cpus: {
      title: ['CPU Power & Cooling Database: 20 Processors', '處理器功耗與散熱資料庫：20 款 CPU'],
      desc: ['Compare 20 CPUs by socket, idle, gaming and stress power, Tj max, and estimated temperatures with air and 360 mm AIO coolers.', '比較 20 款 CPU 嘅插座、待機／打機／滿載功耗、Tj 上限，以及配風冷同 360 mm 水冷嘅溫度估算。'],
      h1: ['CPU Database', '處理器資料庫'],
      lead: ['Twenty AMD and Intel processors with the power profile and thermal data the simulator uses. Open any CPU to compare estimated temperatures across budget air, premium air and 360 mm AIO coolers.', '收錄 20 款 AMD 同 Intel 處理器，以及模擬器用嘅功耗同熱力數據。打開任何一款可以比較入門風冷、高階風冷同 360 mm 水冷嘅溫度估算。'],
    },
    gpus: {
      title: ['Graphics Card Database: Length, Power & Case Fit', '顯示卡資料庫：長度、功耗與機箱相容性'],
      desc: ['Compare 20 graphics cards by length, thickness, gaming and stress power, flow-through ratio and a live fit table for 20 PC cases.', '比較 20 款顯示卡嘅長度、厚度、打機同滿載功耗、吹透比例，以及 20 款機箱嘅即時相容表。'],
      h1: ['Graphics Card Database', '顯示卡資料庫'],
      lead: ['From 2-slot 1080p cards to 355 mm flagship models. Every GPU page lists dimensions, power, flow-through heat and which of the 20 cases fit with how much clearance.', '由兩槽 1080p 卡到 355 mm 旗艦型號，每張顯示卡頁面都列出尺寸、功耗、吹透熱比例，以及 20 款機箱邊款裝得落、仲剩幾多空間。'],
    },
  };
  const meta = info[kind];
  const path = hubPath(locale, kind);
  const alt = alternatePath(locale, path);
  const defaultHash = encodeShareHash(createDefaultConfig(data));
  const cta = simLink(locale, defaultHash);
  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL[kind][locale] },
  ])}
<article>
  <p class="kicker">${esc(KIND_LABEL[kind][locale])}</p>
  <h1>${esc(meta.h1[locale === 'en' ? 0 : 1])}</h1>
  <p class="lead">${esc(meta.lead[locale === 'en' ? 0 : 1])}</p>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →'))}</a>
    <a class="btn" href="${guidesHubPath(locale)}">${esc(tr(locale, 'Read the guides', '睇指南文章'))}</a>
  </div>
  <section class="section">
    ${hubCards(locale, kind, data)}
  </section>
  ${ctaBandHtml(locale, cta)}
</article>`;
  return JSON.stringify({ body, meta: { path, alt, title: `${meta.title[locale === 'en' ? 0 : 1]} · ${brandName(locale)}`, description: meta.desc[locale === 'en' ? 0 : 1] } });
}

function guidesHubBody(locale: Locale): string {
  const path = guidesHubPath(locale);
  const alt = alternatePath(locale, path);
  const title = tr(locale, 'PC Airflow & Cooling Guides', 'PC 風道與散熱指南');
  const desc = tr(
    locale,
    'Practical guides to PC case airflow, positive and negative pressure, AIO radiator placement, air-cooler direction, GPU flow-through heat and how the simulator works.',
    '實用 PC 風道同散熱指南：氣壓、正負壓、水冷冷排位置、風冷方向、GPU 吹透散熱，以及模擬器方法同限制。',
  );
  const categories: Array<{ id: Guide['category']; en: string; zh: string }> = [
    { id: 'basics', en: 'Airflow basics', zh: '風道入門' },
    { id: 'cooling', en: 'Cooling hardware', zh: '散熱硬件' },
    { id: 'method', en: 'Methodology', zh: '模型方法' },
  ];
  const groups = categories
    .map((cat) => {
      const list = GUIDES.filter((g) => g.category === cat.id);
      if (list.length === 0) return '';
      return `<section class="section">
    <h2 class="sec">${esc(tr(locale, cat.en, cat.zh))} <span class="sub">${list.length}</span></h2>
    ${guidesCards(locale, list)}
  </section>`;
    })
    .join('\n');
  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: tr(locale, 'Guides', '指南') },
  ])}
<article>
  <p class="kicker">${esc(tr(locale, 'Guides', '指南文章'))}</p>
  <h1>${esc(title)}</h1>
  <p class="lead">${esc(desc)}</p>
  ${groups}
  ${ctaBandHtml(locale, simPath(locale))}
</article>`;
  return JSON.stringify({ body, meta: { path, alt, title: `${title} · ${brandName(locale)}`, description: desc } });
}

function enLandingBody(data: HardwareData): string {
  const locale: Locale = 'en';
  const hash = encodeShareHash(createDefaultConfig(data));
  const path = '/en/';
  const alt = alternatePath(locale, path);
  const title = 'PC Airflow & Thermal Simulator — Real-time 2D CFD Airflow, Cooling & Clearance Check';
  const desc =
    'Free interactive PC build tool: real-time 2D CFD airflow heatmap, fan-layout advisor, plus temperature and clearance estimates for 20 cases, coolers, CPUs and GPUs.';
  const body = `${crumbsHtml([{ label: 'Home', href: '/en/' }, { label: 'PC Airflow & Thermal Simulator' }])}
<article>
  <p class="kicker">Free browser tool · English / 繁體中文</p>
  <h1>PC Airflow &amp; Thermal Simulator</h1>
  <p class="lead">Pick a case, CPU, cooler, GPU and fans, then watch a real-time 2D CFD heatmap and airflow particles react to every change. Get clearance warnings, a ranked fan-layout advisor and estimated CPU / GPU / RAM / case temperatures — free, no sign-up, runs entirely in your browser.</p>
  <div class="cta-row">
    <a class="btn btn-primary" href="/?lang=en#${hash}">Open the simulator (English) →</a>
    <a class="btn" href="/en/guides/">Read the guides</a>
    <a class="btn" href="/?page=about">About the project</a>
  </div>
  ${statsHtml([
    { label: 'Hardware entries', value: '80', note: '20 cases · 20 coolers · 20 CPUs · 20 GPUs' },
    { label: 'CFD method', value: '2D LBM', note: 'D2Q9 flow + D2Q5 temperature' },
    { label: 'Backends', value: 'WebGPU + CPU', note: 'automatic Web Worker fallback' },
    { label: 'Languages', value: 'EN / 繁中', note: 'every page and control' },
  ])}
  <section class="section">
    <h2 class="sec">Explore the hardware database</h2>
    <div class="link-grid">
      <a class="link-tile" href="/en/cases/"><strong>Cases (20)</strong><span>GPU length limits, cooler height clearance, fan slots, radiator mounts and fit tables.</span></a>
      <a class="link-tile" href="/en/coolers/"><strong>CPU coolers (10 air + 10 AIO)</strong><span>Height, radiator thickness, TDP rating, case compatibility and estimated CPU temperatures.</span></a>
      <a class="link-tile" href="/en/cpus/"><strong>CPUs (20)</strong><span>Socket, idle / gaming / stress power, Tj max and cooler pairing estimates.</span></a>
      <a class="link-tile" href="/en/gpus/"><strong>Graphics cards (20)</strong><span>Length, slots, power, flow-through ratio and which cases fit.</span></a>
    </div>
  </section>
  <section class="section">
    <h2 class="sec">Popular guides</h2>
    ${guidesCards(locale, GUIDES.slice(0, 4))}
  </section>
  <section class="section">
    <h2 class="sec">What is inside the simulator?</h2>
    <div class="panel prose">
      <ul>
        <li><strong>Real-time 2D CFD:</strong> a D2Q9 Lattice-Boltzmann flow field with Boussinesq buoyancy and a D2Q5 temperature field, solved in WebGPU compute (144 rows) or a CPU Web Worker (88 rows) fallback.</li>
        <li><strong>4-zone thermal model:</strong> pressure state, airflow derating, heat retention, dust-ingress index, estimated RAM temperature and up to 6 fan-layout suggestions.</li>
        <li><strong>Clearance checks:</strong> GPU length, air-cooler height, radiator size and thickness conflicts, glass-top mode and vertical GPU cases.</li>
        <li><strong>Share &amp; export:</strong> every build is encoded in the share link, and the diagnostic card exports as PNG.</li>
      </ul>
      <p>All numbers are model estimates for comparison and education — not laboratory measurements. Read <a href="/en/guides/how-the-simulator-works/">how the simulator works</a> for the full method and limitations.</p>
    </div>
  </section>
  ${ctaBandHtml(locale, `/?lang=en#${hash}`, 'Open the simulator', 'Loads the default build instantly. Click fans to cycle intake → exhaust → off, flip the air cooler direction, and watch the temperatures and CFD view update.')}
</article>`;
  return JSON.stringify({ body, meta: { path, alt, title, description: desc } });
}

// ---------------------------------------------------------------------------
// Site generation
// ---------------------------------------------------------------------------

export function generateSite(opts: GenerateOptions): GeneratedSite {
  const data = opts.data ?? hardwareData;
  const siteUrl = opts.siteUrl.replace(/\/+$/, '');
  const builtAt = opts.builtAt ?? new Date().toISOString().slice(0, 10);
  const thermalOf = thermalMemo();

  const files = new Map<string, string>();
  const pages: GeneratedPage[] = [];
  const sitemapEntries: Array<{ zhPath: string; enPath: string; changefreq: string; priority: string; lastmod: string }> = [];

  const fileFor = (urlPath: string): string => {
    const clean = urlPath.replace(/^\/+|\/+$/g, '');
    return clean === '' ? 'index.html' : `${clean}/index.html`;
  };
  const addRawPage = (locale: Locale, urlPath: string, html: string): void => {
    files.set(fileFor(urlPath), html);
    pages.push({ path: urlPath, locale, html });
  };
  const addPair = (
    zhPath: string,
    enPath: string,
    zhHtml: string,
    enHtml: string,
    changefreq: string,
    priority: string,
    lastmod: string = builtAt,
  ): void => {
    addRawPage('zh-HK', zhPath, zhHtml);
    addRawPage('en', enPath, enHtml);
    sitemapEntries.push({ zhPath, enPath, changefreq, priority, lastmod });
  };

  const titleSuffix = (locale: Locale, title: string): string => `${title} ${tr(locale, '·', '·')} ${brandName(locale)}`;

  /**
   * Render an item page from its parsed JSON payload (the body builders return a JSON string so
   * locale-specific metadata, FAQs and JSON-LD stay together in one place).
   */
  const addItemPage = (
    locale: Locale,
    parsed: {
      body: string;
      meta: {
        title: string;
        description: string;
        alt: string;
        path: string;
        kind: 'case' | 'cooler' | 'cpu' | 'gpu';
        name: string;
        brand: string;
        category?: string;
        faqs?: Array<{ q: string; a: string }>;
      };
    },
    siteUrlArg: string,
  ): string => {
    const m = parsed.meta;
    const canonical = `${siteUrlArg}${m.path}`;
    const homeUrl = `${siteUrlArg}${homePath(locale)}`;
    const hubForKind: Record<string, { hub: string; label: string }> = {
      case: { hub: hubPath(locale, 'cases'), label: KIND_LABEL.cases[locale] },
      cooler: { hub: hubPath(locale, 'coolers'), label: KIND_LABEL.coolers[locale] },
      cpu: { hub: hubPath(locale, 'cpus'), label: KIND_LABEL.cpus[locale] },
      gpu: { hub: hubPath(locale, 'gpus'), label: KIND_LABEL.gpus[locale] },
    };
    const hub = hubForKind[m.kind];
    const graph: unknown[] = [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: m.name,
        brand: { '@type': 'Brand', name: m.brand },
        category: m.kind === 'case' ? 'Computer case' : m.kind === 'cooler' ? 'CPU cooler' : m.kind === 'cpu' ? 'Processor' : 'Graphics card',
        description: m.description,
        url: canonical,
        image: `${siteUrlArg}/og-image.png`,
      },
      breadcrumbJsonLd([
        { name: brandName(locale), url: homeUrl },
        { name: hub.label, url: `${siteUrlArg}${hub.hub}` },
        { name: m.name, url: canonical },
      ]),
    ];
    if (m.faqs && m.faqs.length > 0) graph.push(faqJsonLd(m.faqs, locale));
    return renderPage({
      locale,
      path: m.path,
      altPath: m.alt,
      title: titleSuffix(locale, m.title),
      description: m.description,
      ogType: 'article',
      jsonLd: graph,
      body: parsed.body,
      siteUrl: siteUrlArg,
    });
  };

  // ---- Hardware item pages ---------------------------------------------------
  for (const kind of HUB_KINDS) {
    const list: Array<PcCase | Cooler | Cpu | Gpu> =
      kind === 'cases' ? data.cases : kind === 'coolers' ? data.coolers : kind === 'cpus' ? data.cpus : data.gpus;
    for (const item of list) {
      const zhParsed = JSON.parse(
        kind === 'cases'
          ? caseBody('zh-HK', data, thermalOf, item as PcCase)
          : kind === 'coolers'
            ? coolerBody('zh-HK', data, thermalOf, item as Cooler)
            : kind === 'cpus'
              ? cpuBody('zh-HK', data, thermalOf, item as Cpu)
              : gpuBody('zh-HK', data, thermalOf, item as Gpu),
      );
      const enParsed = JSON.parse(
        kind === 'cases'
          ? caseBody('en', data, thermalOf, item as PcCase)
          : kind === 'coolers'
            ? coolerBody('en', data, thermalOf, item as Cooler)
            : kind === 'cpus'
              ? cpuBody('en', data, thermalOf, item as Cpu)
              : gpuBody('en', data, thermalOf, item as Gpu),
      );
      const zhHtml = addItemPage('zh-HK', zhParsed, siteUrl);
      const enHtml = addItemPage('en', enParsed, siteUrl);
      addPair(itemPath('zh-HK', kind, item.id), itemPath('en', kind, item.id), zhHtml, enHtml, 'monthly', '0.7');
    }
  }

  // ---- Guides -----------------------------------------------------------------
  for (const guide of GUIDES) {
    for (const locale of LOCALES) {
      const parsed = JSON.parse(guideBody(locale, data, guide));
      const m = parsed.meta;
      const canonical = `${siteUrl}${m.path}`;
      const ld: unknown[] = [
        {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: guide[locale].title,
          description: guide[locale].description,
          inLanguage: locale === 'en' ? 'en' : 'zh-HK',
          datePublished: guide.updated,
          dateModified: guide.updated,
          author: { '@type': 'Organization', name: brandName(locale), url: siteUrl + homePath(locale) },
          publisher: { '@type': 'Organization', name: brandName(locale), logo: { '@type': 'ImageObject', url: `${siteUrl}/icons/icon-512.png` } },
          mainEntityOfPage: canonical,
          image: `${siteUrl}/og-image.png`,
        },
        breadcrumbJsonLd([
          { name: brandName(locale), url: siteUrl + homePath(locale) },
          { name: tr(locale, 'Guides', '指南'), url: siteUrl + guidesHubPath(locale) },
          { name: guide[locale].title, url: canonical },
        ]),
        faqJsonLd(guide[locale].faqs, locale),
      ];
      addRawPage(
        locale,
        m.path,
        renderPage({
          locale,
          path: m.path,
          altPath: m.alt,
          title: m.title,
          description: m.description,
          ogType: 'article',
          jsonLd: ld,
          body: parsed.body,
          siteUrl,
        }),
      );
    }
    sitemapEntries.push({
      zhPath: guidePath('zh-HK', guide.slug),
      enPath: guidePath('en', guide.slug),
      changefreq: 'monthly',
      priority: '0.8',
      lastmod: guide.updated > builtAt ? builtAt : builtAt,
    });
  }

  // ---- Hubs & English landing ------------------------------------------------
  for (const kind of HUB_KINDS) {
    const zh = JSON.parse(hubBody('zh-HK', data, kind));
    const en = JSON.parse(hubBody('en', data, kind));
    const hubLd = (locale: Locale, path: string) => [
      breadcrumbJsonLd([
        { name: brandName(locale), url: siteUrl + homePath(locale) },
        { name: KIND_LABEL[kind][locale], url: siteUrl + path },
      ]),
    ];
    const zhHtml = renderPage({
      locale: 'zh-HK',
      path: zh.meta.path,
      altPath: zh.meta.alt,
      title: zh.meta.title,
      description: zh.meta.description,
      ogType: 'website',
      jsonLd: hubLd('zh-HK', zh.meta.path),
      body: zh.body,
      siteUrl,
    });
    const enHtml = renderPage({
      locale: 'en',
      path: en.meta.path,
      altPath: en.meta.alt,
      title: en.meta.title,
      description: en.meta.description,
      ogType: 'website',
      jsonLd: hubLd('en', en.meta.path),
      body: en.body,
      siteUrl,
    });
    addPair(hubPath('zh-HK', kind), hubPath('en', kind), zhHtml, enHtml, 'weekly', '0.8');
  }
  {
    const zh = JSON.parse(guidesHubBody('zh-HK'));
    const en = JSON.parse(guidesHubBody('en'));
    const zhHtml = renderPage({
      locale: 'zh-HK',
      path: zh.meta.path,
      altPath: zh.meta.alt,
      title: zh.meta.title,
      description: zh.meta.description,
      ogType: 'website',
      jsonLd: [breadcrumbJsonLd([{ name: brandName('zh-HK'), url: `${siteUrl}/` }, { name: '指南', url: `${siteUrl}/guides/` }])],
      body: zh.body,
      siteUrl,
    });
    const enHtml = renderPage({
      locale: 'en',
      path: en.meta.path,
      altPath: en.meta.alt,
      title: en.meta.title,
      description: en.meta.description,
      ogType: 'website',
      jsonLd: [breadcrumbJsonLd([{ name: brandName('en'), url: `${siteUrl}/en/` }, { name: 'Guides', url: `${siteUrl}/en/guides/` }])],
      body: en.body,
      siteUrl,
    });
    addPair(guidesHubPath('zh-HK'), guidesHubPath('en'), zhHtml, enHtml, 'weekly', '0.8');
  }
  {
    // English landing page (/en/); the zh-HK home is the SPA at /.
    const en = JSON.parse(enLandingBody(data));
    const enHtml = renderPage({
      locale: 'en',
      path: '/en/',
      altPath: '/',
      title: en.meta.title,
      description: en.meta.description,
      ogType: 'website',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'PC Airflow & Thermal Simulator',
          url: `${siteUrl}/en/`,
          inLanguage: 'en',
          description: en.meta.description,
          isPartOf: { '@type': 'WebSite', name: brandName('en'), url: `${siteUrl}/` },
        },
      ],
      body: en.body,
      siteUrl,
    });
    addRawPage('en', '/en/', enHtml);
    sitemapEntries.unshift({ zhPath: '/', enPath: '/en/', changefreq: 'weekly', priority: '1.0', lastmod: builtAt });
  }

  // ---- sitemap.xml (with hreflang alternates) & robots.txt --------------------
  const altLinks = (zhUrl: string, enUrl: string): string =>
    [
      `    <xhtml:link rel="alternate" hreflang="zh-HK" href="${esc(zhUrl)}" />`,
      `    <xhtml:link rel="alternate" hreflang="en" href="${esc(enUrl)}" />`,
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(zhUrl)}" />`,
    ].join('\n');
  const urlBlock = (loc: string, d: (typeof sitemapEntries)[number], zhUrl: string, enUrl: string): string =>
    [
      '  <url>',
      `    <loc>${esc(loc)}</loc>`,
      `    <lastmod>${d.lastmod}</lastmod>`,
      `    <changefreq>${d.changefreq}</changefreq>`,
      `    <priority>${d.priority}</priority>`,
      altLinks(zhUrl, enUrl),
      '  </url>',
    ].join('\n');
  const sitemapParts: string[] = [];
  for (const e of sitemapEntries) {
    const zhUrl = `${siteUrl}${e.zhPath}`;
    const enUrl = `${siteUrl}${e.enPath}`;
    sitemapParts.push(urlBlock(zhUrl, e, zhUrl, enUrl));
    sitemapParts.push(urlBlock(enUrl, e, zhUrl, enUrl));
  }
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemapParts.join('\n')}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

  files.set('sitemap.xml', sitemap);
  files.set('robots.txt', robots);

  const items = (data.cases.length + data.coolers.length + data.cpus.length + data.gpus.length) * 2;
  const hubs = HUB_KINDS.length * 2 + 2 + 1; // 4 hubs ×2 langs + guides hubs ×2 + /en/ landing
  return {
    pages,
    files,
    sitemap,
    robots,
    stats: { pages: pages.length, items, guides: GUIDES.length * 2, hubs },
  };
}

export function writeSite(site: GeneratedSite, outDir: string): void {
  for (const [rel, content] of site.files) {
    const target = resolve(outDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, 'utf8');
  }
}
