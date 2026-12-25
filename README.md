# PC Airflow & Thermal Simulator · MVP 1.0

純前端、資料驅動的互動式「PC 機箱風道與溫度模擬器」。零後端、純靜態打包，可直接部署到 Cloudflare Pages / Vercel。

- **技術棧**：Vite 8 + React 19 + TypeScript 7 + Tailwind CSS 4 + HTML5 Canvas（60 fps）
- **語系**：4 種語言 — **English（預設，`/`）**、繁體中文（`zh-HK`，`/zh-HK/`）、日本語（`ja`，`/ja/`）、한국어（`ko`，`/ko/`）；右上角單一語言下拉選單（`🌐 當前語言 ▾`）；UI、法務頁、首頁探索內容、540 個靜態硬件／指南／hub 頁全部翻譯，**硬件型號／品牌名保持英文**
- **資料**：`src/data/cases.json`、`coolers.json`、`cpus.json`、`gpus.json`、`fans.json`、`psus.json`（六個類別各 20 款 = **120 款硬件**，schema `1.0.0`）：20 機箱、20 CPU 散熱器（10 風冷＋10 AIO）、20 CPU、20 GPU、20 機箱風扇（14 款 120 mm＋6 款 140 mm 人氣型號）、20 ATX 電源供應器（750–1200 W，80 PLUS Gold／Platinum／Titanium，會按效率同負載喺機箱底部釋放廢熱）

> 原始資料檔名為 `gemini-code-*.json`，已按內容重新命名為上述四個檔案（原有 10 款數值不變；`antec_c5_argb` 的顯示名稱已更新為官方全名「Antec Constellation Series C5 ARGB ATX」）。之後再為四個類別各追加了 10 款硬件（詳見下方「硬件陣容」）。

## 硬件陣容（每類 20 款；介面選單按名稱 A→Z 排序）

- **機箱（20）**：Lian Li O11 Vision Compact、Antec Constellation Series C5 ARGB ATX、HYTE Y70、NZXT H6 Flow、Fractal Design North / North XL、Lian Li Lancool 217 / Lancool 216 / O11 Dynamic EVO XL、Corsair 3500X / 6500X / 4000D Airflow、Phanteks XT Pro Ultra / NV7、Montech King 95 Pro / AIR 903 MAX、Lian Li A3-mATX、NZXT H7 Flow (2024)、Cooler Master MasterBox TD500 Mesh V2、ASUS Prime AP201
- **散熱器（20：10 風冷 + 10 一體式水冷）**：Thermalright Phantom Spirit 120 SE / 120 EVO、Peerless Assassin 120 SE、Noctua NH-D15 G2 / NH-D15、be quiet! Dark Rock Pro 5 / Dark Rock Elite、DeepCool AK400、Scythe Fuma 3、ID-COOLING SE-214-XT；Arctic Liquid Freezer III 360 / 240 / 420、NZXT Kraken Elite 360、Lian Li HydroShift LCD 360、Corsair iCUE LINK TITAN 360 RX / Nautilus 360 RS、Cooler Master MasterLiquid 360 Atmos、Thermaltake TH360 V2 ARGB、be quiet! Pure Loop 2 280
- **CPU（20）**：AMD Ryzen 7 9800X3D / 7800X3D / 9700X、Ryzen 5 9600X、Ryzen 9 9950X3D / 9950X / 7950X3D / 7950X / 7900X、Ryzen 7 7700X / 8700G、Ryzen 5 7600X；Intel Core Ultra 9 285K、Ultra 7 265K、Ultra 5 245K、Core i9-14900K / 13900K、Core i7-14700K、Core i5-13600K / 14600K
- **顯示卡（20）**：NVIDIA RTX 5090 / 5080 / 5070 Ti / 5070 / 5060 Ti 16GB、RTX 4090 / 4080 SUPER / 4070 Ti SUPER / 4070 Super / 4070、RTX 4060 Ti 8GB、RTX 3080；AMD RX 9070 XT / 9070 / 9060 XT 16GB、RX 7900 XTX / 7800 XT / 7600；Intel Arc B580 / A770 16GB
- **機箱風扇（20：14 × 120 mm + 6 × 140 mm）**：120 mm：Noctua NF-A12x25 PWM、Noctua NF-P12 redux-1700 PWM、Arctic P12 PWM PST、Arctic P12 Max、Lian Li UNI FAN TL 120、Lian Li UNI FAN SL-INF 120、Corsair iCUE QL120 RGB、Corsair AF120 ELITE、Phanteks D30-120、Thermalright TL-C12C-S、be quiet! Silent Wings 4 120mm PWM、be quiet! Light Wings 120mm PWM、Cooler Master MasterFan MF120 Halo、NZXT F120 RGB Duo；140 mm：Noctua NF-A14 PWM、Arctic P14 PWM PST、Lian Li UNI FAN TL 140、be quiet! Silent Wings 4 140mm PWM、Phanteks M25-140 Gen2、Thermaltake SWAFAN EX14（規格：尺寸、最大風量 CFM、靜壓 mmH₂O、最高 RPM、噪音 dB(A)、接頭、RGB）
- **電源供應器（20）**：ASUS ROG Thor 1200W Platinum II、ASUS TUF Gaming 850W Gold、be quiet! Dark Power 13 1000W、be quiet! Pure Power 12 M 850W、be quiet! Straight Power 12 1000W、Cooler Master MWE Gold 850 V2、Corsair HX1200i、Corsair RM1000x (2024)、Corsair RM850x (2024)（預設）、Fractal Design Ion+ 2 Platinum 860W、Lian Li EDGE 1200W、MSI MAG A750GL PCIE5、MSI MPG A850G PCIE5、NZXT C850 Gold (2024)、Seasonic Focus GX-850 (ATX 3)、Seasonic PRIME TX-1000、Seasonic Vertex PX-850、Super Flower Leadex VII XG 1000W、Super Flower Leadex VII XG 850W、Thermaltake Toughpower GF3 850W（規格：額定瓦數、80 PLUS 等級、效率 %、模組化、ATX 3.x、長度 mm、風扇尺寸 mm）

## 快速開始

```bash
npm install
npm run dev        # 開發伺服器 http://localhost:5173（SPA；靜態內容頁用 build + preview 睇）
npm run build      # tsc -b && vite build && tsx scripts/content/build.ts → dist/（/、/zh-HK/、/ja/、/ko/ 四個模擬器首頁 + 540 個靜態內容頁）
npm run content    # 只重跑內容頁生成器（需先有 vite build 嘅 dist/）
npm run preview    # 預覽 dist/（http://localhost:4173）
npm run typecheck  # 只跑 TypeScript 檢查
npm run verify     # 引擎＋上線包＋賺錢位＋內容引擎＋畫布/熱模型機制＋首頁 UX＋暫停模擬＋Amazon 選購卡＋四語系＋風扇／畫布硬體選擇器＋電源資料庫／廢熱模型＋平衡側欄／可收合分類驗證腳本（335 項 assertion，無需瀏覽器）
npm run e2e        # 可選：Puppeteer 視覺／互動 E2E（E2E 檢查；使用系統 Chrome/Edge，可用 E2E_URL 指向 preview 或線上網址）
```

## 目錄結構

```
src/
  data/                 # 6 個硬件 JSON（cases／coolers／cpus／gpus／fans／psus，每個 20 款）+ index.ts（A→Z 排序、載入、驗證、查表）
  types/hardware.ts     # JSON schema、模擬狀態（SimConfig）、模擬結果型別
  config/site.ts        # 上線設定：SITE_URL、CONTACT_EMAIL、OG 路徑、CF analytics token／endpoint
  config/monetization.ts # 賺錢位開關：舊 affiliate 3 格卡、AdSense client／slot IDs、頁尾 house banner 開關（預設全部 OFF）
  config/hardwareOffers.ts # Amazon Associates 連結（SPA 選購卡＋靜態頁 Where to buy／相容配件／指南相關硬件）：追蹤 ID pcairflowsim-20 + 85 個核實 ASIN（其餘 35 個自動退回帶 tag 搜尋連結，覆蓋全部 120 件硬件）
  components/SelectedPartsCard.tsx # 頁面最底部全寬「所選硬件選購」section（`<main>` 最後、footer 之前；6 欄 grid）
  content/infoPages.ts  # 關於／私隱政策／免責聲明／聯絡 四語內容（+ infoPagesJa.ts／infoPagesKo.ts）+ ?page= 解析
  content/homeExplore.ts # 介紹彈窗四語內容（統計、硬件資料庫、6 篇指南、4 條 FAQ）
  engine/
    compatibility.ts    # 尺寸／冷排安裝位／厚度衝突檢查
    thermalCalc.ts      # 分區熱力平衡、氣壓、氣流折減、排風熱空氣回吸、規則診斷
    cfd/                # 2D CFD（Tier 2）：D2Q9 LBM 流場 + D2Q5 溫度場（機箱內部 + 外圍 12% 外部空氣 halo）
      lattice.ts        #   D2Q9 / D2Q5 晶格常數
      cfdTypes.ts       #   mask／bounds／參數／snapshot 型別與熱尺度常數
      lbmSolver.ts      #   CPU LBM solver（pure TS，Node 可測，worker 內使用）
      maskBuilder.ts    #   由幾何＋ThermalResult＋SimConfig 產生 case+halo 域、圍牆/風口、外圈水庫、熱源 mask
      webgpuSolver.ts   #   WebGPU compute（WGSL）後端
      cfdWorker.ts      #   CPU Web Worker 封裝（自適應批次）
      cfdClient.ts      #   主執行緒控制器：WebGPU → CPU Worker → heuristic
    airflowSim.ts       # heuristic 向量場（44 行網格，後備）＋ 250 粒子（可被外部 CFD 場驅動）
    geometry.ts         # 共享幾何（真實比例、點擊命中測試、冷排拖放安裝位目標）
    advisor.ts          # 風扇配置建議引擎（候選配置模擬 + 評分排序）
    build.ts            # 預設設定、切換機箱／散熱器、狀態清洗
  i18n/                 # locales.ts（LOCALES／LOCALE_PREFIX／LOCALE_HOME／OG_LOCALE…）、translations.ts（en／zh-HK）、ja.ts、ko.ts（每語言 288 key，key 與 placeholder 完全一致）
  utils/
    shareState.ts       # URL hash 狀態編解碼（分享配置連結）
    exportImage.ts      # 1600×1000 PNG 診斷卡合成
    analytics.ts        # 無 cookie 事件追蹤（dataLayer／Plausible／Umami／CF beacon／自訂 endpoint）；beacon 只在 SITE_URL host 載入
    consent.ts          # 廣告 cookie 同意選擇（localStorage：pc-airflow-consent-ads）
    savedConfig.ts      # 每位訪客嘅配置自動儲存（localStorage：pc-airflow-config-v1；讀取經 sanitizeConfig）
    ads.ts              # AdSense script 載入器（只在有設定＋同意時呼叫）
    seo.ts              # 動態 title／description／OG／canonical（跟語言與 ?page=）
  components/
    Header.tsx          # header＋暫停掣＋LanguageMenu 語言下拉選單（English／繁體中文／日本語／한국어；鍵盤操作、Esc、點外面收埋）
    HardwareSelectorOverlay.tsx # 浮喺機箱畫布上嘅硬件選擇器：機箱／CPU／散熱器／GPU／風扇／電源 6 個 pill 掣＋下拉 listbox（20 個選項；散熱器分風冷／AIO；風扇有「機箱預設」＋20 款；電源列瓦數／80 PLUS／效率／長度；鍵盤 ↑↓／Home／End／Esc、點外面收埋；同 `computeCanvasLayout()` 對齊）
    ConfigPanel.tsx     # 左側面板（已移除硬件下拉選單；只剩頂部面板模式／水冷安裝與方向／風冷方向／室溫／負載）
    CaseCanvas.tsx / ResultPanel.tsx
    HomeExplore.tsx     # 介紹內容（HomeExploreContent：四語文字、硬件／指南連結（跟語言前綴）、FAQ；SEO 用）
    IntroPopup.tsx      # 右上角「介紹」按鈕打開嘅 popup 對話框（Esc／背景／× 關閉、focus trap、鎖滾動；內容收埋時保留喺 DOM）
    InfoPage.tsx        # 關於／私隱／免責／聯絡 對話框（Esc、focus trap、?page= deep link）
    ErrorBoundary.tsx   # 四語錯誤復原畫面（跟 URL／locale 顯示；重新載入／重設預設）
    AdSlot.tsx          # 廣告位：AdSense（設定＋同意）／頁尾 house「贊助這個位置」／乜都唔顯示
    AdsConsent.tsx      # 廣告 cookie 同意 banner（只在配置咗 AdSense 時出現）
    canvas/renderer.ts  # Canvas 場景繪製（機箱、硬件、風扇、熱力圖、箭頭、粒子、標籤、機箱上方 CPU/GPU 溫顯 HUD、拖動冷排安裝位高亮、機箱外排風回吸箭嘴 overlay）
public/
  favicon.svg / icons/  # favicon 與 PWA icons（192、512、maskable 512、apple-touch 180）
  manifest.webmanifest  # PWA manifest（standalone）
  og-image.png          # 1200×630 社交分享預覽圖
  404.html              # 四語 404 頁（en／zh-HK／ja／ko；Cloudflare Pages／Vercel 自動使用）
  _redirects            # 舊 /en、/en/、/en/* → 根路徑 301 轉址（English 現時喺 /）
  _headers              # Cloudflare Pages 安全標頭＋快取（Vercel 用 vercel.json）
  content.css           # 靜態內容頁（指南／硬件資料庫）共用樣式
  ads.txt               # AdSense ads.txt（pub-9393102477320524）
  google177651d176aa433e.html # Google Search Console 網站驗證檔
index.html              # English 模擬器首頁 HTML entry（預設，canonical /；x-default）
zh-HK/index.html        # 繁體中文模擬器首頁 HTML entry（canonical /zh-HK/）
ja/index.html           # 日本語模擬器首頁 HTML entry（canonical /ja/）
ko/index.html           # 한국어模擬器首頁 HTML entry（canonical /ko/）
scripts/
  verify.ts             # 引擎＋上線包＋賺錢位＋內容引擎驗證（npm run verify）
  e2e.mjs               # 瀏覽器端到端測試（npm run e2e）
  content/              # 靜態 SEO 內容引擎（Node；由 npm run build 尾段執行）
    guides.ts           #   8 篇指南（en／zh-HK）+ guides-ja.ts／guides-ko.ts 翻譯 + i18n.ts（172 條靜態字串 ja／ko 目錄）
    html.ts             #   四語靜態頁 layout／head／header（details.lang-menu 語言選單）／footer／JSON-LD／hreflang／麵包屑
    generate.ts         #   由 120 款硬件資料生成 540 頁（120 件 × 4 語言 + 8 指南 × 4 + 7 hub × 4，含 20 款風扇頁及 20 款電源頁）＋每頁 Amazon「Where to buy」／相容配件／指南相關硬件 affiliate block＋sitemap.xml（544 URL，每 URL 5 個 hreflang）＋robots.txt
    build.ts            #   CLI：寫入 dist/（npm run content）
vite.config.ts          # 四個 HTML entry（index.html → /、zh-HK/index.html、ja/index.html、ko/index.html）；%SITE_URL% 注入；dev 時提供 robots.txt + 基本 sitemap.xml
vercel.json             # Vercel 版安全標頭與快取規則
```

## 模型說明（`thermalCalc.ts`）

**單扇有效風量**

```
CFM_eff = max_cfm × (rpm_pct / 100) × (1 − panel_impedance)
          [× (1 − fin_impedance)  若該槽位與水冷排聯動]
```

- 水冷槽位會自動與冷排聯動（入／出風方向與轉速跟隨冷排；方向可喺畫布點擊任何一把冷排風扇、選取後嘅風扇面板、或左側「冷排風扇方向」隨時切換）；每扇 `max_cfm = cooler.max_cfm_total / 綁定槽位數`，**只計一次、不重複疊加**。
- 玻璃頂模式：所有 `top` 槽位停用、頂部冷排安裝位不可用；水冷會自動改掛到最佳合法位置。
- 水冷「無對應安裝位」：若機箱完全沒有支援該冷排尺寸的安裝位（例如 420 mm 冷排裝喺 360 mm 上限機箱、或 280 mm 冷排裝入 NZXT H6 Flow），所有位置會灰化並顯示紅色 `compat.aio_no_mount` 相容性卡 + `diag.aio_not_mounted` 診斷；此時 `aioZone = null`，畫布只繪製冷頭、不綁定任何槽位，CPU 溫度僅屬粗略估算。420 mm 冷排只對應 EVO XL / NV7 的頂部；280 mm 冷排除 H6 Flow 外全部機箱可裝。

**氣壓**：`ratio = (總入風 − 總出風) / max(入風, 出風)`；`|ratio| ≤ 8%` 為平衡，否則為正壓／負壓。

**氣流折減因子** `derate = clamp(1 − P_short − P_rear − P_side − P_top, 0.3, 1)`

| 項目 | 觸發條件 | 罰分 |
| --- | --- | --- |
| 相鄰短路 | 同區相鄰槽位一入一出 | `0.5 × min(CFM_a, CFM_b)`，再除以最大側總風量（上限 0.35） |
| 機尾對沖 | 風冷右→左，機尾有入風 | 每把 `0.12 × rpm`（上限 0.24） |
| 側／前對沖 | 風冷左→右，側置或水平前置入風 | `0.15 × 對沖入風 / 總入風`（上限 0.15） |
| 頂部抽風 | 風冷右→左，CPU 插座前方的頂部出風 | `0.18 × 被抽走風量 / 總入風`（上限 0.18） |

**分區熱平衡（4 區：底部 → GPU → CPU → 頂部）**

- 機箱空氣分為 4 個上下堆疊空氣區（`bottom` → `gpu` → `cpu` → `top`）；每個風扇槽位按位置映射到對應區（top→頂部、bottom→底部、rear→CPU 區、side／front 而 `pos.y ≥ 0.62`→GPU 區，其餘→CPU 區），水冷排風扇同樣跟隨所在槽位。
- 熱源：GPU 廢熱 `P_GPU × (1 − rear_bracket_exhaust_ratio)` 按 `flow_through_ratio` 分兩份 —— 吹透部分入 GPU 上方嘅 CPU 區，其餘加熱 GPU 區；風冷 CPU 廢熱全部入 CPU 區；水冷排「入風」按各冷排風扇風量比例把 CPU 廢熱排入佢哋吹向嘅區（例：O11 側置 3 扇 = 2/3 CPU 區 + 1/3 GPU 區）；水冷排「出風」直接把 CPU 廢熱帶離機箱（唔入任何區）。
- **電源（PSU）廢熱**：`DC load = CPU 功耗 + GPU 功耗 + 40 W`；`AC input = DC load ÷ 效率`；`psu_heat_w = AC input − DC load`。20 款機箱各有代表性 `psu_mount`：底部或背艙電源嘅廢熱粒子直接由機尾排出；前置電源向上排入主艙，`psu_case_heat_w` 加入頂區同 2D 熱場。藍色標示入風扇，橙色標示排風格柵。背艙係 2D 疊影；模型唔計背艙漏熱、零轉速曲線或可選支架。預設 Corsair RM850x (2024) 打機廢熱約 47.8 W；O11 Vision Compact 背艙直接排走，所以主艙熱模型計 0 W 電源熱。當直流負載超過額定仍會顯示過載診斷。
- 每個區邊界有：由質流守恆推導嘅有符號向上對流 `f_i`（正＝向上、負＝向下；最頂 `f_3`＝多餘入風由縫隙漏出，負數＝環境空氣由頂部縫隙滲入再向下流）、相鄰區對稱混合 `K = 20 + 0.11 × E_eff` CFM、以及每區 3 CFM 被動漏風。解 4×4 穩態能量方程 `Σ_j A_ij τ_j = Q_i / 0.569` 得出 `τ_top / τ_cpu / τ_gpu / τ_bottom`；所有風扇流量先乘 `derate`。
- 結果：`ΔT_bulk = (τ_top + τ_cpu + τ_gpu + τ_bottom) / 4`；`機箱平均氣溫 = T_amb + ΔT_bulk`；進氣溫升直接取自對應區（AIO 出風冷排＝佢所掛嗰區；AIO 入風冷排 ≈ 0.02 × 平均 ＋ 回吸升溫；風冷右→左＝`τ_cpu`；風冷左→右＝0.25–0.38 × `τ_cpu`；GPU＝`τ_gpu`）。
- 咁樣「熱空氣升到頂部積聚」「頂置冷排吸到被 GPU 吹透加熱咗嘅頂部空氣」「底部入風幫 GPU 區降溫」「負壓時環境空氣由頂部向下流經各區」等效果會由方程自然得出，而唔係固定係數。GPU 吹透對 CPU 進氣嘅影響（`gpu_plume_to_cpu_c`）同水冷排入風令 GPU 進氣升溫（`cpu_dump_to_gpu_c`）係用「移除該熱源再解一次 4×4 方程」嘅差值計出，用於診斷門檻（≥ 2.0°C／≥ 0.6°C）同訊息顯示。

**熱滯留／循環率 ρ（閉環加熱增益）**

```
topDownShare = 頂部入風風量 / 總入風
r_top         = 0.8 × topDownShare                      // 頂部風扇做入風，把上升熱空氣壓返落去
r_stag        = 0.08 × clamp(1 − E_eff / 110, 0, 1)     // 有效換氣偏低，熱空氣留喺機內
ρ = min(0.35, r_top + r_stag)
gain = 1 / (1 − ρ)                                      // 進氣溫升閉環增益
dT_cpu_intake = raw_cpu × gain + cpuNegFactor × dT_neg_recirc   // 負壓回流 dT_neg_recirc = min(3, negRatio × 4)
dT_gpu_intake = raw_gpu × gain + dT_neg_recirc
```

- `retention_extra_c = max(raw_cpu, raw_gpu) × (gain − 1)` 會顯示成「進氣 +X°C」。
- 例：Antec C5 + NH-D15 G2 + 兩把頂部入風 80%（約佔總入風 25%）→ `ρ ≈ 20%`，進氣額外 +0.5°C；改做頂部出風／關閉後 `ρ = 0`、GPU 即刻降溫，顧問會主動建議。
- `r_top ≥ 0.05` 觸發 `diag.heat_retention_top`（頂部入風壓回熱空氣）；否則 `ρ ≥ 0.06` 觸發 `diag.heat_retention`（換氣不足、熱空氣滯留）。

**排風熱空氣回吸（Exhaust recirculation，`exhaust_recirc_*`）**

模擬「熱空氣噴出機箱後，被旁邊風扇吸回機內」：每個排風扇 e 同每個入風扇 i 按外部距離配對計權重 w，再將回吸嘅熱空氣當成額外熱量注入入風扇吹向嘅空氣區，然後迭代解 4×4 方程（排風溫度 ↔ 區溫互相影響，固定點迭代 4 次）。

```
d_mm   = hypot((x_e − x_i) × aspect × H, (y_e − y_i) × H)
w_same = clamp((160 − d_mm) / (160 − 85), 0, 1)                 // 同一面板（top / bottom / front / rear / side）
w_corn = 0.7 × clamp((160 − d_mm) / (160 − 90), 0, 1)           // 同一平面轉角（只限 top/bottom/front/rear；對面同 side 跨面板 = 0）
q_ei   = w × min(CFM_e, CFM_i)
recirc_cfm_i = min(0.65 × CFM_i, Σ_e q_ei)      share_i = recirc_cfm_i / CFM_i
exhRise_e = τ_zone(e) [+ P_CPU / (0.569 × 排風冷排 CFM)  若 e 係出風水冷排]
r_i    = min(12°C, share_i × Σ_e(q_ei × exhRise_e) / Σ_e q_ei)
zoneHeat[zone(i)] += CFM_i × derate × r_i
```

- `exhaust_recirc_rise_c` = 受影響最大嗰把入風扇嘅升溫（°C）；`exhaust_recirc_share` = 回吸風量 ÷ 總入風；`exhaust_recirc_pairs` 列出最強配對（例如 `top_2 → top_1`）畀 UI 顯示。
- 診斷：`exhaust_recirc_rise_c ≥ 0.4°C` → `diag.exhaust_recirc`（warn）；≥ 2.5°C → danger。右側「排風熱空氣回吸」卡顯示「進氣 +X°C · 約 Y% 進氣」、配對 chips（排風扇 → 入風扇）同說明；匯出 PNG 診斷卡亦會加上「熱風回吸 +X°C」。
- **畫布外部回吸箭嘴（純視覺提示，唔影響任何數值）**：每對 `intake_rise_c ≥ 0.15°C` 嘅配對（最多 3 對）會喺機箱**外面**畫動態橙色虛線迴圈 —— 由排風口出發、沿面板外／轉角外圍繞去入風扇，箭嘴指返入風扇（≥ 2.5°C 轉紅）；同一面板用向外凸出嘅 Bezier，轉角就用圓角折線繞過機箱外角；頂部／頂角迴圈附「回吸 +X°C」標籤 pill（喺 HUD 下方空隙）。toolbar 同時顯示「熱風回吸 +X°C」legend pill（`data-canvas-recirc`）。為容納迴圈，畫布邊距改為 `CANVAS_PAD = 22`（左右底）、HUD 置頂 `CANVAS_HUD_TOP = 10`、`CANVAS_TOP_BAND = 92`（HUD 下方留 41px 空隙畀頂部／轉角迴圈）。冇回吸配對時完全唔畫。
- 例：O11 + NH-D15 G2，`top_1` 入風 65% 隔籬 `top_2` 出風 65% → `top_2 → top_1` 回吸 +1.9°C（另有 `rear_1 → top_1` 轉角配對），CPU 由 57.0°C 升至 57.6°C；將 `top_1` 關掉或改出風即時清零。RTX 5090 滿載 100% 時升至 +3.5°C → danger。
- 預設 O11 配置冇同區對向風扇、亦冇夠近嘅平面轉角配對 → 回吸 0°C，預設 55／62／26°C 維持不變；H6 Flow 預設（頂部出風近前置入風，轉角 106mm）會有約 +1.6°C 嘅輕微 warning。

**預估 RAM 溫度（`ram_temp_c` / `ram_rise_c`）**

```
ramAirRise     = (0.82 × τ_cpu + 0.18 × τ_top) × gain
ramExhaustHeat = 風冷左→右 ? min(7, P_CPU / (0.569 × 0.8 × cooler.max_cfm_total) × 1.6) : 0
ramSelfRise    = {待機 1.5, 打機 3.5, 滿載 5.5} × (0.55 + 0.55 × clamp(1 − E_eff / 140, 0, 1))
ram_temp       = min(95, T_amb + ramAirRise + ramExhaustHeat + ramSelfRise)
```

- RAM 位於 CPU 右側（CPU 區）：呼吸 CPU 區空氣（少量頂部區空氣），風冷左→右排風會直接吹向 DIMM；自身發熱隨負載上升、換氣弱時更難散走。
- ≥ 60°C 顯示「偏高」並發黃色 `diag.ram_hot`；≥ 72°C 轉紅色 danger；估算封頂 95°C。
- 實測：預設 O11 打機 28.2°C；NH-D15 右→左 29.0°C／左→右 30.3°C；14900K 滿載左→右 37.0°C（右→左 32.0°C）；無風扇極端情況封頂 95°C 並發紅色警示。
- 結果面板溫度格改為 2×2（CPU／GPU／記憶體預估／機箱平均）；匯出 PNG 卡同樣加入「記憶體（預估）」格；顧問建議卡顯示 CPU／GPU／RAM／入塵量 4 項預測。
- 最終溫度（與規格一致）：

```
T_GPU = min(tj_max, T_amb + dT_gpu_intake + base_temp_offset_c + P_GPU × cooler_resistance_c_per_w)
T_CPU = min(tj_max, T_amb + dT_cpu_intake + base_hotspot_offset_c
            + P_CPU × (die_to_ihs_resistance_c_per_w + cooler.thermal_resistance_c_per_w))
機箱內平均氣溫 = T_amb + ΔT_bulk
```

**入塵量估算（0–100）**

```
gap_leak_cfm = max(0, 總出風 − 總入風)                // 由縫隙吸入的未過濾風量
negRatio     = gap_leak_cfm / max(總入風, 總出風)      // 0..1
dust_index   = 8 + negRatio^0.85 × 80 × (0.35 + 0.65 × min(1, gap_leak_cfm / 60))
               [+6 若完全沒有入風但正在排風]；全部風扇關閉時 = 15
```

- `< 30` 低（正壓／接近平衡）、`30–59` 中等（輕微負壓）、`≥ 60` 高（明顯負壓、大量未過濾空氣由縫隙吸入）。
- 結果面板「風道與氣壓」會顯示入塵量等級、分數、進度條與解釋；匯出 PNG 摘要亦會包含；負壓診斷與 advisor 亦以此作為評分因素。

**風扇配置建議（`advisor.ts`）**

- 由現時配置自動產生候選方案：逐把風扇改方向／開關／調轉速、反轉風冷方向、切換水冷排入／出風或轉速、改掛其他可用冷排位置、整區反轉、關閉所有頂部入風／將整排頂部改出風、關閉或反轉頂部抽風、開啟所有空槽位、全體 +20% RPM 等。
- 每個候選都用同一 `computeThermal` 重新模擬，以目標函數評分（越高越好）：

```
score = −(T_CPU + T_GPU) − 0.25 × T_RAM − 0.05 × T_case − 0.06 × dust_index − 0.0025 × Σ(運作中風扇 rpm_pct)
```

- 只保留改善 ≥ 0.2 分、且對 CPU／GPU 溫度（≥ 0.3°C）或入塵量（≥ 6 分）有實際影響嘅方案；去除重複配置與被更優複合方案包含嘅單項改動，最多列出 **6 個**（原本 3 個 + 額外 3 個選擇；預設／O11+NH-D15／Antec+NH-D15 等常見配置至少 3 個選擇），當中包括「**散熱全開**」preset（所有運作中風扇與冷排轉速調至 100%）。
- 每張建議卡顯示具體改動、套用後預測 CPU／GPU／RAM 溫度與入塵量（含 ▲▼ 變化），按「套用」即時寫入配置並可分享；若現有配置已最佳則顯示「已經最佳」。總風扇 RPM 只作噪音近似，並無聲學模型。

**氣流視覺化與熱場（`airflowSim.ts`／`renderer.ts`）**

- **排風捕捉按形狀**：條形扇（top／bottom／front／rear）只會喺粒子真正到達扇葉面（垂直流向 ±扇寬、沿流向由扇葉前沿到外側少少）先捕捉；只有圓形扇（side／angled）用細圓（`0.88 × r`）。唔會再喺頂部風扇下面形成大圓形隱形「死亡區」。
- **排風吸力錐**：每把排風扇另加一個向機箱內延伸 0.13–0.22 u、跟扇面闊度、越近扇越強嘅吸力錐（`addExhaustSuction`），粒子會明顯流向風扇面先消失。
- **熱場軟化＋擴散**：GPU 熱源改為較柔嘅核心（內部 0.36+0.26×ftr）＋更闊更高嘅上升熱羽流（`0.56w`／`exp(-dy/0.4)`）＋卡底暖裙＋左右暖暈；風冷 CPU 熱源加塔身四周預熱暈＋隨距離擴散嘅排風羽流（`span(t)=span0×(1+0.95t)`）；AIO 入風羽流同樣加闊。全部熱源加完後做 **2 次 3×3 加權擴散**（中心 0.52、四鄰各 0.12），令熱量向上下左右滲透。
- **粒子換熱**：組件精確範圍外加 0.075 u 過渡帶（`exp(-d/0.03)` falloff）加熱；grid 吸熱 1.15→1.7、冷卻 0.55→0.27/s，令熱粒子離開 CPU／GPU 後仍然橙紅一段距離、周圍形成熱雲。
- **熱力圖**：alpha 曲線下調（`22 + h^0.82 × 156`、全域 0.68）＋顏色乘 1.18，核心唔會遮蓋硬件，四周暖色過渡更明顯。
- 實測（Antec C5 + 9800X3D + NH-D15 G2 L→R + RTX 5090 滿載 + 上左／上中排風 100% + 後／側／底入風 100%）：`top_2` 正下方探測帶平均 **13.3** 粒粒子（最多 21）、扇面附近有粒子進入；GPU 熱場：下方 0.22／左 0.17／右 0.25／上方 0.77；cooler 下方 0.85、下游遠處 0.51；組件外仍然溫熱（heat > 0.35）粒子充分存在。
- 以上 heuristic 場（`buildFlowField`）而家係**後備方案**：當 2D CFD 後端成功啟動，畫布上的熱力圖、向量箭頭與粒子全部改由 CFD 場驅動（見下一節）；CFD 初始化期間或失敗時會即時沿用 heuristic 場，畫面唔會空白。

**2D CFD 流場與溫度場（Tier 2，`src/engine/cfd/`）**

- **定位**：真正嘅數值 PDE 求解器（Lattice Boltzmann Method）取代 heuristic 場，驅動熱力圖、氣流向量、粒子對流／加熱；`thermalCalc.ts` 嘅 CPU／GPU／RAM 溫度與所有診斷**不變**，仍然係數值預測嘅唯一來源。CFD 係「相對冷暖、流向、羽流、熱滯留、外部回吸」嘅即時定性視覺化。
- **計算域：機箱 + 外部空氣 halo**：`CFD_EXT_MARGIN = 0.12`（每個方向 0.12 × 機箱高度，sim units）→ 域 bounds = `[-0.12, aspect+0.12] × [-0.12, 1.12]`（域高 1.24、域闊 aspect+0.24）；機箱牆係 1-cell solid ring（風口位開 fluid vent 通道），外面係 fluid 外部空氣，**最外圈 grid ring 全部係開放水庫**（靜止、`θ = 0` 環境溫度）。排風扇經風口將熱空氣噴出外部形成羽流，附近入風扇就可以將外面嘅暖空氣吸返入機箱（CFD 只作定性視覺，數值回吸仍以 `thermalCalc.ts` 嘅 `exhaust_recirc_*` 為準；原本嘅虛線回吸箭嘴 overlay 照舊）。
- **後端鏈**：`CfdClient` 每次硬件／風扇／環境設定改動（90 ms debounce）都會重建 mask 並重啟：
  1. **WebGPU compute**（首選）：**180 total rows** 網格（域高 1.24 → 約 145 個機箱內部 rows，同以前 144 相若；`cols = round(rows × 域闊 / 域高)`，O11 為 180×180 = 32,400 格）、每 frame 8 個 LBM step、每 frame 讀回宏觀場（`ux, uy, θ, ρ`）；WGSL shader 與 CPU solver 同一套更新式。
  2. **CPU Web Worker**（自動後備）：**92 total rows**（約 74 個內部 rows；O11 92×92 = 8,464 格，同舊 88×88≈7,744 格相若，每步約 2.6–2.8 ms），自適應每批 2–9 step（約 10–16 ms budget），以 transferable typed array 回傳 snapshot；唔會阻塞主執行緒。
  3. **Heuristic 場**（最後後備）：worker 建立失敗或 runtime error 時沿用 `buildFlowField`。
  - 畫布下方工具列左側有狀態徽章：`CFD 2D · WebGPU · 180×180`（綠）、`CFD 2D · CPU Worker · 92×92`（黃，切換 Antec C5 等闊機箱會變 `105×92`）、初始化中（青）或 `heuristic fallback`（灰），tooltip 註明方法與 2D 限制。
- **流場（D2Q9 BGK LBM + 外力）**
  - 分佈函數 `f_k`，密度 `ρ = Σ f_k`、速度 `u = Σ e_k f_k / ρ`；碰撞 `f_k ← f_k + (f_k^eq − f_k)/τ_F`，`τ_F = 0.62`（ν = 0.04 lu²/step）。
  - 外力：風扇區 `k_F (u_target − u)`（top 出風向上、bottom 入風向上、side 入風向左、rear 出風向左；方向直接由 `fanFlowDirection` 換算，注意 solver 晶格 +y 向上）、Boussinesq 浮力 `F_y = +g β θ`（`buoyancy = 1.6e-4 × θ`，熱空氣上升）、多孔阻力 `−d_x u_x, −d_y u_y`（GPU 內原始 `d_x = 0.11、d_y = 0.02`，bracket 側 `d_x = 0.03`；所有流體格另加 `0.02` 背景阻力代表 2D 切片忽略嘅前後平面 3D 阻力 → GPU 中心實際 0.13／0.04、bracket 側 0.05）。合力上限 0.035、速度上限 `u_max = 0.16` lu。
  - 固體（機箱牆 1-cell ring、AIO 冷頭、PSU shroud）用 bounce-back；`ρ` 限制於 [0.25, 3] 防止發散。
- **溫度場（D2Q5 被動純量）**
  - `g_k`，`θ = Σ g_k`；`g_k^eq = w_k θ (1 + 3 e_k·u)`，`τ_T = 0.68`；固體零通量、外圈開放水庫入流 `θ = 0`（環境溫度）。
  - 熱源（每 step 加入 `θ`）：GPU 加 `P_GPU × (1 − rear_bracket_exhaust_ratio)` 於 GPU 多孔格；風冷 CPU 全功率加於風冷塔；已綁定 AIO 加於冷排 rect；未綁定 AIO 加於冷頭外圍空氣環；全部按格數平均，只限機箱內部格。
  - **冇局部入風冷卻**（舊 `cool[]` 已停用）：入風扇嘅清涼空氣嚟自外部 halo 嘅 ambient 水庫；如果入風扇附近有排風羽流，吸返入嚟嘅暖空氣會保持溫暖 → 成為外部回吸嘅定性視覺。`mask.cool` 欄位保留但全為 0。
  - 單位換算：`CFD_HEAT_PER_WATT = 0.08`（@144 interior rows），實際 `heatPerWatt = 0.08 × (interiorRows / 144)²`（`interiorRows = rows / 1.24`）→ **每格熱量同解像度無關**（總加熱量 ∝ interiorRows²），令 180 total rows WebGPU（~145 內部 rows）同 92 total rows CPU worker（~74 內部 rows）讀到同一溫度尺度；`CFD_HEAT_REF = 15.5` 將 θ 映射到 0..1 熱力圖。
- **邊界與場景編碼（`buildCfdMask`）**
  - 域：case + 12% 外部 halo；最外圈 grid ring 全部 `open`（靜止 ambient reservoir，284/284 border cells @72 rows）；機箱牆 1-cell ring solid，只有風扇槽位對應嘅牆格開做 fluid `vent` 通道（`vent[]` 標記；前／側／angled 映射右牆、rear 左牆、top 上牆、bottom 下牆）；**玻璃頂模式**略過所有 `top` 槽位 → 頂部牆完全封閉（0 個頂部 vent）。
  - 風扇強制：活躍風扇（有效風量 > 0）在扇葉區加動量；另外喺風口通道（depth 0）＋向外 3 格 exterior cells（depth 1–3，`CFD_VENT_JET_K_SCALE = 0.55`）加同方向 jet／suction，令排風羽流明顯噴出機箱、入風扇就由外面抽氣。風扇停用／0 RPM 唔會加任何強制。
  - 風冷塔：熱源 + 沿 `airDirection` 嘅風扇噴流（R→L 為 −x、L→R 為 +x）；AIO：冷頭固體、已綁定冷排有熱源（冷排氣流由聯動風扇槽位嘅強制區提供）。
  - 自然對流：所有風扇關閉時 `fanK ≡ 0`，只剩 Boussinesq 浮力 → 加熱空氣上升、經頂／後風口入 exterior、再由外圈水庫排走（無風扇狀態唔會變成靜止死場）。
- **粒子（`AirflowSimulation` + CFD `FlowField`）**
  - CFD snapshot 直接包成 `FlowField`（`vx, vy, heat, solid, bounds`；`vy` 已由晶格「向上為正」轉成 simulation space「向下為正」，`heat = clamp(θ / CFD_HEAT_REF, 0, 1)`）；`bounds` 令 `sampleFlow`／`sampleHeat`／`isSolidAt` 同粒子邊界都覆蓋埋機箱外 halo。
  - 粒子速度跟隨 `sampleFlow`（`k = 1 − e^(−4.2 dt)`）、熱量與 `sampleHeat` 交換（`p.heat += heat × 2.6 dt − 0.24 × p.heat dt`）。
  - CFD 模式下粒子可以經風口飛出機箱、喺 exterior halo 漂流，再被入風扇吸返；只會喺撞到固體格（牆／障礙）、離開整個 CFD 域（bounds 外圈）或壽命結束先 respawn（唔再喺排風扇口即時捕捉，否則永遠見唔到外面回流）；若生成點落在固體格，會自動移到最近嘅空氣格；`setExternalField(null)` 可還原 heuristic 場。
- **渲染（`renderer.ts`）**
  - 熱力圖、向量箭嘴、粒子改為 clip 喺 canvas 圓角背景（唔再 clip 喺機箱框）；field 嘅 `bounds` 映射到 px：`fx = caseX + xMin × scale`、`fw = (xMax − xMin) × scale`，所以熱場／粒子會畫埋喺機箱外（頂部 HUD 下方空隙、左右底 margin；canvas 邊界自然裁切）。
  - 內部格照舊 `alpha = 22 + h^0.82 × 156`、顏色 ×1.18；**外部 halo 格**：`h < 0.006` 全透明，否則用 gamma 提升（`hExt = min(1, h^0.45 × 1.9)`）＋`alpha = min(225, h^0.35 × 230) × edgeFade`（外圈 4% 邊緣淡出），令被稀釋嘅暖羽流睇得見而環境空氣保持透明、域邊界冇硬邊。
- **2D 切片限制（重要）**
  - 呢個係**側視 2D 切片**，唔係 3D CFD：前／側風扇只投影到切片邊界，機箱前後深度、風道、冷排厚度／翅片、水冷管、GPU 背板排風等都以等效參數（阻力、開放格、熱源比例）表示。
  - **外部域只係機箱四周 12% 高嘅 halo**（每邊約 6–9 格），唔係完整房間：外圈係靜止常溫水庫，排到遠處嘅熱空氣會即刻被水庫吸收，唔會反映房間尺寸／牆壁／傢俬；2D 切片亦冇側板（z 方向）外面嘅 3D 空間（同熱模型排除 side 跨面板配對一致）。
  - 溫度場只代表切片上嘅相對冷暖與流向（0..1 視覺尺度），**唔係** 實驗室量測或 3D 模擬精度；CPU／GPU／RAM 溫度、降頻與診斷一律以 `thermalCalc.ts` 嘅 4 區模型為準，CFD 唔會回饋去 `thermalCalc`。
  - 數值上有 f32、速度／力上限與 `ρ`／`θ` 下限保護；低解像度（CPU worker 92 total rows，~74 內部 rows）擴散較大、羽流較柔，高解像度（WebGPU 180 total rows，~145 內部 rows）較銳利——兩者已用同一 per-cell 熱尺度校準。
  - 冇聲學、塵埃或濕度模擬；加熱／冷卻係穩態視覺尺度，唔代表實時溫度響應。
- **實測（verify 第 21 節 + E2E 第 13 節）**
  - 封閉空腔（24×24、無開放格）：|Δm|/m ≈ 8.3×10⁻⁶；浮力令熱源上方 `uy ≈ +0.0022`、腔頂平均 θ 0.140（純擴散對照組 0.114、速度 0）；質量、能量方向與自然對流全部正確（solver 核心冇改）。
  - 真實場景（64 total rows、1500 steps）：開風扇 meanθ 1.03、max|u| 0.053、外圈水庫熱通量 top 0.11 / net 0.22；無風扇 meanθ 1.21（內部平均 θ 1.42 vs 1.77，**+25%**）、max|u| 0.015（純浮力）、top 0.014 / net 0.012；風扇方向（top ↑、bottom ↑、side ←、rear ←）全部符合 `fanFlowDirection`。
  - **外部 halo 回流（64 rows、1500 steps）**：O11 + NH-D15 G2，`top_2` 出風 65% → 機箱外 `top_2` 上方 θ 0.34、`uy +0.025`（暖羽流向上噴出）；`top_1` 入風 65% 時，`top_1` 外面 θ 0.10、`uy −0.017`（向機箱內流）、風口平均 θ 0.21、向內熱通量 `+0.0039`；改 `top_1` 做「無風扇」或「出風」後風口 `uy` 變正、通量變 `−0.008`／`−0.025`（冇回吸）。
  - 粒子：250 粒全部存活、0 粒入固體、166 粒 heat > 0.25（熱粒子可以被帶到機箱外）、249/250 幀間有位移；`setExternalField(null)` 還原 heuristic 場無誤。
  - Mask：72 rows 預設 O11 為 72×72（域 1.242×1.24）、外圈 284/284 格全部開放、玻璃頂模式 0 個頂部 vent（其餘 108 個 vent 格）；AIO 冷頭中心為固體、冷排中心有熱源；GPU 中心流體、dragX 0.13 > dragY 0.04；72 vs 144 rows GPU 中心 per-cell heat 比例 ≈ 1.00、總熱量比例 ≈ 0.25；20 個機箱全部成功建 mask（case+halo、外圈水庫、牆壁 vent、熱源）並穩定跑 12 step。
  - 瀏覽器：WebGPU 路徑徽章 `CFD 2D · WebGPU · 180×180`（格式）；E2E（`--disable-gpu`）顯示 `CPU Worker · 92×92`，切換 Antec C5 後自動重啟並更新為 `105×92`；E2E §13 量度 HUD 與機箱之間嘅空隙（y 54–90）有 237 粒暖色／16,131 粒亮色像素（外部羽流），熄熱力圖後跌到 52／143（只剩粒子）；隱藏 `navigator.gpu` 後仍自動落到 CPU worker 並持續繪畫，無 console error。

**內容引擎：靜態 SEO 頁（`scripts/content/`，工作包 2）＋模擬器首頁**

用 120 款硬件資料＋8 篇指南（四語），喺 `npm run build` 尾段自動生成 **540 個靜態內容頁**（`tsx scripts/content/build.ts`，約 5–9 秒），再加上 Vite 產生嘅四個模擬器首頁（`/`、`/zh-HK/`、`/ja/`、`/ko/`），全站 544 個可索引 URL。**模擬器就係首頁**：四個首頁都直接載入同一個 React 模擬器 app（English 係預設，住喺根路徑 `/`；`zh-HK`／`ja`／`ko` 各有自己 prefix），唔使再撳「Open simulator」；語言切換（右上角 `🌐 當前語言 ▾` 下拉選單）會同步將網址喺 `/` ↔ `/zh-HK/` ↔ `/ja/` ↔ `/ko/` 之間轉換，並記住喺 `localStorage`（`pc-airflow-locale`）；舊 `/en/*` 由 `public/_redirects` 301 轉去根路徑，`?lang=en|zh-HK|ja|ko`（兼容 `zh`／`zh-TW`／`jp`／`kr`）仍然支援作 override。首次到訪（冇儲存偏好）一律預設 English。首頁右上角有「介紹」／「Overview」（ja：紹介／ko：소개）按鈕，打開 `IntroPopup` 彈窗（`HomeExploreContent`：四語自我介紹、120 款硬件統計、6 個資料庫入口（新增電源）、6 篇熱門指南、4 條 FAQ，連結自動加語言前綴）——內容唔再佔用首頁下方版面，但永遠保留喺 DOM（收埋時 `display:none`），令首頁仍有可索引文字同站內連結，同時保持模擬器第一眼可見。

- **URL 結構**（English 喺根路徑，其餘語言有 prefix；每頁都有 5 個 `hreflang`：en／zh-HK／ja／ko／x-default → English 版本）：
  - `/`（English 模擬器首頁，預設）、`/zh-HK/`、`/ja/`、`/ko/`（同一個 SPA bundle，各自有自己語言嘅靜態 head／self canonical；`public/_redirects` 將舊 `/en`、`/en/`、`/en/*` 301 轉去根路徑）
  - `/cases/`、`/cases/<id>/`｜`/zh-HK/cases/…`｜`/ja/cases/…`｜`/ko/cases/…`（20 款機箱 ×4）
  - `/coolers/`、`/coolers/<id>/`｜`/zh-HK/coolers/…`｜`/ja/coolers/…`｜`/ko/coolers/…`（10 風冷＋10 AIO ×4）
  - `/cpus/`、`/cpus/<id>/`｜`/zh-HK/cpus/…`｜`/ja/cpus/…`｜`/ko/cpus/…`（20 款 ×4）
  - `/gpus/`、`/gpus/<id>/`｜`/zh-HK/gpus/…`｜`/ja/gpus/…`｜`/ko/gpus/…`（20 款 ×4）
  - `/fans/`、`/fans/<id>/`｜`/zh-HK/fans/…`｜`/ja/fans/…`｜`/ko/fans/…`（20 款機箱風扇 ×4）
  - `/psus/`、`/psus/<id>/`｜`/zh-HK/psus/…`｜`/ja/psus/…`｜`/ko/psus/…`（20 款 ATX 電源供應器 ×4）
  - `/guides/`、`/guides/<slug>/`｜`/zh-HK/guides/…`｜`/ja/guides/…`｜`/ko/guides/…`（8 篇指南 ×4）
  - 共 480 硬件頁（120 款 ×4）+ 32 指南頁 + 28 hub 頁（7 個 hub ×4）= **540 個靜態內容頁**（另加 4 個模擬器首頁 HTML）；所有 URL 以 `/` 結尾（`dist/<path>/index.html`）。
- **硬件頁內容**（每頁四語、數據驅動、唔係倒模；型號／品牌名保持英文，其餘全部翻譯）：
  - **每個 hardware item 頁頂部都有「Where to buy／邊度買」Amazon Associates block**（主產品：67+6+12＝**85 個核實 ASIN** 直連 `/dp/<ASIN>?tag=pcairflowsim-20`，其餘 **35 個** 自動用 `/s?k=<型號名>&tag=pcairflowsim-20` 帶 tag 搜尋；`target="_blank"`、`rel="sponsored nofollow noopener noreferrer"`、每頁披露句＋頁尾 `[data-affiliate-disclosure]`、唔顯示價錢／庫存、唔 cloak／唔用短連結）；兼容性表逐行有「選購 ↗」inline 連結（機箱頁 → 裝得落嘅 GPU；GPU 頁 → 裝得落嘅機箱；散熱器頁 → 相容機箱；CPU 頁 → 3 款參考散熱器；風扇頁 → 同尺寸替代風扇）。
  - **風扇頁**（20 款 ×4）：規格（尺寸、最大風量、靜壓、最高 RPM、噪音、接頭、RGB）、20 款機箱風扇槽位相容表（同尺寸槽位數目同位置分佈）、參考配置估算（所選風扇套用落 120／140 mm 槽位）、3 條 FAQ、相關風扇＋指南、deep link `…&fan=<id>` 直接載入所選風扇型號。
  - **電源頁**（20 款 ×4）：規格（額定瓦數、80 PLUS 等級、效率、模組化、ATX 3.x、長度、風扇尺寸）、參考配置（O11 Vision Compact + 9800X3D + RTX 5080 + LF3 360，打機 430 W DC）嘅待機／打機／滿載 DC 負載、AC 輸入、PSU 廢熱與負載 % 表、3 條 FAQ、相關硬件＋指南、Where-to-buy box、deep link `…&psu=<id>`（預設 RM850x 慳略）。
  - 重點數據卡＋詳細規格表（尺寸／限高／限長／TDP／熱阻／功耗／Tj max／吹透比例…）
  - **機箱頁**：冷排安裝位表（位置、尺寸、厚度上限、聯動槽位）、風扇槽位表（尺寸、面板風阻、預設狀態、額定 CFM）、全部 20 張 GPU 相容表（剩餘／緊湊／超出 mm）、10 款風冷限高表、10 款水冷安裝位表、預設配置溫度估算（CPU／GPU／機箱平均／RAM／氣壓／入塵）、3–4 條 FAQ。
  - **散熱器頁**：規格表、20 款機箱相容表（風冷：限高差；AIO：可用安裝區＋厚度超限 mm）、三個參考 CPU 負載（9800X3D 打機、14900K 滿載、9950X3D 滿載）嘅估算 CPU 溫度＋距 Tj max、3 條 FAQ。
  - **CPU 頁**：規格表、配 3 款散熱器（SE-214-XT／NH-D15 G2／LF3 360）喺 Corsair 3500X 參考平台嘅打機／滿載估算、3 條 FAQ。
  - **GPU 頁**：規格表、20 款機箱限長相容表、O11 預設配置打機／滿載估算（GPU／CPU／機箱平均／氣壓）、3 條 FAQ。
  - **模擬器 deep link**：每頁主 CTA 用預設配置＋`encodeShareHash()` 產生對應語言嘅首頁路徑＋`#v=1…`（en：`/#v=1…`、zh-HK：`/zh-HK/#v=1…`、ja：`/ja/#v=1…`、ko：`/ko/#v=1…`）；機箱 preset 自動揀「完全符合限高／冷排厚度」嘅散熱器同裝得落限長嘅 GPU，確保一撳就係無衝突配置；SPA 亦接受 `?lang=en|zh-HK|ja|ko` 參數直接指定介面語言（兼容舊連結）。
  - **JSON-LD**：`Product` + `BreadcrumbList` + `FAQPage`（item 頁）；`Article`（`inLanguage` 跟語言）+ `BreadcrumbList` + `FAQPage`（指南頁）；hub 用 `BreadcrumbList`；四個模擬器首頁用 `WebApplication`（`inLanguage` 列齊 4 種語言）。
- **指南文章**（`scripts/content/guides.ts` 嘅 8 篇英文原稿＋`guides-ja.ts`／`guides-ko.ts` 日韓翻譯＋ `zh-HK` 翻譯，每篇 4–5 節＋3 條 FAQ；字數門檻：EN ≥ 3000／zh-HK ≥ 1200／ja ≥ 1600／ko ≥ 1600 字元）：`case-airflow-basics`、`positive-vs-negative-pressure`、`aio-radiator-placement`、`air-cooler-direction-and-clearance`、`gpu-flow-through-and-case-airflow`、`glass-top-vs-mesh-top`、`fan-count-rpm-and-noise-tradeoff`、`how-the-simulator-works`（方法論＋限制，建立信任）。加新指南只需喺 `guides.ts` append 一個 object（＋`guides-ja.ts`／`guides-ko.ts` 翻譯），hub／footer／sitemap／測試自動收錄。
- **內部連結網**：header 導覽（指南／機箱／散熱器／CPU／GPU／風扇／電源）＋靜態頁 `<details class="lang-menu">` 語言切換器（4 個語言連結，跟目前頁面路徑轉語言）＋footer 4 欄（探索、熱門指南、網站資訊、其他語言）＋硬件頁互相連結（case ↔ gpu／cooler／fan）＋相關指南卡＋麵包屑；全站站內連結由 verify 逐條檢查冇死 link。
- **Sitemap**：`dist/sitemap.xml` 由生成器重寫，列出全部 **544 個 URL**（4 個模擬器首頁 `/`、`/zh-HK/`、`/ja/`、`/ko/` + 540 靜態內容頁，每頁四語），每個 `<url>` 附 5 條 `<xhtml:link rel="alternate">`（en／zh-HK／ja／ko／x-default → English），合共 2,720 條 alternates；`robots.txt` 指向 sitemap。`lastmod` 用 build 日期（指南用文章更新日期規則）。
- **建置流程**：`npm run build` = `tsc -b` → `vite build`（產生 `dist/index.html`、`dist/zh-HK/index.html`、`dist/ja/index.html`、`dist/ko/index.html` 四個 SPA 首頁）→ `tsx scripts/content/build.ts`（寫入 540 個內容頁、覆寫 Vite 產生嘅基本 sitemap）。`npm run dev` 只服務 SPA；要睇內容頁請 `npm run build && npm run preview`（或 `npm run content` 重跑生成器）。
- **驗證**：verify §24（16 項）＋§25（4 項）＋§26（3 項）＋上線包 4 個首頁 entry 檢查：`/`（English 預設）、`/zh-HK/`、`/ja/`、`/ko/` 都係 SPA 入口，各自正確 `lang`、本地化 title／description／canonical／4 語言 hreflang＋x-default／og:locale＋3 個 alternate／JSON-LD（`inLanguage` 4 語言）／noscript，舊 `en/index.html` 已移除兼且 `_redirects` 將 `/en`、`/en/`、`/en/*` 301 轉去根路徑；540 頁齊全（480 硬件＋32 指南＋28 hub）、路徑唯一、每頁 lang／title／description／canonical／互指 4 語言 hreflang＋x-default／OG／1 個 h1／CSS／JSON-LD 全部正確；512 item+guide 頁標題與描述各自唯一；全站站內連結 0 死 link；每頁有返回模擬器連結、無 NaN／undefined 漏出；480 個硬件頁 deep link 解碼返正確硬件＋語言（en → `/#v=1…`、zh-HK → `/zh-HK/#v=1…`、ja → `/ja/#v=1…`、ko → `/ko/#v=1…`）；20 個機箱 preset 無衝突；指南字數／FAQ／JSON-LD／CTA；sitemap 544 URL × 5 alternates；robots；生成器輸出可重現；§30 電源資料庫（20 款 A→Z、欄位）、PSU 廢熱公式／底部區注入／效率與負載縮放／過載診斷、share hash `psu=`、6 個畫布 pill／`#sel-psu`／廢熱卡 wiring、80 個 PSU 靜態頁；HomeExplore 四語 4 條 FAQ／6 篇指南與 `guides.ts` 標題／描述完全同步；i18n 四本字典 key 與 `{placeholder}` 完全一致；法務四頁四語鏡像結構；privacy 關鍵詞 ja／ko 檢查；CPU/GPU 溫顯 HUD 喺機箱上方（桌面＋手機）；所有 AIO 都支援出風／入風方向切換；排風熱空氣回吸（權重、警報門檻、預設 O11 不受影響、H6 預設輕微 warning）；拖動冷排安裝位目標（top/side/bottom、玻璃頂、North 只有 front、中間取消）；自動儲存 helper（`pc-airflow-config-v1` round-trip、損壞／未知 ID 回退、storage 被封鎖安全）；私隱政策提及 `pc-airflow-config-v1`。E2E 最新 **242 項**，見下表：§1 根路徑 `/zh-HK/` 載入 zh-HK 模擬器＋溫顯 HUD 數值＋負載切換即時更新；§2 語言下拉選單（單一按鈕 `🌐 當前語言 ▾`、role=menu、4 個 menuitemradio、鍵盤操作、Esc／點外面收埋）＋ English `/` ↔ 繁體中文 `/zh-HK/` ↔ 日本語 `/ja/` ↔ 한국어 `/ko/` 即時切換 UI／URL／canonical／localStorage ＋首次到訪預設 English ＋舊 `/en/` 重寫去 `/`；§14 英文 canonical 去 `/`、4 語言動態 head 更新、analytics `language_switch`（zh-HK→en→ja→ko→zh-HK）、4 個首頁 HTML entry、`_redirects`、四語 404；§16 四語 guides hub／指南頁（Article `inLanguage`）／語言切換器 `<details class="lang-menu">`／機箱 CTA（zh-HK 留喺 `/zh-HK/`、English 去 `/`）／GPU hub／`/`、`/zh-HK/`、`/ja/`、`/ko/` 四個首頁模擬器＋隱藏介紹彈窗＋HomeExplore 連結前綴；§19 暫停掣英文文案；§20 選購卡 zh-HK↔English 切換。（線上 https://pc-airflow-sim-a7b.pages.dev 全數通過。）

**相容性規則**

- 風冷限高：`height_z > max_cooler_height` → 黃色警示；超出 > 10 mm 升級為紅色。
- 顯卡限長：`length > max_gpu_length` → 紅色；距上限 < 10 mm → 黃色「緊湊」。
- 水冷排：位置不存在／玻璃頂／尺寸不支援／厚度超上限 +8 mm 以上 → 灰化不可選。
  厚度超出上限但 ≤ 8 mm → 可安裝但標記「衝突 +X mm」（> 4 mm 紅色、否則黃色）；
  未超出但餘量 < 5 mm → 黃色「緊湊 · 僅餘 X mm」。
- 預設安裝位：優先在冷排偏好順序中選不超厚的可用位置；否則選超出最少者。

## 互動一覽

- **全部風扇轉速主控 bar**：畫布下方一條滑桿同時調整所有機箱風扇＋冷排風扇（0–100%）；速度唔一致時顯示平均同「混合」徽章；撳 **「逐把風扇調整」** 先展開逐把晶片＋選取面板（點畫布上任何風扇會自動展開；再撳「收起逐把調整」收埋）。左側水冷區舊「冷排轉速」滑桿已移除（冷排轉速改由主控 bar 或逐把面板嘅聯動滑桿控制）。
- **左鍵點風扇槽位**：無風扇 → 入風 → 出風 → 無風扇；**左鍵點水冷排風扇**：選取並切換整組聯動冷排風扇方向（出風 ↔ 入風）。
- **拖動冷排**：喺畫布按住冷排板或任何一把冷排風扇（cursor 變 `grab`）拖去另一個安裝位置 —— 拖動時所有合法安裝位會以紫色虛線高亮、目標位置有實心高亮＋區名標籤、底部提示「放手安裝喺：側面」；放手即搬冷排（hash 例 `aio=side.x.70`），拖去中間等非安裝位會取消，拖動唔會誤觸方向切換。玻璃頂模式／尺寸唔支援嘅位置唔會成為目標。
- **右鍵點風扇**／**逐把風扇調整面板內嘅晶片**：選取後以該風扇嘅滑桿微調 0–100% 轉速（唔影響其他風扇；主控 bar 會轉「混合」）；水冷聯動槽位嘅選取面板亦有「向外排熱（出風）／向內吸冷風（入風）」方向按鈕＋轉速滑桿，同左側「冷排風扇方向」兩顆掣即時同步。
- **點風冷塔**：即時反轉吹風方向（右→左／左→右）。
- **畫布上硬件選擇（v1.1）**：左側 ConfigPanel 嘅 4 個硬件 `<select>` 已**完全移除**；改為浮喺機箱畫布上嘅 6 個下拉 pill 掣（`HardwareSelectorOverlay.tsx`：`[data-hw-btn="case|cpu|cooler|gpu|fan|psu"]`）——「機箱」喺左上角、「風扇」喺右上角，散熱器 pill 貼住冷頭／風冷塔右上角、CPU pill 喺散熱器正下方、GPU pill 貼住顯示卡左中、PSU pill 貼住右下角電源倉。撳開係 `role="listbox"` 下拉選單（`[data-hw-menu]`、選項 `[data-hw-option]`，20 個選項；散熱器分「風冷 (10)／水冷 (10)」；風扇有「機箱預設」＋20 款風扇連 CFM／靜壓／RPM／dB 規格；電源有 20 款連瓦數／80 PLUS／效率／長度規格；底部顯示目前硬件 hint）；支援 ↑↓／Home／End、Esc 收埋並還 focus、Tab、點外面收埋，開選單自動 focus 目前選項。位置跟 `computeCanvasLayout()` 對齊，避開風扇槽位／冷排拖放／風冷塔點擊區域；手機窄畫布時「機箱／風扇」pill 移到 HUD 下方空隙。為兼容自動化／無障礙工具，App 仍保留一組隱藏嘅 `#sel-case`／`#sel-cpu`／`#sel-cooler`／`#sel-gpu`／`#sel-fan`／`#sel-psu` 原生 select（`[data-legacy-hardware-selects]`，放喺 `<main>` 外面）同畫面即時同步。
- **機箱風扇型號（v1.1）**：`config.fanModelId`（`null`＝機箱預設；可選 20 款 120／140 mm 風扇）。所選風扇只會取代**同尺寸**（120 或 140 mm）非冷排機箱風扇槽位嘅額定 CFM（`CFM_eff = fan.airflow_cfm × rpm% × (1 − panel_impedance)`）；160／170 mm 槽位、玻璃頂停用槽位同水冷排聯動風扇維持原本設定，所以預設「機箱預設」嘅所有 thermal 數字完全不變。風扇型號寫入分享連結（`fan=<id>`，只在非預設時出現）、自動儲存、顧問預測同所選硬件選購卡；所選風扇不影響診斷規則或顧問排名邏輯。
- **機箱上方溫度 HUD**：CPU 同 GPU 溫度以大型雙欄面板畫喺機箱正上方（`CANVAS_HUD_TOP = 10`、`CANVAS_TOP_BAND = 92`：HUD 佔 y 10–51，下面 41px 空隙用嚟畫外部回吸箭嘴；左右底 `CANVAS_PAD = 22`；`tempHudLayout()` 水平對齊機箱中心、跟寬度自動縮放），唔會遮住機箱入面嘅硬件同風扇；接近上限變黃、觸頂變紅。
- **外部回吸箭嘴**：當有排風熱空氣被附近入風扇吸返（見右側「排風熱空氣回吸」），機箱外會出現動態橙色虛線迴圈＋箭嘴＋「回吸 +X°C」標籤（≥2.5°C 轉紅），toolbar 亦有「熱風回吸 +X°C」legend pill；純視覺提示，唔會改動任何溫度／風量數字。
- **畫布工具**：熱力圖覆蓋層、氣流向量箭頭、重設為機箱預設風扇；左側 **CFD 2D 狀態徽章** 顯示目前求解器後端（WebGPU／CPU Worker／heuristic fallback）與網格尺寸。
- **Header**：右上角 **「介紹」**（English：Overview／ja：紹介／ko：소개）打開介紹彈窗（關於模擬器、硬件資料庫、6 篇熱門指南、4 條 FAQ；Esc／點背景／×／「關閉」都得，鎖背景滾動＋focus trap）、**語言下拉選單**（單一按鈕顯示「🌐 當前語言 ▾」：English／繁體中文／日本語／한국어，English 排第一同預設；`role="menu"`＋`menuitemradio`、開選單自動 focus 目前語言、↑↓／Home／End／Esc／Tab、點外面收埋）、分享配置連結（配置同步寫入 URL hash，開啟連結即還原）、匯出風道診斷圖 PNG。
- **自動儲存每位用家配置**：任何改動（硬件、風扇、冷排、負載、室溫…）經 200ms debounce 自動寫入 `localStorage` 嘅 `pc-airflow-config-v1`；下次開 `https://…/`（冇 hash）自動還原；開啟分享連結 `#v=1…` 時分享配置優先，之後亦會成為該瀏覽器嘅已儲存配置；損壞 JSON／未知硬件 ID 會經 `sanitizeConfig()` 安全回退預設。頁尾有「配置會自動儲存喺呢個瀏覽器（只限本機，唔會上傳）」提示，私隱政策已列明。
- **入塵量估算**：右側「風道與氣壓」會按氣壓與縫隙漏風量顯示 0–100 入塵指數、等級（低／中等／高）與說明。
- **熱滯留／循環率 + 分區氣溫**：右側顯示 ρ（%、進氣額外升溫、頂部入風／換氣不足拆分）、說明文字，以及頂部／CPU 區／GPU 區／底部 4 區較室溫升幅。
- **風扇配置建議**：右側「風扇配置建議」列出最多 6 個一鍵套用方案，每項附套用後嘅 CPU／GPU 溫度、入塵量預測與變化。
- **頁尾資訊頁**：頁尾「關於／私隱政策／免責聲明／聯絡」以對話框開啟，支援 `?page=about|privacy|terms|contact` 深層連結（唔會影響 `#` 分享配置）；Esc／點背景／× 可關閉，開啟時鎖定背景滾動。
- **頁尾探索連結**：頁尾「指南文章／機箱／散熱器／CPU／GPU／風扇／電源」7 條連結（跟目前語言去 `/guides/…`、`/zh-HK/guides/…`、`/ja/guides/…` 或 `/ko/guides/…` 靜態內容頁）；右上角「介紹」彈窗再提供 6 個資料庫入口、6 篇熱門指南同 4 條 FAQ（原本放喺首頁下方，而家收埋喺 popup）；語言切換會將網址同步轉做 `/`（English 預設）、`/zh-HK/`、`/ja/` 或 `/ko/`，並記住偏好；舊有 `?lang=en|zh-HK|ja|ko` 連結繼續有效，舊 `/en/…` 連結由 `_redirects` 301 轉去根路徑。

## 已驗證的邊界案例（`npm run verify` 及 E2E）

| 案例 | 結果 |
| --- | --- |
| Antec Constellation Series C5 ARGB ATX + Noctua NH-D15 G2 | 168 mm > 160 mm（超 8 mm）→ 黃色限高警示卡 |
| ASUS Prime AP201 + RTX 5090 / 4090 / 5080 | 355 / 350 / 340 mm 全部超出 338 mm 限長 → 紅色 GPU 限長卡（5090 超 17 mm） |
| ASUS Prime AP201 + RTX 4080 SUPER（336 mm） | 距 338 mm 僅餘 2 mm → 黃色緊湊警示 |
| Corsair 4000D Airflow + RTX 5090（355 mm） | 距 360 mm 僅餘 5 mm → 黃色緊湊警示 |
| Fractal Design North XL + LF3 360 | 頂部 63 > 60 mm 衝突（+3 mm 黃色），前置 63 ≤ 65 mm → 預設自動改掛前置 |
| Cooler Master TD500 Mesh V2 + Dark Rock Elite | 168 > 165 mm（超 3 mm）→ 黃色限高警示 |
| Arctic LF3 420 | 只有 EVO XL / NV7 支援頂部 420 mm 安裝位（EVO XL 綁定 top_1..3）；其他 18 個機箱 → 全部灰化 + 紅色「無可用安裝位」 |
| NZXT H6 Flow + be quiet! Pure Loop 2 280 | H6 Flow 只支援 240 / 360 mm → 無可用安裝位；其餘 19 個機箱皆可安裝 |
| Fractal North + Arctic LF3 360 | 頂部僅支援 240 mm → 灰化「尺寸不支援」；自動改掛前置（63/65 mm，餘 2 mm 緊湊警示）；前置 3 槽與冷排聯動 |
| O11 Vision Compact 玻璃頂 | 頂部 3 槽停用、頂部冷排灰化；LF3 360 自動改掛側面（63 ≤ 75 mm）；氣壓由正壓變平衡 |
| LF3 360（63 mm）裝 Antec C5 底部（上限 55 mm） | 超出 8 mm → 可選但紅色「衝突 +8 mm」警示 |
| LF3 360 裝 O11 底部（上限 60 mm）／H6 Flow 頂部（上限 60 mm） | 超出 3 mm → 黃色衝突警示 |
| HYTE Y70 | 豎裝 GPU 繪製與「豎裝」標示；bounded 幾何檢查通過 |
| 風冷診斷 | 頂部抽風、相鄰短路、機尾對沖、側／前對沖、左→右吸機尾冷風均按預期觸發 |
| 水冷熱耦合 | 頂置出風冷排被 RTX 5090 吹透熱流加熱（約 +3.1°C）；側置入風冷排令 GPU 進氣升溫（約 +1.9°C）而 CPU 進氣接近室溫 |
| 無風扇／負壓／平衡 | 無風扇 → 壓力 none + 嚴重換氣不足 + CPU/GPU 觸頂降頻；全出風 → 負壓 100% 警示；相稱入出風 → 平衡 |
| 20 機箱 × 20 散熱器 × 3 負載（1,200 組） | 全部有限值、無 NaN；可安裝的 AIO 全部正確綁定；無安裝位的 AIO（57 組）全部標記 no-mount 卡與診斷 |
| 排序 | 4 個類別全部按名稱 A→Z（機箱首項 Antec Constellation…、CPU 首項 Ryzen 5 7600X、GPU 首項 RX 7600、風冷／水冷分組各自排序）；預設組裝仍為 O11 Vision Compact + 9800X3D + LF3 360 + RTX 5080 |
| 入塵量估算 | 正壓預設 8/100（低）· 無風扇 15/100（低）· 部分負壓 53/100（中等）· 全出風 94/100（高） |
| 風扇配置建議 | 預設 O11 提供 4 個選擇（冷排改入風 CPU −2.2°C、散熱全開 CPU −0.7°C／GPU −0.5°C、全體 +20% RPM、後排改入風）；全出風建議改底部入風（入塵 −36）；無風扇建議開啟全部風扇（CPU −39°C）；套用後預測與重算完全一致 |
| 預估 RAM 溫度 | 預設 28.2°C（+4.2°C）；NH-D15 右→左 29.0°C vs 左→右 30.3°C；14900K 滿載 左→右 37.0°C vs 右→左 32.0°C；無風扇 95°C 封頂 + `diag.ram_hot` danger；環境 +6°C → RAM +6°C |
| 排風粒子與熱擴散 | 上中排風扇正下方探測帶平均 13.3 粒（max 21）＋扇面有粒子進入；吸力錐喺扇下 0.09 u 有向上流速；GPU 四周（下／左／右／上）熱場 0.22／0.17／0.25／0.77、cooler 四周 0.85／0.51；組件外溫熱粒子 ≥ 25；field build 仍 < 10 ms |
| 分區熱平衡（4 區） | 預設 O11 各區升溫：頂部 +2.3°C、CPU 區 +2.3°C、GPU 區 +1.8°C、底部 +0.5°C；均值等於 `dT_bulk`；頂置排風冷排 CPU 進氣＝頂部區升溫；5090 滿載 GPU 吹透令頂部區明顯升溫 |
| 熱滯留／循環率 ρ | 截圖情境（Antec C5 + NH-D15 G2 + 頂部兩把入風 80%、L→R）→ ρ = 19.8%（頂部入風），進氣額外 +0.55°C，觸發 `diag.heat_retention_top`；顧問建議「關閉頂部入風」或「整排改出風」，套用後 ρ = 0、GPU 降溫、警示消失；低換氣（E 14 CFM、無頂部入風）→ ρ = 7%、`diag.heat_retention` |
| 2D CFD 求解器 | 封閉空腔質量守恆 \|Δm\|/m ≈ 8×10⁻⁶；浮力自然對流（無風扇 max\|u\| 0.015、外圈水庫頂部熱通量 0.014）令無風扇機箱內部平均 θ 比開風扇高 25%；風扇方向、玻璃頂封閉頂部通風口（0 頂部 vent）、AIO 冷頭固體／冷排熱源、GPU 多孔阻力、per-cell 熱量與解像度無關（總熱量 ∝ 內部 rows²）全部通過；20 機箱 case+halo mask 全數有效 |
| CFD 後端與粒子 | 250 粒 CFD 對流粒子全部存活、0 粒入固體、166 粒升溫（> 0.25）、249/250 有位移；headless Chrome：WebGPU `180×180` 及（停用 WebGPU／`--disable-gpu`）CPU Worker `92×92` 自動後備，切換機箱自動重啟，無 console error |
| 上線包（Launch package） | verify 335 項 assertion（上線包：四語資訊頁、四語私隱／免責內容、`?page=` 解析、OG／JSON-LD／noscript、OG 圖 1200×630、4 個 icons、manifest、四語 404、`_headers`、analytics 安全；另加 CFD、賺錢位、內容引擎章節；首頁檢 4 個 HTML entry（`/` English 預設、`/zh-HK/`、`/ja/`、`/ko/`）嘅 lang／title／canonical／4 語言 hreflang＋x-default／og:locale＋3 alternates／`inLanguage` 4 語言 JSON-LD／localized noscript、舊 `en/index.html` 已移除＋`_redirects` 301；i18n 四字典 key／placeholder 一致）；E2E 242 項（四語語言下拉選單切換＋即時更新 meta＋URL、頁尾四頁對話框、`?page=` 深層連結、analytics 事件、robots／sitemap／og-image／icons／manifest／404／`_headers`、ErrorBoundary、收益位預設關閉＋house banner、靜態內容頁與 deep link；線上 https://pc-airflow-sim-a7b.pages.dev 全數通過，包括 Cloudflare 實際套用 headers 同 `/assets/*` immutable 快取）；`npm run build` 無警告 |
| 賺錢位（Monetization） | verify §23（14 項）：預設 ads／affiliate 全 OFF（`resolveAdPlacement`：footer → house、result → none）、affiliate URL 只接受 https＋merchant 自動推導、AdSense ID 格式驗證、consent gate（只有設定＋同意先 render AdSense）、`mailto` house banner、consent localStorage round-trip、AdSense loader 注入一次＋`adsbygoogle` queue、無 window/document 安全 no-op、翻譯 keys、私隱政策提及 `pc-airflow-consent-ads`＋AdSense／CMP、`ads.txt` 有效 DIRECT google.com 行＋與 `ADSENSE_CLIENT` 一致（現時 `pub-9393102477320524`，審查中所以 client 未開）、CF beacon 只在正式 host 載入（localhost 跳過）；E2E §15：頁尾 house banner 顯示＋mailto、預設零 AdSense／affiliate 請求／無 consent banner、點擊記錄 `ad_inquiry_click`；另以臨時測試設定（affiliate 3 格＋假 AdSense ID + stubbed script）實測：consent banner → 拒絕（0 請求）→ 重設 → 允許（載入 1 次 script、footer＋result 兩個廣告位、`affiliate_click`、reload 保持選擇）|
| 內容引擎（Content engine） | verify §24（18 項）：456 頁齊全（400 硬件＋32 指南＋24 hub = 100 硬件 × 4 語言＋8 指南 × 4＋6 hub × 4）、路徑唯一（容許 `/zh-HK/` 大寫 prefix）、每頁 lang／title／description／canonical／互指 4 語言 hreflang＋x-default／og:locale＋3 alternates／OG／1×h1／content.css／JSON-LD；432 item+guide 頁標題與描述各自唯一；28,296 條站內連結 0 死 link；無 NaN／undefined 漏出；400 個硬件 deep link 解碼返正確硬件＋語言（en → `/#v=1…`、zh-HK → `/zh-HK/#v=1…`、ja → `/ja/#v=1…`、ko → `/ko/#v=1…`；風扇頁帶 `fan=<id>`）；20 個機箱 preset 無衝突；指南字數（EN ≥ 3000／zh-HK ≥ 1200／ja ≥ 1600／ko ≥ 1600 字元）／FAQ／JSON-LD（Article `inLanguage` 跟語言）／CTA；sitemap 460 URL（4 首頁＋456 內容頁）× 5 hreflang alternates（2,300 條）；robots；生成可重現；E2E §16：四語 guides hub／CSS／sitemap、zh-HK／ja／ko 指南 JSON-LD＋FAQ＋語言切換器、zh-HK 機箱頁 clearances＋FAQ＋CTA 留喺 `/zh-HK/`、英文 case 頁 CTA → `/` 開英文模擬器＋無 prefix explore links、English／zh-HK GPU hub 20 張卡、`/`、`/zh-HK/`、`/ja/`、`/ko/` 四個首頁模擬器＋隱藏介紹彈窗＋HomeExplore 連結前綴、390px 無溢出；線上全數通過 |
| 首頁模擬器與畫布體驗（Home & canvas UX） | `/`（English 預設）、`/zh-HK/`、`/ja/`、`/ko/` 都直接載入模擬器（四個 Vite HTML entry 共用同一 SPA bundle）；語言下拉選單切換同步網址（`/` ↔ `/zh-HK/` ↔ `/ja/` ↔ `/ko/`）並記住喺 `pc-airflow-locale`，`?lang=` 仍可 override；`HomeExplore` 探索內容（4 hub／6 指南／4 FAQ × 4 語言，連結同 `guides.ts` meta 同步；顯示喺右上角「介紹」彈窗）；水冷排風扇方向可調（畫布點擊切換、選取面板方向掣、左側「冷排風扇方向」三處同步，hash 即時反映 `aio=top.i/x`）；CPU／GPU 溫度 HUD（`data-temps`，桌面／手機自適應；位置見下一行）；verify 新增 6 項（§22 3 項＋§24 3 項）、E2E 新增 10 項（§1／§2／§6b／§14／§16），本地 preview 同線上全數通過 |
| 畫布拖放、上方溫顯與排風回吸（Canvas drag, top HUD & exhaust recirculation） | CPU／GPU 溫度 HUD 移到機箱上方（獨立頂部 band，現時 `CANVAS_TOP_BAND = 92`／`CANVAS_PAD = 22`；`tempHudLayout()` 水平對齊機箱、完全喺機箱矩形之上、桌面／手機自適應）；拖動冷排（冷排板或任何冷排風扇）搬去其他合法安裝位：grab cursor → 拖動時高亮所有可用安裝位＋目標區標籤＋底部「放手安裝喺：X」→ 放手更新 `aioZone`（hash `top → bottom → side → top`；中間放手取消；click 仍切換風向；touch `pan-y`）；ConfigPanel 加拖動貼士；**排風熱空氣回吸**（`exhaust_recirc_*`：同面板 160/85mm、平面轉角 160/90mm×0.7、上限 65% 風量／12°C、固定點迭代 4 次；右側「排風熱空氣回吸」卡＋配對 chips＋`diag.exhaust_recirc` warn ≥0.4°C／danger ≥2.5°C＋匯出 PNG 標註；預設 O11 0°C 不變、H6 預設 +1.6°C；方法論指南加說明）；verify §25 新增 4 項、E2E 新增 9 項，本地 preview 同線上全數通過 |
| 風扇主控、自動儲存與介紹彈窗（Master fan bar, auto-save & intro popup） | 風扇速度改為一條「全部風扇轉速」主控 bar（混合速度顯示平均＋「混合」徽章；拖動一次設定所有機箱風扇＋冷排轉速；ConfigPanel 舊冷排轉速滑桿移除）；按「逐把風扇調整」先展開逐把晶片＋選取面板（點畫布風扇自動展開；可再收起）；每位訪客配置自動儲存喺 `localStorage` 嘅 `pc-airflow-config-v1`（debounce 200ms；重開無 hash 首頁自動還原；分享 `#v=1…` 優先並覆寫已儲存配置；損壞 JSON／未知 ID 經 `sanitizeConfig()` 回退預設；頁尾加自動儲存提示；私隱政策更新）；首頁下方介紹內容移入右上角「介紹」／「Overview」按鈕打開嘅 `IntroPopup` 對話框（Esc／背景／×／「關閉」、focus trap、鎖背景滾動；收埋時 `display:none` 但內容保留喺 DOM 俾爬蟲讀取）；`HomeExplore` 改為 `HomeExploreContent`；verify §26 新增 3 項（共 295）、E2E 新增 17 項（當時共 165：§5 逐把調整預設收起 1 項、§6b3 主控 bar 與逐把面板 7 項、§16 介紹彈窗 3 項、§18 自動儲存 6 項），本地 preview 同線上全數通過 |
| 畫布外部回吸箭嘴（Canvas recirculation overlay） | 純視覺提示、唔改任何數值模型：`drawExhaustRecircArrows()` 按 `thermal.exhaust_recirc_pairs`（`intake_rise_c ≥ 0.15°C`，最多 3 對）喺機箱外畫動態橙色虛線迴圈＋入風箭嘴（≥2.5°C 轉紅）：同面板向外凸 Bezier、跨面板（頂↔前／後、底↔前／後）沿機箱外角圓角折線；頂部／頂角附「回吸 +X°C」pill；toolbar 加「熱風回吸 +X°C」legend pill（`data-canvas-recirc`）。畫布邊距 `CANVAS_PAD = 22`、`CANVAS_HUD_TOP = 10`、`CANVAS_TOP_BAND = 92`（HUD 下方 41px 空隙）；E2E §17 新增 2 項（active 時 legend pill＋HUD 下方橙色像素 >60；改出風後 pill 消失＋橙色像素 = 0），當時共 167 項；verify 295 項（HUD 檢查更新為留 30px 以上空隙＋`CANVAS_HUD_TOP`、`CANVAS_PAD ≥ 20`）；本地 preview 同線上全數通過 |
| CFD 外部空氣 halo（CFD exterior halo） | CFD 計算域由「只計機箱內」擴展到機箱四周各 12% 高度嘅外部空氣 halo（`CFD_EXT_MARGIN = 0.12`），仍然**純視覺**、唔改任何 thermal 數字／診斷／顧問結果：最外圈 grid ring 全部係開放 ambient 水庫；機箱牆 1-cell solid ring，只喺風扇槽位開 fluid vent 通道（`mask.vent`）；風扇強制延伸至風口通道＋向外 3 格 exterior jet／suction（`CFD_VENT_JET_DEPTH = 3`、`CFD_VENT_JET_K_SCALE = 0.55`）；移除舊入風局部冷卻（`cool[] = 0`），入風扇清涼空氣嚟自外部 ambient 水庫，所以附近排風羽流會被吸返入機箱；熱源只限機箱內部；`heatPerWatt = 0.08 × (interiorRows/144)²` 令每格熱量同解像度無關；WebGPU 180 total rows（O11 180×180 = 32,400 格）、CPU Worker 92 total rows（O11 92×92 = 8,464 格，~2.6–2.8 ms/step）；`CfdBounds` 傳入 snapshot／`FlowField`，`sampleFlow`／`sampleHeat`／`isSolidAt`／粒子邊界全部 bounds-aware，CFD 模式下粒子唔再喺排風口即時 respawn，可以飛出機箱再被吸返；renderer 熱力圖／向量／粒子改為 clip 喺 canvas 圓角（唔再 clip 喺機箱框），外部格用 gamma 提升＋邊緣淡出畫出稀釋羽流；verify §21 更新（case+halo mask、外圈水庫、vent 兩側、外部羽流、`top_1` 入風 vs 熄／出風嘅向內熱通量、bounds-aware `isSolidAt`、20 機箱 case+halo mask，當時共 298 項）；E2E §13 新增 2 項（HUD 與機箱之間空隙有暖色外部羽流像素、熄熱力圖後塌陷）＋更新 rows 至 180／92（當時共 169 項）；README、`how-the-simulator-works` 指南、`homeExplore`、`cfd.title` tooltip 雙語更新；本地 preview 同線上全數通過 |
| 暫停模擬按鈕（Pause / resume simulation） | 頁面上方中間新增「暫停模擬」／「Pause simulation」pill 掣（`[data-pause-toggle]`、`aria-pressed`、`data-paused`）：桌面版絕對置中於 header（≥1024px 精準置中；header 右側 action 按鈕喺 lg–2xl 改為 icon-only＋tooltip 以騰出空間，≥1536px 顯示全文；已量度 1024–1600px 中英文都無重疊、標題唔截斷），手機版係 header 內自己一行置中；暫停時變琥珀色「繼續模擬」／「Resume simulation」＋play icon。**真正停止資源消耗**：`CfdClient.setPaused(true)` 取消 WebGPU RAF tick（無 step、無 readback）、通知 CPU Worker `pause`（清 timer、保留 solver 狀態）、暫停中嘅 `setScene` 會延後到 resume 才重建；`CaseCanvas` 嘅 60 fps RAF loop 暫停時完全唔 schedule（無 `sim.step`、無 redraw），並喺畫布中間顯示「已暫停模擬」overlay（`[data-canvas-paused]`）；暫停期間改配置只會畫一幀靜態 cross-section（HUD／硬件即時更新）但唔會推進模擬，繼續時才重建 CFD 場景；resume 無縫接續（WebGPU 重開 tick／Worker `resume` 續跑）；`sim_pause` analytics 事件。verify §27 新增 4 項（共 302：雙語 pause copy、`CfdClient` defer/resume、模擬 `self` 嘅 `CfdWorker` pause/resume/stop 真正零 snapshot、wiring audit）；E2E §19 新增 9 項（共 178：桌面置中＋label、暫停狀態＋overlay＋event、canvas 像素不變＋CFD steps 凍結、暫停中改配置單幀重繪、resume 重建 Antec C5 場景＋動畫恢復、英文文案、手機 390px 置中無溢出＋點擊暫停／繼續）；本地 preview 同線上全數通過 |
| 所選硬件選購卡（Amazon Associates selected-parts card） | 頁面**最底部**（`<main>` 最後、footer 之前）新增全寬「所選硬件選購」／「Shop the selected parts」section（`src/components/SelectedPartsCard.tsx`，`[data-selected-parts-card]`；已由右欄搬落嚟，唔喺 ResultPanel 或 ConfigPanel；舊 3 格 affiliate 卡保持 OFF）：全寬 1／2／4 欄 grid（手機 1 欄、sm 2 欄、lg+ 4 欄），跟住目前揀選嘅 **機箱／散熱器／CPU／顯示卡** 即時更新 4 格連結；每行 `[data-buy-link]`＋`[data-buy-kind="product|search"]`＋`[data-buy-id]`、`target="_blank"`、`rel="sponsored nofollow noopener noreferrer"`、顯示「經 amazon.com」同「選購 ↗」／「Buy ↗」，點擊記錄 `buy_click`（category、id、kind、merchant），完全唔影響 thermal 數字／診斷／顧問。設定集中喺 `src/config/hardwareOffers.ts`：`AMAZON_TRACKING_ID = 'pcairflowsim-20'`、`AMAZON_MARKETPLACE = 'www.amazon.com'`、`HARDWARE_OFFERS`（**67 個核實 Amazon.com ASIN** 直連 `/dp/<ASIN>?tag=pcairflowsim-20`；其餘 **13 個** 冇對應官方 listing 嘅型號自動退回 `/s?k=<型號名>&tag=pcairflowsim-20` 帶 tag 搜尋連結；ASIN 經 amazon.com 美國區搜尋結果核對，ASIN 無效自動 fallback；tracking ID 空＝卡隱藏）。合規：卡內披露句＋頁尾 `[data-affiliate-disclosure]` 寫明「作為 Amazon Associate，我哋會從合資格購買中賺取佣金…」／“As an Amazon Associate I earn from qualifying purchases.”；私隱政策＋免責聲明更新（Amazon Associates、amazon.com 第三方網站、AdSense 仍預設 OFF）；唔顯示價錢／庫存。verify §28 新增 7 項（共 309：tracking config、URL builder 直連／fallback／停用／自訂 tag、80 件硬件全部有有效 Amazon https 連結 67+13、mapping 無未知 ID／重複 ASIN、預設 build 4 行順序、披露句＋私隱／免責雙語、wiring audit）；E2E §20 新增 8 項（共 186：頁底 section 係 `<main>` 最後一個 block／喺 3 欄 grid 之下、footer 之前、唔喺 aside 側欄、桌面 4 欄 grid、預設 4 行、每條 link tag／rel／target、中英披露＋頁尾、換 Antec C5／i9-14900K／NH-D15 G2 即時更新 ASIN、DeepCool AK400 search fallback、buy_click 事件、英文文案、手機 390px 無需切換 tab 都見到＋無溢出），並更新 §15「零 ad request／零舊 affiliate 卡」檢查（新卡連結唔會喺載入時發出任何請求）；本地 preview 同線上全數通過 |
| 四語系（English 預設 + 繁體中文 + 日本語 + 한국어） | **English 成為預設語言，住喺根路徑 `/`**；繁體中文搬去 `/zh-HK/`，新增日本語 `/ja/`、한국어 `/ko/`（四個 Vite HTML entry：`index.html`、`zh-HK/index.html`、`ja/index.html`、`ko/index.html`，全部共用同一個 SPA bundle，各自有本地化 title／description／canonical／4 語言 hreflang＋x-default／og:locale＋3 alternates／`inLanguage` 4 語言 `WebApplication` JSON-LD／4 語 noscript）；舊 `/en`、`/en/`、`/en/*` 由 `public/_redirects` 301 轉去 `/`（app 內舊 `/en/` 亦會重寫去 `/`）。**Header 語言選單**（`Header.tsx` `LanguageMenu`）：單一按鈕顯示「🌐 當前語言 ▾」（globe SVG＋語言名＋chevron），`aria-haspopup="menu"`／`aria-expanded`，打開 `role="menu"` 4 個 `menuitemradio` 選項（English 排第一、繁體中文、日本語、한국어；目前語言有勾號、開選單自動 focus、↑↓／Home／End 移動、Esc 收埋並還 focus 去按鈕、Tab／點外面收埋）；切換即時更新 UI、`<html lang>`、title／description／OG／canonical／og:url，並將首頁 URL 改成 `/`、`/zh-HK/`、`/ja/`、`/ko/` 同時寫入 `localStorage`（`pc-airflow-locale`）；首次到訪（冇儲存偏好）一律 English；`?lang=en|zh-HK|ja|ko`（兼容 `zh`／`zh-TW`／`jp`／`kr`）仍可 override。**翻譯範圍**：全部 UI 288 個 key × 4 語言（`src/i18n/{translations,ja,ko}.ts`，key 與 `{placeholder}` 完全一致）、4 個法務頁（`infoPages.ts`＋`infoPagesJa.ts`／`infoPagesKo.ts`）、首頁 `HomeExplore`（統計、資料庫、6 篇指南、4 條 FAQ）、`IntroPopup`、`ErrorBoundary`、選購卡、匯出 PNG；**硬件型號／品牌名保持英文**。靜態內容引擎：`guides-ja.ts`／`guides-ko.ts` 翻譯全部 8 篇指南（每篇 4–5 節＋3 FAQ，文章字數達門檻）、`scripts/content/i18n.ts` 172 條靜態字串 ja／ko 目錄、`html.ts` 四語 layout（靜態頁 header 有 `<details class="lang-menu">`「🌐 語言 ▾」4 語言連結＋footer 語言連結）；生成 **372 頁**（硬件 80×4、指南 8×4、hub 5×4），sitemap **376 URL × 5 alternates**；四語 404；README／build log 更新。verify 304 項（i18n 四字典一致、四語法務頁鏡像＋關鍵詞、4 個首頁 entry、372 頁／376 URL／1,880 alternates／320 deep link／352 獨立 title+desc、舊 `en/` 已移除＋`_redirects`）；E2E 214 項（§2 語言下拉選單 UI＋鍵盤＋English／日本語／한국어／繁體中文／返回、URL／canonical／localStorage、首次到訪 English、舊 `/en/` 重寫；§14 四語動態 meta、4 語言 `language_switch` analytics、4 個首頁 entry、`_redirects`、四語 404；§16 四語 guides hub／指南頁／語言切換器／case CTA／`/ja/`、`/ko/` 首頁模擬器；§19／§20 透過下拉選單切英文）；本地 preview 同線上全數通過 |
| 風扇資料庫＋畫布硬件選擇器＋靜態頁 Affiliate（v1.1） | **新增 20 款人氣機箱風扇**（`src/data/fans.json`：14 × 120 mm + 6 × 140 mm；尺寸／最大風量 CFM／靜壓 mmH₂O／最高 RPM／噪音 dB(A)／接頭／RGB；硬件總數 80 → **100 款**）；`SimConfig.fanModelId`（可選風扇型號，`fan=<id>` 寫入 share hash；`sanitizeConfig` 清洗未知 id）、`computeThermal` 對同尺寸非冷排槽位套用風扇額定風量（預設 `null` 數字不變，radiator／160／170 mm／glass-top 不受影響）、`adviseFanConfigs` 保留 fanModel 並一致預測。**畫布硬件選擇器**：`HardwareSelectorOverlay.tsx` 5 個浮動 pill＋下拉 listbox（鍵盤／Esc／點外面），ConfigPanel 移除全部 `<select>`，App 保留隱藏 `#sel-*` 同步。**所選硬件選購卡**加第 5 行風扇（所選型號或按機箱主槽位尺寸建議 Arctic P12／P14 PWM PST；桌面 5 欄、平板 3 欄、手機 1 欄）。**靜態頁 Affiliate**：重用 `HARDWARE_OFFERS`（新增 6 個核實風扇 ASIN → 共 **73 個 ASIN＋27 個 search fallback**）；400 個硬件 item 頁加「Where to buy」主產品 box、兼容表 inline「選購 ↗」連結（機箱↔GPU、GPU→機箱、散熱器→機箱、CPU→散熱器、風扇→替代風扇），32 個指南頁加「Related hardware」box，四語披露句＋頁尾 `[data-affiliate-disclosure]`；新增 20 個風扇 item 頁 ×4＋風扇 hub ×4、header／footer／HomeExplore（5 個資料庫、100 款硬件）、About、`how-the-simulator-works` 指南（四語 80→100 款）同步更新；靜態頁 372 → **456 頁**（400 硬件＋32 指南＋24 hub）、sitemap 376 → **460 URL × 5 alternates**、站內連結 28,296 條。verify §24 加 affiliate block／風扇頁／新 counts 檢查、§28 覆蓋 100 件硬件、新增 **§29（風扇資料／引擎／hash／UI wiring，13 項）**，合共 **320 項**；E2E 新增 §2g 畫布下拉選單（按鈕位置、listbox ARIA、鍵盤、CPU／風扇選擇同步 hash 與 hidden select、風量變化）、§16 風扇 hub／風扇頁／CTA 載入 `fan=`／靜態 affiliate 檢查、§20 5 行選購卡，合共 **230 項**；本地 preview 同線上全數通過 |
| 電源資料庫＋PSU 廢熱（v1.2） | **新增 20 款人氣 ATX 電源**（`src/data/psus.json`，750–1200 W，Gold／Platinum／Titanium，硬件總數 100 → **120 款**）；`SimConfig.psuId`（預設 `corsair_rm850x`；非預設才寫 `psu=<id>` 入 share hash）、`DEFAULT_BUILD`／`resolveBuild`／`sanitizeConfig`。**廢熱模型**：`DC = CPU + GPU + 40 W`、`AC = DC ÷ 效率`、`廢熱 = AC − DC` 加入底部區；`ThermalResult` 加 `psu_dc_load_w`／`psu_input_w`／`psu_heat_w`／`psu_load_pct`／`psu_wattage_w`；`diag.psu_overload`（danger）。**UI**：畫布第 6 個 pill `data-hw-btn="psu"`＋20 款 listbox、隱藏 `#sel-psu`、右欄「電源廢熱」卡（`[data-psu-heat]`／`data-psu-id`／`data-psu-load-w`）、所選硬件選購卡第 6 行（桌面 `xl:grid-cols-6`）、頁尾探索加電源。**靜態頁**：`/psus/` hub ×4＋20 款電源 item 頁 ×4（規格表、參考配置負載／廢熱表、3 FAQ、Where-to-buy、deep link `psu=<id>`）、header／footer／HomeExplore（6 個資料庫、120 款）／About／`how-the-simulator-works` 四語同步；12 個新核實 PSU ASIN（共 **85 ASIN＋35 search fallback**）；靜態頁 456 → **540 頁**（480 硬件＋32 指南＋28 hub）、sitemap 460 → **544 URL × 5 alternates = 2,720**。verify 新增 §30（共 **332 項**）；E2E 新增 PSU dropdown、PSU hub／item 頁／fallback／CTA 載入 `psu=`、6 行選購卡，共 **239 項**；本地 preview 同線上全數通過 |
| 平衡側欄＋可收合分類資訊（v1.3） | 桌面左右欄改為等寬（`--sidebar-width: clamp(270px, 23vw, 380px)` 兩邊共用同一變數，中間畫布置中，窄桌面優先保留畫布空間）；左右面板按分類收合（`SidebarSection.tsx`，標題按鈕 `data-sidebar-section`＋`aria-expanded`/`aria-controls`，兩欄共用展開狀態）：左「散熱設定」（玻璃頂／水冷安裝與方向／風冷方向）預設收合、「環境與負載」（室溫／負載）預設展開；右「即時數據」（溫度磚）預設展開、「風道與氣壓」「電源發熱」「相容性與診斷」「風扇配置建議」預設收合。收合標題保留摘要（CPU/GPU 溫度、氣壓＋入風 CFM、PSU 廢熱 W、診斷等級計數、建議數目）；過載或相容性問題以紅/黃點＋紅字摘要顯示（`data-sidebar-alert`）。手機沿用設定/結果分頁＋同一套分類按鈕。verify 新增側欄檢查（共 **335 項**）；E2E 新增等寬量度＋預設展開狀態＋開關切换檢查（共 **242 項**）；本地 preview 同線上全數通過 |

## 上線與部署（Launch checklist）

> **現時部署**：https://pc-airflow-sim-a7b.pages.dev — Cloudflare Pages project `pc-airflow-sim`，已 Connect to Git 至 https://github.com/jksiuwu-ai/pc-airflow-sim（production branch `main`）。Push 到 `main` 會自動 build（`npm run build` → `dist`，Node 22〔`.nvmrc` + `NODE_VERSION=22`〕）並部署。`pc-airflow-sim.pages.dev` 已被其他帳戶佔用，所以 Cloudflare 自動分配 `-a7b` 後綴。

### 1. 上線前只需改一個檔案：`src/config/site.ts`

| 常數 | 用途 | 現時設定 |
| --- | --- | --- |
| `SITE_URL` | 網站公開網域（冇結尾 `/`）。`vite.config.ts` 會用佢取代四個首頁 entry（`index.html`、`zh-HK/index.html`、`ja/index.html`、`ko/index.html`）內所有 `%SITE_URL%`（canonical／Open Graph／Twitter／JSON-LD），並喺 build 時生成 `dist/robots.txt` 同 `dist/sitemap.xml`（內容生成器之後會覆寫成完整版）；`SITE_HOST` 亦用於匯出 PNG 卡上嘅網址 | `https://pc-airflow-sim-a7b.pages.dev`（Cloudflare 自動分配嘅免費 `*.pages.dev` 子網域：`pc-airflow-sim` 已被佔用，所以專案 `pc-airflow-sim` 獲分配 `-a7b` 後綴） |
| `CONTACT_EMAIL` | 私隱政策、免責聲明、聯絡頁同 mailto 按鈕顯示嘅電郵 | `jksiuwu@gmail.com` |
| `INFO_UPDATED_ISO` | 法律頁「最後更新」日期；改內容時同步更新 | `2026-12-25` |
| `CF_BEACON_TOKEN` | Cloudflare Web Analytics site token（cookieless beacon，只會載入 `static.cloudflareinsights.com/beacon.min.js`；留空即唔載入任何第三方 script） | `'8b8ef…'`（已啟用 — site `pc-airflow-sim-a7b.pages.dev`） |
| `ANALYTICS_ENDPOINT` | 可選：自訂事件收集端點（`sendBeacon` POST JSON `{ event, props, path, ts }`） | `''` |

改完 `SITE_URL`／`CONTACT_EMAIL` 之後要重新 `npm run build` 再部署（canonical、OG image URL、robots、sitemap 都係 build 時寫入）。`npm run verify` 會檢查 `SITE_URL` 格式，喺 `CONTACT_EMAIL` 仲係 `*.pages.dev` placeholder 時提示你。

### 2. `npm run build` 出嘅 `dist/`

- `index.html`（`/`，English 模擬器首頁，預設）、`zh-HK/index.html`（`/zh-HK/`）、`ja/index.html`（`/ja/`）、`ko/index.html`（`/ko/`）：同一個 SPA bundle，各自有本地化靜態 title／description、self canonical、4 語言 hreflang alternates＋x-default、Open Graph＋Twitter Card（1200×630 圖）、`og:locale`＋3 個 alternate、JSON-LD `WebApplication`（`inLanguage` 4 語言）、manifest／icons link、本地化 `<noscript>` fallback；`%SITE_URL%` 已全部替換。
- `assets/*`：Vite 指紋檔（Cloudflare 用 `_headers`、Vercel 用 `vercel.json` 設一年 immutable 快取）。
- `robots.txt`、`sitemap.xml`：由內容生成器按 `SITE_URL` 寫入（sitemap 544 個 URL × 5 hreflang alternates、`lastmod` 自動更新）。
- **靜態內容頁**：`cases/`、`coolers/`、`cpus/`、`gpus/`、`fans/`、`psus/`、`guides/`（English）＋ `zh-HK/`、`ja/`、`ko/` 前綴下共 540 個 `index.html`（每頁一個資料夾，Cloudflare Pages／Vercel 直接以 `/path/` 提供）；`content.css` 共用樣式。
- `_redirects`：`/en`、`/en/`、`/en/*` → `/`、`/:splat` 301（舊英文連結轉去新根路徑）。
- `404.html`：自帶樣式嘅四語 404 頁（en／zh-HK／ja／ko；noindex，連返 `/` 同四個語言首頁）；`og-image.png`；`icons/`（192、512、maskable 512、apple-touch 180）；`manifest.webmanifest`；`favicon.svg`；`_headers`；`ads.txt`；Google 驗證檔。

### 3. 部署

- **Cloudflare Pages（推薦）**
  - Git 整合：push 上 GitHub → Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git → Build command `npm run build`、Output directory `dist`、環境變數 `NODE_VERSION=22`（Vite 8 要 Node ≥ 20.19／22.12）；之後每次 push 自動部署。
  - 直接上傳：`npm run build` → Pages → Upload assets → 拖整個 `dist` 資料夾。
  - CLI（可選）：`npx wrangler pages deploy dist --project-name=pc-airflow-sim`（project 名 `pc-airflow-sim`；Cloudflare 分配嘅網址係 `https://pc-airflow-sim-a7b.pages.dev`，如後台顯示另一個網址請同步更新 `SITE_URL`）。
  - 自訂域名：Pages → Custom domains → 加 domain（同一個 Cloudflare 帳戶會自動設 DNS；否則喺域名商加 CNAME 指去 `pc-airflow-sim-a7b.pages.dev`）→ 改 `src/config/site.ts` 嘅 `SITE_URL` → 重新 build + 部署。
- **Vercel**：Import Git repo → Framework preset「Vite」→ Build `npm run build`、Output `dist`；`vercel.json` 已鏡像安全標頭與快取規則。自訂域名後同樣更新 `SITE_URL` 再部署。
- **部署後檢查**：Google Search Console／Bing Webmaster 驗證網域並提交 `https://pc-airflow-sim-a7b.pages.dev/sitemap.xml`；用 Facebook Sharing Debugger／X Card Validator 預覽 `og-image.png`；跑一次 Lighthouse；用手機開一次分享連結。Cloudflare Pages／Vercel 會自動用 `404.html` 處理未知路徑（`vite preview` 會 fallback 去 index.html，所以 E2E 直接 fetch `/404.html` 驗證）。

### 4. 上線包已包含

- **SEO／社交**：四語靜態 metadata + 動態 `applyDocumentMeta()`（跟語言同 `?page=` 即時更新 `<html lang>`、title、description、OG／Twitter、canonical、hreflang／og:locale alternates）；JSON-LD（`WebApplication` `inLanguage` 4 語言）；`robots.txt` + `sitemap.xml`（544 URL × 5 alternates）；PWA manifest + 4 個 icon；1200×630 `og-image.png`；`noscript` 四語內容。
- **法務與信任頁**（四語，`src/content/infoPages.ts`＋`infoPagesJa.ts`／`infoPagesKo.ts`）：關於、私隱政策、免責聲明與使用條款、聯絡；頁尾導覽＋ `?page=` 深層連結；對話框有 `role="dialog"`、`aria-modal`、focus trap、Esc／背景點擊／× 關閉、焦點還原、背景滾動鎖定；聯絡頁有 `mailto:` 按鈕。
- **流量分析**（現已啟用 Cloudflare Web Analytics，cookieless；只量度 page views／visits／Core Web Vitals，唔會送出自訂事件）：`src/utils/analytics.ts` 的 `track(event, props)`，已接入事件：`language_switch`、`share_copy`、`export_png`、`apply_advice`、`reset_fans`、`info_open`、`info_close`、`cfd_backend`（webgpu／cpu／heuristic）、`sim_pause`（paused: true／false）、`buy_click`（category、id、kind: product／search、merchant）、`app_error`（預設只存喺 `window.__pcAirflowEvents` 及 `window.dataLayer`；要送去外部收集端需設定 `ANALYTICS_ENDPOINT`，或頁面本身有 GTM／GA4／Plausible／Umami）。設定方法：
  - Cloudflare Web Analytics：已在 Cloudflare 後台為 `pc-airflow-sim-a7b.pages.dev` 建立 site 並將 beacon token 填入 `CF_BEACON_TOKEN`（`initAnalytics()` 動態載入 beacon，**只在 `SITE_URL` 嘅 hostname 先會載入**，localhost／preview 子網域唔會載入，避免 CORS 錯誤同測試污染）；後台數據通常幾分鐘內出現，headless 測試瀏覽可能被當作 bot 排除；
  - GTM／GA4（`window.dataLayer`）、Plausible（`window.plausible`）、Umami（`window.umami`）；
  - 自架收集端：設定 `ANALYTICS_ENDPOINT`，事件會以 `navigator.sendBeacon` POST JSON。
  - 最近 100 個事件亦存喺 `window.__pcAirflowEvents`（E2E 用）；analytics 任何錯誤都唔會影響模擬器。
- **韌性與安全**：`ErrorBoundary` 四語錯誤復原畫面（跟路徑／已儲存語言揀語言；重新載入／重設為預設配置，記錄 `app_error`）；`_headers`（`X-Content-Type-Options`、`Referrer-Policy`、`X-Frame-Options`、`Permissions-Policy`、`COOP`、資產快取；**刻意未加 CSP**，因為 WebGPU／WGSL 與日後可選嘅分析／廣告 script 需再調整，日後可另加 report-only CSP 測試）。

### 5. 賺錢位（Monetization，`src/config/monetization.ts`＋`src/config/hardwareOffers.ts`）

**而家上線狀態**：
- **Amazon Associates「所選硬件選購」section（已啟用）**：`src/config/hardwareOffers.ts` 嘅 `AMAZON_TRACKING_ID = 'pcairflowsim-20'` + `HARDWARE_OFFERS`（**85 個核實 ASIN** 直連 + 其餘 **35 個** 自動退回帶 tag 搜尋連結，覆蓋全部 **120 件硬件**：機箱／散熱器／CPU／GPU／風扇／電源）。section 固定喺**頁面最底部**（`<main>` 最後、footer 之前，全寬 1／2／3／6 欄 grid；`SelectedPartsCard`），每次跟住已選嘅機箱／散熱器／CPU／顯示卡／風扇／電源更新；第 5 行係風扇——揀咗風扇型號就顯示該型號，保持「機箱預設」時就建議配合機箱主槽位尺寸嘅 Arctic P12／P14 PWM PST；第 6 行係電源。section 內＋頁尾都有 Amazon 披露句；**唔會喺載入時發任何第三方請求**（純 `<a>` 連結，撳咗先開新分頁去 amazon.com）。要臨時停用：將 `AMAZON_TRACKING_ID` 設為 `''` 再 push，section 同頁尾披露會一齊消失。
- **靜態內容頁 affiliate（已啟用）**：`scripts/content/generate.ts` 重用同一張 `HARDWARE_OFFERS` 表——全部 480 個硬件 item 頁（120 款 ×4）頁頂有「Where to buy／邊度買」主產品 box（Amazon 按鈕＋披露句＋affiliate note），兼容性表逐行有「選購 ↗」inline 連結（機箱 → 相容 GPU、GPU → 裝得落機箱、散熱器 → 相容機箱、CPU → 3 款參考散熱器）；32 個指南頁文末有「Related hardware」box（2–3 件貼題產品）；風扇頁有主產品＋3 款同尺寸替代風扇；電源頁有主產品 box（12 個核實 ASIN＋8 個 search fallback）。全部直接 amazon.com link、`target="_blank"`、`rel="sponsored nofollow noopener noreferrer"`、頁尾 `[data-affiliate-disclosure]`，唔顯示價錢／庫存；靜態頁維持零 JS／零第三方請求。
- **AdSense（未啟用）＋舊 `AFFILIATE_OFFERS` 3 格卡（未啟用）**：`monetization.ts` 全部維持 OFF，所以唔會有 AdSense script、唔會有 consent banner、唔會寫 `pc-airflow-consent-ads`；頁尾仍然顯示清楚標示「廣告」嘅 **house banner「贊助這個位置」**（`mailto:` 去 `CONTACT_EMAIL`），result 廣告位唔會 render。

`hardwareOffers.ts` 設定：

| 設定常數 | 用途 | 現時值 |
| --- | --- | --- |
| `AMAZON_MARKETPLACE` | Amazon 網域（https 連結同 merchant label 由佢砌） | `'www.amazon.com'` |
| `AMAZON_TRACKING_ID` | Amazon Associates 追蹤 ID（公開，會出現喺每條 URL 嘅 `?tag=`）；空字串＝停用成張卡＋頁尾披露 | `'pcairflowsim-20'` |
| `AMAZON_MERCHANT` | 卡面「經 {merchant}」顯示 | `'amazon.com'` |
| `HARDWARE_OFFERS` | 每個 category（`case` / `cooler` / `cpu` / `gpu` / `fan` / `psu`）→ hardware id → `{ asin }`。有有效 10 位 ASIN → `https://www.amazon.com/dp/<ASIN>?tag=pcairflowsim-20`；冇／無效 → `https://www.amazon.com/s?k=<encodeURIComponent(硬件名)>&tag=pcairflowsim-20` | 85 個 ASIN、35 個 fallback（見檔內註解） |

`monetization.ts` 設定（目前全 OFF）：

| 設定常數 | 用途 | 點填 |
| --- | --- | --- |
| `AFFILIATE_OFFERS.fans` / `.aio` / `.air` | 右欄「推薦散熱改善配件」3 個贊助格（對應 `affiliate.item1/2/3.*` 文案） | `{ url: 'https://…', merchant: '' }` — **只接受 https**；`merchant` 留空會自動用網域（去掉 `www.`），例如 `amazon.com`；空字串 = 隱藏該格；三格全空 = 整張卡隱藏 |
| `ADSENSE_CLIENT` | Google AdSense publisher ID，例如 `ca-pub-1234567890123456` | 留空 = 停用所有廣告 |
| `ADSENSE_SLOTS.footer` / `.result` | 兩個 AdSense 廣告單元 slot ID（純數字，例如 `1234567890`） | 留空 = 該位置停用 |
| `HOUSE_AD_ENABLED` | 冇 AdSense 單元顯示時，頁尾要唔要 house「贊助這個位置」banner | 預設 `true`；想完全冇商業元素可設 `false` |

**行為**
- **所選硬件選購 section**（頁面最底部 `SelectedPartsCard`，`[data-selected-parts-card]`）：6 格（機箱／散熱器／處理器／顯示卡／風扇／電源）跟住 `pcCase / cooler / cpu / gpu / fan / psu` 即時更新；每格係 `<a target="_blank" rel="sponsored nofollow noopener noreferrer" data-buy-link data-buy-kind="product|search" data-buy-id>`，右邊「選購 ↗」／「Buy ↗」、下面「經 amazon.com」，section 頭有「贊助」badge、底部有 Amazon Associates 披露；點擊記錄 `buy_click`（category、id、kind、merchant）。連結唔會改任何 thermal 數字／診斷／顧問結果。
- **舊 Affiliate 卡**（`ResultPanel`）：只會 render 有效 https 報價；`<a target="_blank" rel="sponsored nofollow noopener noreferrer">`、金色「贊助」badge、底部聯盟披露（「經連結購買我哋可能會獲得佣金，你唔需要額外付費…」）、每格顯示 `經 {merchant}`；點擊記錄 `affiliate_click`（`offer`、`merchant`、`case`、`load`）。唔會改模擬結果或顧問排名。
- **AdSense**：`AdSlot` 只在 **有效設定（`ca-pub-…` + 數字 slot）＋ 訪客按「允許廣告」** 之後，先載入 `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=…`（一次）並 `adsbygoogle.push({})`；`footer` 渲染頁尾 banner 位（預留約 96px 高避免 CLS），`result` 渲染右欄底部廣告位。
- **Consent**：當 `ADSENSE_CLIENT` + 任何 slot 設定好，首次到訪會彈 `AdsConsent` banner（[允許廣告]／[拒絕]／私隱政策連結）；選擇存 `localStorage['pc-airflow-consent-ads']`；頁尾多一個「廣告 cookie 設定」button 可清除選擇重新彈 banner。**拒絕 → 唔載入 AdSense、唔 render 廣告位**，頁尾 fallback 去 house banner。事件：`ads_consent`（`granted`／`denied`／`reset`）。
- **House banner**：頁尾「廣告｜贊助這個位置…｜電郵查詢 →」= `<a data-house-ad href="mailto:CONTACT_EMAIL?subject=…">`，點擊記錄 `ad_inquiry_click`。

**落廣告前要留意**
1. 先有 AdSense 帳戶批核（需要足夠內容頁；見上面 SEO 建議）＋ 收款資料；AdSense 後台開好廣告單元後，把 publisher ID 同 slot ID 貼入 `monetization.ts`。
2. **`public/ads.txt`**：已加咗 `google.com, pub-9393102477320524, DIRECT, f08c47fec0942fa0`（AdSense 審查中）。批核後只需將 `ADSENSE_CLIENT` 設為 `'ca-pub-9393102477320524'` + 貼入兩個 slot ID；`npm run verify` 會檢查 `ads.txt` 同 `ADSENSE_CLIENT` 一致。
3. **EEA／英國／瑞士**：Google 要求認證 CMP（Google Funding Choices 或第三方 CMP）先可以顯示個人化廣告；呢度個 consent gate 只係基本開關，正式喺歐洲賣廣告前請接 Certified CMP（或先只接受非個人化廣告／地區設定）。
4. 合規：所有 Amazon／affiliate 連結已 `rel="sponsored nofollow noopener noreferrer"` + 披露（卡內＋頁尾＋私隱政策＋免責聲明）；香港《商品說明條例》下唔好寫未經證實嘅效能宣稱。改動 `hardwareOffers.ts` 後要跑 `npm run verify`（§28 會檢查 ASIN 格式、無重複、100 件硬件全部有有效 https 連結、披露句齊全；§24 亦會檢查 480 個硬件頁＋32 個指南頁嘅靜態 affiliate block、tag、rel／target 同四語披露）。
5. 修改廣告／聯盟設定後要 `git push`（Cloudflare 自動重新部署）先會生效。
- **注意**：法務頁內容屬一般範本，唔構成法律意見；上線或商業化前（尤其加入廣告後）請按你實際營運方式更新私隱政策、免責聲明同 `INFO_UPDATED_ISO`，並喺 EEA／英國等需要同意嘅地區加 cookie consent（AdSense 要求 Google 認證 CMP）。

> 數值為模型估算，僅供硬件配置比較與教學用途，並非實驗室測量結果。
