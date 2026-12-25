import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fanLabel } from '../../src/i18n/translations.ts';
import { hardwareData, type HardwareData } from '../../src/data/index.ts';
import type {
  AioCooler,
  AirCooler,
  Cooler,
  Cpu,
  FanModel,
  FanSlot,
  Gpu,
  LoadMode,
  Locale,
  PcCase,
  Psu,
  SimConfig,
  ThermalResult,
} from '../../src/types/hardware.ts';
import { buildSelectedPartOffer, type HardwareOfferCategory } from '../../src/config/hardwareOffers.ts';
import { changeCase, changeCooler, createDefaultConfig, resolveBuild, sanitizeConfig } from '../../src/engine/build.ts';
import { computeThermal } from '../../src/engine/thermalCalc.ts';
import { evaluateRadiatorMounts } from '../../src/engine/compatibility.ts';
import { encodeShareHash } from '../../src/utils/shareState.ts';
import { GUIDES, GUIDE_CATEGORY_LABEL, getGuide, type Guide } from './guides.ts';
import {
  KIND_KICKER,
  KIND_LABEL,
  KIND_LABEL_SHORT,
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
  itemPath,
  renderPage,
  simLink,
  simPath,
  tableHtml,
  tr,
  type HubKind,
} from './html.ts';
import { LOCALES, LOCALE_HTML_LANG, LOCALE_PREFIX, localizeContentPath } from '../../src/i18n/locales.ts';

/**
 * Static SEO content generator: 120 hardware profile pages (20 cases, 20 coolers, 20 CPUs, 20 GPUs,
 * 20 case fans, 20 PSUs) + editorial guides + hub pages, each in 4 locales — English (default root paths),
 * zh-HK (/zh-HK/...), ja (/ja/...), ko (/ko/...) — wired together with internal links, hreflang
 * alternates, JSON-LD, sitemap entries, Amazon Associates purchase links (via HARDWARE_OFFERS) and
 * simulator deep links preloaded with share hashes.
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

const HUB_KINDS: HubKind[] = ['cases', 'coolers', 'cpus', 'gpus', 'fans', 'psus'];

/** 4-language literal map (en is the default locale). */
type L4 = Record<Locale, string>;
const pick = (locale: Locale, m: L4): string => m[locale];
/** Localised path of an English-rooted path for the given locale (for the 4-locale page loop). */
const localePath = (enPath: string, locale: Locale): string => (locale === 'en' ? enPath : localizeContentPath(enPath, 'en', locale));

const fmt = (n: number, digits = 0): string => n.toFixed(digits);
const fmt1 = (n: number): string => n.toFixed(1);
const fmtRes = (n: number): string => n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
const round = (n: number): number => Math.round(n);

// ---------------------------------------------------------------------------
// Translation helpers
// ---------------------------------------------------------------------------

function zoneName(locale: Locale, zone: string): string {
  const map: Record<string, L4> = {
    top: { en: 'Top', 'zh-HK': '頂部', ja: 'トップ', ko: '상단' },
    side: { en: 'Side', 'zh-HK': '側面', ja: 'サイド', ko: '측면' },
    bottom: { en: 'Bottom', 'zh-HK': '底部', ja: 'ボトム', ko: '하단' },
    front: { en: 'Front', 'zh-HK': '前面', ja: 'フロント', ko: '전면' },
    rear: { en: 'Rear', 'zh-HK': '機尾', ja: 'リア', ko: '후면' },
  };
  return pick(locale, map[zone] ?? { en: zone, 'zh-HK': zone, ja: zone, ko: zone });
}

function slotLabel(locale: Locale, slot: FanSlot): string {
  return fanLabel(locale, slot);
}

const CASE_CATEGORY: Record<string, L4> = {
  dual_chamber: { en: 'Dual-chamber', 'zh-HK': '雙艙式', ja: 'デュアルチャンバー', ko: '듀얼 챔버' },
  airflow_mid_tower: { en: 'Airflow mid-tower', 'zh-HK': '風道中塔', ja: 'エアフロー ミドルタワー', ko: '에어플로 미드타워' },
  compact_matx: { en: 'Compact mATX', 'zh-HK': '緊湊 mATX', ja: 'コンパクト mATX', ko: '컴팩트 mATX' },
  panoramic_mid_tower: { en: 'Panoramic mid-tower', 'zh-HK': '全景中塔', ja: 'パノラミック ミドルタワー', ko: '파노라마 미드타워' },
  showcase_full_tower: { en: 'Showcase full-tower', 'zh-HK': '展示型全塔', ja: 'ショーケース フルタワー', ko: '쇼케이스 풀타워' },
};

function caseCategory(locale: Locale, category: string): string {
  const pretty = category.replace(/_/g, ' ');
  return pick(locale, CASE_CATEGORY[category] ?? { en: pretty, 'zh-HK': pretty, ja: pretty, ko: pretty });
}

const COOLER_STYLE: Record<string, L4> = {
  dual_tower: { en: 'Dual-tower air', 'zh-HK': '雙塔風冷', ja: '双塔空冷', ko: '듀얼 타워 공랭' },
  single_tower: { en: 'Single-tower air', 'zh-HK': '單塔風冷', ja: '単塔空冷', ko: '싱글 타워 공랭' },
  aio_240: { en: '240 mm AIO', 'zh-HK': '240 mm 一體式水冷', ja: '240 mm AIO', ko: '240 mm AIO' },
  aio_280: { en: '280 mm AIO', 'zh-HK': '280 mm 一體式水冷', ja: '280 mm AIO', ko: '280 mm AIO' },
  aio_360: { en: '360 mm AIO', 'zh-HK': '360 mm 一體式水冷', ja: '360 mm AIO', ko: '360 mm AIO' },
  aio_420: { en: '420 mm AIO', 'zh-HK': '420 mm 一體式水冷', ja: '420 mm AIO', ko: '420 mm AIO' },
};

function coolerStyle(locale: Locale, style: string): string {
  const pretty = style.replace(/_/g, ' ');
  return pick(locale, COOLER_STYLE[style] ?? { en: pretty, 'zh-HK': pretty, ja: pretty, ko: pretty });
}

const LOAD_NAME: Record<LoadMode, L4> = {
  idle: { en: 'Idle', 'zh-HK': '待機', ja: 'アイドル', ko: '아이들' },
  gaming: { en: 'Gaming', 'zh-HK': '打機', ja: 'ゲーミング', ko: '게이밍' },
  stress: { en: 'Stress', 'zh-HK': '滿載', ja: 'ストレス', ko: '스트레스' },
};
const loadName = (locale: Locale, load: LoadMode): string => LOAD_NAME[load][locale];

function tempBadge(locale: Locale, tempC: number, tjMax: number, throttled: boolean): string {
  if (throttled) {
    return `<span class="t-no">${esc(
      tr(
        locale,
        `Tj max ${tjMax}°C — throttling`,
        `觸及 ${tjMax}°C 上限，會降頻`,
        `Tj 上限 ${tjMax}°C — スロットリング`,
        `Tj 최대 ${tjMax}°C — 스로틀링`,
      ),
    )}</span>`;
  }
  const headroom = Math.max(0, tjMax - tempC);
  return `<span class="t-fit">${esc(
    tr(
      locale,
      `${fmt(headroom)}°C below Tj max`,
      `距上限 ${fmt(headroom)}°C`,
      `Tj 上限まで ${fmt(headroom)}°C`,
      `Tj 최대까지 ${fmt(headroom)}°C`,
    ),
  )}</span>`;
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
      <span class="card-meta">${esc(tr(locale, `${g.readMinutes} min read →`, `閱讀約 ${g.readMinutes} 分鐘 →`, `約 ${g.readMinutes} 分で読了 →`, `약 ${g.readMinutes}분 읽기 →`))}</span>
    </a>`,
    )
    .join('')}</div>
</section>`;
}

function chipsHtml(items: Array<{ href: string; label: string }>): string {
  return `<div class="chip-row">${items.map((it) => `<a class="chip" href="${it.href}">${esc(it.label)}</a>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Amazon Associates purchase blocks (reuse HARDWARE_OFFERS via hardwareOffers.ts)
// Links are direct amazon.com URLs with the public tracking ID, rel="sponsored nofollow
// noopener noreferrer", target="_blank", and never show prices / stock.
// ---------------------------------------------------------------------------

type OfferPart = { category: HardwareOfferCategory; id: string; name: string };

function hubForOfferCategory(category: HardwareOfferCategory): HubKind {
  switch (category) {
    case 'case':
      return 'cases';
    case 'cooler':
      return 'coolers';
    case 'cpu':
      return 'cpus';
    case 'gpu':
      return 'gpus';
    case 'fan':
      return 'fans';
    default:
      return 'psus';
  }
}

function findOfferPart(data: HardwareData, id: string): OfferPart | null {
  const pcCase = data.cases.find((x) => x.id === id);
  if (pcCase) return { category: 'case', id: pcCase.id, name: pcCase.name };
  const cooler = data.coolers.find((x) => x.id === id);
  if (cooler) return { category: 'cooler', id: cooler.id, name: cooler.name };
  const cpu = data.cpus.find((x) => x.id === id);
  if (cpu) return { category: 'cpu', id: cpu.id, name: cpu.name };
  const gpu = data.gpus.find((x) => x.id === id);
  if (gpu) return { category: 'gpu', id: gpu.id, name: gpu.name };
  const fan = data.fans.find((x) => x.id === id);
  if (fan) return { category: 'fan', id: fan.id, name: fan.name };
  const psu = data.psus.find((x) => x.id === id);
  if (psu) return { category: 'psu', id: psu.id, name: psu.name };
  return null;
}

function affiliateDisclosure(locale: Locale): string {
  return tr(
    locale,
    'As an Amazon Associate I earn from qualifying purchases.',
    '作為 Amazon Associate，我哋會從合資格購買中賺取佣金。',
    'Amazon のアソシエイトとして、適格な購入から手数料を得ることがあります。',
    'Amazon 어소시에이트로서 적격 구매 시 수수료를 받을 수 있습니다.',
  );
}

function buyButtonHtml(
  locale: Locale,
  category: HardwareOfferCategory,
  id: string,
  name: string,
  small = false,
): string {
  const offer = buildSelectedPartOffer(category, id, name);
  if (!offer) return '';
  const label =
    offer.kind === 'product'
      ? tr(locale, 'Buy on Amazon', '喺 Amazon 買', 'Amazon で購入', 'Amazon에서 구매')
      : tr(locale, 'View on Amazon', '喺 Amazon 睇下', 'Amazon で見る', 'Amazon에서 보기');
  return `<a class="btn btn-buy${small ? ' btn-sm' : ''}" href="${esc(offer.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer" data-buy-link="${category}" data-buy-kind="${offer.kind}" data-buy-id="${esc(id)}">${esc(label)} ↗</a>`;
}

function buyBoxHtml(locale: Locale, category: HardwareOfferCategory, id: string, name: string): string {
  const offer = buildSelectedPartOffer(category, id, name);
  if (!offer) return '';
  const btn = buyButtonHtml(locale, category, id, name);
  const note = tr(
    locale,
    'Affiliate link (sponsored) — opens Amazon in a new tab. Price and availability are shown on Amazon.',
    '聯盟連結（贊助）——會喺新分頁開 Amazon；價錢同庫存以 Amazon 為準。',
    'アフィリエイトリンク（スポンサー）— Amazon を新しいタブで開きます。価格と在庫は Amazon でご確認ください。',
    '어필리에이트 링크(스폰서) — 새 탭에서 Amazon을 엽니다. 가격과 재고는 Amazon에서 확인하세요.',
  );
  return `<section class="buy-box" data-buy-box data-buy-id="${esc(id)}">
  <div class="buy-box-copy">
    <p class="buy-kicker">${esc(tr(locale, 'Where to buy', '邊度買', '購入先', '구매처'))}</p>
    <h2 class="buy-name">${esc(name)}</h2>
    <p class="buy-note">${esc(note)} <span class="buy-merchant">${esc(offer.merchant)}</span></p>
  </div>
  ${btn}
</section>
<p class="affiliate-note">${esc(affiliateDisclosure(locale))}</p>`;
}

function inlineBuy(locale: Locale, category: HardwareOfferCategory, id: string, name: string): string {
  const offer = buildSelectedPartOffer(category, id, name);
  if (!offer) return '—';
  const label = tr(locale, 'Buy ↗', '選購 ↗', '購入 ↗', '구매 ↗');
  return `<a class="buy-inline" href="${esc(offer.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer" data-buy-link="${category}" data-buy-kind="${offer.kind}" data-buy-id="${esc(id)}">${esc(label)}</a>`;
}

/** Contextual hardware boxes at the end of each guide (2–3 relevant, buyable parts). */
const GUIDE_HARDWARE: Record<string, string[]> = {
  'case-airflow-basics': ['lian_li_o11_vision_compact', 'fractal_design_north', 'arctic_p12_pwm_pst'],
  'positive-vs-negative-pressure': ['arctic_p12_pwm_pst', 'noctua_nf_a12x25_pwm', 'lian_li_o11_vision_compact'],
  'aio-radiator-placement': ['arctic_lf3_360', 'lian_li_hydroshift_360', 'corsair_titan_360_rx'],
  'air-cooler-direction-and-clearance': ['noctua_nh_d15_g2', 'thermalright_ps120_se', 'bequiet_dark_rock_elite'],
  'gpu-flow-through-and-case-airflow': ['rtx_5080', 'lian_li_o11_vision_compact', 'lian_li_lancool_217'],
  'glass-top-vs-mesh-top': ['lian_li_o11_vision_compact', 'lian_li_lancool_216', 'arctic_p12_pwm_pst'],
  'fan-count-rpm-and-noise-tradeoff': ['noctua_nf_a12x25_pwm', 'arctic_p12_pwm_pst', 'arctic_p12_max'],
  'how-the-simulator-works': ['lian_li_o11_vision_compact', 'arctic_lf3_360', 'corsair_rm850x'],
};

function relatedHardwareHtml(locale: Locale, data: HardwareData, ids: string[]): string {
  const parts = ids.map((id) => findOfferPart(data, id)).filter((p): p is OfferPart => !!p);
  const cards = parts
    .map((p) => {
      const btn = buyButtonHtml(locale, p.category, p.id, p.name, true);
      if (!btn) return '';
      return `<div class="buy-card">
      <a class="buy-card-name" href="${itemPath(locale, hubForOfferCategory(p.category), p.id)}">${esc(p.name)}</a>
      ${btn}
    </div>`;
    })
    .filter(Boolean);
  if (cards.length === 0) return '';
  return `<section class="section" data-related-hardware>
  <h2 class="sec">${esc(tr(locale, 'Related hardware', '相關硬件', '関連ハードウェア', '관련 하드웨어'))}</h2>
  <div class="buy-grid">${cards.join('')}</div>
  <p class="affiliate-note">${esc(affiliateDisclosure(locale))}</p>
</section>`;
}

// ---------------------------------------------------------------------------
// Case pages
// ---------------------------------------------------------------------------

function gpuFitCell(locale: Locale, pcCase: PcCase, gpu: Gpu): string {
  const remaining = pcCase.clearances_mm.max_gpu_length - gpu.dimensions_mm.length;
  if (remaining < 0) return `<span class="t-no">${esc(tr(locale, `✗ exceeds by ${-remaining} mm`, `✗ 超出 ${-remaining} mm`, `✗ ${-remaining} mm 超過`, `✗ ${-remaining} mm 초과`))}</span>`;
  if (remaining < 10) return `<span class="t-tight">${esc(tr(locale, `△ ${remaining} mm left (tight)`, `△ 剩 ${remaining} mm（緊湊）`, `△ 残り ${remaining} mm（タイト）`, `△ ${remaining} mm 남음(빡빡함)`))}</span>`;
  return `<span class="t-fit">${esc(tr(locale, `✓ fits — ${remaining} mm left`, `✓ 裝得落，剩 ${remaining} mm`, `✓ 取り付け可 — 残り ${remaining} mm`, `✓ 장착 가능 — ${remaining} mm 남음`))}</span>`;
}

function coolerFitCell(locale: Locale, pcCase: PcCase, cooler: Cooler): string {
  if (cooler.type === 'air') {
    const remaining = pcCase.clearances_mm.max_cooler_height - cooler.dimensions_mm.height_z;
    if (remaining >= 0) return `<span class="t-fit">${esc(tr(locale, `✓ fits — ${remaining} mm left`, `✓ 裝得落，剩 ${remaining} mm`, `✓ 取り付け可 — 残り ${remaining} mm`, `✓ 장착 가능 — ${remaining} mm 남음`))}</span>`;
    return `<span class="t-no">${esc(tr(locale, `✗ exceeds by ${-remaining} mm`, `✗ 超出 ${-remaining} mm`, `✗ ${-remaining} mm 超過`, `✗ ${-remaining} mm 초과`))}</span>`;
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
    `${pcCase.name}：エアフロー・クリアランス・ファンスロット`,
    `${pcCase.name}: 공기흐름, 간격 및 팬 슬롯`,
  );
}

function caseDescription(locale: Locale, pcCase: PcCase): string {
  const d = pcCase.dimensions_mm;
  const slots = pcCase.fan_slots.length;
  return tr(
    locale,
    `${pcCase.name} (${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm, ${fmt1(pcCase.volume_liters)} L): up to ${pcCase.clearances_mm.max_gpu_length} mm GPU, ${pcCase.clearances_mm.max_cooler_height} mm CPU cooler, ${slots} fan slots. Radiator mounts, GPU/cooler fit tables and estimated temperatures.`,
    `${pcCase.name}（${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm，${fmt1(pcCase.volume_liters)} L）：顯示卡限長 ${pcCase.clearances_mm.max_gpu_length} mm、CPU 散熱器限高 ${pcCase.clearances_mm.max_cooler_height} mm、${slots} 個風扇槽位。睇齊冷排安裝位、GPU／散熱器相容表同溫度估算。`,
    `${pcCase.name}（${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm、${fmt1(pcCase.volume_liters)} L）：GPU 最大長 ${pcCase.clearances_mm.max_gpu_length} mm、CPU クーラー最大高 ${pcCase.clearances_mm.max_cooler_height} mm、ファンスロット ${slots}。ラジエーター取り付け位置、GPU／クーラー適合表、推定温度を掲載。`,
    `${pcCase.name} (${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm, ${fmt1(pcCase.volume_liters)} L): GPU 최대 ${pcCase.clearances_mm.max_gpu_length} mm, CPU 쿨러 최대 ${pcCase.clearances_mm.max_cooler_height} mm, 팬 슬롯 ${slots}개. 라디에이터 장착 위치, GPU/쿨러 호환 표와 추정 온도를 확인하세요.`,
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
      `いいえ。取り付け可能な最大は ${maxSize} mm ラジエーターのため、360 mm AIO は取り付けできません。`,
      `아니요. 최대 ${maxSize} mm 라디에이터까지 지원하므로 360 mm AIO는 장착할 수 없습니다.`,
    );
  } else {
    const parts = mounts360.map((m) => `${zoneName(locale, m.zone)} (≤ ${m.max_thickness_mm} mm)`);
    const lf3 = data.coolers.find((c) => c.id === 'arctic_lf3_360') as AioCooler;
    const clean = evaluateRadiatorMounts(pcCase, lf3, false).filter((o) => o.available && o.over_mm <= 0).map((o) => zoneName(locale, o.zone));
    aio360 = tr(
      locale,
      `Yes — 360 mm mounts: ${parts.join(', ')}. A 63 mm-thick Arctic Liquid Freezer III 360 fits cleanly at: ${clean.length > 0 ? clean.join(', ') : 'no mount without a thickness warning'}.`,
      `支援 360 mm 冷排安裝位：${parts.join('、')}。以 63 mm 總厚度嘅 Arctic Liquid Freezer III 360 為例，完全符合厚度限制嘅位置：${clean.length > 0 ? clean.join('、') : '冇（會有厚度警告）'}。`,
      `はい — 360 mm 取り付け位置：${parts.join('、')}。厚さ 63 mm の Arctic Liquid Freezer III 360 が干渉なく取り付けられる位置：${clean.length > 0 ? clean.join('、') : '厚さ警告なしの取り付け位置なし'}。`,
      `네 — 360 mm 장착 위치: ${parts.join(', ')}. 두께 63 mm인 Arctic Liquid Freezer III 360이 간섭 없이 장착되는 위치: ${clean.length > 0 ? clean.join(', ') : '두께 경고 없는 장착 위치 없음'}.`,
    );
  }

  const faqs = [
    {
      q: tr(locale, `Does the RTX 5090 fit in the ${pcCase.name}?`, `${pcCase.name} 裝得落 RTX 5090 嗎？`, `RTX 5090 は ${pcCase.name} に取り付けられますか？`, `RTX 5090이 ${pcCase.name}에 장착되나요?`),
      a:
        gpuFit >= 0
          ? tr(
              locale,
              `Yes. The ${pcCase.name} allows graphics cards up to ${maxGpu} mm long; the RTX 5090 is ${gpu5090.dimensions_mm.length} mm, leaving ${gpuFit} mm to spare.`,
              `裝得落。${pcCase.name} 顯示卡限長 ${maxGpu} mm，RTX 5090 長 ${gpu5090.dimensions_mm.length} mm，仲剩 ${gpuFit} mm。`,
              `はい。${pcCase.name} の GPU 最大長は ${maxGpu} mm、RTX 5090 は ${gpu5090.dimensions_mm.length} mm なので ${gpuFit} mm の余裕があります。`,
              `네. ${pcCase.name}의 GPU 최대 길이는 ${maxGpu} mm이고 RTX 5090은 ${gpu5090.dimensions_mm.length} mm이므로 ${gpuFit} mm 여유가 있습니다.`,
            )
          : tr(
              locale,
              `No. The ${pcCase.name} allows up to ${maxGpu} mm, while the RTX 5090 is ${gpu5090.dimensions_mm.length} mm — ${-gpuFit} mm too long.`,
              `裝唔落。${pcCase.name} 限長 ${maxGpu} mm，RTX 5090 長 ${gpu5090.dimensions_mm.length} mm，超出 ${-gpuFit} mm。`,
              `いいえ。${pcCase.name} の上限は ${maxGpu} mm、RTX 5090 は ${gpu5090.dimensions_mm.length} mm で ${-gpuFit} mm 超過しています。`,
              `아니요. ${pcCase.name}의 한계는 ${maxGpu} mm이며 RTX 5090은 ${gpu5090.dimensions_mm.length} mm로 ${-gpuFit} mm 초과합니다.`,
            ),
    },
    {
      q: tr(locale, `What is the maximum CPU cooler height in the ${pcCase.name}?`, `${pcCase.name} 的 CPU 散熱器限高是多少？`, `${pcCase.name} の CPU クーラー最大高は？`, `${pcCase.name}의 CPU 쿨러 최대 높이는?`),
      a: tr(
        locale,
        `${maxCool} mm. For reference, the Noctua NH-D15 G2 is ${nh.dimensions_mm.height_z} mm tall, so it ${nhFit >= 0 ? `fits with ${nhFit} mm to spare` : `is ${-nhFit} mm too tall`}.`,
        `${maxCool} mm。以 Noctua NH-D15 G2（高 ${nh.dimensions_mm.height_z} mm）為例，${nhFit >= 0 ? `裝得落，仲剩 ${nhFit} mm` : `超出 ${-nhFit} mm`}。`,
        `${maxCool} mm。参考として Noctua NH-D15 G2 は ${nh.dimensions_mm.height_z} mm なので、${nhFit >= 0 ? `${nhFit} mm の余裕で取り付け可能` : `${-nhFit} mm 高すぎます`}。`,
        `${maxCool} mm. 참고로 Noctua NH-D15 G2는 ${nh.dimensions_mm.height_z} mm이므로 ${nhFit >= 0 ? `${nhFit} mm 여유로 장착 가능` : `${-nhFit} mm 더 높습니다`}.`,
      ),
    },
    {
      q: tr(locale, `Does the ${pcCase.name} support a 360 mm liquid cooler?`, `${pcCase.name} 支援 360 mm 一體式水冷嗎？`, `${pcCase.name} は 360 mm 水冷クーラーに対応しますか？`, `${pcCase.name}은(는) 360 mm 수랭 쿨러를 지원하나요?`),
      a: aio360,
    },
  ];
  if (pcCase.layout.supports_top_glass_mode) {
    faqs.push({
      q: tr(locale, `Can I use a glass top panel on the ${pcCase.name}?`, `${pcCase.name} 可以用玻璃頂面板嗎？`, `${pcCase.name} でガラストップパネルは使えますか？`, `${pcCase.name}에서 강화유리 상단 패널을 사용할 수 있나요?`),
      a: tr(
        locale,
        'Yes. Glass-top mode disables every top fan slot and top radiator mount; the simulator automatically remounts an AIO to the best remaining position and shows the temperature impact.',
        '可以。玻璃頂模式會停用所有頂部風扇槽位同頂部冷排安裝位；模擬器會自動將水冷排改掛去最佳剩餘位置，並顯示對溫度嘅影響。',
      ),
    });
  }
  if (pcCase.layout.vertical_gpu_only) {
    faqs.push({
      q: tr(locale, `Does the ${pcCase.name} support vertical graphics card mounting?`, `${pcCase.name} 支援豎裝顯示卡嗎？`, `${pcCase.name} は垂直 GPU 取り付けに対応していますか？`, `${pcCase.name}은(는) 세로 그래픽카드 장착을 지원하나요?`),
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
    `${pcCase.name} は${caseCategory(locale, pcCase.category)}ケースで、サイズは ${fmt(d.depth)} × ${fmt(d.width)} × ${fmt(d.height)} mm（${fmt1(pcCase.volume_liters)} L）。GPU 最大長 ${pcCase.clearances_mm.max_gpu_length} mm、CPU 空冷クーラー最大高 ${pcCase.clearances_mm.max_cooler_height} mm、ファンスロット ${pcCase.fan_slots.length}、ラジエーター取り付け位置 ${pcCase.radiator_mounts.length} か所。`,
    `${pcCase.name}은(는) ${caseCategory(locale, pcCase.category)} 케이스로 크기는 ${fmt(d.depth)} × ${fmt(d.width)} × ${fmt(d.height)} mm(${fmt1(pcCase.volume_liters)} L)입니다. GPU 최대 길이 ${pcCase.clearances_mm.max_gpu_length} mm, CPU 공랭 쿨러 최대 높이 ${pcCase.clearances_mm.max_cooler_height} mm, 팬 슬롯 ${pcCase.fan_slots.length}개, 라디에이터 장착 구역 ${pcCase.radiator_mounts.length}곳.`,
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
    cells: [
      `<a href="${itemPath(locale, 'gpus', g.id)}">${esc(g.name)}</a>`,
      `${g.dimensions_mm.length} mm`,
      gpuFitCell(locale, pcCase, g),
      pcCase.clearances_mm.max_gpu_length >= g.dimensions_mm.length ? inlineBuy(locale, 'gpu', g.id, g.name) : '—',
    ],
    numeric: [1],
    nameCol: true,
  }));
  const gpuTable = tableHtml(
    [tr(locale, 'Graphics card', '顯示卡'), tr(locale, 'Length', '長度'), tr(locale, 'Fit in this case', '相容性'), tr(locale, 'Buy', '選購', '購入', '구매')],
    gpuRows,
  );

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
  ${buyBoxHtml(locale, 'case', pcCase.id, pcCase.name)}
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
      <h3>${esc(tr(locale, `Graphics cards (${data.gpus.length})`, `顯示卡（${data.gpus.length} 款）`, `グラフィックスカード（${data.gpus.length}）`, `그래픽카드 (${data.gpus.length})`))}</h3>
    </div>
    ${gpuTable}
    <div class="prose">
      <h3>${esc(tr(locale, `Air coolers (${airRows.length})`, `風冷散熱器（${airRows.length} 款）`, `空冷クーラー（${airRows.length}）`, `공랭 쿨러 (${airRows.length})`))}</h3>
    </div>
    ${airTable}
    <div class="prose">
      <h3>${esc(tr(locale, `All-in-one liquid coolers (${aioRows.length})`, `一體式水冷（${aioRows.length} 款）`, `一体型水冷クーラー（${aioRows.length}）`, `일체형 수랭 쿨러 (${aioRows.length})`))}</h3>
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
          `上のボタンで読み込まれる参考構成：${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}、デフォルトファンプロファイル、室温 24°C、${loadName(locale, 'gaming')}負荷。`,
          `위 버튼으로 불러오는 참고 구성: ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name}, 기본 팬 프로필, 실내 24°C, ${loadName(locale, 'gaming')} 부하.`,
        ),
      )}</p>
      ${refStats}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['case-airflow-basics', pcCase.layout.supports_top_glass_mode ? 'glass-top-vs-mesh-top' : 'positive-vs-negative-pressure', 'fan-count-rpm-and-noise-tradeoff'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${pcCase.name} in the simulator`, `喺模擬器試下 ${pcCase.name}`, `シミュレーターで ${pcCase.name} を試す`, `시뮬레이터에서 ${pcCase.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: caseTitle(locale, pcCase),
      description: caseDescription(locale, pcCase),
      path,
      name: pcCase.name,
      brand: pcCase.brand,
      kind: 'case' as const,
      faqs,
    },
  });
}

function translateFanState(locale: Locale, state: string): string {
  const map: Record<string, L4> = {
    intake: { en: 'Intake', 'zh-HK': '入風', ja: '吸気', ko: '흡기' },
    exhaust: { en: 'Exhaust', 'zh-HK': '出風', ja: '排気', ko: '배기' },
    none: { en: 'Off', 'zh-HK': '無風扇', ja: 'オフ', ko: '꺼짐' },
  };
  return pick(locale, map[state] ?? { en: state, 'zh-HK': state, ja: state, ko: state });
}

function pressureName(locale: Locale, p: string): string {
  const map: Record<string, L4> = {
    positive: { en: 'Positive', 'zh-HK': '正壓', ja: '正圧', ko: '양압' },
    balanced: { en: 'Balanced', 'zh-HK': '平衡', ja: 'バランス', ko: '균형' },
    negative: { en: 'Negative', 'zh-HK': '負壓', ja: '負圧', ko: '음압' },
    none: { en: 'None', 'zh-HK': '無氣流', ja: 'なし', ko: '없음' },
  };
  return pick(locale, map[p] ?? { en: p, 'zh-HK': p, ja: p, ko: p });
}

function dustLevelName(locale: Locale, level: string): string {
  const map: Record<string, L4> = {
    low: { en: 'Low', 'zh-HK': '低', ja: '少ない', ko: '낮음' },
    moderate: { en: 'Moderate', 'zh-HK': '中等', ja: '中程度', ko: '보통' },
    high: { en: 'High', 'zh-HK': '高', ja: '多い', ko: '높음' },
  };
  return pick(locale, map[level] ?? { en: level, 'zh-HK': level, ja: level, ko: level });
}

// ---------------------------------------------------------------------------
// Cooler pages
// ---------------------------------------------------------------------------

function coolerTitle(locale: Locale, cooler: Cooler): string {
  return cooler.type === 'air'
    ? tr(locale, `${cooler.name}: Height, Case Fit & CPU Temps`, `${cooler.name}：高度、機箱相容性與 CPU 溫度`, `${cooler.name}：高さ・ケース適合・CPU 温度`, `${cooler.name}: 높이, 케이스 호환 및 CPU 온도`)
    : tr(locale, `${cooler.name}: Radiator Size, Case Fit & CPU Temps`, `${cooler.name}：冷排尺寸、機箱相容性與 CPU 溫度`, `${cooler.name}：ラジエーターサイズ・ケース適合・CPU 温度`, `${cooler.name}: 라디에이터 크기, 케이스 호환 및 CPU 온도`);
}

function coolerDescription(locale: Locale, cooler: Cooler): string {
  const cs = cooler.cooling_spec;
  const size = cooler.type === 'air' ? `${cooler.dimensions_mm.height_z} mm tall` : `${cooler.radiator_spec.size_mm} mm radiator, ${cooler.radiator_spec.total_thickness_mm} mm thick`;
  const sizeZh = cooler.type === 'air' ? `高 ${cooler.dimensions_mm.height_z} mm` : `${cooler.radiator_spec.size_mm} mm 冷排、總厚 ${cooler.radiator_spec.total_thickness_mm} mm`;
  const sizeJa = cooler.type === 'air' ? `高さ ${cooler.dimensions_mm.height_z} mm` : `${cooler.radiator_spec.size_mm} mm ラジエーター、厚さ ${cooler.radiator_spec.total_thickness_mm} mm`;
  const sizeKo = cooler.type === 'air' ? `높이 ${cooler.dimensions_mm.height_z} mm` : `${cooler.radiator_spec.size_mm} mm 라디에이터, 두께 ${cooler.radiator_spec.total_thickness_mm} mm`;
  return tr(
    locale,
    `${cooler.name} (${coolerStyle(locale, cooler.style)}, ${size}): ${cs.max_tdp_w} W TDP rating, ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W, ${cs.fan_count}× ${cs.fan_size_mm} mm fans. Case compatibility and estimated CPU temperatures.`,
    `${cooler.name}（${coolerStyle(locale, cooler.style)}，${sizeZh}）：TDP 評級 ${cs.max_tdp_w} W、熱阻 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W、${cs.fan_count} 把 ${cs.fan_size_mm} mm 風扇。睇齊機箱相容性同 CPU 溫度估算。`,
    `${cooler.name}（${coolerStyle(locale, cooler.style)}、${sizeJa}）：TDP 定格 ${cs.max_tdp_w} W、熱抵抗 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W、${cs.fan_count}× ${cs.fan_size_mm} mm ファン。ケース互換性と推定 CPU 温度。`,
    `${cooler.name} (${coolerStyle(locale, cooler.style)}, ${sizeKo}): TDP 등급 ${cs.max_tdp_w} W, 열 저항 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W, ${cs.fan_count}× ${cs.fan_size_mm} mm 팬. 케이스 호환성과 추정 CPU 온도.`,
  );
}

function coolerFaqs(locale: Locale, data: HardwareData, cooler: Cooler, temps: Array<{ cpu: Cpu; loadMode: LoadMode; thermal: ThermalResult }>, fitCases: PcCase[]): Array<{ q: string; a: string }> {
  const stress14900 = temps.find((x) => x.cpu.id === 'intel_i9_14900k' && x.loadMode === 'stress');
  const tdp = cooler.cooling_spec.max_tdp_w;
  const dims = cooler.type === 'air' ? `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y}×${cooler.dimensions_mm.height_z}` : '';
  const sizeText = cooler.type === 'air'
    ? tr(locale, `${dims} mm (W×D×H)`, `${dims} mm（闊×深×高）`, `${dims} mm（幅×奥行×高さ）`, `${dims} mm (너비×깊이×높이)`)
    : tr(
        locale,
        `${cooler.radiator_spec.size_mm} mm radiator, ${cooler.radiator_spec.radiator_thickness_mm} mm rad + fans = ${cooler.radiator_spec.total_thickness_mm} mm total`,
        `${cooler.radiator_spec.size_mm} mm 冷排，冷排 ${cooler.radiator_spec.radiator_thickness_mm} mm＋風扇 = 總厚 ${cooler.radiator_spec.total_thickness_mm} mm`,
        `${cooler.radiator_spec.size_mm} mm ラジエーター、ラジエーター ${cooler.radiator_spec.radiator_thickness_mm} mm＋ファン = 合計 ${cooler.radiator_spec.total_thickness_mm} mm`,
        `${cooler.radiator_spec.size_mm} mm 라디에이터, 라디에이터 ${cooler.radiator_spec.radiator_thickness_mm} mm + 팬 = 총 ${cooler.radiator_spec.total_thickness_mm} mm`,
      );
  const t14900 = stress14900 ? round(stress14900.thermal.cpu_temp_c) : 0;
  const headroom14900 = 100 - t14900;

  return [
    {
      q: tr(locale, `Can the ${cooler.name} handle an Intel Core i9-14900K?`, `${cooler.name} 壓得住 Intel Core i9-14900K 嗎？`, `${cooler.name} は Intel Core i9-14900K を冷やせますか？`, `${cooler.name}은(는) Intel Core i9-14900K를 감당할 수 있나요?`),
      a: stress14900
        ? tr(
            locale,
            `In our reference build (Corsair 3500X, RTX 5080, 24°C ambient, 253 W stress load) the model estimates ${t14900}°C on the i9-14900K (Tj max 100°C)${stress14900.thermal.cpu_throttled ? ' — it reaches the thermal limit and throttles.' : `, leaving about ${fmt(headroom14900)}°C of headroom.`} The ${cooler.name} is rated to ${tdp} W.`,
            `喺參考平台（Corsair 3500X、RTX 5080、室溫 24°C、253 W 滿載）之下，模型估算 i9-14900K（Tj 上限 100°C）約 ${t14900}°C${stress14900.thermal.cpu_throttled ? '，會觸及溫度上限並降頻。' : `，距離上限仲有約 ${fmt(headroom14900)}°C 空間。`}${cooler.name} 嘅 TDP 評級係 ${tdp} W。`,
            `参考構成（Corsair 3500X、RTX 5080、室温 24°C、253 W ストレス負荷）では、i9-14900K（Tj 上限 100°C）は約 ${t14900}°C と推定${stress14900.thermal.cpu_throttled ? ' — 熱上限に達しスロットリングします。' : `、上限まで約 ${fmt(headroom14900)}°C の余裕があります。`}${cooler.name} の定格は ${tdp} W です。`,
            `참고 구성(Corsair 3500X, RTX 5080, 실내 24°C, 253 W 스트레스 부하)에서 i9-14900K(Tj 최대 100°C)는 약 ${t14900}°C로 추정${stress14900.thermal.cpu_throttled ? ' — 열 한계에 도달해 스로틀링합니다.' : `, 한계까지 약 ${fmt(headroom14900)}°C 여유가 있습니다.`} ${cooler.name}의 정격은 ${tdp} W입니다.`,
          )
        : '',
    },
    {
      q: tr(locale, `Which cases fit the ${cooler.name}?`, `邊啲機箱裝得落 ${cooler.name}？`, `${cooler.name} が取り付けられるケースは？`, `${cooler.name}이(가) 장착되는 케이스는?`),
      a: tr(
        locale,
        `${fitCases.length} of the ${data.cases.length} cases in our database fit it without a warning${fitCases.length > 0 ? `, including ${fitCases.slice(0, 3).map((c) => c.name).join(', ')}` : ''}. See the full compatibility table above or open the cooler page for the other radiator sizes.`,
        `資料庫 20 款機箱入面有 ${fitCases.length} 款完全相容${fitCases.length > 0 ? `，例如 ${fitCases.slice(0, 3).map((c) => c.name).join('、')}` : ''}。完整清單可以睇上面嘅相容表。`,
        `データベースの ${data.cases.length} ケース中 ${fitCases.length} ケースが警告なしで取り付け可能${fitCases.length > 0 ? `（例：${fitCases.slice(0, 3).map((c) => c.name).join('、')}）` : ''}。全リストは上の互換表で確認できます。`,
        `데이터베이스의 ${data.cases.length}개 케이스 중 ${fitCases.length}개가 경고 없이 장착 가능${fitCases.length > 0 ? `(예: ${fitCases.slice(0, 3).map((c) => c.name).join(', ')})` : ''}. 전체 목록은 위 호환 표에서 확인하세요.`,
      ),
    },
    {
      q: tr(locale, `What are the dimensions of the ${cooler.name}?`, `${cooler.name} 尺寸係幾多？`, `${cooler.name} の寸法は？`, `${cooler.name}의 치수는?`),
      a: tr(
        locale,
        `${sizeText}. ${cooler.type === 'air' ? `Default airflow direction: ${cooler.airflow_options.default_direction === 'right_to_left' ? 'right → left' : 'left → right'}.` : `Radiator fan modes: ${cooler.airflow_options.fan_modes.join(' / ')}; preferred mounts: ${cooler.airflow_options.mount_preference.join(', ')}.`}`,
        `${sizeText}。${cooler.type === 'air' ? `預設吹風方向：${cooler.airflow_options.default_direction === 'right_to_left' ? '右→左' : '左→右'}。` : `冷排風扇模式：${cooler.airflow_options.fan_modes.map((m) => (m === 'exhaust' ? '出風' : '入風')).join('／')}；偏好安裝位：${cooler.airflow_options.mount_preference.map((z) => zoneName(locale, z)).join('、')}。`}`,
        `${sizeText}。${cooler.type === 'air' ? `デフォルト送風方向：${cooler.airflow_options.default_direction === 'right_to_left' ? '右 → 左' : '左 → 右'}。` : `ラジエーターファンモード：${cooler.airflow_options.fan_modes.map((m) => (m === 'exhaust' ? '排気' : '吸気')).join(' / ')}、推奨取り付け位置：${cooler.airflow_options.mount_preference.map((z) => zoneName(locale, z)).join('、')}。`}`,
        `${sizeText}. ${cooler.type === 'air' ? `기본 송풍 방향: ${cooler.airflow_options.default_direction === 'right_to_left' ? '오른쪽 → 왼쪽' : '왼쪽 → 오른쪽'}.` : `라디에이터 팬 모드: ${cooler.airflow_options.fan_modes.map((m) => (m === 'exhaust' ? '배기' : '흡기')).join(' / ')}; 권장 장착 위치: ${cooler.airflow_options.mount_preference.map((z) => zoneName(locale, z)).join(', ')}.`}`,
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
    cells: [
      `<a href="${itemPath(locale, 'cases', c.id)}">${esc(c.name)}</a>`,
      `${c.clearances_mm.max_cooler_height} mm`,
      coolerFitCell(locale, c, cooler),
      cleanMountFor(data, c, cooler) ? inlineBuy(locale, 'case', c.id, c.name) : '—',
    ],
    numeric: [1],
    nameCol: true,
  }));
  const caseTable = tableHtml(
    [tr(locale, 'Case', '機箱'), tr(locale, 'Max cooler height', '散熱器限高'), tr(locale, 'Fit', '相容性'), tr(locale, 'Buy', '選購', '購入', '구매')],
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
        `${cooler.name} は${coolerStyle(locale, cooler.style)} CPU クーラーで、TDP 定格 ${cs.max_tdp_w} W、熱抵抗 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W、${cs.fan_count}× ${cs.fan_size_mm} mm ファン装備。高さ ${cooler.dimensions_mm.height_z} mm で、データベースの ${data.cases.length} ケース中 ${fitCases.length} ケースに取り付け可能です。`,
        `${cooler.name}은(는) ${coolerStyle(locale, cooler.style)} CPU 쿨러로 TDP 등급 ${cs.max_tdp_w} W, 열 저항 ${fmtRes(cs.thermal_resistance_c_per_w)} °C/W, ${cs.fan_count}× ${cs.fan_size_mm} mm 팬을 갖췄습니다. 높이 ${cooler.dimensions_mm.height_z} mm로 데이터베이스의 ${data.cases.length}개 케이스 중 ${fitCases.length}개에 장착됩니다.`,
      )
    : tr(
        locale,
        `The ${cooler.name} is a ${cooler.radiator_spec.size_mm} mm all-in-one liquid cooler with a ${cooler.radiator_spec.total_thickness_mm} mm radiator-plus-fan stack and a ${cs.max_tdp_w} W TDP rating. It fits ${fitCases.length} of our ${data.cases.length} cases cleanly at its preferred mounts.`,
        `${cooler.name} 係一款 ${cooler.radiator_spec.size_mm} mm 一體式水冷，冷排連風扇總厚 ${cooler.radiator_spec.total_thickness_mm} mm，TDP 評級 ${cs.max_tdp_w} W。喺資料庫 20 款機箱入面，有 ${fitCases.length} 款可以完全符合厚度限制咁安裝。`,
        `${cooler.name} は ${cooler.radiator_spec.size_mm} mm 一体型水冷クーラーで、ラジエーター＋ファン合計厚 ${cooler.radiator_spec.total_thickness_mm} mm、TDP 定格 ${cs.max_tdp_w} W。データベースの ${data.cases.length} ケース中 ${fitCases.length} ケースに推奨位置で干渉なく取り付け可能です。`,
        `${cooler.name}은(는) ${cooler.radiator_spec.size_mm} mm 일체형 수랭 쿨러로 라디에이터+팬 총 두께 ${cooler.radiator_spec.total_thickness_mm} mm, TDP 등급 ${cs.max_tdp_w} W입니다. 데이터베이스의 ${data.cases.length}개 케이스 중 ${fitCases.length}개에 간섭 없이 장착됩니다.`,
      );

  const stats = statsHtml([
    { label: tr(locale, 'Type', '類型'), value: coolerStyle(locale, cooler.style) },
    { label: tr(locale, 'TDP rating', 'TDP 評級'), value: `${cs.max_tdp_w} W` },
    { label: tr(locale, 'Thermal resistance', '熱阻'), value: `${fmtRes(cs.thermal_resistance_c_per_w)} °C/W` },
    air
      ? { label: tr(locale, 'Height', '高度'), value: `${cooler.dimensions_mm.height_z} mm`, note: tr(locale, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y} mm footprint`, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y} mm 佔位`, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y} mm 設置面積`, `${cooler.dimensions_mm.width_x}×${cooler.dimensions_mm.depth_y} mm 설치 면적`) }
      : { label: tr(locale, 'Radiator', '冷排'), value: `${cooler.radiator_spec.size_mm} mm`, note: tr(locale, `${cooler.radiator_spec.total_thickness_mm} mm total thickness`, `總厚 ${cooler.radiator_spec.total_thickness_mm} mm`, `合計厚 ${cooler.radiator_spec.total_thickness_mm} mm`, `총 두께 ${cooler.radiator_spec.total_thickness_mm} mm`) },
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
  ${buyBoxHtml(locale, 'cooler', cooler.id, cooler.name)}
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, `Case compatibility (${data.cases.length} cases)`, `機箱相容性（${data.cases.length} 款）`, `ケース互換性（${data.cases.length} ケース）`, `케이스 호환성 (${data.cases.length}개)`))}</h2>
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
          `参考プラットフォーム：${refCase.name}、RTX 5080、デフォルトファンプロファイル、室温 24°C。同じクーラーで 3 つの CPU 負荷を比較。`,
          `참고 플랫폼: ${refCase.name}, RTX 5080, 기본 팬 프로필, 실내 24°C. 동일한 쿨러로 세 가지 CPU 부하를 비교.`,
        ),
      )}</p>
      ${tempTable}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, relatedSlugs)}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${cooler.name} in the simulator`, `喺模擬器試下 ${cooler.name}`, `シミュレーターで ${cooler.name} を試す`, `시뮬레이터에서 ${cooler.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: coolerTitle(locale, cooler),
      description: coolerDescription(locale, cooler),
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
  return dir === 'left_to_right'
    ? tr(locale, 'Left → right', '左→右', '左 → 右', '왼쪽 → 오른쪽')
    : tr(locale, 'Right → left', '右→左', '右 → 左', '오른쪽 → 왼쪽');
}

// ---------------------------------------------------------------------------
// CPU pages
// ---------------------------------------------------------------------------

const CPU_COOLER_SAMPLES: Array<{ id: string; label: L4 }> = [
  { id: 'idcooling_se214_xt', label: { en: 'budget 120 mm air', 'zh-HK': '入門 120 mm 風冷', ja: 'エントリー 120 mm 空冷', ko: '보급형 120 mm 공랭' } },
  { id: 'noctua_nh_d15_g2', label: { en: 'premium dual-tower air', 'zh-HK': '高階雙塔風冷', ja: 'プレミアム双塔空冷', ko: '프리미엄 듀얼 타워 공랭' } },
  { id: 'arctic_lf3_360', label: { en: '360 mm AIO', 'zh-HK': '360 mm 一體式水冷', ja: '360 mm AIO', ko: '360 mm AIO' } },
];

function cpuTitle(locale: Locale, cpu: Cpu): string {
  return tr(locale, `${cpu.name}: Power, Cooling & Estimated Temps`, `${cpu.name}：功耗、散熱建議與溫度估算`, `${cpu.name}：消費電力・冷却・推定温度`, `${cpu.name}: 전력, 쿨링 및 추정 온도`);
}

function cpuDescription(locale: Locale, cpu: Cpu): string {
  return tr(
    locale,
    `${cpu.name} (${cpu.socket}): ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W idle/gaming/stress, Tj max ${cpu.thermal_spec.tj_max_c}°C. Estimated temperatures with air and 360 mm AIO coolers.`,
    `${cpu.name}（${cpu.socket}）：待機／打機／滿載功耗 ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W，Tj 上限 ${cpu.thermal_spec.tj_max_c}°C。比較風冷同 360 mm 水冷嘅 CPU 溫度估算。`,
    `${cpu.name}（${cpu.socket}）：アイドル/ゲーミング/ストレス ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W、Tj 上限 ${cpu.thermal_spec.tj_max_c}°C。空冷と 360 mm AIO での推定 CPU 温度。`,
    `${cpu.name} (${cpu.socket}): 아이들/게이밍/스트레스 ${cpu.power_w.idle}/${cpu.power_w.gaming}/${cpu.power_w.stress} W, Tj 최대 ${cpu.thermal_spec.tj_max_c}°C. 공랭 및 360 mm AIO 쿨러의 추정 CPU 온도.`,
  );
}

function cpuBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, cpu: Cpu): string {
  const path = itemPath(locale, 'cpus', cpu.id);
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
    ? tr(locale, 'a high-end dual-tower air cooler or a 280–360 mm AIO', '高階雙塔風冷或 280–360 mm 水冷', 'ハイエンド双塔空冷クーラーまたは 280–360 mm AIO', '하이엔드 듀얼 타워 공랭 쿨러 또는 280–360 mm AIO')
    : stressPower >= 150
      ? tr(locale, 'a strong dual-tower air cooler or a 240–360 mm AIO', '中高階雙塔風冷或 240–360 mm 水冷', '高性能双塔空冷クーラーまたは 240–360 mm AIO', '고성능 듀얼 타워 공랭 쿨러 또는 240–360 mm AIO')
      : stressPower >= 100
        ? tr(locale, 'a mid-range tower air cooler or a 240 mm AIO', '中階塔式風冷或 240 mm 水冷', 'ミドルクラスのタワー空冷クーラーまたは 240 mm AIO', '중급 타워 공랭 쿨러 또는 240 mm AIO')
        : tr(locale, 'a basic tower air cooler or a 240 mm AIO', '基本塔式風冷或 240 mm 水冷', 'ベーシックなタワー空冷クーラーまたは 240 mm AIO', '기본 타워 공랭 쿨러 또는 240 mm AIO');

  const presetCfg = sanitizeConfig({ ...changeCooler(createDefaultConfig(data), data, 'arctic_lf3_360'), cpuId: cpu.id, ambientC: 24, load: 'gaming' }, data);
  const cta = simLink(locale, encodeShareHash(presetCfg));

  const stats = statsHtml([
    { label: tr(locale, 'Socket', '插座'), value: cpu.socket },
    { label: tr(locale, 'Power (gaming / stress)', '功耗（打機／滿載）'), value: `${cpu.power_w.gaming} / ${cpu.power_w.stress} W`, note: tr(locale, `idle ${cpu.power_w.idle} W`, `待機 ${cpu.power_w.idle} W`, `アイドル ${cpu.power_w.idle} W`, `아이들 ${cpu.power_w.idle} W`) },
    { label: tr(locale, 'Tj max', '溫度上限'), value: `${cpu.thermal_spec.tj_max_c}°C` },
    { label: tr(locale, 'Die → IHS resistance', '晶片至頂蓋熱阻'), value: `${cpu.thermal_spec.die_to_ihs_resistance_c_per_w} °C/W` },
    { label: tr(locale, 'Base hotspot offset', '基礎熱點偏移'), value: `${cpu.thermal_spec.base_hotspot_offset_c}°C` },
    { label: tr(locale, '360 AIO stress temp', '360 水冷滿載估算'), value: `${round(bestAio.stress.cpu_temp_c)}°C`, note: `${bestAio.sample.label[locale]}` },
  ]);

  const lead = tr(
    locale,
    `The ${cpu.name} is a ${cpu.socket} processor with a ${cpu.power_w.idle} W idle, ${cpu.power_w.gaming} W gaming and ${stressPower} W stress power profile, and a ${cpu.thermal_spec.tj_max_c}°C thermal limit. For sustained loads the model pairs it with ${reqCooler}.`,
    `${cpu.name} 係 ${cpu.socket} 平台處理器，待機功耗 ${cpu.power_w.idle} W、打機 ${cpu.power_w.gaming} W、滿載 ${stressPower} W，溫度上限 ${cpu.thermal_spec.tj_max_c}°C。長時間滿載下，模型建議配搭${reqCooler}。`,
    `${cpu.name} は ${cpu.socket} プロセッサーで、アイドル ${cpu.power_w.idle} W、ゲーミング ${cpu.power_w.gaming} W、ストレス ${stressPower} W、熱上限 ${cpu.thermal_spec.tj_max_c}°C。長時間の高負荷には${reqCooler}が推奨されます。`,
    `${cpu.name}은(는) ${cpu.socket} 프로세서로 아이들 ${cpu.power_w.idle} W, 게이밍 ${cpu.power_w.gaming} W, 스트레스 ${stressPower} W, 열 한계 ${cpu.thermal_spec.tj_max_c}°C입니다. 지속 부하에는 ${reqCooler}을(를) 권장합니다.`,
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
      `<a href="${itemPath(locale, 'coolers', r.cooler.id)}">${esc(r.cooler.name)}</a><br><span class="small muted">${esc(r.sample.label[locale])} · ${r.cooler.cooling_spec.max_tdp_w} W TDP</span>`,
      `${round(r.gaming.cpu_temp_c)}°C`,
      `${round(r.stress.cpu_temp_c)}°C`,
      tempBadge(locale, r.stress.cpu_temp_c, cpu.thermal_spec.tj_max_c, r.stress.cpu_throttled),
      inlineBuy(locale, 'cooler', r.cooler.id, r.cooler.name),
    ],
    numeric: [1, 2],
    nameCol: true,
  }));
  const coolerTable = tableHtml(
    [
      tr(locale, 'Cooler', '散熱器'),
      tr(locale, 'Gaming estimate', '打機估算'),
      tr(locale, 'Stress estimate', '滿載估算'),
      tr(locale, 'Stress vs Tj max', '滿載距上限'),
      tr(locale, 'Buy', '選購', '購入', '구매'),
    ],
    coolerRows,
  );

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(locale, `Which socket does the ${cpu.name} use?`, `${cpu.name} 用邊個插座？`, `${cpu.name} はどのソケットですか？`, `${cpu.name}은(는) 어떤 소켓을 사용하나요?`),
      a: tr(
        locale,
        `It uses the ${cpu.socket} socket. Check your motherboard and cooler mounting kit support ${cpu.socket} before buying.`,
        `佢使用 ${cpu.socket} 插座。購買前請確認主板同散熱器扣具支援 ${cpu.socket}。`,
        `${cpu.socket} ソケットを使用します。購入前にマザーボードとクーラーの取り付けキットが ${cpu.socket} に対応しているか確認してください。`,
        `${cpu.socket} 소켓을 사용합니다. 구매 전에 메인보드와 쿨러 장착 키트가 ${cpu.socket}을(를) 지원하는지 확인하세요.`,
      ),
    },
    {
      q: tr(locale, `How much power does the ${cpu.name} draw?`, `${cpu.name} 功耗幾多？`, `${cpu.name} の消費電力は？`, `${cpu.name}의 전력 소비는?`),
      a: tr(
        locale,
        `The model uses ${cpu.power_w.idle} W at idle, ${cpu.power_w.gaming} W for gaming and ${cpu.power_w.stress} W under a stress load. With ${stressPower} W under stress, plan for ${reqCooler}.`,
        `模型採用待機 ${cpu.power_w.idle} W、打機 ${cpu.power_w.gaming} W、滿載 ${cpu.power_w.stress} W。滿載 ${stressPower} W 之下，建議配搭${reqCooler}。`,
        `モデルではアイドル ${cpu.power_w.idle} W、ゲーミング ${cpu.power_w.gaming} W、ストレス負荷 ${cpu.power_w.stress} W を使用します。ストレス時 ${stressPower} W には${reqCooler}を計画してください。`,
        `모델에서는 아이들 ${cpu.power_w.idle} W, 게이밍 ${cpu.power_w.gaming} W, 스트레스 부하 ${cpu.power_w.stress} W를 사용합니다. 스트레스 시 ${stressPower} W에는 ${reqCooler}을(를) 계획하세요.`,
      ),
    },
    {
      q: tr(locale, `What temperature will the ${cpu.name} reach with a 360 mm AIO?`, `${cpu.name} 配 360 mm 水冷會幾多度？`, `${cpu.name} は 360 mm AIO で何度になりますか？`, `360 mm AIO에서 ${cpu.name}의 온도는?`),
      a: tr(
        locale,
        `On the reference platform (${refCase.name}, RTX 5080, ${bestAio.cooler.name}, 24°C ambient) the model estimates ${round(bestAio.gaming.cpu_temp_c)}°C while gaming and ${round(bestAio.stress.cpu_temp_c)}°C under a stress load${bestAio.stress.cpu_throttled ? ' (it reaches the thermal limit and throttles)' : `, about ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C below the ${cpu.thermal_spec.tj_max_c}°C limit`}.`,
        `喺參考平台（${refCase.name}、RTX 5080、${bestAio.cooler.name}、室溫 24°C）之下，模型估算打機約 ${round(bestAio.gaming.cpu_temp_c)}°C、滿載約 ${round(bestAio.stress.cpu_temp_c)}°C${bestAio.stress.cpu_throttled ? '（會觸及溫度上限並降頻）' : `，距離 ${cpu.thermal_spec.tj_max_c}°C 上限約 ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C`}。`,
        `参考プラットフォーム（${refCase.name}、RTX 5080、${bestAio.cooler.name}、室温 24°C）では、ゲーミング約 ${round(bestAio.gaming.cpu_temp_c)}°C、ストレス負荷約 ${round(bestAio.stress.cpu_temp_c)}°C と推定${bestAio.stress.cpu_throttled ? '（熱上限に達しスロットリング）' : `、${cpu.thermal_spec.tj_max_c}°C 上限まで約 ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C`}。`,
        `참고 플랫폼(${refCase.name}, RTX 5080, ${bestAio.cooler.name}, 실내 24°C)에서 게이밍 약 ${round(bestAio.gaming.cpu_temp_c)}°C, 스트레스 부하 약 ${round(bestAio.stress.cpu_temp_c)}°C로 추정${bestAio.stress.cpu_throttled ? '(열 한계에 도달해 스로틀링)' : `, ${cpu.thermal_spec.tj_max_c}°C 한계까지 약 ${fmt(cpu.thermal_spec.tj_max_c - round(bestAio.stress.cpu_temp_c))}°C`}.`,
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
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${esc(cpu.socket)}</span><span class="pill pill-orange">${esc(tr(locale, `${stressPower} W stress`, `滿載 ${stressPower} W`, `ストレス ${stressPower} W`, `스트레스 ${stressPower} W`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this CPU →', '用呢粒 CPU 開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'cpus')}">${esc(tr(locale, 'All CPUs', '所有處理器'))}</a>
  </div>
  ${buyBoxHtml(locale, 'cpu', cpu.id, cpu.name)}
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
          `参考プラットフォーム：${refCase.name}、RTX 5080、デフォルトファンプロファイル、室温 24°C。同じ ${cpu.name} を 3 種類のクーラーでゲーミング・ストレス負荷でシミュレーション。`,
          `참고 플랫폼: ${refCase.name}, RTX 5080, 기본 팬 프로필, 실내 24°C. 동일한 ${cpu.name}을(를) 세 가지 쿨러로 게이밍·스트레스 부하에서 시뮬레이션.`,
        ),
      )}</p>
      ${coolerTable}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements. Use the simulator to try your own case, fans and ambient temperature.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。想試自己嘅機箱、風扇同室溫，請用模擬器。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['how-the-simulator-works', 'air-cooler-direction-and-clearance', 'fan-count-rpm-and-noise-tradeoff'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${cpu.name} in the simulator`, `喺模擬器試下 ${cpu.name}`, `シミュレーターで ${cpu.name} を試す`, `시뮬레이터에서 ${cpu.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: { title: cpuTitle(locale, cpu), description: cpuDescription(locale, cpu), path, name: cpu.name, brand: cpu.brand, kind: 'cpu' as const, faqs },
  });
}

// ---------------------------------------------------------------------------
// GPU pages
// ---------------------------------------------------------------------------

function gpuTitle(locale: Locale, gpu: Gpu): string {
  return tr(locale, `${gpu.name}: Length, Power & Case Fit`, `${gpu.name}：長度、功耗、機箱相容性與溫度`, `${gpu.name}：長さ・消費電力・ケース適合`, `${gpu.name}: 길이, 전력 및 케이스 호환`);
}

function gpuDescription(locale: Locale, gpu: Gpu): string {
  return tr(
    locale,
    `${gpu.name} (${gpu.architecture}): ${gpu.dimensions_mm.length} mm long, ${gpu.power_w.gaming}/${gpu.power_w.stress} W gaming/stress, Tj max ${gpu.thermal_spec.tj_max_c}°C. Case fit table for 20 cases and estimated temperatures.`,
    `${gpu.name}（${gpu.architecture}）：長 ${gpu.dimensions_mm.length} mm、打機／滿載功耗 ${gpu.power_w.gaming}/${gpu.power_w.stress} W、Tj 上限 ${gpu.thermal_spec.tj_max_c}°C。20 款機箱相容表同溫度估算。`,
    `${gpu.name}（${gpu.architecture}）：長さ ${gpu.dimensions_mm.length} mm、ゲーミング/ストレス ${gpu.power_w.gaming}/${gpu.power_w.stress} W、Tj 上限 ${gpu.thermal_spec.tj_max_c}°C。20 ケースの適合表と推定温度。`,
    `${gpu.name} (${gpu.architecture}): 길이 ${gpu.dimensions_mm.length} mm, 게이밍/스트레스 ${gpu.power_w.gaming}/${gpu.power_w.stress} W, Tj 최대 ${gpu.thermal_spec.tj_max_c}°C. 20개 케이스 호환 표와 추정 온도.`,
  );
}

function gpuBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, gpu: Gpu): string {
  const path = itemPath(locale, 'gpus', gpu.id);
  const preset = buildPreset(data, thermalOf, data.cases.find((c) => c.id === 'lian_li_o11_vision_compact')!, 'arctic_lf3_360', { gpuId: gpu.id, load: 'gaming' });
  const cta = simLink(locale, preset.hash);
  const t = preset.thermal;
  const tStress = thermalOf(data, { ...preset.cfg, load: 'stress' });

  const fitCases = data.cases.filter((c) => c.clearances_mm.max_gpu_length >= gpu.dimensions_mm.length);
  const tightCases = fitCases.filter((c) => c.clearances_mm.max_gpu_length - gpu.dimensions_mm.length < 10);

  const stats = statsHtml([
    { label: tr(locale, 'Length', '長度'), value: `${gpu.dimensions_mm.length} mm`, note: tr(locale, `fits ${fitCases.length} / ${data.cases.length} cases`, `${fitCases.length} / ${data.cases.length} 款機箱裝得落`, `${fitCases.length} / ${data.cases.length} ケースに適合`, `${fitCases.length} / ${data.cases.length}개 케이스 호환`) },
    { label: tr(locale, 'Thickness', '厚度'), value: `${fmt1(gpu.dimensions_mm.slots)} slots`, note: `${gpu.dimensions_mm.thickness_mm} mm` },
    { label: tr(locale, 'Power (gaming)', '功耗（打機）'), value: `${gpu.power_w.gaming} W`, note: tr(locale, `stress ${gpu.power_w.stress} W · idle ${gpu.power_w.idle} W`, `滿載 ${gpu.power_w.stress} W · 待機 ${gpu.power_w.idle} W`, `ストレス ${gpu.power_w.stress} W · アイドル ${gpu.power_w.idle} W`, `스트레스 ${gpu.power_w.stress} W · 아이들 ${gpu.power_w.idle} W`) },
    { label: tr(locale, 'Tj max', '溫度上限'), value: `${gpu.thermal_spec.tj_max_c}°C` },
    { label: tr(locale, 'Flow-through share', '吹透比例'), value: `${fmt(round(gpu.thermal_spec.flow_through_ratio * 100))}%`, note: tr(locale, 'heat rising into CPU zone', '熱量升上 CPU 區') },
    { label: tr(locale, 'Rear bracket exhaust', '機尾擋板排風'), value: `${fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100))}%`, note: tr(locale, 'exits straight out the back', '直接由機尾排出') },
  ]);

  const lead = tr(
    locale,
    `The ${gpu.name} is an ${gpu.architecture} graphics card measuring ${gpu.dimensions_mm.length} mm long and ${fmt1(gpu.dimensions_mm.slots)} slots thick. It draws ${gpu.power_w.gaming} W while gaming and ${gpu.power_w.stress} W under stress, with a ${gpu.thermal_spec.tj_max_c}°C limit. It fits ${fitCases.length} of our ${data.cases.length} cases, ${tightCases.length} of them with less than 10 mm to spare.`,
    `${gpu.name} 係 ${gpu.architecture} 架構顯示卡，長 ${gpu.dimensions_mm.length} mm、厚 ${fmt1(gpu.dimensions_mm.slots)} 槽；打機功耗 ${gpu.power_w.gaming} W、滿載 ${gpu.power_w.stress} W，溫度上限 ${gpu.thermal_spec.tj_max_c}°C。資料庫 20 款機箱入面有 ${fitCases.length} 款裝得落，其中 ${tightCases.length} 款剩餘空間少過 10 mm。`,
    `${gpu.name} は ${gpu.architecture} アーキテクチャのグラフィックスカードで、長さ ${gpu.dimensions_mm.length} mm、厚さ ${fmt1(gpu.dimensions_mm.slots)} スロット。ゲーミング ${gpu.power_w.gaming} W、ストレス ${gpu.power_w.stress} W、熱上限 ${gpu.thermal_spec.tj_max_c}°C。データベースの ${data.cases.length} ケース中 ${fitCases.length} ケースに取り付け可能（うち ${tightCases.length} ケースは余裕 10 mm 未満）。`,
    `${gpu.name}은(는) ${gpu.architecture} 아키텍처 그래픽카드로 길이 ${gpu.dimensions_mm.length} mm, 두께 ${fmt1(gpu.dimensions_mm.slots)} 슬롯입니다. 게이밍 ${gpu.power_w.gaming} W, 스트레스 ${gpu.power_w.stress} W, 열 한계 ${gpu.thermal_spec.tj_max_c}°C. 데이터베이스의 ${data.cases.length}개 케이스 중 ${fitCases.length}개에 장착 가능(이 중 ${tightCases.length}개는 여유 10 mm 미만)합니다.`,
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
    cells: [
      `<a href="${itemPath(locale, 'cases', c.id)}">${esc(c.name)}</a>`,
      `${c.clearances_mm.max_gpu_length} mm`,
      gpuFitCell(locale, c, gpu),
      c.clearances_mm.max_gpu_length >= gpu.dimensions_mm.length ? inlineBuy(locale, 'case', c.id, c.name) : '—',
    ],
    numeric: [1],
    nameCol: true,
  }));
  const caseTable = tableHtml(
    [tr(locale, 'Case', '機箱'), tr(locale, 'Max GPU length', '顯示卡限長'), tr(locale, 'Fit', '相容性'), tr(locale, 'Buy', '選購', '購入', '구매')],
    caseRows,
  );

  const tempStats = statsHtml([
    { label: tr(locale, 'Gaming — GPU', '打機 — GPU'), value: `${round(t.gpu_temp_c)}°C`, note: `${fmt(t.power_gpu_w)} W · ${tr(locale, 'headroom', '距上限')} ${fmt(gpu.thermal_spec.tj_max_c - round(t.gpu_temp_c))}°C` },
    { label: tr(locale, 'Gaming — CPU', '打機 — CPU'), value: `${round(t.cpu_temp_c)}°C`, note: `${preset.cpu.name}` },
    { label: tr(locale, 'Stress — GPU', '滿載 — GPU'), value: `${round(tStress.gpu_temp_c)}°C`, note: `${fmt(tStress.power_gpu_w)} W · ${tStress.gpu_throttled ? tr(locale, 'throttling', '降頻') : `${tr(locale, 'headroom', '距上限')} ${fmt(gpu.thermal_spec.tj_max_c - round(tStress.gpu_temp_c))}°C`}` },
    { label: tr(locale, 'Stress — CPU', '滿載 — CPU'), value: `${round(tStress.cpu_temp_c)}°C`, note: `${preset.cpu.name}` },
    { label: tr(locale, 'Case air average', '機箱平均氣溫'), value: `${fmt1(tStress.case_avg_temp_c)}°C`, note: tr(locale, 'stress load, 24°C ambient', '滿載、室溫 24°C') },
    { label: tr(locale, 'Pressure', '氣壓'), value: pressureName(locale, tStress.pressure), note: `${tStress.pressure_pct >= 0 ? '+' : ''}${fmt1(tStress.pressure_pct)}%` },
  ]);

  const firstFit = fitCases.length > 0 ? fitCases[0] : null;
  const flowPct = fmt(round(gpu.thermal_spec.flow_through_ratio * 100));
  const rearPct = fmt(round(gpu.thermal_spec.rear_bracket_exhaust_ratio * 100));
  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(locale, `How long is the ${gpu.name} and which cases fit it?`, `${gpu.name} 有幾長？邊啲機箱裝得落？`, `${gpu.name} の長さと対応ケースは？`, `${gpu.name}의 길이와 장착 가능한 케이스는?`),
      a: tr(
        locale,
        `It is ${gpu.dimensions_mm.length} mm long. ${fitCases.length} of the ${data.cases.length} cases in our database have enough GPU clearance${firstFit ? `, from ${firstFit.name} (${firstFit.clearances_mm.max_gpu_length} mm limit) upward` : ''}. See the full table above for clearance per case.`,
        `佢長 ${gpu.dimensions_mm.length} mm，資料庫 20 款機箱中有 ${fitCases.length} 款嘅顯示卡限長足夠${firstFit ? `，由 ${firstFit.name}（限長 ${firstFit.clearances_mm.max_gpu_length} mm）起` : ''}。每款機箱嘅剩餘空間可以睇上面嘅完整表格。`,
        `長さは ${gpu.dimensions_mm.length} mm。データベースの ${data.cases.length} ケース中 ${fitCases.length} ケースが十分な GPU クリアランスを確保${firstFit ? `（${firstFit.name} の ${firstFit.clearances_mm.max_gpu_length} mm 上限以上）` : ''}。各ケースの余裕は上の表を参照してください。`,
        `길이는 ${gpu.dimensions_mm.length} mm입니다. 데이터베이스의 ${data.cases.length}개 케이스 중 ${fitCases.length}개가 충분한 GPU 간격을 확보${firstFit ? `(${firstFit.name}의 ${firstFit.clearances_mm.max_gpu_length} mm 한계 이상)` : ''}. 케이스별 여유는 위 표를 확인하세요.`,
      ),
    },
    {
      q: tr(locale, `How much power does the ${gpu.name} use?`, `${gpu.name} 功耗係幾多？`, `${gpu.name} の消費電力は？`, `${gpu.name}의 전력 소비는?`),
      a: tr(
        locale,
        `The model uses ${gpu.power_w.idle} W at idle, ${gpu.power_w.gaming} W while gaming and ${gpu.power_w.stress} W under a stress load. About ${flowPct}% of its air heat rises into the CPU zone and ${rearPct}% leaves through the rear bracket.`,
        `模型採用待機 ${gpu.power_w.idle} W、打機 ${gpu.power_w.gaming} W、滿載 ${gpu.power_w.stress} W。佢嘅空氣廢熱約 ${flowPct}% 會升上 CPU 區，約 ${rearPct}% 經機尾擋板排出。`,
        `モデルではアイドル ${gpu.power_w.idle} W、ゲーミング ${gpu.power_w.gaming} W、ストレス負荷 ${gpu.power_w.stress} W を使用します。排熱の約 ${flowPct}% が CPU ゾーンへ上昇し、約 ${rearPct}% がリアブラケットから排出されます。`,
        `모델에서는 아이들 ${gpu.power_w.idle} W, 게이밍 ${gpu.power_w.gaming} W, 스트레스 부하 ${gpu.power_w.stress} W를 사용합니다. 발열의 약 ${flowPct}%는 CPU 구역으로 상승하고 약 ${rearPct}%는 후면 브래킷으로 배출됩니다.`,
      ),
    },
    {
      q: tr(locale, `What temperature will the ${gpu.name} reach?`, `${gpu.name} 會跑到幾多度？`, `${gpu.name} は何度になりますか？`, `${gpu.name}의 온도는?`),
      a: tr(
        locale,
        `On the default Lian Li O11 Vision Compact build (Ryzen 7 9800X3D, Arctic Liquid Freezer III 360, default fan profile, 24°C ambient) the model estimates ${round(t.gpu_temp_c)}°C while gaming and ${round(tStress.gpu_temp_c)}°C under a stress load against a ${gpu.thermal_spec.tj_max_c}°C limit.`,
        `喺預設 Lian Li O11 Vision Compact 配置（Ryzen 7 9800X3D、Arctic Liquid Freezer III 360、預設風扇、室溫 24°C）之下，模型估算打機約 ${round(t.gpu_temp_c)}°C、滿載約 ${round(tStress.gpu_temp_c)}°C，上限 ${gpu.thermal_spec.tj_max_c}°C。`,
        `デフォルトの Lian Li O11 Vision Compact 構成（Ryzen 7 9800X3D、Arctic Liquid Freezer III 360、デフォルトファン、室温 24°C）では、ゲーミング約 ${round(t.gpu_temp_c)}°C、ストレス負荷約 ${round(tStress.gpu_temp_c)}°C と推定（上限 ${gpu.thermal_spec.tj_max_c}°C）。`,
        `기본 Lian Li O11 Vision Compact 구성(Ryzen 7 9800X3D, Arctic Liquid Freezer III 360, 기본 팬 프로필, 실내 24°C)에서 게이밍 약 ${round(t.gpu_temp_c)}°C, 스트레스 부하 약 ${round(tStress.gpu_temp_c)}°C로 추정(한계 ${gpu.thermal_spec.tj_max_c}°C).`,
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
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${esc(gpu.architecture)}</span><span class="pill pill-orange">${esc(tr(locale, `${gpu.power_w.stress} W stress`, `滿載 ${gpu.power_w.stress} W`, `ストレス ${gpu.power_w.stress} W`, `스트레스 ${gpu.power_w.stress} W`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this GPU →', '用呢張顯示卡開啟模擬器 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'gpus')}">${esc(tr(locale, 'All GPUs', '所有顯示卡'))}</a>
  </div>
  ${buyBoxHtml(locale, 'gpu', gpu.id, gpu.name)}
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, `Case compatibility (${data.cases.length} cases)`, `機箱相容性（${data.cases.length} 款）`, `ケース互換性（${data.cases.length} ケース）`, `케이스 호환성 (${data.cases.length}개)`))}</h2>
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
          `参考構成：Lian Li O11 Vision Compact、${preset.cpu.name}、${preset.cooler.name}、デフォルトファンプロファイル、室温 24°C — ゲーミングとストレス負荷。`,
          `참고 구성: Lian Li O11 Vision Compact, ${preset.cpu.name}, ${preset.cooler.name}, 기본 팬 프로필, 실내 24°C — 게이밍 및 스트레스 부하.`,
        ),
      )}</p>
      ${tempStats}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedGuidesHtml(locale, ['gpu-flow-through-and-case-airflow', 'case-airflow-basics', 'aio-radiator-placement'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${gpu.name} in the simulator`, `喺模擬器試下 ${gpu.name}`, `シミュレーターで ${gpu.name} を試す`, `시뮬레이터에서 ${gpu.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: { title: gpuTitle(locale, gpu), description: gpuDescription(locale, gpu), path, name: gpu.name, brand: gpu.brand, kind: 'gpu' as const, faqs },
  });
}

// ---------------------------------------------------------------------------
// Guide pages and hubs
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Case fan pages
// ---------------------------------------------------------------------------

function referenceCaseForFan(data: HardwareData, fan: FanModel): PcCase {
  const fits = (c: PcCase): boolean => c.fan_slots.some((s) => s.size_mm === fan.size_mm);
  const preferred = data.cases.find((c) => c.id === 'lian_li_o11_vision_compact');
  if (preferred && fits(preferred)) return preferred;
  return data.cases.find(fits) ?? data.cases[0];
}

function fanTitle(locale: Locale, fan: FanModel): string {
  return tr(
    locale,
    `${fan.name}: Airflow, Static Pressure, RPM & Noise`,
    `${fan.name}：風量、靜壓、轉速與噪音`,
    `${fan.name}：風量・静圧・回転数・騒音`,
    `${fan.name}: 풍량, 정압, RPM 및 소음`,
  );
}

function fanDescription(locale: Locale, fan: FanModel): string {
  return tr(
    locale,
    `${fan.name} (${fan.size_mm} mm): ${fan.airflow_cfm} CFM, ${fan.static_pressure_mmh2o} mmH₂O static pressure, up to ${fan.max_rpm} RPM and ${fan.noise_dba} dB(A). Case slot compatibility and where to buy.`,
    `${fan.name}（${fan.size_mm} mm）：風量 ${fan.airflow_cfm} CFM、靜壓 ${fan.static_pressure_mmh2o} mmH₂O、最高轉速 ${fan.max_rpm} RPM、噪音 ${fan.noise_dba} dB(A)。機箱風扇槽位相容性同購買連結。`,
    `${fan.name}（${fan.size_mm} mm）：風量 ${fan.airflow_cfm} CFM、静圧 ${fan.static_pressure_mmh2o} mmH₂O、最高回転数 ${fan.max_rpm} RPM、騒音値 ${fan.noise_dba} dB(A)。ケースファンスロット互換性と購入先。`,
    `${fan.name} (${fan.size_mm} mm): 풍량 ${fan.airflow_cfm} CFM, 정압 ${fan.static_pressure_mmh2o} mmH₂O, 최고 ${fan.max_rpm} RPM, 소음 ${fan.noise_dba} dB(A). 케이스 팬 슬롯 호환성 및 구매처.`,
  );
}

function fanBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, fan: FanModel): string {
  const path = itemPath(locale, 'fans', fan.id);
  const refCase = referenceCaseForFan(data, fan);
  const preset = buildPreset(data, thermalOf, refCase, bestCoolerForCase(data, refCase).id, { fanModelId: fan.id, load: 'gaming' });
  const cta = simLink(locale, preset.hash);
  const t = preset.thermal;
  const rgbLabel = fan.rgb ? 'RGB' : tr(locale, 'No RGB', '無 RGB', 'RGB なし', 'RGB 없음');
  const compatCases = data.cases.filter((c) => c.fan_slots.some((s) => s.size_mm === fan.size_mm));
  const totalSlots = data.cases.reduce((sum, c) => sum + c.fan_slots.filter((s) => s.size_mm === fan.size_mm).length, 0);

  const stats = statsHtml([
    { label: tr(locale, 'Size', '尺寸', 'サイズ', '크기'), value: `${fan.size_mm} mm`, note: rgbLabel },
    { label: tr(locale, 'Max airflow', '最大風量', '最大風量', '최대 풍량'), value: `${fan.airflow_cfm} CFM`, note: tr(locale, 'rated by the maker', '官方額定值', 'メーカー定格値', '제조사 정격') },
    { label: tr(locale, 'Static pressure', '靜壓', '静圧', '정압'), value: `${fan.static_pressure_mmh2o} mmH₂O`, note: tr(locale, 'against filters & fins', '對抗隔塵網同鰭片', 'フィルター・フィン向け', '필터·핀 대응') },
    { label: tr(locale, 'Max speed', '最高轉速', '最高回転数', '최고 속도'), value: `${fan.max_rpm} RPM`, note: fan.connector },
    { label: tr(locale, 'Noise level', '噪音', '騒音値', '소음'), value: `${fan.noise_dba} dB(A)`, note: tr(locale, 'at maximum speed', '最高轉速時', '最高回転時', '최고 속도 기준') },
    { label: tr(locale, 'Case fit', '機箱相容', 'ケース適合', '케이스 호환'), value: `${compatCases.length} / ${data.cases.length}`, note: tr(locale, `${totalSlots} × ${fan.size_mm} mm slots`, `${totalSlots} 個 ${fan.size_mm} mm 槽位`, `${totalSlots} × ${fan.size_mm} mm スロット`, `${totalSlots}개 ${fan.size_mm} mm 슬롯`) },
  ]);

  const lead = tr(
    locale,
    `The ${fan.name} is a ${fan.size_mm} mm case fan rated for ${fan.airflow_cfm} CFM and ${fan.static_pressure_mmh2o} mmH₂O of static pressure, spinning up to ${fan.max_rpm} RPM at a maximum noise level of ${fan.noise_dba} dB(A). In our database ${compatCases.length} of ${data.cases.length} cases have at least one ${fan.size_mm} mm fan slot for it.`,
    `${fan.name} 係一把 ${fan.size_mm} mm 機箱風扇，額定風量 ${fan.airflow_cfm} CFM、靜壓 ${fan.static_pressure_mmh2o} mmH₂O，最高轉速 ${fan.max_rpm} RPM，最高噪音 ${fan.noise_dba} dB(A)。資料庫 20 款機箱入面有 ${compatCases.length} 款設有 ${fan.size_mm} mm 風扇槽位。`,
    `${fan.name} は ${fan.size_mm} mm ケースファンで、風量 ${fan.airflow_cfm} CFM、静圧 ${fan.static_pressure_mmh2o} mmH₂O、最高回転数 ${fan.max_rpm} RPM、最大騒音値 ${fan.noise_dba} dB(A)。データベースの ${data.cases.length} ケース中 ${compatCases.length} ケースに ${fan.size_mm} mm ファンスロットがあります。`,
    `${fan.name}은(는) ${fan.size_mm} mm 케이스 팬으로 풍량 ${fan.airflow_cfm} CFM, 정압 ${fan.static_pressure_mmh2o} mmH₂O, 최고 ${fan.max_rpm} RPM, 최대 소음 ${fan.noise_dba} dB(A)입니다. 데이터베이스의 ${data.cases.length}개 케이스 중 ${compatCases.length}개에 ${fan.size_mm} mm 팬 슬롯이 있습니다.`,
  );

  const specRows: Array<[string, string]> = [
    [tr(locale, 'Brand', '品牌', 'ブランド', '브랜드'), esc(fan.brand)],
    [tr(locale, 'Category', '類別', 'カテゴリ', '카테고리'), esc(KIND_LABEL.fans[locale])],
    [tr(locale, 'Size', '尺寸', 'サイズ', '크기'), `${fan.size_mm} mm`],
    [tr(locale, 'Max airflow', '最大風量', '最大風量', '최대 풍량'), `${fan.airflow_cfm} CFM`],
    [tr(locale, 'Static pressure', '靜壓', '静圧', '정압'), `${fan.static_pressure_mmh2o} mmH₂O`],
    [tr(locale, 'Max speed', '最高轉速', '最高回転数', '최고 속도'), `${fan.max_rpm} RPM`],
    [tr(locale, 'Noise level', '噪音', '騒音値', '소음'), `${fan.noise_dba} dB(A)`],
    [tr(locale, 'Connector', '接頭', 'コネクタ', '커넥터'), esc(fan.connector)],
    [tr(locale, 'Lighting', '燈光', 'ライティング', '조명'), esc(rgbLabel)],
  ];

  const caseRows = data.cases.map((c) => {
    const compat = c.fan_slots.filter((s) => s.size_mm === fan.size_mm);
    const zoneCounts = new Map<string, number>();
    for (const s of compat) zoneCounts.set(s.zone, (zoneCounts.get(s.zone) ?? 0) + 1);
    const compatText =
      compat.length === 0
        ? `<span class="t-muted">—</span>`
        : `<span class="t-fit">${esc(
            Array.from(zoneCounts.entries())
              .map(([zone, count]) => `${zoneName(locale, zone)} ×${count}`)
              .join(tr(locale, ', ', '、', '、', ', ')),
          )}</span>`;
    return {
      cells: [`<a href="${itemPath(locale, 'cases', c.id)}">${esc(c.name)}</a>`, `${c.fan_slots.length}`, `${compat.length}`, compatText],
      numeric: [1, 2],
      nameCol: true,
    };
  });
  const caseTable = tableHtml(
    [
      tr(locale, 'Case', '機箱', 'ケース', '케이스'),
      tr(locale, 'Fan slots', '風扇槽位', 'ファンスロット', '팬 슬롯'),
      tr(locale, `${fan.size_mm} mm slots`, `${fan.size_mm} mm 槽位`, `${fan.size_mm} mm スロット`, `${fan.size_mm} mm 슬롯`),
      tr(locale, 'Zones', '位置', 'ゾーン', '구역'),
    ],
    caseRows,
  );

  const refStats = statsHtml([
    { label: tr(locale, 'CPU', 'CPU', 'CPU', 'CPU'), value: `${round(t.cpu_temp_c)}°C`, note: `${preset.cpu.name} · ${fmt(t.power_cpu_w)} W` },
    { label: tr(locale, 'GPU', 'GPU', 'GPU', 'GPU'), value: `${round(t.gpu_temp_c)}°C`, note: `${preset.gpu.name} · ${fmt(t.power_gpu_w)} W` },
    { label: tr(locale, 'Case air average', '機箱平均氣溫', 'ケース内平均気温', '케이스 내부 평균'), value: `${fmt1(t.case_avg_temp_c)}°C`, note: tr(locale, 'ambient 24°C', '室溫 24°C', '室温 24°C', '실내 24°C') },
    { label: tr(locale, 'Intake airflow', '入風總量', '吸気合計', '흡기 합계'), value: `${fmt1(t.total_intake_cfm)} CFM`, note: `${tr(locale, 'Pressure', '氣壓', '気圧', '압력')}: ${pressureName(locale, t.pressure)}` },
    { label: tr(locale, 'Effective exchange', '有效換氣', '実効換気量', '실효 환기량'), value: `${fmt1(t.effective_exchange_cfm)} CFM`, note: `${tr(locale, 'Dust index', '入塵指數', 'ホコリ指数', '먼지 지수')}: ${t.dust_index}/100` },
    { label: tr(locale, 'Radiator fans', '冷排風扇', 'ラジエーターファン', '라디에이터 팬'), value: preset.cooler.cooling_spec.fan_count + '× ' + preset.cooler.cooling_spec.fan_size_mm + ' mm', note: tr(locale, 'bound to the cooler', '跟散熱器聯動', 'クーラー連動', '쿨러 연동') },
  ]);

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(
        locale,
        `How much airflow does the ${fan.name} move?`,
        `${fan.name} 風量有幾多？`,
        `${fan.name} の風量はどのくらいですか？`,
        `${fan.name}의 풍량은 얼마인가요?`,
      ),
      a: tr(
        locale,
        `It is rated for ${fan.airflow_cfm} CFM at up to ${fan.max_rpm} RPM, with ${fan.static_pressure_mmh2o} mmH₂O of static pressure and a maximum noise level of ${fan.noise_dba} dB(A).`,
        `官方額定風量 ${fan.airflow_cfm} CFM（最高 ${fan.max_rpm} RPM），靜壓 ${fan.static_pressure_mmh2o} mmH₂O，最高噪音 ${fan.noise_dba} dB(A)。`,
        `定格風量 ${fan.airflow_cfm} CFM（最高 ${fan.max_rpm} RPM）、静圧 ${fan.static_pressure_mmh2o} mmH₂O、最大騒音値 ${fan.noise_dba} dB(A) です。`,
        `정격 풍량 ${fan.airflow_cfm} CFM(최고 ${fan.max_rpm} RPM), 정압 ${fan.static_pressure_mmh2o} mmH₂O, 최대 소음 ${fan.noise_dba} dB(A)입니다.`,
      ),
    },
    {
      q: tr(
        locale,
        `Which fan slots does the ${fan.name} fit?`,
        `${fan.name} 裝得落邊啲風扇槽位？`,
        `${fan.name} はどのファンスロットに取り付けられますか？`,
        `${fan.name}은(는) 어떤 팬 슬롯에 장착되나요?`,
      ),
      a: tr(
        locale,
        `It is a ${fan.size_mm} mm fan, so it fits ${fan.size_mm} mm case fan slots. ${compatCases.length} of our ${data.cases.length} cases have at least one such slot (${totalSlots} slots in total). 160 / 170 mm slots keep the case's own default fan rating.`,
        `佢係 ${fan.size_mm} mm 風扇，對應 ${fan.size_mm} mm 機箱風扇槽位。資料庫 20 款機箱中有 ${compatCases.length} 款設有至少一個 ${fan.size_mm} mm 槽位（合共 ${totalSlots} 個）。160／170 mm 槽位會沿用機箱預設風扇額定值。`,
        `${fan.size_mm} mm ファンなので、${fan.size_mm} mm のケースファンスロットに対応します。データベースの ${data.cases.length} ケース中 ${compatCases.length} ケースに該当スロットがあり、合計 ${totalSlots} スロットです。160／170 mm スロットはケース標準の定格値のままです。`,
        `${fan.size_mm} mm 팬이므로 ${fan.size_mm} mm 케이스 팬 슬롯에 맞습니다. 데이터베이스의 ${data.cases.length}개 케이스 중 ${compatCases.length}개에 해당 슬롯이 있으며 총 ${totalSlots}개입니다. 160／170 mm 슬롯은 케이스 기본 정격을 유지합니다.`,
      ),
    },
    {
      q: tr(
        locale,
        `Does choosing the ${fan.name} change the simulation results?`,
        `揀 ${fan.name} 會唔會改變模擬結果？`,
        `${fan.name} を選ぶとシミュレーション結果は変わりますか？`,
        `${fan.name}을(를) 선택하면 시뮬레이션 결과가 달라지나요?`,
      ),
      a: tr(
        locale,
        `Yes. When selected as the case fan model it replaces the rated CFM of ${fan.size_mm} mm case fan slots, which changes airflow, pressure, dust and estimated temperatures. Radiator fans stay bound to the CPU cooler's own rating, and the case-default option reproduces the original numbers.`,
        `會。喺模擬器揀咗佢做機箱風扇型號之後，${fan.size_mm} mm 機箱風扇槽位會改用佢嘅額定 CFM，風量、氣壓、入塵同溫度估算都會跟住變。冷排風扇維持散熱器本身嘅額定值；揀「機箱預設」就會還原原本數字。`,
        `はい。ケースファンモデルとして選択すると ${fan.size_mm} mm ケースファンスロットの定格 CFM が置き換わり、風量・気圧・ホコリ・推定温度が変わります。ラジエーターファンは CPU クーラー標準のままで、「ケース標準」を選ぶと元の数値に戻ります。`,
        `네. 케이스 팬 모델로 선택하면 ${fan.size_mm} mm 케이스 팬 슬롯의 정격 CFM이 대체되어 풍량, 압력, 먼지, 추정 온도가 달라집니다. 라디에이터 팬은 CPU 쿨러 정격을 유지하며, '케이스 기본'을 선택하면 원래 수치로 돌아갑니다.`,
      ),
    },
  ];

  const alternatives = data.fans.filter((f) => f.id !== fan.id && f.size_mm === fan.size_mm).slice(0, 3).map((f) => f.id);

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁', 'ホーム', '홈'), href: homePath(locale) },
    { label: KIND_LABEL.fans[locale], href: hubPath(locale, 'fans') },
    { label: fan.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.fans[locale])}</p>
  <h1>${esc(fan.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated', '最後更新'))} ${esc(tr(locale, '25 December 2026', '2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${fan.size_mm} mm</span>${fan.rgb ? '<span class="pill pill-orange">RGB</span>' : ''}</div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this fan →', '用呢款風扇開啟模擬器 →', 'このファンでシミュレーターを開く →', '이 팬으로 시뮬레이터 열기 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'fans')}">${esc(tr(locale, 'All case fans', '所有機箱風扇', 'すべてのケースファン', '모든 케이스 팬'))}</a>
  </div>
  ${buyBoxHtml(locale, 'fan', fan.id, fan.name)}
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格', '仕様', '사양'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, `Case fan-slot compatibility (${data.cases.length} cases)`, `機箱風扇槽位相容性（${data.cases.length} 款機箱）`, `ケースファンスロット互換性（${data.cases.length} ケース）`, `케이스 팬 슬롯 호환성 (${data.cases.length}개)`))}</h2>
    ${caseTable}
    <p class="note">${esc(
      tr(
        locale,
        'Only slots whose frame size matches the fan (120 or 140 mm) use the fan airflow. 160 / 170 mm slots and radiator-bound slots keep their own ratings.',
        '只有尺寸相符（120 或 140 mm）嘅機箱風扇槽位會採用呢款風扇嘅風量；160／170 mm 槽位同冷排聯動槽位維持原本額定值。',
        'ファンフレームサイズ（120 または 140 mm）が一致するスロットのみ、このファンの風量を使用します。160／170 mm スロットとラジエーター連動スロットは元の定格値のままです。',
        '팬 프레임 크기(120 또는 140 mm)가 일치하는 슬롯에만 이 팬의 풍량이 적용됩니다. 160／170 mm 슬롯과 라디에이터 연동 슬롯은 원래 정격을 유지합니다.',
      ),
    )}</p>
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Reference build estimate', '預設配置溫度估算', '参考構成の推定温度', '참고 구성 추정치'))}</h2>
    <div class="panel">
      <p class="mt-0">${esc(
        tr(
          locale,
          `Reference configuration: ${refCase.name}, ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name}, case fan model ${fan.name}, 24°C ambient, gaming load.`,
          `參考配置：${refCase.name}、${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}、機箱風扇型號 ${fan.name}、室溫 24°C、打機負載。`,
          `参考構成：${refCase.name}、${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}、ケースファンモデル ${fan.name}、室温 24°C、ゲーミング負荷。`,
          `참고 구성: ${refCase.name}, ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name}, 케이스 팬 모델 ${fan.name}, 실내 24°C, 게이밍 부하.`,
        ),
      )}</p>
      ${refStats}
      <p class="note">${esc(tr(locale, 'Model estimates for comparison only — not laboratory measurements.', '數值為模型估算，僅供比較參考，並非實驗室測量結果。', 'モデル推定値は比較用 — 実験室測定ではありません。', '모델 추정치는 비교용 — 실험실 측정이 아닙니다.'))}</p>
    </div>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedHardwareHtml(locale, data, alternatives)}
  ${relatedGuidesHtml(locale, ['fan-count-rpm-and-noise-tradeoff', 'case-airflow-basics', 'positive-vs-negative-pressure'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${fan.name} in the simulator`, `喺模擬器試下 ${fan.name}`, `シミュレーターで ${fan.name} を試す`, `시뮬레이터에서 ${fan.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: fanTitle(locale, fan),
      description: fanDescription(locale, fan),
      path,
      name: fan.name,
      brand: fan.brand,
      category: 'Case fan',
      kind: 'fan' as const,
      faqs,
    },
  });
}

// ---------------------------------------------------------------------------
// Power supply pages
// ---------------------------------------------------------------------------

function psuTitle(locale: Locale, psu: Psu): string {
  return tr(
    locale,
    `${psu.name}: Wattage, Efficiency & PSU Waste Heat`,
    `${psu.name}：瓦數、效率與電源廢熱估算`,
    `${psu.name}：ワット数・効率・電源廃熱の推定`,
    `${psu.name}: 정격 출력, 효율 및 파워 폐열`,
  );
}

function psuDescription(locale: Locale, psu: Psu): string {
  return tr(
    locale,
    `${psu.name} (${psu.wattage_w} W, ${psu.efficiency_rating}, ${psu.efficiency_pct}% efficiency): estimated PSU waste heat at idle, gaming and stress loads plus load headroom.`,
    `${psu.name}（${psu.wattage_w} W、${psu.efficiency_rating}、效率 ${psu.efficiency_pct}%）：待機／打機／滿載負載下嘅電源廢熱同負載餘裕估算。`,
    `${psu.name}（${psu.wattage_w} W、${psu.efficiency_rating}、効率 ${psu.efficiency_pct}%）：アイドル・ゲーミング・ストレス負荷での電源廃熱と負荷余裕の推定。`,
    `${psu.name} (${psu.wattage_w} W, ${psu.efficiency_rating}, 효율 ${psu.efficiency_pct}%): 아이들·게이밍·스트레스 부하에서의 파워 폐열과 부하 여유 추정.`,
  );
}

function psuBody(locale: Locale, data: HardwareData, thermalOf: (d: HardwareData, c: SimConfig) => ThermalResult, psu: Psu): string {
  const path = itemPath(locale, 'psus', psu.id);
  const refCase = data.cases.find((c) => c.id === 'lian_li_o11_vision_compact') ?? data.cases[0];
  const cooler = data.coolers.find((c) => c.id === 'arctic_lf3_360') ?? data.coolers[0];
  const preset = buildPreset(data, thermalOf, refCase, cooler.id, { psuId: psu.id, load: 'gaming' });
  const cta = simLink(locale, preset.hash);
  const atLoad = (load: LoadMode): ThermalResult => thermalOf(data, { ...preset.cfg, load });
  const tIdle = atLoad('idle');
  const tGame = atLoad('gaming');
  const tStress = atLoad('stress');

  const modularLabel =
    psu.modular === 'full'
      ? tr(locale, 'fully modular', '全模組', 'フルモジュラー', '풀 모듈러')
      : psu.modular === 'semi'
        ? tr(locale, 'semi-modular', '半模組', 'セミモジュラー', '세미 모듈러')
        : tr(locale, 'non-modular', '非模組', '非モジュラー', '논 모듈러');
  const ratingLabel = psu.efficiency_rating;

  const stats = statsHtml([
    { label: tr(locale, 'Rated wattage', '額定瓦數', '定格ワット数', '정격 출력'), value: `${psu.wattage_w} W`, note: modularLabel },
    { label: tr(locale, 'Efficiency', '效率認證', '効率認証', '효율 등급'), value: ratingLabel, note: tr(locale, `${psu.efficiency_pct}% typical`, `${psu.efficiency_pct}% 典型效率`, `Typical ${psu.efficiency_pct}%`, `일반 효율 ${psu.efficiency_pct}%`) },
    { label: tr(locale, 'Waste heat — gaming', '廢熱（打機）', '廃熱（ゲーミング）', '폐열(게이밍)'), value: `${round(tGame.psu_heat_w)} W`, note: tr(locale, `DC load ${round(tGame.psu_dc_load_w)} W · ${round(tGame.psu_load_pct)}% of rating`, `直流負載 ${round(tGame.psu_dc_load_w)} W · 佔額定 ${round(tGame.psu_load_pct)}%`, `DC 負荷 ${round(tGame.psu_dc_load_w)} W · 定格の ${round(tGame.psu_load_pct)}%`, `DC 부하 ${round(tGame.psu_dc_load_w)} W · 정격의 ${round(tGame.psu_load_pct)}%`) },
    { label: tr(locale, 'Waste heat — stress', '廢熱（滿載）', '廃熱（ストレス）', '폐열(스트레스)'), value: `${round(tStress.psu_heat_w)} W`, note: tr(locale, `DC load ${round(tStress.psu_dc_load_w)} W · ${round(tStress.psu_load_pct)}% of rating`, `直流負載 ${round(tStress.psu_dc_load_w)} W · 佔額定 ${round(tStress.psu_load_pct)}%`, `DC 負荷 ${round(tStress.psu_dc_load_w)} W · 定格の ${round(tStress.psu_load_pct)}%`, `DC 부하 ${round(tStress.psu_dc_load_w)} W · 정격의 ${round(tStress.psu_load_pct)}%`) },
    { label: tr(locale, 'Length', '長度', '長さ', '길이'), value: `${psu.length_mm} mm`, note: `${psu.fan_size_mm} mm fan` },
    { label: tr(locale, 'ATX 3 / PCIe 5', 'ATX 3／PCIe 5', 'ATX 3 / PCIe 5', 'ATX 3 / PCIe 5'), value: psu.atx3 ? tr(locale, 'Yes', '支援', '対応', '지원') : tr(locale, 'No', '唔支援', '非対応', '미지원'), note: psu.atx3 ? '12V-2x6' : '8-pin PCIe' },
  ]);

  const lead = tr(
    locale,
    `The ${psu.name} is a ${psu.wattage_w} W ${modularLabel} power supply with ${ratingLabel} certification and ${psu.efficiency_pct}% typical efficiency. In the reference build (${refCase.name}, ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name}) it draws about ${round(tGame.psu_dc_load_w)} W DC while gaming, pulling ${round(tGame.psu_input_w)} W from the wall; the remaining ${round(tGame.psu_heat_w)} W is released as heat inside the case. Under a stress load (${round(tStress.psu_dc_load_w)} W DC) the waste heat is about ${round(tStress.psu_heat_w)} W — ${round(tStress.psu_load_pct)}% of its ${psu.wattage_w} W rating.`,
    `${psu.name} 係一款 ${psu.wattage_w} W ${modularLabel}電源供應器，${ratingLabel} 認證、典型效率 ${psu.efficiency_pct}%。喺參考配置（${refCase.name}、${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}）之下，打機時直流負載約 ${round(tGame.psu_dc_load_w)} W，牆身輸入約 ${round(tGame.psu_input_w)} W，其餘約 ${round(tGame.psu_heat_w)} W 會以熱能釋放喺機箱入面。滿載時直流負載約 ${round(tStress.psu_dc_load_w)} W，廢熱約 ${round(tStress.psu_heat_w)} W，佔 ${psu.wattage_w} W 額定約 ${round(tStress.psu_load_pct)}%。`,
    `${psu.name} は ${psu.wattage_w} W の${modularLabel}電源ユニットで、${ratingLabel} 認証・典型効率 ${psu.efficiency_pct}% です。参考構成（${refCase.name}、${preset.cpu.name}、${preset.gpu.name}、${preset.cooler.name}）では、ゲーミング時の DC 負荷が約 ${round(tGame.psu_dc_load_w)} W、コンセントからの入力が約 ${round(tGame.psu_input_w)} W、残りの約 ${round(tGame.psu_heat_w)} W がケース内で熱として放出されます。ストレス負荷（DC ${round(tStress.psu_dc_load_w)} W）では廃熱は約 ${round(tStress.psu_heat_w)} W（${psu.wattage_w} W 定格の約 ${round(tStress.psu_load_pct)}%）です。`,
    `${psu.name}은(는) ${psu.wattage_w} W ${modularLabel} 파워서플라이로 ${ratingLabel} 인증, 일반 효율 ${psu.efficiency_pct}%입니다. 참고 구성(${refCase.name}, ${preset.cpu.name}, ${preset.gpu.name}, ${preset.cooler.name})에서 게이밍 시 DC 부하는 약 ${round(tGame.psu_dc_load_w)} W, 콘센트 입력은 약 ${round(tGame.psu_input_w)} W이며, 나머지 약 ${round(tGame.psu_heat_w)} W가 케이스 내부에서 열로 방출됩니다. 스트레스 부하(DC ${round(tStress.psu_dc_load_w)} W)에서는 폐열이 약 ${round(tStress.psu_heat_w)} W(${psu.wattage_w} W 정격의 약 ${round(tStress.psu_load_pct)}%)입니다.`,
  );

  const specRows: Array<[string, string]> = [
    [tr(locale, 'Brand', '品牌', 'ブランド', '브랜드'), esc(psu.brand)],
    [tr(locale, 'Rated wattage', '額定瓦數', '定格ワット数', '정격 출력'), `${psu.wattage_w} W`],
    [tr(locale, 'Efficiency rating', '效率認證', '効率認証', '효율 등급'), esc(ratingLabel)],
    [tr(locale, 'Typical efficiency', '典型效率', '典型効率', '일반 효율'), `${psu.efficiency_pct}%`],
    [tr(locale, 'Modular', '模組化', 'モジュラー', '모듈러'), esc(modularLabel)],
    [tr(locale, 'ATX 3 / PCIe 5', 'ATX 3／PCIe 5', 'ATX 3 / PCIe 5', 'ATX 3 / PCIe 5'), psu.atx3 ? tr(locale, 'Yes — native 12V-2x6', '支援——原生 12V-2x6', '対応 — ネイティブ 12V-2x6', '지원 — 네이티브 12V-2x6') : tr(locale, 'No — 8-pin PCIe only', '唔支援——只有 8-pin PCIe', '非対応 — 8-pin PCIe のみ', '미지원 — 8-pin PCIe만')],
    [tr(locale, 'Length', '長度', '長さ', '길이'), `${psu.length_mm} mm`],
    [tr(locale, 'Fan size', '風扇尺寸', 'ファンサイズ', '팬 크기'), `${psu.fan_size_mm} mm`],
  ];

  const heatRows = [
    { load: 'idle' as LoadMode, t: tIdle },
    { load: 'gaming' as LoadMode, t: tGame },
    { load: 'stress' as LoadMode, t: tStress },
  ].map(({ load, t }) => ({
    cells: [
      `<strong>${esc(loadName(locale, load))}</strong>`,
      `${fmt(t.power_cpu_w + t.power_gpu_w)} W`,
      `${round(t.psu_dc_load_w)} W`,
      `${round(t.psu_input_w)} W`,
      `<span class="t-tight">${fmt1(t.psu_heat_w)} W</span>`,
      `${round(t.psu_load_pct)}%`,
    ],
    numeric: [1, 2, 3, 4, 5],
    nameCol: true,
  }));
  const heatTable = tableHtml(
    [
      tr(locale, 'Load', '負載', '負荷', '부하'),
      tr(locale, 'CPU + GPU power', 'CPU＋GPU 功耗', 'CPU + GPU 電力', 'CPU + GPU 전력'),
      tr(locale, 'PSU DC load (+40 W)', '電源直流負載（＋40 W）', '電源 DC 負荷（+40 W）', '파워 DC 부하(+40 W)'),
      tr(locale, 'AC input', '牆身輸入', 'コンセント入力', '콘센트 입력'),
      tr(locale, 'Waste heat', '廢熱', '廃熱', '폐열'),
      tr(locale, '% of rating', '佔額定', '定格比', '정격 대비'),
    ],
    heatRows,
  );

  const faqs: Array<{ q: string; a: string }> = [
    {
      q: tr(
        locale,
        `How much waste heat does the ${psu.name} produce?`,
        `${psu.name} 會產生幾多廢熱？`,
        `${psu.name} はどのくらいの廃熱を出しますか？`,
        `${psu.name}은(는) 얼마나 많은 폐열을 발생시키나요?`,
      ),
      a: tr(
        locale,
        `Waste heat = DC load × (1 / efficiency − 1). With ${psu.efficiency_pct}% efficiency, the reference gaming build (${round(tGame.psu_dc_load_w)} W DC) releases about ${round(tGame.psu_heat_w)} W inside the case and the stress build (${round(tStress.psu_dc_load_w)} W DC) about ${round(tStress.psu_heat_w)} W. This heat is added to the bottom zone of the thermal model.`,
        `廢熱 = 直流負載 ×（1／效率 − 1）。以 ${psu.efficiency_pct}% 效率計，參考打機配置（直流 ${round(tGame.psu_dc_load_w)} W）約釋放 ${round(tGame.psu_heat_w)} W 熱能，滿載配置（直流 ${round(tStress.psu_dc_load_w)} W）約 ${round(tStress.psu_heat_w)} W；呢部分熱會加入熱模型嘅底部區域。`,
        `廃熱 = DC 負荷 ×（1 / 効率 − 1）。効率 ${psu.efficiency_pct}% の場合、参考ゲーミング構成（DC ${round(tGame.psu_dc_load_w)} W）で約 ${round(tGame.psu_heat_w)} W、ストレス構成（DC ${round(tStress.psu_dc_load_w)} W）で約 ${round(tStress.psu_heat_w)} W がケース内に放出され、熱モデルの下部ゾーンに加算されます。`,
        `폐열 = DC 부하 × (1 / 효율 − 1). 효율 ${psu.efficiency_pct}% 기준으로 참고 게이밍 구성(DC ${round(tGame.psu_dc_load_w)} W)은 약 ${round(tGame.psu_heat_w)} W, 스트레스 구성(DC ${round(tStress.psu_dc_load_w)} W)은 약 ${round(tStress.psu_heat_w)} W를 케이스 내부에 방출하며, 이 열은 열 모델의 하단 구역에 더해집니다.`,
      ),
    },
    {
      q: tr(
        locale,
        `Is the ${psu.name} enough for my build?`,
        `${psu.name} 夠唔夠推我個配置？`,
        `${psu.name} は自分の構成に十分ですか？`,
        `${psu.name}은(는) 내 빌드에 충분한가요?`,
      ),
      a: tr(
        locale,
        `The simulator estimates DC load as CPU power + GPU power + 40 W for the motherboard, RAM, storage and fans. This unit is rated for ${psu.wattage_w} W; the reference build needs about ${round(tGame.psu_dc_load_w)} W gaming and ${round(tStress.psu_dc_load_w)} W stress. Pick a model with headroom for future upgrades — the simulator shows the load percentage and flags an overload warning above 100%.`,
        `模擬器估算直流負載 = CPU 功耗＋GPU 功耗＋40 W（主板、RAM、儲存裝置同風扇）。呢款電源額定 ${psu.wattage_w} W；參考配置打機約需 ${round(tGame.psu_dc_load_w)} W、滿載約 ${round(tStress.psu_dc_load_w)} W。建議揀有升級餘裕嘅型號——模擬器會顯示負載百分比，超過 100% 會發出過載警告。`,
        `シミュレーターは DC 負荷を CPU 電力 + GPU 電力 + 40 W（マザーボード・RAM・ストレージ・ファン）で推定します。このユニットは ${psu.wattage_w} W 定格で、参考構成はゲーミング約 ${round(tGame.psu_dc_load_w)} W、ストレス約 ${round(tStress.psu_dc_load_w)} W が必要です。将来のアップグレード余裕を考えて選びましょう。負荷率が表示され、100% を超えると過負荷警告が出ます。`,
        `시뮬레이터는 DC 부하를 CPU 전력 + GPU 전력 + 40 W(메인보드, RAM, 저장장치, 팬)로 추정합니다. 이 제품은 ${psu.wattage_w} W 정격이며 참고 구성은 게이밍 약 ${round(tGame.psu_dc_load_w)} W, 스트레스 약 ${round(tStress.psu_dc_load_w)} W가 필요합니다. 업그레이드 여유를 고려해 선택하세요. 부하율이 표시되며 100%를 넘으면 과부하 경고가 나타납니다.`,
      ),
    },
    {
      q: tr(
        locale,
        `Does PSU efficiency change case temperatures?`,
        `電源效率會唔會影響機箱溫度？`,
        `電源効率はケース温度に影響しますか？`,
        `파워 효율이 케이스 온도에 영향을 주나요?`,
      ),
      a: tr(
        locale,
        `Yes, indirectly. Every watt of PSU waste heat is released into the bottom zone of the case and eventually leaves with the exhaust air, slightly warming the intake air of the GPU and CPU. A Platinum or Titanium unit wastes a few watts less than a Gold unit of the same load — a small effect next to GPU or CPU power, but the simulator accounts for it.`,
        `會，不過係間接嘅。每一瓦電源廢熱都會釋放喺機箱底部區域，最後跟隨排風離開機箱，令 GPU 同 CPU 嘅進氣輕微升溫。同負載下 Platinum／Titanium 型號会比 Gold 少幾瓦廢熱——相比 GPU／CPU 功耗影響好細，但模擬器會計算埋。`,
        `はい、間接的に影響します。電源の廃熱はすべてケース下部ゾーンに放出され、最終的に排気とともに外へ出る際に GPU や CPU の吸気をわずかに温めます。同じ負荷なら Platinum や Titanium は Gold より数ワット廃熱が少なく、GPU・CPU 電力に比べれば小さいものの、シミュレーターは計算に含めています。`,
        `네, 간접적으로 영향을 줍니다. 파워의 모든 폐열은 케이스 하단 구역으로 방출되어 배기와 함께 빠져나가면서 GPU와 CPU의 흡기 공기를 약간 데웁니다. 같은 부하에서 Platinum·Titanium 제품은 Gold보다 몇 W 적은 폐열을 내며, GPU·CPU 전력에 비하면 작지만 시뮬레이터는 이를 계산에 포함합니다.`,
      ),
    },
  ];

  const alternatives = [...data.psus]
    .filter((p) => p.id !== psu.id)
    .sort((a, b) => Math.abs(a.wattage_w - psu.wattage_w) - Math.abs(b.wattage_w - psu.wattage_w) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
    .slice(0, 3)
    .map((p) => p.id);

  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁', 'ホーム', '홈'), href: homePath(locale) },
    { label: KIND_LABEL.psus[locale], href: hubPath(locale, 'psus') },
    { label: psu.name },
  ])}
<article>
  <p class="kicker">${esc(KIND_KICKER.psus[locale])}</p>
  <h1>${esc(psu.name)}</h1>
  <p class="lead">${esc(lead)}</p>
  <div class="meta-row"><span>${esc(tr(locale, 'Updated', '最後更新'))} ${esc(tr(locale, '25 December 2026', '2026 年 12 月 25 日'))}</span><span class="dot"></span><span class="pill pill-cyan">${psu.wattage_w} W</span><span class="pill pill-orange">${esc(ratingLabel)}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator with this PSU →', '用呢款電源開啟模擬器 →', 'この電源でシミュレーターを開く →', '이 파워로 시뮬레이터 열기 →'))}</a>
    <a class="btn" href="${hubPath(locale, 'psus')}">${esc(tr(locale, 'All power supplies', '所有電源', 'すべての電源ユニット', '모든 파워서플라이'))}</a>
  </div>
  ${buyBoxHtml(locale, 'psu', psu.id, psu.name)}
  ${stats}

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'Specifications', '詳細規格', '仕様', '사양'))}</h2>
    ${kvTable(locale, specRows)}
  </section>

  <section class="section">
    <h2 class="sec">${esc(tr(locale, 'PSU load & waste heat', '電源負載與廢熱', '電源負荷と廃熱', '파워 부하 및 폐열'))}</h2>
    ${heatTable}
    <p class="note">${esc(
      tr(
        locale,
        'Reference build: Lian Li O11 Vision Compact, Ryzen 7 9800X3D, GeForce RTX 5080, Arctic Liquid Freezer III 360, default fan profile, 24°C ambient. DC load = CPU + GPU + 40 W platform baseline; AC input = DC load / efficiency; waste heat = AC input − DC load, released into the bottom zone of the thermal model.',
        '參考配置：Lian Li O11 Vision Compact、Ryzen 7 9800X3D、GeForce RTX 5080、Arctic Liquid Freezer III 360、預設風扇、室溫 24°C。直流負載 = CPU＋GPU＋40 W 平台基線；牆身輸入 = 直流負載／效率；廢熱 = 輸入 − 直流負載，會釋放喺熱模型底部區域。',
        '参考構成：Lian Li O11 Vision Compact、Ryzen 7 9800X3D、GeForce RTX 5080、Arctic Liquid Freezer III 360、デフォルトファンプロファイル、室温 24°C。DC 負荷 = CPU + GPU + 40 W プラットフォーム、コンセント入力 = DC 負荷 / 効率、廃熱 = 入力 − DC 負荷で、熱モデルの下部ゾーンに放出されます。',
        '참고 구성: Lian Li O11 Vision Compact, Ryzen 7 9800X3D, GeForce RTX 5080, Arctic Liquid Freezer III 360, 기본 팬 프로필, 실내 24°C. DC 부하 = CPU + GPU + 40 W 플랫폼, 콘센트 입력 = DC 부하 / 효율, 폐열 = 입력 − DC 부하이며 열 모델의 하단 구역으로 방출됩니다.',
      ),
    )}</p>
  </section>

  ${faqHtml(locale, faqs)}
  ${relatedHardwareHtml(locale, data, alternatives)}
  ${relatedGuidesHtml(locale, ['how-the-simulator-works', 'case-airflow-basics', 'positive-vs-negative-pressure'])}
  ${ctaBandHtml(locale, cta, tr(locale, `Try the ${psu.name} in the simulator`, `喺模擬器試下 ${psu.name}`, `シミュレーターで ${psu.name} を試す`, `시뮬레이터에서 ${psu.name} 사용해 보기`))}
</article>`;

  return JSON.stringify({
    body,
    meta: {
      title: psuTitle(locale, psu),
      description: psuDescription(locale, psu),
      path,
      name: psu.name,
      brand: psu.brand,
      category: 'Power supply',
      kind: 'psu' as const,
      faqs,
    },
  });
}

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
  <div class="meta-row"><span>${esc(tr(locale, 'Updated 25 December 2026', '最後更新：2026 年 12 月 25 日'))}</span><span class="dot"></span><span>${esc(tr(locale, `${guide.readMinutes} min read`, `閱讀時間約 ${guide.readMinutes} 分鐘`, `約 ${guide.readMinutes} 分で読了`, `약 ${guide.readMinutes}분 읽기`))}</span></div>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →'))}</a>
    <a class="btn" href="${guidesHubPath(locale)}">${esc(tr(locale, 'All guides', '所有指南'))}</a>
  </div>
  <div class="panel" style="margin-top:22px">
${sectionsHtml}
  </div>
  ${faqHtml(locale, g.faqs)}
  ${relatedHardwareHtml(locale, data, GUIDE_HARDWARE[guide.slug] ?? [])}
  ${relatedGuidesHtml(locale, guide.related)}
  ${ctaBandHtml(locale, cta)}
</article>`;

  return JSON.stringify({ body, meta: { path, title: guideMetaTitle(locale, guide), description: g.description } });
}

function hubCards(locale: Locale, kind: HubKind, data: HardwareData): string {
  if (kind === 'cases') {
    return `<div class="cards">${data.cases
      .map((c) => {
        const d = c.dimensions_mm;
        return `<a class="card" href="${itemPath(locale, 'cases', c.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(caseCategory(locale, c.category))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(tr(locale, `${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm · ${fmt1(c.volume_liters)} L`, `${fmt(d.depth)}×${fmt(d.width)}×${fmt(d.height)} mm · ${fmt1(c.volume_liters)} L`))}<br>${esc(tr(locale, `GPU ≤ ${c.clearances_mm.max_gpu_length} mm · Cooler ≤ ${c.clearances_mm.max_cooler_height} mm`, `顯示卡 ≤ ${c.clearances_mm.max_gpu_length} mm · 散熱器 ≤ ${c.clearances_mm.max_cooler_height} mm`, `GPU ≤ ${c.clearances_mm.max_gpu_length} mm · クーラー ≤ ${c.clearances_mm.max_cooler_height} mm`, `GPU ≤ ${c.clearances_mm.max_gpu_length} mm · 쿨러 ≤ ${c.clearances_mm.max_cooler_height} mm`))}</p>
        <span class="card-meta">${esc(tr(locale, `${c.fan_slots.length} fan slots · ${c.radiator_mounts.length} radiator mounts →`, `${c.fan_slots.length} 個風扇槽位 · ${c.radiator_mounts.length} 個冷排安裝區 →`, `ファンスロット ${c.fan_slots.length} · ラジエーター取り付け位置 ${c.radiator_mounts.length} →`, `팬 슬롯 ${c.fan_slots.length} · 라디에이터 장착 위치 ${c.radiator_mounts.length} →`))}</span>
      </a>`;
      })
      .join('')}</div>`;
  }
  if (kind === 'coolers') {
    return `<div class="cards">${data.coolers
      .map((c) => {
        const fit = data.cases.filter((pc) => cleanMountFor(data, pc, c)).length;
        const spec = c.type === 'air'
          ? tr(locale, `${c.dimensions_mm.height_z} mm tall`, `高 ${c.dimensions_mm.height_z} mm`, `高さ ${c.dimensions_mm.height_z} mm`, `높이 ${c.dimensions_mm.height_z} mm`)
          : tr(locale, `${c.radiator_spec.size_mm} mm rad · ${c.radiator_spec.total_thickness_mm} mm total`, `${c.radiator_spec.size_mm} mm 冷排 · 總厚 ${c.radiator_spec.total_thickness_mm} mm`, `${c.radiator_spec.size_mm} mm ラジエーター · 合計 ${c.radiator_spec.total_thickness_mm} mm`, `${c.radiator_spec.size_mm} mm 라디에이터 · 총 ${c.radiator_spec.total_thickness_mm} mm`);
        return `<a class="card" href="${itemPath(locale, 'coolers', c.id)}">
        <div class="card-top"><span class="tag ${c.type === 'air' ? 'tag-air' : 'tag-aio'}">${esc(coolerStyle(locale, c.style))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(spec)}<br>${esc(tr(locale, `${c.cooling_spec.max_tdp_w} W TDP · ${fmtRes(c.cooling_spec.thermal_resistance_c_per_w)} °C/W`, `${c.cooling_spec.max_tdp_w} W TDP · ${fmtRes(c.cooling_spec.thermal_resistance_c_per_w)} °C/W`))}</p>
        <span class="card-meta">${esc(tr(locale, `Fits ${fit}/${data.cases.length} cases cleanly →`, `${fit}/${data.cases.length} 款機箱完全相容 →`, `${fit}/${data.cases.length} ケースに干渉なく適合 →`, `${fit}/${data.cases.length}개 케이스에 간섭 없이 장착 →`))}</span>
      </a>`;
      })
      .join('')}</div>`;
  }
  if (kind === 'cpus') {
    return `<div class="cards">${data.cpus
      .map(
        (c) => `<a class="card" href="${itemPath(locale, 'cpus', c.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(c.socket)}</span><span class="pill pill-orange">${esc(tr(locale, `${c.power_w.stress} W stress`, `滿載 ${c.power_w.stress} W`, `ストレス ${c.power_w.stress} W`, `스트레스 ${c.power_w.stress} W`))}</span></div>
        <h3>${esc(c.name)}</h3>
        <p>${esc(tr(locale, `Idle ${c.power_w.idle} W · gaming ${c.power_w.gaming} W · stress ${c.power_w.stress} W. Tj max ${c.thermal_spec.tj_max_c}°C.`, `待機 ${c.power_w.idle} W · 打機 ${c.power_w.gaming} W · 滿載 ${c.power_w.stress} W；Tj 上限 ${c.thermal_spec.tj_max_c}°C。`, `アイドル ${c.power_w.idle} W · ゲーミング ${c.power_w.gaming} W · ストレス ${c.power_w.stress} W。Tj 上限 ${c.thermal_spec.tj_max_c}°C。`, `아이들 ${c.power_w.idle} W · 게이밍 ${c.power_w.gaming} W · 스트레스 ${c.power_w.stress} W. Tj 최대 ${c.thermal_spec.tj_max_c}°C.`))}</p>
        <span class="card-meta">${esc(tr(locale, 'Power, cooler pairing & temps →', '功耗、散熱配對同溫度 →'))}</span>
      </a>`,
      )
      .join('')}</div>`;
  }
  if (kind === 'gpus') {
    return `<div class="cards">${data.gpus
      .map((g) => {
        const fit = data.cases.filter((c) => c.clearances_mm.max_gpu_length >= g.dimensions_mm.length).length;
        return `<a class="card" href="${itemPath(locale, 'gpus', g.id)}">
        <div class="card-top"><span class="pill pill-cyan">${esc(g.architecture)}</span><span class="pill pill-orange">${esc(tr(locale, `${g.power_w.stress} W stress`, `滿載 ${g.power_w.stress} W`, `ストレス ${g.power_w.stress} W`, `스트레스 ${g.power_w.stress} W`))}</span></div>
        <h3>${esc(g.name)}</h3>
        <p>${esc(tr(locale, `${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} slots · ${g.power_w.gaming} W gaming`, `長 ${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} 槽 · 打機 ${g.power_w.gaming} W`, `長さ ${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} スロット · ゲーミング ${g.power_w.gaming} W`, `길이 ${g.dimensions_mm.length} mm · ${fmt1(g.dimensions_mm.slots)} 슬롯 · 게이밍 ${g.power_w.gaming} W`))}</p>
        <span class="card-meta">${esc(tr(locale, `Fits ${fit}/${data.cases.length} cases →`, `${fit}/${data.cases.length} 款機箱裝得落 →`, `${fit}/${data.cases.length} ケースに適合 →`, `${fit}/${data.cases.length}개 케이스 호환 →`))}</span>
      </a>`;
      })
      .join('')}</div>`;
  }
  if (kind === 'fans') {
    return `<div class="cards">${data.fans
    .map((f) => {
      const fit = data.cases.filter((c) => c.fan_slots.some((s) => s.size_mm === f.size_mm)).length;
      return `<a class="card" href="${itemPath(locale, 'fans', f.id)}">
        <div class="card-top"><span class="pill pill-cyan">${f.size_mm} mm</span>${f.rgb ? '<span class="pill pill-orange">RGB</span>' : ''}</div>
        <h3>${esc(f.name)}</h3>
        <p>${esc(tr(locale, `${f.airflow_cfm} CFM · ${f.static_pressure_mmh2o} mmH₂O`, `${f.airflow_cfm} CFM · ${f.static_pressure_mmh2o} mmH₂O`))}<br>${esc(tr(locale, `${f.max_rpm} RPM · ${f.noise_dba} dB(A)`, `${f.max_rpm} RPM · ${f.noise_dba} dB(A)`))}</p>
        <span class="card-meta">${esc(tr(locale, `Fits ${fit}/${data.cases.length} cases →`, `${fit}/${data.cases.length} 款機箱有 ${f.size_mm} mm 槽位 →`, `${fit}/${data.cases.length} ケースに対応 →`, `${fit}/${data.cases.length}개 케이스 호환 →`))}</span>
      </a>`;
    })
    .join('')}</div>`;
  }
  // Power supplies (waste heat shown for the 430 W DC gaming reference build)
  return `<div class="cards">${data.psus
    .map((p) => {
      const heat = round(430 * (100 / p.efficiency_pct - 1));
      return `<a class="card" href="${itemPath(locale, 'psus', p.id)}">
        <div class="card-top"><span class="pill pill-cyan">${p.wattage_w} W</span><span class="pill pill-orange">${esc(p.efficiency_rating)}</span>${p.atx3 ? '<span class="pill">ATX 3</span>' : ''}</div>
        <h3>${esc(p.name)}</h3>
        <p>${esc(tr(locale, `${p.efficiency_pct}% efficiency · ${p.length_mm} mm`, `${p.efficiency_pct}% 效率 · ${p.length_mm} mm`, `効率 ${p.efficiency_pct}% · ${p.length_mm} mm`, `효율 ${p.efficiency_pct}% · ${p.length_mm} mm`))}<br>${esc(tr(locale, `≈ ${heat} W waste heat at 430 W gaming load`, `打機 430 W 負載時約 ${heat} W 廢熱`, `ゲーミング 430 W 負荷で約 ${heat} W の廃熱`, `게이밍 430 W 부하에서 약 ${heat} W 폐열`))}</p>
        <span class="card-meta">${esc(tr(locale, 'Wattage, efficiency & heat →', '瓦數、效率與廢熱 →', 'ワット数・効率・廃熱 →', '출력·효율·폐열 →'))}</span>
      </a>`;
    })
    .join('')}</div>`;
}

function guidesCards(locale: Locale, guides: Guide[]): string {
  return `<div class="cards">${guides
    .map(
      (g) => `<a class="card" href="${guidePath(locale, g.slug)}">
      <div class="card-top"><span class="pill pill-cyan">${esc(GUIDE_CATEGORY_LABEL[g.category][locale])}</span><span class="pill">${esc(tr(locale, `${g.readMinutes} min`, `${g.readMinutes} 分鐘`, `${g.readMinutes} 分`, `${g.readMinutes}분`))}</span></div>
      <h3>${esc(g[locale].title)}</h3>
      <p>${esc(g[locale].description)}</p>
      <span class="card-meta">${esc(tr(locale, 'Read guide →', '閱讀指南 →'))}</span>
    </a>`,
    )
    .join('')}</div>`;
}

function hubBody(locale: Locale, data: HardwareData, kind: HubKind): string {
  const info: Record<HubKind, { h1: L4; lead: L4; title: L4; desc: L4 }> = {
    cases: {
      title: {
        en: 'PC Case Database: 20 Cases Compared',
        'zh-HK': '機箱資料庫：20 款機箱風道、限高與相容性',
        ja: 'PC ケースデータベース：20 ケース比較',
        ko: 'PC 케이스 데이터베이스: 20개 케이스 비교',
      },
      desc: {
        en: 'Browse 20 PC cases with GPU length limits, CPU cooler height clearance, fan slot counts, radiator mounts and full compatibility tables.',
        'zh-HK': '瀏覽 20 款 PC 機箱嘅顯示卡限長、CPU 散熱器限高、風扇槽位、冷排安裝位同完整相容性表。',
        ja: 'GPU 最大長、CPU クーラー最大高、ファンスロット数、ラジエーター取り付け位置、完全な互換表を備えた 20 ケースを一覧。',
        ko: 'GPU 길이 제한, CPU 쿨러 높이 간격, 팬 슬롯 수, 라디에이터 장착 위치, 전체 호환 표를 제공하는 20개 PC 케이스를 둘러보세요.',
      },
      h1: { en: 'PC Case Database', 'zh-HK': '機箱資料庫', ja: 'PC ケースデータベース', ko: 'PC 케이스 데이터베이스' },
      lead: {
        en: 'Every case in the simulator, from compact mATX boxes to dual-chamber showcases. Open any case for clearance tables, radiator mounts, GPU and cooler fit lists and a reference temperature estimate.',
        'zh-HK': '模擬器收錄嘅所有機箱，由緊湊 mATX 到雙艙展示型都有。打開任何一款可以睇到空間表、冷排安裝位、GPU 同散熱器相容清單，以及參考溫度估算。',
        ja: 'コンパクト mATX からデュアルチャンバーのショーケースまで、シミュレーター収録の全ケース。各ケースを開くとクリアランス表、ラジエーター取り付け位置、GPU・クーラー適合リスト、参考温度推定を確認できます。',
        ko: '컴팩트 mATX부터 듀얼 챔버 쇼케이스까지 시뮬레이터의 모든 케이스. 각 케이스를 열면 간격 표, 라디에이터 장착 위치, GPU·쿨러 호환 목록, 참고 온도 추정을 볼 수 있습니다.',
      },
    },
    coolers: {
      title: {
        en: 'CPU Cooler Database: 10 Air + 10 AIO Coolers',
        'zh-HK': 'CPU 散熱器資料庫：10 風冷＋10 一體式水冷',
        ja: 'CPU クーラーデータベース：空冷 10 + AIO 10',
        ko: 'CPU 쿨러 데이터베이스: 공랭 10 + AIO 10',
      },
      desc: {
        en: 'Compare 20 CPU coolers by TDP rating, thermal resistance, height or radiator thickness, case compatibility and estimated CPU temperatures.',
        'zh-HK': '比較 20 款 CPU 散熱器嘅 TDP 評級、熱阻、高度或冷排厚度、機箱相容性同 CPU 溫度估算。',
        ja: '20 種類の CPU クーラーを TDP 定格、熱抵抗、高さ・ラジエーター厚、ケース互換性、推定 CPU 温度で比較。',
        ko: '20종 CPU 쿨러를 TDP 등급, 열 저항, 높이·라디에이터 두께, 케이스 호환성, 추정 CPU 온도로 비교하세요.',
      },
      h1: { en: 'CPU Cooler Database', 'zh-HK': 'CPU 散熱器資料庫', ja: 'CPU クーラーデータベース', ko: 'CPU 쿨러 데이터베이스' },
      lead: {
        en: 'Ten air coolers and ten all-in-one liquid coolers with dimensions, TDP ratings, fan specs, case fit tables and estimated temperatures on three reference CPU loads.',
        'zh-HK': '十款風冷同十款一體式水冷嘅尺寸、TDP 評級、風扇規格、機箱相容表，以及三個參考 CPU 負載嘅溫度估算。',
        ja: '空冷 10 種と一体型水冷 10 種の寸法、TDP 定格、ファン仕様、ケース適合表、3 つの参考 CPU 負荷での推定温度。',
        ko: '공랭 10종과 일체형 수랭 10종의 치수, TDP 등급, 팬 사양, 케이스 호환 표, 세 가지 참고 CPU 부하의 추정 온도.',
      },
    },
    cpus: {
      title: {
        en: 'CPU Power & Cooling Database: 20 Processors',
        'zh-HK': '處理器功耗與散熱資料庫：20 款 CPU',
        ja: 'CPU 電力・冷却データベース：20 プロセッサー',
        ko: 'CPU 전력·쿨링 데이터베이스: 20개 프로세서',
      },
      desc: {
        en: 'Compare 20 CPUs by socket, idle, gaming and stress power, Tj max, and estimated temperatures with air and 360 mm AIO coolers.',
        'zh-HK': '比較 20 款 CPU 嘅插座、待機／打機／滿載功耗、Tj 上限，以及配風冷同 360 mm 水冷嘅溫度估算。',
        ja: '20 種 CPU をソケット、アイドル・ゲーミング・ストレス電力、Tj 上限、空冷・360 mm AIO での推定温度で比較。',
        ko: '20개 CPU를 소켓, 아이들·게이밍·스트레스 전력, Tj 최대, 공랭·360 mm AIO 쿨러의 추정 온도로 비교하세요.',
      },
      h1: { en: 'CPU Database', 'zh-HK': '處理器資料庫', ja: 'CPU データベース', ko: 'CPU 데이터베이스' },
      lead: {
        en: 'Twenty AMD and Intel processors with the power profile and thermal data the simulator uses. Open any CPU to compare estimated temperatures across budget air, premium air and 360 mm AIO coolers.',
        'zh-HK': '收錄 20 款 AMD 同 Intel 處理器，以及模擬器用嘅功耗同熱力數據。打開任何一款可以比較入門風冷、高階風冷同 360 mm 水冷嘅溫度估算。',
        ja: 'シミュレーターが使う電力プロファイルと熱データを備えた AMD・Intel 20 プロセッサー。各 CPU を開くと、エントリー空冷、プレミアム空冷、360 mm AIO での推定温度を比較できます。',
        ko: '시뮬레이터가 사용하는 전력 프로필과 열 데이터를 갖춘 AMD·Intel 20개 프로세서. 각 CPU를 열면 보급형 공랭, 프리미엄 공랭, 360 mm AIO의 추정 온도를 비교할 수 있습니다.',
      },
    },
    gpus: {
      title: {
        en: 'Graphics Card Database: Length, Power & Case Fit',
        'zh-HK': '顯示卡資料庫：長度、功耗與機箱相容性',
        ja: 'グラフィックスカードデータベース：長さ・消費電力・ケース適合',
        ko: '그래픽카드 데이터베이스: 길이, 전력, 케이스 호환',
      },
      desc: {
        en: 'Compare 20 graphics cards by length, thickness, gaming and stress power, flow-through ratio and a live fit table for 20 PC cases.',
        'zh-HK': '比較 20 款顯示卡嘅長度、厚度、打機同滿載功耗、吹透比例，以及 20 款機箱嘅即時相容表。',
        ja: '20 種のグラフィックスカードを長さ、厚さ、ゲーミング・ストレス電力、フロースルー比率、20 ケースの適合表で比較。',
        ko: '20개 그래픽카드를 길이, 두께, 게이밍·스트레스 전력, 플로스루 비율, 20개 케이스 호환 표로 비교하세요.',
      },
      h1: { en: 'Graphics Card Database', 'zh-HK': '顯示卡資料庫', ja: 'グラフィックスカードデータベース', ko: '그래픽카드 데이터베이스' },
      lead: {
        en: 'From 2-slot 1080p cards to 355 mm flagship models. Every GPU page lists dimensions, power, flow-through heat and which of the 20 cases fit with how much clearance.',
        'zh-HK': '由兩槽 1080p 卡到 355 mm 旗艦型號，每張顯示卡頁面都列出尺寸、功耗、吹透熱比例，以及 20 款機箱邊款裝得落、仲剩幾多空間。',
        ja: '2 スロットの 1080p カードから 355 mm のフラッグシップまで。各 GPU ページに寸法、消費電力、フロースルー排熱、20 ケースの適合と余裕を掲載。',
        ko: '2슬롯 1080p 카드부터 355 mm 플래그십까지. 모든 GPU 페이지에 치수, 전력, 플로스루 폐열, 20개 케이스의 장착 여부와 여유를 정리했습니다.',
      },
    },
    fans: {
      title: {
        en: 'Case Fan Database: 20 Popular 120 mm & 140 mm Fans Compared',
        'zh-HK': '機箱風扇資料庫：20 款人氣 120 mm／140 mm 風扇比較',
        ja: 'ケースファンデータベース：人気 120 mm・140 mm ファン 20 種を比較',
        ko: '케이스 팬 데이터베이스: 인기 120 mm·140 mm 팬 20종 비교',
      },
      desc: {
        en: 'Compare 20 popular 120 mm and 140 mm case fans by airflow (CFM), static pressure, maximum RPM, noise level and which PC cases have matching fan slots.',
        'zh-HK': '比較 20 款人氣 120 mm 同 140 mm 機箱風扇嘅風量（CFM）、靜壓、最高轉速、噪音，以及邊啲機箱有對應風扇槽位。',
        ja: '人気の 120 mm・140 mm ケースファン 20 種を風量（CFM）、静圧、最高回転数、騒音値、対応するケースファンスロットで比較。',
        ko: '인기 있는 120 mm·140 mm 케이스 팬 20종을 풍량(CFM), 정압, 최고 RPM, 소음, 호환 케이스 팬 슬롯으로 비교하세요.',
      },
      h1: {
        en: 'Case Fan Database',
        'zh-HK': '機箱風扇資料庫',
        ja: 'ケースファンデータベース',
        ko: '케이스 팬 데이터베이스',
      },
      lead: {
        en: 'Twenty of the most popular 120 mm and 140 mm case fans with the airflow, static pressure, speed and noise ratings the simulator uses when you pick a fan model. Open any fan for specifications, case slot compatibility and a reference build estimate.',
        'zh-HK': '收錄 20 款最受歡迎嘅 120 mm 同 140 mm 機箱風扇，包括模擬器揀風扇型號時會用到嘅風量、靜壓、轉速同噪音數據。打開任何一款可以睇到規格、機箱槽位相容性同參考配置估算。',
        ja: 'シミュレーターでファンモデルを選ぶときに使う風量・静圧・回転数・騒音データを備えた、人気の 120 mm・140 mm ケースファン 20 種。各ファンを開くと仕様、ケーススロット互換性、参考構成の推定値を確認できます。',
        ko: '시뮬레이터에서 팬 모델을 선택할 때 사용하는 풍량·정압·회전수·소음 데이터를 갖춘 인기 120 mm·140 mm 케이스 팬 20종. 각 팬을 열면 사양, 케이스 슬롯 호환성, 참고 구성 추정치를 볼 수 있습니다.',
      },
    },
    psus: {
      title: {
        en: 'Power Supply Database: 20 PSUs & Their Waste Heat',
        'zh-HK': '電源供應器資料庫：20 款電源與廢熱估算',
        ja: '電源ユニットデータベース：20 製品と廃熱推定',
        ko: '파워서플라이 데이터베이스: 20종 제품과 폐열 추정',
      },
      desc: {
        en: 'Compare 20 popular ATX power supplies by wattage, 80 PLUS efficiency, modular design and estimated PSU waste heat at idle, gaming and stress loads.',
        'zh-HK': '比較 20 款人氣 ATX 電源供應器嘅瓦數、80 PLUS 效率等級、模組化設計，以及待機／打機／滿載時嘅電源廢熱估算。',
        ja: '人気の ATX 電源ユニット 20 製品を、ワット数、80 PLUS 効率、モジュラー設計、アイドル・ゲーミング・ストレス時の推定廃熱で比較。',
        ko: '인기 ATX 파워서플라이 20종을 정격 출력, 80 PLUS 효율, 모듈러 설계, 아이들·게이밍·스트레스 부하의 추정 폐열로 비교하세요.',
      },
      h1: { en: 'Power Supply Database', 'zh-HK': '電源供應器資料庫', ja: '電源ユニットデータベース', ko: '파워서플라이 데이터베이스' },
      lead: {
        en: 'Twenty popular ATX power supplies from 750 W to 1200 W with their 80 PLUS efficiency class and the waste heat each one releases inside the case. PSU waste heat = DC load × (1 / efficiency − 1) and enters the bottom zone of the thermal model.',
        'zh-HK': '收錄 20 款由 750 W 到 1200 W 嘅人氣 ATX 電源供應器，列出 80 PLUS 效率等級同每款喺機箱內釋放嘅廢熱。電源廢熱 = 直流負載 ×（1／效率 − 1），會加入熱模型底部區域。',
        ja: '750 W から 1200 W までの人気 ATX 電源ユニット 20 製品と 80 PLUS 効率クラス、ケース内で放出される廃熱を掲載。電源の廃熱 = DC 負荷 ×（1 / 効率 − 1）で、熱モデルの下部ゾーンに入ります。',
        ko: '750 W부터 1200 W까지 인기 ATX 파워서플라이 20종의 80 PLUS 효율 등급과 케이스 내부에서 방출되는 폐열을 정리했습니다. 파워 폐열 = DC 부하 × (1 / 효율 − 1)이며 열 모델의 하단 구역에 반영됩니다.',
      },
    },
  };
  const meta = info[kind];
  const path = hubPath(locale, kind);
  const defaultHash = encodeShareHash(createDefaultConfig(data));
  const cta = simLink(locale, defaultHash);
  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: KIND_LABEL[kind][locale] },
  ])}
<article>
  <p class="kicker">${esc(KIND_LABEL[kind][locale])}</p>
  <h1>${esc(meta.h1[locale])}</h1>
  <p class="lead">${esc(meta.lead[locale])}</p>
  <div class="cta-row">
    <a class="btn btn-primary" href="${cta}">${esc(tr(locale, 'Open simulator →', '開啟模擬器 →'))}</a>
    <a class="btn" href="${guidesHubPath(locale)}">${esc(tr(locale, 'Read the guides', '睇指南文章'))}</a>
  </div>
  <section class="section">
    ${hubCards(locale, kind, data)}
  </section>
  ${ctaBandHtml(locale, cta)}
</article>`;
  return JSON.stringify({ body, meta: { path, title: `${meta.title[locale]} · ${brandName(locale)}`, description: meta.desc[locale] } });
}

function guidesHubBody(locale: Locale): string {
  const path = guidesHubPath(locale);
  const title = tr(locale, 'PC Airflow & Cooling Guides', 'PC 風道與散熱指南');
  const desc = tr(
    locale,
    'Practical guides to PC case airflow, positive and negative pressure, AIO radiator placement, air-cooler direction, GPU flow-through heat and how the simulator works.',
    '實用 PC 風道同散熱指南：氣壓、正負壓、水冷冷排位置、風冷方向、GPU 吹透散熱，以及模擬器方法同限制。',
  );
  const categories: Array<{ id: Guide['category']; label: L4 }> = [
    { id: 'basics', label: { en: 'Airflow basics', 'zh-HK': '風道入門', ja: 'エアフロー入門', ko: '공기흐름 기초' } },
    { id: 'cooling', label: { en: 'Cooling hardware', 'zh-HK': '散熱硬件', ja: '冷却ハードウェア', ko: '쿨링 하드웨어' } },
    { id: 'method', label: { en: 'Methodology', 'zh-HK': '模型方法', ja: 'モデル手法', ko: '모델 방법론' } },
  ];
  const groups = categories
    .map((cat) => {
      const list = GUIDES.filter((g) => g.category === cat.id);
      if (list.length === 0) return '';
      return `<section class="section">
    <h2 class="sec">${esc(cat.label[locale])} <span class="sub">${list.length}</span></h2>
    ${guidesCards(locale, list)}
  </section>`;
    })
    .join('\n');
  const body = `${crumbsHtml([
    { label: tr(locale, 'Home', '首頁'), href: homePath(locale) },
    { label: tr(locale, 'Guides', '指南', 'ガイド', '가이드') },
  ])}
<article>
  <p class="kicker">${esc(tr(locale, 'Guides', '指南文章', 'ガイド', '가이드'))}</p>
  <h1>${esc(title)}</h1>
  <p class="lead">${esc(desc)}</p>
  ${groups}
  ${ctaBandHtml(locale, simPath(locale))}
</article>`;
  return JSON.stringify({ body, meta: { path, title: `${title} · ${brandName(locale)}`, description: desc } });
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
  /** One entry per logical page group; expands to one sitemap <url> per locale. */
  const sitemapEntries: Array<{ enPath: string; changefreq: string; priority: string; lastmod: string }> = [];

  const fileFor = (urlPath: string): string => {
    const clean = urlPath.replace(/^\/+|\/+$/g, '');
    return clean === '' ? 'index.html' : `${clean}/index.html`;
  };
  const addRawPage = (locale: Locale, urlPath: string, html: string): void => {
    files.set(fileFor(urlPath), html);
    pages.push({ path: urlPath, locale, html });
  };

  /**
   * Render an item page from its parsed JSON payload (the body builders return a JSON string so
   * locale-specific metadata, FAQs and JSON-LD stay together in one place).
   */
  const renderItemPage = (
    locale: Locale,
    parsed: {
      body: string;
      meta: {
        title: string;
        description: string;
        path: string;
        kind: 'case' | 'cooler' | 'cpu' | 'gpu' | 'fan' | 'psu';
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
      fan: { hub: hubPath(locale, 'fans'), label: KIND_LABEL.fans[locale] },
      psu: { hub: hubPath(locale, 'psus'), label: KIND_LABEL.psus[locale] },
    };
    const hub = hubForKind[m.kind];
    const graph: unknown[] = [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: m.name,
        brand: { '@type': 'Brand', name: m.brand },
        category:
          m.kind === 'case'
            ? 'Computer case'
            : m.kind === 'cooler'
              ? 'CPU cooler'
              : m.kind === 'cpu'
                ? 'Processor'
                : m.kind === 'gpu'
                  ? 'Graphics card'
                  : m.kind === 'fan'
                    ? 'Case fan'
                    : 'Power supply',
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
      title: `${m.title} · ${brandName(locale)}`,
      description: m.description,
      ogType: 'article',
      jsonLd: graph,
      body: parsed.body,
      siteUrl: siteUrlArg,
    });
  };

  // ---- Hardware item pages (120 items × 4 locales) ---------------------------
  for (const kind of HUB_KINDS) {
    const list: Array<PcCase | Cooler | Cpu | Gpu | FanModel | Psu> =
      kind === 'cases'
        ? data.cases
        : kind === 'coolers'
          ? data.coolers
          : kind === 'cpus'
            ? data.cpus
            : kind === 'gpus'
              ? data.gpus
              : kind === 'fans'
                ? data.fans
                : data.psus;
    for (const item of list) {
      for (const locale of LOCALES) {
        const parsed = JSON.parse(
          kind === 'cases'
            ? caseBody(locale, data, thermalOf, item as PcCase)
            : kind === 'coolers'
              ? coolerBody(locale, data, thermalOf, item as Cooler)
              : kind === 'cpus'
                ? cpuBody(locale, data, thermalOf, item as Cpu)
                : kind === 'gpus'
                  ? gpuBody(locale, data, thermalOf, item as Gpu)
                  : kind === 'fans'
                    ? fanBody(locale, data, thermalOf, item as FanModel)
                    : psuBody(locale, data, thermalOf, item as Psu),
        );
        const html = renderItemPage(locale, parsed, siteUrl);
        addRawPage(locale, itemPath(locale, kind, item.id), html);
      }
      sitemapEntries.push({ enPath: itemPath('en', kind, item.id), changefreq: 'monthly', priority: '0.7', lastmod: builtAt });
    }
  }

  // ---- Guides (8 guides × 4 locales) -----------------------------------------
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
          inLanguage: LOCALE_HTML_LANG[locale],
          datePublished: guide.updated,
          dateModified: guide.updated,
          author: { '@type': 'Organization', name: brandName(locale), url: siteUrl + homePath(locale) },
          publisher: { '@type': 'Organization', name: brandName(locale), logo: { '@type': 'ImageObject', url: `${siteUrl}/icons/icon-512.png` } },
          mainEntityOfPage: canonical,
          image: `${siteUrl}/og-image.png`,
        },
        breadcrumbJsonLd([
          { name: brandName(locale), url: siteUrl + homePath(locale) },
          { name: tr(locale, 'Guides', '指南', 'ガイド', '가이드'), url: siteUrl + guidesHubPath(locale) },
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
          title: m.title,
          description: m.description,
          ogType: 'article',
          jsonLd: ld,
          body: parsed.body,
          siteUrl,
        }),
      );
    }
    sitemapEntries.push({ enPath: guidePath('en', guide.slug), changefreq: 'monthly', priority: '0.8', lastmod: guide.updated > builtAt ? builtAt : builtAt });
  }

  // ---- Hubs (cases / coolers / cpus / gpus / guides × 4 locales) --------------
  for (const kind of HUB_KINDS) {
    for (const locale of LOCALES) {
      const hub = JSON.parse(hubBody(locale, data, kind));
      const html = renderPage({
        locale,
        path: hub.meta.path,
        title: hub.meta.title,
        description: hub.meta.description,
        ogType: 'website',
        jsonLd: [
          breadcrumbJsonLd([
            { name: brandName(locale), url: siteUrl + homePath(locale) },
            { name: KIND_LABEL[kind][locale], url: siteUrl + hub.meta.path },
          ]),
        ],
        body: hub.body,
        siteUrl,
      });
      addRawPage(locale, hub.meta.path, html);
    }
    sitemapEntries.push({ enPath: hubPath('en', kind), changefreq: 'weekly', priority: '0.8', lastmod: builtAt });
  }
  {
    for (const locale of LOCALES) {
      const hub = JSON.parse(guidesHubBody(locale));
      const html = renderPage({
        locale,
        path: hub.meta.path,
        title: hub.meta.title,
        description: hub.meta.description,
        ogType: 'website',
        jsonLd: [
          breadcrumbJsonLd([
            { name: brandName(locale), url: siteUrl + homePath(locale) },
            { name: tr(locale, 'Guides', '指南', 'ガイド', '가이드'), url: siteUrl + guidesHubPath(locale) },
          ]),
        ],
        body: hub.body,
        siteUrl,
      });
      addRawPage(locale, hub.meta.path, html);
    }
    sitemapEntries.push({ enPath: guidesHubPath('en'), changefreq: 'weekly', priority: '0.8', lastmod: builtAt });
  }
  // The four simulator homes are SPA HTML files built by Vite: `/` (English, default), `/zh-HK/`,
  // `/ja/`, `/ko/`. They are listed first in the sitemap as one 4-locale hreflang group.
  sitemapEntries.unshift({ enPath: '/', changefreq: 'weekly', priority: '1.0', lastmod: builtAt });

  // ---- sitemap.xml (with hreflang alternates) & robots.txt --------------------
  const altLinks = (enPath: string): string =>
    [
      ...LOCALES.map(
        (loc) => `    <xhtml:link rel="alternate" hreflang="${LOCALE_HTML_LANG[loc]}" href="${esc(`${siteUrl}${localePath(enPath, loc)}`)}" />`,
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(`${siteUrl}${enPath}`)}" />`,
    ].join('\n');
  const urlBlock = (loc: string, d: (typeof sitemapEntries)[number]): string =>
    [
      '  <url>',
      `    <loc>${esc(loc)}</loc>`,
      `    <lastmod>${d.lastmod}</lastmod>`,
      `    <changefreq>${d.changefreq}</changefreq>`,
      `    <priority>${d.priority}</priority>`,
      altLinks(d.enPath),
      '  </url>',
    ].join('\n');
  const sitemapParts: string[] = [];
  for (const e of sitemapEntries) {
    for (const loc of LOCALES) {
      sitemapParts.push(urlBlock(`${siteUrl}${localePath(e.enPath, loc)}`, e));
    }
  }
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemapParts.join('\n')}\n</urlset>\n`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

  files.set('sitemap.xml', sitemap);
  files.set('robots.txt', robots);

  const items = (data.cases.length + data.coolers.length + data.cpus.length + data.gpus.length + data.fans.length + data.psus.length) * LOCALES.length;
  const hubs = (HUB_KINDS.length + 1) * LOCALES.length; // 6 hubs + guides hub, per locale
  return {
    pages,
    files,
    sitemap,
    robots,
    stats: { pages: pages.length, items, guides: GUIDES.length * LOCALES.length, hubs },
  };
}

export function writeSite(site: GeneratedSite, outDir: string): void {
  for (const [rel, content] of site.files) {
    const target = resolve(outDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, 'utf8');
  }
}
