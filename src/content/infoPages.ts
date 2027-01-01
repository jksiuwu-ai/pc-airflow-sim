import { CONTACT_EMAIL, INFO_UPDATED_ISO, SITE_VERSION } from '../config/site';
import type { Locale } from '../types/hardware';
import { INTL_LOCALE } from '../i18n/locales';
import { INFO_PAGES_JA } from './infoPagesJa';
import { INFO_PAGES_KO } from './infoPagesKo';

/**
 * Bilingual content for the in-app information pages (About / Privacy / Disclaimer / Contact).
 * Opened from the footer nav and deep-linkable with `?page=<id>`; never uses the share-hash format.
 */

export type InfoPageId = 'about' | 'privacy' | 'terms' | 'contact';

export const INFO_PAGE_IDS: readonly InfoPageId[] = ['about', 'privacy', 'terms', 'contact'];

export interface InfoBlock {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface InfoPageContent {
  kicker: string;
  title: string;
  blocks: InfoBlock[];
}

const INFO_PAGES_BASE: Record<InfoPageId, Record<'en' | 'zh-HK', InfoPageContent>> = {
  about: {
    en: {
      kicker: 'About this tool',
      title: 'About PC Airflow & Thermal Simulator',
      blocks: [
          { heading: 'Why we built this', paragraphs: ['A fan purchase often starts with a simpler question. Can the fans I own do more in different positions? Our lab publishes the hardware, load and layout behind each result so you can reproduce the comparison. Affiliate commissions never affect the calculations.'] },
        {
          heading: 'What is this?',
          paragraphs: [
            'A free, browser-based PC case airflow and thermal simulator. Pick your case, CPU, cooler, GPU and fans, then see a real-time 2D CFD heatmap and airflow particles, a ranked list of fan-layout improvements, clearance warnings and estimated CPU / GPU / RAM / case temperatures.',
            'Everything runs locally in your browser: no installation, no sign-up, no backend. Your configuration is encoded in the share link, so you can send an exact build to a friend or a forum thread.',
          ],
        },
        {
          heading: "What's inside",
          bullets: [
            '120 hardware entries: 20 cases, 20 CPU coolers (10 air + 10 AIO), 20 CPUs, 20 GPUs, 20 case fans and 20 power supplies, sorted A → Z.',
            '2D CFD solver: D2Q9 Lattice-Boltzmann flow with Boussinesq buoyancy and a D2Q5 temperature field. WebGPU compute is used when available, with an automatic CPU Web Worker fallback and a heuristic field as the final fallback.',
            '4-zone thermal model with pressure, airflow derating, heat retention, dust, RAM temperatures and PSU waste heat routed according to the case mounting.',
            'Fan-layout advisor: up to 6 one-click suggestions scored by CPU / GPU / RAM / case temperature, dust and RPM.',
            'Horizontal or vertical GPU mounting, glass-top mode, radiator mount checks and a four-language (English / 繁體中文 / 日本語 / 한국어) interface.',
            'PNG diagnostic card export and shareable configuration links.',
          ],
        },
        {
          heading: 'How to use it',
          bullets: [
            'Choose your case, CPU, cooler, GPU, case fan model and power supply with the dropdown buttons floating on the case diagram (case / cooler / CPU / GPU / fan / PSU); incompatible mounts and tight clearances are flagged automatically.',
            'Click a fan slot on the canvas (or a fan chip below it) to cycle no fan → intake → exhaust. Select a fan to fine-tune its RPM on the slider.',
            'Click an air-cooler tower to flip its airflow direction.',
            'Watch the 2D CFD heatmap, vector arrows and particles react to every change. Use the toolbar to toggle the heatmap or vectors.',
            'Check the right-hand panel for temperature estimates and diagnostics, then try the advisor suggestions and share or export the result.',
          ],
        },
        {
          heading: 'Models & limitations',
          paragraphs: [
            'All temperature, dust and airflow numbers are model estimates for comparison and education — they are not laboratory measurements. The CFD view is a qualitative 2D side-slice of the case, not a 3D engineering simulation.',
            'Hardware specifications were compiled from public manufacturer and retailer information and may contain errors or become outdated. Always verify cooler height, radiator thickness and GPU length against the official product documentation before buying.',
          ],
        },
        {
          heading: 'Version & feedback',
          paragraphs: [
            `Version ${SITE_VERSION} · static site in English / 繁體中文 / 日本語 / 한국어. Found a bug, a wrong hardware spec or have an idea? Head to the Contact page — every message helps.`,
          ],
        },
      ],
    },
    'zh-HK': {
      kicker: '關於這個工具',
      title: '關於 PC 機箱風道與溫度模擬器',
      blocks: [
          { heading: '開發初衷', paragraphs: ['買新風扇之前，不妨試下將手上嘅風扇換位。風道實驗室公開每組硬件、負載同佈局，方便大家重做比較。聯盟佣金唔會影響計算結果。'] },
        {
          heading: '呢個係咩？',
          paragraphs: [
            '一個免費、喺瀏覽器直接運行嘅 PC 機箱風道與散熱模擬器。揀好機箱、CPU、散熱器、顯示卡同風扇之後，可以即時睇到 2D CFD 熱力圖同氣流粒子、按評分排列嘅風扇配置改善建議、尺寸相容性警示，以及 CPU／GPU／RAM／機箱平均溫度估算。',
            '所有運算都喺你部電腦嘅瀏覽器入面完成：唔使安裝、唔使註冊、冇後端伺服器。你嘅配置會編碼成分享連結，可以原汁原味咁傳畀朋友或者貼上論壇。',
          ],
        },
        {
          heading: '入面有咩功能',
          bullets: [
            '120 款硬件資料：20 個機箱、20 款 CPU 散熱器（10 風冷 + 10 一體式水冷）、20 款 CPU、20 款 GPU、20 款機箱風扇、20 款電源供應器，全部按名稱 A → Z 排序。',
            '2D CFD 求解器：D2Q9 Lattice-Boltzmann 流場（含 Boussinesq 浮力）＋ D2Q5 溫度場。支援 WebGPU 運算時會優先使用，否則自動改用 CPU Web Worker，最後以 heuristic 場作後備。',
            '四區熱力模型：氣壓、氣流折減、熱滯留、入塵、RAM 溫度估算，以及按機箱安裝位置分流嘅電源廢熱。',
            '風扇配置顧問：最多 6 個一鍵套用建議，按 CPU／GPU／RAM／機箱溫度、入塵量同轉速評分排序。',
            '支援顯卡豎裝／橫裝、玻璃頂模式、水冷冷排安裝位與厚度檢查，以及 English／繁體中文／日本語／한국어 四語介面。',
            '可匯出 PNG 風道診斷卡，並以連結分享完整配置。',
          ],
        },
        {
          heading: '點樣用',
          bullets: [
            '用機箱圖上面嘅下拉按鈕（機箱／散熱器／CPU／GPU／風扇／電源）揀硬件；安裝位唔相容或空間緊湊會自動標示。',
            '在畫布上點擊風扇槽位（或下面嘅風扇晶片），可循環切換：無風扇 → 入風 → 出風。選取風扇後可用滑桿微調轉速。',
            '點擊風冷塔可以即時反轉吹風方向。',
            '觀察 2D CFD 熱力圖、氣流箭咀同粒子嘅變化，並用畫布下方工具列開關熱力圖或氣流向量。',
            '睇右邊面板嘅溫度估算與診斷，試下套用顧問建議，再分享或匯出結果。',
          ],
        },
        {
          heading: '模型與限制',
          paragraphs: [
            '所有溫度、入塵同風量數字都係用嚟比較同教學嘅模型估算，並非實驗室測量結果。CFD 畫面係機箱嘅 2D 側視切片，只作定性視覺化，唔係 3D 工程級模擬。',
            '硬件規格整理自公開嘅官方及零售商資料，可能有錯漏或過時。購買前請務必對照官方產品文件，確認散熱器高度、冷排厚度同顯示卡長度。',
          ],
        },
        {
          heading: '版本與意見',
          paragraphs: [
            `版本 ${SITE_VERSION} · 純靜態網站，English／繁體中文／日本語／한국어 四語。發現 bug、硬件規格有錯，或者有咩想加？歡迎去「聯絡」頁話我知，每一則意見都有幫助。`,
          ],
        },
      ],
    },
  },

  privacy: {
    en: {
      kicker: 'Privacy policy',
      title: 'Privacy Policy',
      blocks: [
        {
          heading: 'The short version',
          paragraphs: [
            'There is no account, no sign-up and no backend server. Your build configuration is auto-saved in this browser and encoded in the URL hash of the page; it is only shared with someone if you send them the share link.',
            'We do not sell personal data. This site itself sets no advertising cookies or cross-site trackers; affiliate links open amazon.com, which is governed by Amazon’s own privacy policy.',
          ],
        },
        {
          heading: 'Data stored on your device',
          bullets: [
            'Local storage: `pc-airflow-locale` remembers your language choice (English / 繁體中文 / 日本語 / 한국어); `pc-airflow-config-v1` auto-saves your current build (hardware, fans, load, ambient) in this browser so it is restored when you return. If advertising is enabled, `pc-airflow-consent-ads` remembers your accept/decline choice for advertising cookies. None of it leaves your device.',
            'URL hash: the selected hardware, fan states, RPM, ambient temperature, load mode and cooler mount are encoded in the address bar (after the `#`) so a reload or shared link restores the exact build. Treat a share link like any other shared document.',
            'You can clear all of it at any time by clearing site data in your browser settings.',
          ],
        },
        {
          heading: 'Traffic analytics',
          paragraphs: [
            'On the production simulator we use Cloudflare Web Analytics for traffic and performance statistics. The browser loads a beacon from Cloudflare.',
            'The simulator records actions such as configuration exports and purchase clicks in page memory. No separate event collection endpoint is configured.',
          ],
        },
        {
          heading: 'Hosting & server logs',
          paragraphs: [
            'This site is served as static files by a hosting provider (for example Cloudflare Pages or Vercel). Like any web host, the provider may process technical request data — IP address, user agent, requested URL and timestamp — in standard logs for security, abuse prevention and performance, under its own privacy policy.',
          ],
        },
        {
          heading: 'Advertising & affiliate links',
          paragraphs: [
            'Some purchase links on this site are Amazon Associates affiliate links, clearly labelled as sponsored (for example in the “Shop the selected parts” card and the footer disclosure). If you click one and buy something, Amazon pays the operator a commission at no extra cost to you; these links never change the simulation numbers, diagnostics or advisor rankings. Clicking an affiliate link takes you to amazon.com, a third-party site with its own privacy policy and cookies — this site itself does not set advertising cookies or track you across sites.',
            'Google AdSense is not active by default. If the operator enables it, a consent banner will ask for your permission before any advertising cookies or device identifiers are set, and declining keeps ads off. Where required by law (for example in the EEA, UK or Switzerland), an approved consent management platform will be used before personalised ads are served.',
          ],
        },
        {
          heading: 'Your rights & contacting us',
          paragraphs: [
            `We do not maintain a user database. If you e-mail us (${CONTACT_EMAIL}), your message is used only to reply and is not added to any mailing list. Under the Personal Data (Privacy) Ordinance of Hong Kong you may ask what personal data we hold about you, request correction or deletion, and we will respond within a reasonable time.`,
          ],
        },
        {
          heading: 'Changes',
          paragraphs: ['When this policy changes, the "last updated" date on this page will be revised. Significant changes will be mentioned in the site footer or release notes.'],
        },
      ],
    },
    'zh-HK': {
      kicker: '私隱政策',
      title: '私隱政策',
      blocks: [
        {
          heading: '簡短版',
          paragraphs: [
            '呢個網站冇帳戶、冇註冊、冇後端伺服器。你嘅砌機配置會自動儲存喺你部裝置嘅瀏覽器，亦會編碼喺網址 `#` 後面嘅 hash 入面；只有你主動傳送分享連結，對方先會睇到。',
            '我哋唔會出售個人資料。本網站本身唔會設定廣告 cookie 或跨站追蹤器；聯盟連結會帶你去 amazon.com，受 Amazon 自己嘅私隱政策規管。',
          ],
        },
        {
          heading: '儲存在你裝置上嘅資料',
          bullets: [
            '本機儲存（localStorage）：`pc-airflow-locale` 用嚟記住你揀嘅語言（English / 繁體中文 / 日本語 / 한국어）；`pc-airflow-config-v1` 會自動儲存你目前嘅配置（硬件、風扇、負載、室溫），下次返嚟自動還原；啟用廣告時，`pc-airflow-consent-ads` 會記住你對廣告 cookie 嘅接受／拒絕選擇。呢啲資料全部只留喺你部裝置，唔會傳送俾我哋。',
            '網址 hash：所選硬件、風扇狀態、轉速、環境溫度、負載模式同水冷安裝位會編碼喺網址 `#` 後面，令重新載入或分享連結可以還原同一個配置。分享連結請當作一般共享文件處理。',
            '你隨時可以喺瀏覽器設定清除網站資料，移除以上所有本機資料。',
          ],
        },
        {
          heading: '流量分析',
          paragraphs: [
            '正式版模擬器會載入 Cloudflare Web Analytics 嘅統計程式，用嚟分析網站流量同效能。',
            '匯出配置同購買連結點擊等操作會記錄喺頁面記憶體，目前冇設定獨立事件收集端點。',
          ],
        },
        {
          heading: '寄存與伺服器日誌',
          paragraphs: [
            '本網站以靜態檔案形式寄存喺第三方平台（例如 Cloudflare Pages 或 Vercel）。同一般網站一樣，平台可能喺標準日誌處理技術請求資料（IP 位址、瀏覽器 User-Agent、請求網址、時間），用於保安、防止濫用同效能分析，並受平台本身嘅私隱政策規管。',
          ],
        },
        {
          heading: '廣告與聯盟連結',
          paragraphs: [
            '網站部分購買連結（例如右欄「所選硬件選購」卡同頁尾披露）係 Amazon Associates 聯盟連結，會清楚標示為贊助。如果你經連結購買，Amazon 會支付佣金畀營運者，你唔需要額外付費；呢啲連結唔會影響模擬數字、診斷或顧問排名。撳聯盟連結會帶你去 amazon.com（第三方網站，受 Amazon 自己嘅私隱政策同 cookie 規管）；本網站本身唔會設定廣告 cookie 或跨站追蹤你。',
            'Google AdSense 預設並未啟用。當營運者啟用時，會先以同意聲明（consent banner）取得你嘅同意，先至設定廣告 cookie 或裝置識別碼；拒絕就唔會顯示廣告。喺法律要求嘅地區（例如歐洲經濟區、英國或瑞士），會使用獲認可嘅同意管理平台（CMP）先至顯示個人化廣告。',
          ],
        },
        {
          heading: '你嘅權利與聯絡',
          paragraphs: [
            `我哋冇用戶資料庫。如果你電郵我哋（${CONTACT_EMAIL}），你嘅內容只會用嚟回覆，唔會加入任何通訊名單。根據香港《個人資料（私隱）條例》，你有權查詢我哋持有嘅個人資料、要求更正或刪除，我哋會喺合理時間內回覆。`,
          ],
        },
        {
          heading: '政策更新',
          paragraphs: ['本政策有修改時，會更新本頁嘅「最後更新」日期；重大改動會喺網站頁尾或更新記錄提及。'],
        },
      ],
    },
  },

  terms: {
    en: {
      kicker: 'Disclaimer & terms of use',
      title: 'Disclaimer & Terms of Use',
      blocks: [
        {
          heading: 'Estimates, not measurements',
          paragraphs: [
            'All temperatures, airflow figures, dust scores, noise proxies and compatibility hints are model estimates for comparison and education. They are not laboratory measurements, guarantees of real-world performance or professional engineering advice.',
            'Actual results vary with CPU and GPU power limits, ambient temperature, thermal paste and mounting pressure, fan curves, case sample variance and dust build-up. Always leave margin and check official specifications before buying.',
          ],
        },
        {
          heading: '2D CFD is qualitative',
          paragraphs: [
            'The canvas heatmap, vectors and particles come from a 2D side-slice Lattice-Boltzmann simulation where front/side fans are projected onto slice boundaries, the GPU is a porous block and coolers/radiators are simplified heat sources. It is designed to show relative flow direction, plumes and heat pooling — it is not a 3D CFD package and must not be used for thermal engineering decisions.',
          ],
        },
        {
          heading: 'Hardware data',
          paragraphs: [
            'Specifications for cases, coolers, CPUs and GPUs were compiled from public manufacturer and retailer information and may contain errors, omissions or outdated values. Clearance and compatibility checks are advisory only; the manufacturer’s official documentation always prevails.',
          ],
        },
        {
          heading: 'No warranty & limitation of liability',
          paragraphs: [
            'The site is provided "as is" and "as available", without warranties of any kind, express or implied. To the fullest extent permitted by law, the operator is not liable for any direct, indirect or consequential loss — including purchase decisions, hardware damage, downtime or data loss — arising from use of or reliance on the site. Nothing in these terms excludes liability that cannot be excluded under applicable law.',
          ],
        },
        {
          heading: 'Trademarks & affiliation',
          paragraphs: [
            'All product names, brands, logos and trademarks belong to their respective owners and are used for identification only. This is an independent project and is not affiliated with, sponsored or endorsed by any hardware manufacturer unless explicitly stated.',
          ],
        },
        {
          heading: 'Advertising & affiliate disclosure',
          paragraphs: [
            'Sponsored placements and affiliate links are shown only in clearly labelled slots. Some purchase links are Amazon Associates links. As an Amazon Associate I earn from qualifying purchases, at no extra cost to you. The operator may also earn a commission through other affiliate links. Commissions never affect simulation numbers, advisor rankings or model results, and advertising is always clearly marked and kept separate from the simulator canvas. Prices, availability and product details on amazon.com are set by Amazon and may change at any time; verify specifications there before buying.',
          ],
        },
        {
          heading: 'Acceptable use',
          paragraphs: [
            'You may use, share links to, and export images from the simulator freely for personal and community use. Please do not misrepresent estimated numbers as measured results, or attempt to disrupt the site or its hosting.',
          ],
        },
      ],
    },
    'zh-HK': {
      kicker: '免責聲明與使用條款',
      title: '免責聲明與使用條款',
      blocks: [
        {
          heading: '估算，並非實測',
          paragraphs: [
            '所有溫度、風量、入塵分數、噪音近似同相容性提示都係用嚟比較同教學嘅模型估算，並非實驗室測量、實際效能保證或專業工程意見。',
            '實際表現會受 CPU／GPU 功耗上限、室溫、散熱膏同安裝壓力、風扇曲線、機箱個體差異同積塵影響。購買前請預留空間並核對官方規格。',
          ],
        },
        {
          heading: '2D CFD 只作定性參考',
          paragraphs: [
            '畫布上嘅熱力圖、向量同粒子嚟自 2D 側視切片 Lattice-Boltzmann 模擬：前／側風扇投影到切片邊界、GPU 當作多孔區、散熱器同冷排簡化為熱源。佢嘅用途係顯示相對流向、羽流同熱空氣積聚，唔係 3D CFD 軟件，唔應該用嚟做散熱工程決策。',
          ],
        },
        {
          heading: '硬件資料',
          paragraphs: [
            '機箱、散熱器、CPU 同 GPU 規格整理自公開嘅官方及零售商資料，可能有錯漏、遺漏或過時。尺寸與相容性檢查只供參考，一切以製造商官方文件為準。',
          ],
        },
        {
          heading: '不作保證與責任限制',
          paragraphs: [
            '本網站按「現狀」及「現有」提供，唔附帶任何明示或默示保證。喺法律容許嘅最大範圍內，營運者唔會就使用或依賴本網站而引致嘅任何直接、間接或後果性損失（包括購買決定、硬件損壞、停機或資料損失）承擔責任。本條款唔排除依法唔可以排除嘅責任。',
          ],
        },
        {
          heading: '商標與隸屬',
          paragraphs: [
            '所有產品名稱、品牌、標誌同商標均屬各自擁有者所有，只作識別用途。本項目為獨立開發，除非另有明確聲明，否則與任何硬件製造商並無隸屬、贊助或背書關係。',
          ],
        },
        {
          heading: '廣告與聯盟連結披露',
          paragraphs: [
            '贊助內容同聯盟連結只會出現喺有清晰標示嘅位置。部分購買連結係 Amazon Associates 聯盟連結：作為 Amazon Associate，我哋會從合資格購買中賺取佣金，你唔需要額外付費。營運者亦可能透過其他聯盟連結賺取佣金。佣金唔會影響模擬數字、顧問排名或模型結果；廣告會清楚標明，並同模擬器畫布保持距離。amazon.com 上嘅價錢、存貨同產品資料由 Amazon 決定，可能隨時變動；購買前請自行核對規格。',
          ],
        },
        {
          heading: '合理使用',
          paragraphs: [
            '你可以自由使用模擬器、分享連結同匯出圖片作個人及社群用途。請唔好將估算數字當作實測結果發表，亦唔好試圖干擾本網站或其寄存平台。',
          ],
        },
      ],
    },
  },

  contact: {
    en: {
      kicker: 'Contact',
      title: 'Contact & Feedback',
      blocks: [
        {
          heading: 'Email us',
          paragraphs: [`The best way to reach us is by e-mail: ${CONTACT_EMAIL}. We usually reply within a few days.`],
        },
        {
          heading: 'Bug reports & hardware corrections',
          bullets: [
            'Include the case / cooler / CPU / GPU name and what looks wrong (for example a height, thickness or length value).',
            'For data corrections, a link to the official product specification page helps a lot.',
            'For visual or CFD bugs, mention your browser (Chrome, Edge, Safari, Firefox), device and whether the CFD badge showed WebGPU or CPU Worker.',
          ],
        },
        {
          heading: 'Business, sponsorship & partnerships',
          paragraphs: [
            'Interested in a clearly labelled sponsored slot, affiliate partnership or embedding the simulator for your shop or channel? Send a short e-mail with your idea and expected volumes. Sponsored content is always labelled and never disguised as a model result.',
          ],
        },
        {
          heading: 'Privacy note',
          paragraphs: ['We only use your e-mail to reply to your message. Nothing is added to a mailing list.'],
        },
      ],
    },
    'zh-HK': {
      kicker: '聯絡我們',
      title: '聯絡與意見',
      blocks: [
        {
          heading: '電郵聯絡',
          paragraphs: [`最直接嘅方法係電郵：${CONTACT_EMAIL}。我哋通常會喺幾日內回覆。`],
        },
        {
          heading: '錯誤回報與硬件資料修正',
          bullets: [
            '請寫明機箱／散熱器／CPU／GPU 型號，同埋邊一項資料唔正確（例如高度、厚度或長度數值）。',
            '如果係資料修正，附上官方產品規格頁面連結會幫到好多。',
            '如果係畫面或 CFD 問題，請講埋用緊邊個瀏覽器（Chrome、Edge、Safari、Firefox）、裝置，以及 CFD 徽章顯示 WebGPU 定 CPU Worker。',
          ],
        },
        {
          heading: '商業合作、贊助與聯盟',
          paragraphs: [
            '想喺有清晰標示嘅位置落贊助、做聯盟合作，或者將模擬器嵌入你嘅砌機店／頻道？歡迎電郵簡短講下你嘅諗法同大約流量。贊助內容一定會標明，唔會扮成模型結果。',
          ],
        },
        {
          heading: '私隱小提示',
          paragraphs: ['你嘅電郵只會用嚟回覆你嘅查詢，唔會加入任何通訊名單。'],
        },
      ],
    },
  },
};

export const INFO_PAGES: Record<InfoPageId, Record<Locale, InfoPageContent>> = {
  about: { ...INFO_PAGES_BASE.about, ja: INFO_PAGES_JA.about, ko: INFO_PAGES_KO.about },
  privacy: { ...INFO_PAGES_BASE.privacy, ja: INFO_PAGES_JA.privacy, ko: INFO_PAGES_KO.privacy },
  terms: { ...INFO_PAGES_BASE.terms, ja: INFO_PAGES_JA.terms, ko: INFO_PAGES_KO.terms },
  contact: { ...INFO_PAGES_BASE.contact, ja: INFO_PAGES_JA.contact, ko: INFO_PAGES_KO.contact },
};

export function isInfoPageId(value: string | null | undefined): value is InfoPageId {
  return value === 'about' || value === 'privacy' || value === 'terms' || value === 'contact';
}

/** Read `?page=<id>` from a query string (`location.search`); returns null for anything unknown. */
export function parseInfoPage(search: string): InfoPageId | null {
  try {
    const value = new URLSearchParams(search).get('page');
    return isInfoPageId(value) ? value : null;
  } catch {
    return null;
  }
}

/** Human-friendly "last updated" date for the legal pages. */
export function formatInfoDate(locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${INFO_UPDATED_ISO}T00:00:00Z`));
  } catch {
    return INFO_UPDATED_ISO;
  }
}
