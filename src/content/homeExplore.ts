import type { Locale } from '../types/hardware';

/**
 * Bilingual content rendered below the simulator on the home page (`/` and `/en/`).
 * It keeps the simulator first on the page while giving the home pages real, crawlable
 * explanatory text, hardware/guide links and FAQs (useful for search engines and ad review).
 */

export interface ExploreGuide {
  slug: string;
  title: string;
  desc: string;
}

export interface ExploreContent {
  kicker: string;
  title: string;
  lead: string;
  stats: Array<{ label: string; value: string; note: string }>;
  databaseTitle: string;
  database: Array<{ kind: 'cases' | 'coolers' | 'cpus' | 'gpus'; label: string; desc: string }>;
  insideTitle: string;
  inside: Array<{ label: string; text: string }>;
  methodNote: string;
  methodLink: string;
  guidesTitle: string;
  guidesAll: string;
  guides: ExploreGuide[];
  faqTitle: string;
  faqs: Array<{ q: string; a: string }>;
}

export const HOME_EXPLORE: Record<Locale, ExploreContent> = {
  en: {
    kicker: 'Free · no sign-up · runs entirely in your browser',
    title: 'About the PC Airflow & Thermal Simulator',
    lead: 'Pick a case, CPU, cooler, GPU and fan layout, then watch the real-time 2D CFD heatmap and airflow particles react to every change. The simulator estimates CPU, GPU, RAM and case temperatures, checks physical clearance and ranks fan-layout fixes — all inside your browser.',
    stats: [
      { label: 'Hardware entries', value: '80', note: '20 cases · 20 coolers · 20 CPUs · 20 GPUs' },
      { label: 'CFD method', value: '2D LBM', note: 'D2Q9 flow + D2Q5 temperature field' },
      { label: 'Backends', value: 'WebGPU + CPU', note: 'automatic Web Worker fallback' },
      { label: 'Languages', value: 'EN / 繁中', note: 'every page and control' },
    ],
    databaseTitle: 'Explore the hardware database',
    database: [
      { kind: 'cases', label: 'Cases (20)', desc: 'GPU length limits, cooler height clearance, fan slots, radiator mounts and fit tables.' },
      { kind: 'coolers', label: 'CPU coolers (10 air + 10 AIO)', desc: 'Height, radiator thickness, TDP rating, case compatibility and estimated CPU temperatures.' },
      { kind: 'cpus', label: 'CPUs (20)', desc: 'Socket, idle / gaming / stress power, Tj max and cooler pairing estimates.' },
      { kind: 'gpus', label: 'Graphics cards (20)', desc: 'Length, slots, power, flow-through ratio and which cases fit.' },
    ],
    insideTitle: 'What is inside the simulator?',
    inside: [
      { label: 'Real-time 2D CFD', text: 'a D2Q9 Lattice-Boltzmann flow field with Boussinesq buoyancy and a D2Q5 temperature field on the case plus a 12% exterior air halo (so exhaust plumes and nearby-fan recirculation are visible), solved in WebGPU compute (180 rows) or a CPU Web Worker (92 rows) fallback.' },
      { label: '4-zone thermal model', text: 'pressure state, airflow derating, heat retention, dust-ingress index, estimated RAM temperature and up to 6 fan-layout suggestions.' },
      { label: 'Clearance checks', text: 'GPU length, air-cooler height, radiator size and thickness conflicts, glass-top mode and vertical GPU cases.' },
      { label: 'Share & export', text: 'every build is encoded in the share link, and the diagnostic card exports as PNG.' },
    ],
    methodNote: 'All numbers are model estimates for comparison and education — not laboratory measurements.',
    methodLink: 'Read how the simulator works',
    guidesTitle: 'Popular guides',
    guidesAll: 'All guides',
    guides: [
      {
        slug: 'case-airflow-basics',
        title: 'PC Case Airflow Basics: Intake, Exhaust and the Stack Effect',
        desc: 'How air moves through a PC case, why hot air rises, where intake and exhaust fans belong, and a simple checklist for planning your fan layout.',
      },
      {
        slug: 'positive-vs-negative-pressure',
        title: 'Positive vs Negative Pressure: Temps, Dust and What Actually Matters',
        desc: 'What positive and negative pressure mean for a PC case, which one keeps dust out, whether either cools better, and how to set up a slightly positive layout.',
      },
      {
        slug: 'aio-radiator-placement',
        title: 'AIO Radiator Placement: Top, Side, Front or Bottom?',
        desc: 'Compare top, side, front and bottom mounting for an all-in-one liquid cooler: CPU intake temperatures, GPU heat, thickness clearance and glass-top cases.',
      },
      {
        slug: 'air-cooler-direction-and-clearance',
        title: 'Air Cooler Direction and Height Clearance: R→L vs L→R',
        desc: 'Which way a tower CPU air cooler should blow, when left-to-right makes sense, and how to check cooler height clearance before buying.',
      },
      {
        slug: 'gpu-flow-through-and-case-airflow',
        title: 'GPU Flow-Through Cooling and What It Does to CPU Temperatures',
        desc: 'How modern graphics cards move heat, why flow-through coolers warm the CPU zone, and which fan layouts keep a high-power GPU under control.',
      },
      {
        slug: 'glass-top-vs-mesh-top',
        title: 'Glass Top vs Mesh Top: Looks, Airflow and Heat Retention',
        desc: 'What changes when a case has a glass top panel instead of mesh: disabled top fans, radiator mounting options, heat retention and when it is still fine.',
      },
    ],
    faqTitle: 'Frequently asked questions',
    faqs: [
      { q: 'Are the temperatures real measurements?', a: 'No. CPU, GPU, RAM and case temperatures come from a zoned thermal model and a 2D CFD slice. They are meant for comparing layouts, not as lab measurements.' },
      { q: 'Does it cost anything or need an account?', a: 'It is completely free, with no sign-up and no backend. Everything runs locally in your browser, and every build can be shared as a URL.' },
      { q: 'Which hardware is covered?', a: 'The database includes 20 cases, 20 CPU coolers (10 air + 10 all-in-one liquid), 20 CPUs and 20 graphics cards, each with specs and compatibility data.' },
      { q: 'How does the 2D CFD work?', a: 'The flow field uses a D2Q9 Lattice-Boltzmann method with buoyancy-driven natural convection, and the temperature field uses D2Q5. It runs on WebGPU when available and falls back to a CPU Web Worker automatically.' },
    ],
  },
  'zh-HK': {
    kicker: '免費・免登記・全程喺瀏覽器運行',
    title: '關於呢個 PC 風道與溫度模擬器',
    lead: '揀好機箱、CPU、散熱器、顯示卡同風扇配置，即時睇 2D CFD 熱力圖同氣流粒子點樣隨每個改動變化。模擬器會估算 CPU、GPU、RAM 同機箱平均溫度、檢查尺寸相容性，再按改善幅度排列風扇配置建議 —— 全部喺你部裝置嘅瀏覽器入面完成。',
    stats: [
      { label: '硬件資料庫', value: '80', note: '20 機箱・20 散熱器・20 CPU・20 GPU' },
      { label: 'CFD 方法', value: '2D LBM', note: 'D2Q9 流場＋D2Q5 溫度場' },
      { label: '運算後端', value: 'WebGPU + CPU', note: '自動後備 CPU Web Worker' },
      { label: '語言', value: 'EN / 繁中', note: '全站頁面與控制項' },
    ],
    databaseTitle: '硬件資料庫',
    database: [
      { kind: 'cases', label: '機箱（20）', desc: '顯示卡限長、風冷限高、風扇槽位、冷排安裝位同相容表。' },
      { kind: 'coolers', label: 'CPU 散熱器（10 風冷＋10 水冷）', desc: '高度、冷排厚度、TDP 評級、機箱相容性同 CPU 溫度估算。' },
      { kind: 'cpus', label: '處理器（20）', desc: '插座、待機／打機／滿載功耗、Tj 上限同散熱器配搭估算。' },
      { kind: 'gpus', label: '顯示卡（20）', desc: '長度、槽位、功耗、吹透比例同邊啲機箱裝得落。' },
    ],
    insideTitle: '模擬器入面有咩？',
    inside: [
      { label: '即時 2D CFD', text: 'D2Q9 Lattice-Boltzmann 流場配 Boussinesq 浮力同 D2Q5 溫度場，計算域包埋機箱四周 12% 外部空氣 halo（睇得到排風羽流同鄰近風扇回吸），行 WebGPU（180 行）或自動後備 CPU Web Worker（92 行）。' },
      { label: '四區熱模型', text: '正負壓、氣流折減、熱滯留、入塵指數、RAM 溫度估算，同最多 6 個風扇佈局建議。' },
      { label: '尺寸相容性', text: '顯示卡限長、風冷限高、冷排尺寸同厚度衝突、玻璃頂模式同垂直顯示卡機箱。' },
      { label: '分享與匯出', text: '每個配置都編碼成分享連結，診斷卡可以匯出 PNG。' },
    ],
    methodNote: '所有數字都係模型估算，用嚟比較同學習，並非實驗室測量。',
    methodLink: '睇下模擬器點運作',
    guidesTitle: '熱門指南',
    guidesAll: '睇晒所有指南',
    guides: [
      {
        slug: 'case-airflow-basics',
        title: '機箱風道入門：入風、出風與熱空氣上升',
        desc: '拆解空氣喺 PC 機箱入面點行、點解熱空氣會上升、入風扇同出風扇應該擺邊，以及一套簡單嘅風扇佈局檢查清單。',
      },
      {
        slug: 'positive-vs-negative-pressure',
        title: '正壓 vs 負壓：溫度、入塵與實際取捨',
        desc: '正壓同負壓對機箱嘅真正影響：邊種少啲塵、邊種散熱好啲，以及點樣設定略為正壓嘅風扇佈局。',
      },
      {
        slug: 'aio-radiator-placement',
        title: '一體式水冷冷排裝邊度好？頂、側、前、底比較',
        desc: '比較一體式水冷冷排裝頂、裝側、裝前、裝底嘅分別：CPU 進氣溫度、GPU 受熱、厚度限制同玻璃頂機箱嘅影響。',
      },
      {
        slug: 'air-cooler-direction-and-clearance',
        title: '風冷塔方向與限高：右→左 vs 左→右',
        desc: '塔式風冷應該向邊面吹、幾時適合左→右，以及買之前點樣檢查散熱器限高同空間。',
      },
      {
        slug: 'gpu-flow-through-and-case-airflow',
        title: '顯示卡吹透散熱同 CPU／機箱氣流',
        desc: '現代顯示卡點樣排熱、點解吹透式散熱會加熱 CPU 區，以及高功耗顯示卡配咩風扇佈局最穩陣。',
      },
      {
        slug: 'glass-top-vs-mesh-top',
        title: '玻璃頂 vs 網孔頂：外觀、氣流與熱滯留',
        desc: '玻璃頂面板同網孔頂嘅實際分別：頂部風扇停用、冷排安裝選擇、熱滯留，以及邊啲配置用玻璃頂都冇問題。',
      },
    ],
    faqTitle: '常見問題',
    faqs: [
      { q: '溫度數字係真實測量嗎？', a: '唔係。CPU、GPU、RAM 同機箱溫度係由分區熱模型同 2D CFD 切片估算出嚟，適合用嚟比較唔同配置，唔應該當成實驗室數據。' },
      { q: '要唔要收費或者登記？', a: '完全免費、免登記、無後端。所有運算都喺你部裝置嘅瀏覽器入面完成，配置可以用網址分享。' },
      { q: '支援咩硬件？', a: '內置 20 款機箱、20 款 CPU 散熱器（10 風冷＋10 一體式水冷）、20 款 CPU 同 20 款顯示卡，全部附規格同相容性資料。' },
      { q: '2D CFD 係點運作？', a: '流場用 D2Q9 Lattice-Boltzmann 方法加浮力自然對流，溫度場用 D2Q5；優先用 WebGPU 運算，唔支援時自動轉用 CPU Web Worker。' },
    ],
  },
};
