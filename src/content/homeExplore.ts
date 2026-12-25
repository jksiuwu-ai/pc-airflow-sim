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
  database: Array<{ kind: 'cases' | 'coolers' | 'cpus' | 'gpus' | 'fans' | 'psus'; label: string; desc: string }>;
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
    lead: 'Pick a case, CPU, cooler, GPU, case fan model, PSU and fan layout with the dropdown buttons floating on the case, then watch the real-time 2D CFD heatmap and airflow particles react to every change. The simulator estimates CPU, GPU, RAM and case temperatures, models PSU waste heat, checks physical clearance and ranks fan-layout fixes — all inside your browser.',
    stats: [
      { label: 'Hardware entries', value: '120', note: '20 cases · 20 coolers · 20 CPUs · 20 GPUs · 20 fans · 20 PSUs' },
      { label: 'CFD method', value: '2D LBM', note: 'D2Q9 flow + D2Q5 temperature field' },
      { label: 'Backends', value: 'WebGPU + CPU', note: 'automatic Web Worker fallback' },
      { label: 'Languages', value: '4 languages', note: 'English · 繁體中文 · 日本語 · 한국어 — every page and control' },
    ],
    databaseTitle: 'Explore the hardware database',
    database: [
      { kind: 'cases', label: 'Cases (20)', desc: 'GPU length limits, cooler height clearance, fan slots, radiator mounts and fit tables.' },
      { kind: 'coolers', label: 'CPU coolers (10 air + 10 AIO)', desc: 'Height, radiator thickness, TDP rating, case compatibility and estimated CPU temperatures.' },
      { kind: 'cpus', label: 'CPUs (20)', desc: 'Socket, idle / gaming / stress power, Tj max and cooler pairing estimates.' },
      { kind: 'gpus', label: 'Graphics cards (20)', desc: 'Length, slots, power, flow-through ratio and which cases fit.' },
      { kind: 'fans', label: 'Case fans (20)', desc: 'Airflow (CFM), static pressure, max RPM, noise, RGB and which cases have matching 120 / 140 mm slots.' },
      { kind: 'psus', label: 'Power supplies (20)', desc: 'Rated wattage, 80 PLUS efficiency class, modular design, ATX 3 support and estimated waste heat released inside the case.' },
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
      { q: 'Which hardware is covered?', a: 'The database includes 20 cases, 20 CPU coolers (10 air + 10 all-in-one liquid), 20 CPUs, 20 graphics cards, 20 case fans and 20 power supplies, each with specs and compatibility data.' },
      { q: 'How does the 2D CFD work?', a: 'The flow field uses a D2Q9 Lattice-Boltzmann method with buoyancy-driven natural convection, and the temperature field uses D2Q5. It runs on WebGPU when available and falls back to a CPU Web Worker automatically.' },
    ],
  },
  'zh-HK': {
    kicker: '免費・免登記・全程喺瀏覽器運行',
    title: '關於呢個 PC 風道與溫度模擬器',
    lead: '用機箱圖上面嘅下拉按鈕揀好機箱、CPU、散熱器、顯示卡、機箱風扇型號、電源同風扇配置，即時睇 2D CFD 熱力圖同氣流粒子點樣隨每個改動變化。模擬器會估算 CPU、GPU、RAM 同機箱平均溫度、計算電源廢熱、檢查尺寸相容性，再按改善幅度排列風扇配置建議 —— 全部喺你部裝置嘅瀏覽器入面完成。',
    stats: [
      { label: '硬件資料庫', value: '120', note: '20 機箱・20 散熱器・20 CPU・20 GPU・20 風扇・20 電源' },
      { label: 'CFD 方法', value: '2D LBM', note: 'D2Q9 流場＋D2Q5 溫度場' },
      { label: '運算後端', value: 'WebGPU + CPU', note: '自動後備 CPU Web Worker' },
      { label: '語言', value: '4 種語言', note: 'English・繁體中文・日本語・한국어，全站頁面與控制項' },
    ],
    databaseTitle: '硬件資料庫',
    database: [
      { kind: 'cases', label: '機箱（20）', desc: '顯示卡限長、風冷限高、風扇槽位、冷排安裝位同相容表。' },
      { kind: 'coolers', label: 'CPU 散熱器（10 風冷＋10 水冷）', desc: '高度、冷排厚度、TDP 評級、機箱相容性同 CPU 溫度估算。' },
      { kind: 'cpus', label: '處理器（20）', desc: '插座、待機／打機／滿載功耗、Tj 上限同散熱器配搭估算。' },
      { kind: 'gpus', label: '顯示卡（20）', desc: '長度、槽位、功耗、吹透比例同邊啲機箱裝得落。' },
      { kind: 'fans', label: '機箱風扇（20）', desc: '風量（CFM）、靜壓、最高轉速、噪音、RGB，以及邊啲機箱有對應 120／140 mm 槽位。' },
      { kind: 'psus', label: '電源供應器（20）', desc: '額定瓦數、80 PLUS 效率等級、模組化設計、ATX 3 支援，以及估算喺機箱內釋放嘅廢熱。' },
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
      { q: '支援咩硬件？', a: '內置 20 款機箱、20 款 CPU 散熱器（10 風冷＋10 一體式水冷）、20 款 CPU、20 款顯示卡、20 款機箱風扇同 20 款電源供應器，全部附規格同相容性資料。' },
      { q: '2D CFD 係點運作？', a: '流場用 D2Q9 Lattice-Boltzmann 方法加浮力自然對流，溫度場用 D2Q5；優先用 WebGPU 運算，唔支援時自動轉用 CPU Web Worker。' },
    ],
  },
  ja: {
    kicker: '無料 · 登録不要 · すべてブラウザ内で動作',
    title: 'PC エアフロー＆サーマルシミュレーターについて',
    lead: 'ケース、CPU、クーラー、GPU、ファンレイアウトを選ぶと、リアルタイム 2D CFD ヒートマップとエアフロー粒子が変更のたびに反応します。シミュレーターは CPU・GPU・RAM・ケース平均温度を推定し、物理的なクリアランスを確認し、ファンレイアウトの改善案を順位付けします — すべてブラウザ内で完結。',
    stats: [
      { label: 'ハードウェア収録数', value: '120', note: 'ケース 20 · クーラー 20 · CPU 20 · GPU 20 · ファン 20 · 電源 20' },
      { label: 'CFD 方式', value: '2D LBM', note: 'D2Q9 流れ + D2Q5 温度場' },
      { label: 'バックエンド', value: 'WebGPU + CPU', note: 'CPU Web Worker へ自動フォールバック' },
      { label: '対応言語', value: '4 言語', note: 'EN / 繁中 / 日本語 / 한국어（全ページ・全操作）' },
    ],
    databaseTitle: 'ハードウェアデータベースを見る',
    database: [
      { kind: 'cases', label: 'ケース（20）', desc: 'GPU 長上限、クーラー高さ、ファンスロット、ラジエーター位置、適合表。' },
      { kind: 'coolers', label: 'CPU クーラー（空冷 10 + 水冷 10）', desc: '高さ、ラジエーター厚、TDP 定格、ケース互換性、CPU 温度推定。' },
      { kind: 'cpus', label: 'CPU（20）', desc: 'ソケット、アイドル／ゲーミング／ストレス消費電力、Tj 上限、クーラー組み合わせ推定。' },
      { kind: 'gpus', label: 'グラフィックスカード（20）', desc: '長さ、スロット数、消費電力、フロースルー比率、取り付け可能なケース。' },
      { kind: 'fans', label: 'ケースファン（20）', desc: '風量（CFM）、静圧、最高回転数、騒音、RGB、120／140 mm スロット対応ケース。' },
      { kind: 'psus', label: '電源ユニット（20）', desc: '定格ワット数、80 PLUS 効率クラス、モジュラー設計、ATX 3 対応、ケース内で放出される推定廃熱。' },
    ],
    insideTitle: 'シミュレーターの中身',
    inside: [
      { label: 'リアルタイム 2D CFD', text: 'Boussinesq 浮力付きの D2Q9 Lattice-Boltzmann 流れと D2Q5 温度場を、ケース＋外周 12% の外気ハロー上で計算（排気プルームと近接ファンへの再循環が見える）。WebGPU（180 行）または CPU Web Worker（92 行）で実行。' },
      { label: '4 ゾーン熱モデル', text: '気圧状態、エアフロー低減、熱滞留、ホコリ侵入指数、RAM 温度推定、最大 6 件のファンレイアウト提案。' },
      { label: 'クリアランス検査', text: 'GPU 長、空冷クーラー高さ、ラジエーターサイズと厚さの干渉、ガラストップモード、垂直 GPU ケース。' },
      { label: '共有と出力', text: 'すべてのビルドは共有リンクにエンコードされ、診断カードは PNG で出力できます。' },
    ],
    methodNote: 'すべての数値は比較・学習用のモデル推定値であり、実験室測定ではありません。',
    methodLink: 'シミュレーターの仕組みを読む',
    guidesTitle: '人気のガイド',
    guidesAll: 'すべてのガイド',
    guides: [
      {
        slug: 'case-airflow-basics',
        title: 'PC ケースのエアフロー入門：吸気・排気とスタック効果',
        desc: 'PC ケース内で空気がどう流れるか、なぜ温かい空気が上昇するか、吸気・排気ファンの置き場所、そしてファンレイアウト計画のための簡単なチェックリスト。',
      },
      {
        slug: 'positive-vs-negative-pressure',
        title: '正圧 vs 負圧：温度・ホコリ・本当に大事なこと',
        desc: 'PC ケースにおける正圧と負圧の意味、ホコリを抑えるのはどちらか、冷却性能に差はあるのか、そしてわずかに正圧なレイアウトの作り方。',
      },
      {
        slug: 'aio-radiator-placement',
        title: 'AIO ラジエーターの取り付け位置：トップ・サイド・フロント・ボトム比較',
        desc: '一体型水冷クーラーのトップ・サイド・フロント・ボトム取り付けを比較：CPU 吸気温度、GPU への熱、厚さクリアランス、ガラストップケース。',
      },
      {
        slug: 'air-cooler-direction-and-clearance',
        title: '空冷クーラーの向きと高さクリアランス：右→左 vs 左→右',
        desc: 'タワー型 CPU 空冷クーラーの吹き付け方向、左→右が有利なケース、そして購入前にクーラー高さのクリアランスを確認する方法。',
      },
      {
        slug: 'gpu-flow-through-and-case-airflow',
        title: 'GPU フロースルー冷却と CPU 温度への影響',
        desc: '最新のグラフィックスカードが熱をどう動かすか、なぜフロースルーが CPU ゾーンを温めるのか、高出力 GPU を抑えるファンレイアウト。',
      },
      {
        slug: 'glass-top-vs-mesh-top',
        title: 'ガラストップ vs メッシュトップ：見た目・エアフロー・熱滞留',
        desc: 'ガラストップパネルで何が変わるか：トップファンの無効化、ラジエーター取り付けの選択肢、熱滞留、そしてそれでも問題ない構成。',
      },
    ],
    faqTitle: 'よくある質問',
    faqs: [
      { q: '温度の数値は実際の測定値ですか？', a: 'いいえ。CPU、GPU、RAM、ケース温度はゾーン熱モデルと 2D CFD スライスによる推定値で、レイアウト比較のためのものであり、実験室測定ではありません。' },
      { q: '料金やアカウントは必要ですか？', a: '完全無料で、登録もバックエンドも不要です。すべてブラウザ内でローカルに動作し、ビルドは URL で共有できます。' },
      { q: 'どのハードウェアに対応していますか？', a: '20 ケース、CPU クーラー 20 種（空冷 10 + 一体型水冷 10）、CPU 20、グラフィックスカード 20、ケースファン 20、電源ユニット 20 を収録し、それぞれ仕様と互換性データを備えています。' },
      { q: '2D CFD はどのように動きますか？', a: '流れ場は浮力による自然対流を考慮した D2Q9 Lattice-Boltzmann 法、温度場は D2Q5 を使用します。WebGPU が利用可能ならそこで実行し、なければ CPU Web Worker に自動でフォールバックします。' },
    ],
  },
  ko: {
    kicker: '무료 · 가입 불필요 · 브라우저에서 전부 실행',
    title: 'PC 공기흐름·열 시뮬레이터 소개',
    lead: '케이스, CPU, 쿨러, GPU, 팬 레이아웃을 고르면 실시간 2D CFD 히트맵과 공기흐름 입자가 모든 변경에 반응하는 모습을 볼 수 있습니다. 시뮬레이터는 CPU·GPU·RAM·케이스 평균 온도를 추정하고 물리적 간격을 확인하며 팬 레이아웃 개선안을 순위로 제시합니다 — 모두 브라우저 안에서 실행됩니다.',
    stats: [
      { label: '하드웨어 수록 수', value: '120', note: '케이스 20 · 쿨러 20 · CPU 20 · GPU 20 · 팬 20 · 파워 20' },
      { label: 'CFD 방식', value: '2D LBM', note: 'D2Q9 유동 + D2Q5 온도장' },
      { label: '백엔드', value: 'WebGPU + CPU', note: 'CPU Web Worker 자동 폴백' },
      { label: '지원 언어', value: '4개 언어', note: 'EN / 繁中 / 日本語 / 한국어 (모든 페이지·조작)' },
    ],
    databaseTitle: '하드웨어 데이터베이스 둘러보기',
    database: [
      { kind: 'cases', label: '케이스 (20)', desc: 'GPU 길이 제한, 쿨러 높이 간격, 팬 슬롯, 라디에이터 장착 위치, 호환 표.' },
      { kind: 'coolers', label: 'CPU 쿨러 (공랭 10 + 수랭 10)', desc: '높이, 라디에이터 두께, TDP 등급, 케이스 호환성, CPU 온도 추정.' },
      { kind: 'cpus', label: 'CPU (20)', desc: '소켓, 아이들/게이밍/스트레스 전력, Tj 최대, 쿨러 조합 추정.' },
      { kind: 'gpus', label: '그래픽카드 (20)', desc: '길이, 슬롯, 전력, 플로스루 비율, 장착 가능한 케이스.' },
      { kind: 'fans', label: '케이스 팬 (20)', desc: '풍량(CFM), 정압, 최고 RPM, 소음, RGB, 120／140 mm 슬롯 호환 케이스.' },
      { kind: 'psus', label: '파워서플라이 (20)', desc: '정격 출력, 80 PLUS 효율 등급, 모듈러 설계, ATX 3 지원, 케이스 내부에서 방출되는 추정 폐열.' },
    ],
    insideTitle: '시뮬레이터 구성',
    inside: [
      { label: '실시간 2D CFD', text: 'Boussinesq 부력을 포함한 D2Q9 Lattice-Boltzmann 유동과 D2Q5 온도장을 케이스 + 외곽 12% 외기 헤일로에서 계산(배기 플룸과 근처 팬 재순환 확인 가능). WebGPU(180행) 또는 CPU Web Worker(92행)로 실행.' },
      { label: '4구역 열 모델', text: '압력 상태, 공기흐름 저하, 열 정체, 먼지 유입 지수, RAM 온도 추정, 최대 6개 팬 레이아웃 제안.' },
      { label: '간격 검사', text: 'GPU 길이, 공랭 쿨러 높이, 라디에이터 크기·두께 간섭, 강화유리 상단 모드, 세로 GPU 케이스.' },
      { label: '공유 및 내보내기', text: '모든 빌드는 공유 링크에 인코딩되며 진단 카드를 PNG로 내보낼 수 있습니다.' },
    ],
    methodNote: '모든 수치는 비교·교육용 모델 추정치이며 실험실 측정값이 아닙니다.',
    methodLink: '시뮬레이터 작동 방식 읽기',
    guidesTitle: '인기 가이드',
    guidesAll: '모든 가이드',
    guides: [
      {
        slug: 'case-airflow-basics',
        title: 'PC 케이스 공기흐름 기초: 흡기, 배기, 굴뚝 효과',
        desc: 'PC 케이스 안에서 공기가 어떻게 흐르는지, 뜨거운 공기가 왜 상승하는지, 흡기·배기 팬의 위치, 팬 레이아웃 계획을 위한 간단한 체크리스트.',
      },
      {
        slug: 'positive-vs-negative-pressure',
        title: '양압 vs 음압: 온도, 먼지, 정말 중요한 것',
        desc: 'PC 케이스에서 양압과 음압의 의미, 먼지를 줄이는 쪽, 쿨링 성능 차이, 그리고 약간 양압인 레이아웃을 만드는 방법.',
      },
      {
        slug: 'aio-radiator-placement',
        title: 'AIO 라디에이터 위치: 상단, 측면, 전면, 하단?',
        desc: '일체형 수랭 쿨러의 상단·측면·전면·하단 장착을 비교: CPU 흡기 온도, GPU 발열, 두께 간격, 강화유리 상단 케이스.',
      },
      {
        slug: 'air-cooler-direction-and-clearance',
        title: '공랭 쿨러 방향과 높이 간격: R→L vs L→R',
        desc: '타워형 CPU 공랭 쿨러가 어느 쪽으로 불어야 하는지, 왼쪽→오른쪽이 유리한 경우, 구매 전에 쿨러 높이 간격을 확인하는 방법.',
      },
      {
        slug: 'gpu-flow-through-and-case-airflow',
        title: 'GPU 플로스루 쿨링이 CPU 온도에 미치는 영향',
        desc: '최신 그래픽카드가 열을 움직이는 방식, 플로스루 쿨러가 CPU 구역을 데우는 이유, 고전력 GPU를 잡아 주는 팬 레이아웃.',
      },
      {
        slug: 'glass-top-vs-mesh-top',
        title: '강화유리 상단 vs 메시 상단: 디자인, 공기흐름, 열 정체',
        desc: '강화유리 상단 패널에서 달라지는 점: 상단 팬 비활성화, 라디에이터 장착 선택지, 열 정체, 그래도 괜찮은 구성.',
      },
    ],
    faqTitle: '자주 묻는 질문',
    faqs: [
      { q: '온도 수치는 실제 측정값인가요?', a: '아니요. CPU, GPU, RAM, 케이스 온도는 구역 열 모델과 2D CFD 슬라이스에서 나온 추정치이며 레이아웃 비교용으로, 실험실 측정값이 아닙니다.' },
      { q: '비용이나 계정이 필요한가요?', a: '완전 무료이며 가입과 백엔드가 없습니다. 모든 것이 브라우저에서 로컬로 실행되고 빌드는 URL로 공유할 수 있습니다.' },
      { q: '어떤 하드웨어를 지원하나요?', a: '케이스 20종, CPU 쿨러 20종(공랭 10 + 일체형 수랭 10), CPU 20종, 그래픽카드 20종, 케이스 팬 20종, 파워서플라이 20종을 수록했으며 각각 사양과 호환성 데이터를 제공합니다.' },
      { q: '2D CFD는 어떻게 작동하나요?', a: '유동장은 부력 자연대류를 포함한 D2Q9 Lattice-Boltzmann 방법을, 온도장은 D2Q5를 사용합니다. WebGPU가 있으면 활용하고 없으면 CPU Web Worker로 자동 폴백합니다.' },
    ],
  },
};
