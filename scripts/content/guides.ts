import type { Locale, SimConfig } from '../../src/types/hardware.ts';
import { GUIDE_TEXT_JA } from './guides-ja.ts';
import { GUIDE_TEXT_KO } from './guides-ko.ts';

/**
 * Multilingual editorial guides rendered into static SEO pages (English at /guides/<slug>/,
 * zh-HK at /zh-HK/guides/<slug>/, ja at /ja/guides/<slug>/, ko at /ko/guides/<slug>/).
 * Add a guide by appending an entry below (and its ja / ko texts in guides-ja.ts / guides-ko.ts);
 * the generator, hubs, footer links, sitemap and tests pick it up automatically.
 */

export type GuideCategory = 'basics' | 'cooling' | 'method';

export interface GuideSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  callout?: string;
}

export interface GuideFaq {
  q: string;
  a: string;
}

export interface GuideText {
  title: string;
  description: string;
  lead: string;
  sections: GuideSection[];
  faqs: GuideFaq[];
}

export interface Guide {
  slug: string;
  category: GuideCategory;
  /** ISO date of the last content review. */
  updated: string;
  readMinutes: number;
  /** Slugs of related guides shown at the bottom. */
  related: string[];
  /** Optional simulator preset used by the CTA (merged over the default build and sanitized). */
  simPatch?: Partial<SimConfig>;
  en: GuideText;
  'zh-HK': GuideText;
  ja: GuideText;
  ko: GuideText;
}

export const GUIDE_CATEGORY_LABEL: Record<GuideCategory, Record<Locale, string>> = {
  basics: { en: 'Airflow basics', 'zh-HK': '風道入門', ja: 'エアフロー入門', ko: '공기흐름 기초' },
  cooling: { en: 'Cooling hardware', 'zh-HK': '散熱硬件', ja: '冷却ハードウェア', ko: '쿨링 하드웨어' },
  method: { en: 'Methodology', 'zh-HK': '模型方法', ja: 'モデル手法', ko: '모델 방법론' },
};

const GUIDES_BASE: Array<Omit<Guide, 'ja' | 'ko'>> = [
  // -------------------------------------------------------------------------
  {
    slug: 'case-airflow-basics',
    category: 'basics',
    updated: '2026-12-25',
    readMinutes: 6,
    related: ['positive-vs-negative-pressure', 'air-cooler-direction-and-clearance', 'fan-count-rpm-and-noise-tradeoff'],
    en: {
      title: 'PC Case Airflow Basics: Intake, Exhaust and the Stack Effect',
      description: 'How air moves through a PC case, why hot air rises, where intake and exhaust fans belong, and a simple checklist for planning your fan layout.',
      lead: 'Every cooling decision starts with the same question: where does cool air enter, where does hot air leave, and what gets in the way? Once you see the case as a short, directed path from intake to exhaust, fan layouts become much easier to reason about.',
      sections: [
        {
          heading: 'Follow the path of least resistance',
          paragraphs: [
            'Air always takes the easiest route. If a front intake fan sits right below an open top exhaust, most of the fresh air escapes before it ever reaches the graphics card or CPU cooler. That is a short circuit: the fans are spinning, the airflow numbers look impressive, and the components still run warm.',
            'A useful layout guides air across the heat sources in order: front, bottom or side intake feeds the graphics card; the CPU cooler sits next in the stream; rear and top exhausts remove the warmed air. Dual-chamber cases simply rearrange the same idea, using side and bottom intakes with a top and rear exhaust.',
          ],
          bullets: [
            'Intake: front, bottom or side fans, ideally behind dust filters where the incoming air is coolest.',
            'Exhaust: rear and top fans, matching the direction warm air naturally wants to travel.',
            'Heat sources in series: GPU first, then CPU cooler, then out — unless a GPU flow-through design deliberately sends air upward.',
          ],
        },
        {
          heading: 'Why warm air rises — and why fans still matter',
          paragraphs: [
            'Hot air is less dense, so it rises. That stack effect is real, and it is why top exhaust fans feel natural, but natural convection alone moves very little air through a mesh-fronted case with filters and drive cages in the way. Fans create the pressure difference that keeps air moving; the stack effect decides which way the leftover warm air drifts when the fans slow down.',
            'This is also why top intake fans are usually a bad trade. Blowing air down from the top pushes the rising warm plume back into the case, raising the temperature of the air that the CPU cooler and GPU fans breathe in. Our retention estimate (ρ) and the 2D CFD view in the simulator both show the effect.',
          ],
        },
        {
          heading: 'Plan the layout in three steps',
          bullets: [
            'Mark your heat sources: GPU, CPU socket and motherboard VRM. Draw the shortest route from a filtered intake, across those parts, to an exhaust.',
            'Decide which fans are intake and which are exhaust so that the path stays one-way. Avoid a fan blowing directly against a neighbouring fan in the opposite direction.',
            'Balance the totals: roughly equal intake and exhaust, or slightly more intake, keeps dust out and still moves plenty of air.',
          ],
          callout: 'Rule of thumb: two or three filtered intakes and one or two exhausts cover most gaming builds. More fans at lower RPM are usually quieter than fewer fans screaming at 100%.',
        },
        {
          heading: 'Test it before you build',
          paragraphs: [
            'Open the simulator with any of the 20 cases preloaded, click fan slots to cycle intake, exhaust and off, and watch the 2D CFD heatmap, vector arrows and particles change. The temperature panel, pressure state, dust index and heat-retention ratio update at the same time, so you can compare a front-to-back layout against a bottom-to-top one in seconds.',
          ],
        },
      ],
      faqs: [
        {
          q: 'How many case fans do I need?',
          a: 'For most gaming and workstation builds two or three filtered intake fans plus one or two exhaust fans move plenty of air. Once the path is sensible, adding more fans mainly helps by letting you run every fan slower and quieter.',
        },
        {
          q: 'Should top fans be intake or exhaust?',
          a: 'Almost always exhaust. Top intake fights the natural rise of warm air and pushes it back towards the CPU cooler and GPU, which increases heat retention. The simulator models this directly and will show the drop in CPU and GPU temperatures when you flip top fans to exhaust.',
        },
        {
          q: 'Is front-to-back still the best airflow layout?',
          a: 'It is a reliable default for classic tower cases. Dual-chamber cases with side and bottom intake plus top and rear exhaust work just as well. What matters is a clear one-way path across the heat sources to the exhausts, not the particular wall the fans are mounted on.',
        },
      ],
    },
    'zh-HK': {
      title: '機箱風道入門：入風、出風與熱空氣上升',
      description: '拆解空氣喺 PC 機箱入面點行、點解熱空氣會上升、入風扇同出風扇應該擺邊，以及一套簡單嘅風扇佈局檢查清單。',
      lead: '所有散熱決定都由同一個問題開始：凍空氣喺邊度入、熱空氣喺邊度走、中間有咩阻住？當你將機箱睇成一條由入風去出風嘅短路徑，風扇點擺就會清晰好多。',
      sections: [
        {
          heading: '空氣永遠走阻力最少嘅路',
          paragraphs: [
            '如果前置入風扇正上方就係開放嘅頂部出風口，大部分鮮風會喺接觸顯示卡同 CPU 散熱器之前已經走咗。呢個就係短路：風扇有轉、風量數字好靚，但硬件依然偏熱。',
            '好嘅佈局會引導空氣順序經過熱源：前置、底部或側面入風先餵顯示卡；CPU 散熱器喺下游；再由機尾同頂部帶走暖空氣。雙艙式機箱只係將同一概念重新排列：側面同底部入風，頂部加機尾出風。',
          ],
          bullets: [
            '入風：前置、底部或側面風扇，最好隔住隔塵網，入風位置越凍越好。',
            '出風：機尾同頂部風扇，順住熱空氣自然上升方向。',
            '熱源次序：先 GPU，再 CPU 散熱器，然後排出——除非 GPU 吹透散熱刻意將熱風吹向上方。',
          ],
        },
        {
          heading: '點解熱空氣上升，但風扇仍然重要',
          paragraphs: [
            '熱空氣密度較低所以會上升。呢個煙囪效應好真實，所以頂部出風扇好合理；但單靠自然對流，喺隔塵網、硬碟架同障礙物阻擋下，實際流經機箱嘅風量非常細。風扇製造壓力差令空氣持續流動，而煙囪效應就決定風扇慢落嚟之後，剩低嘅暖空氣向邊面飄。',
            '亦因為咁，頂部入風通常唔抵。由頂部向下吹會將上升緊嘅熱羽流壓返入箱，令 CPU 散熱器同 GPU 吸入嘅空氣更熱。模擬器嘅熱滯留率（ρ）同 2D CFD 畫面都直接顯示呢個效果。',
          ],
        },
        {
          heading: '三步規劃風扇佈局',
          bullets: [
            '標出熱源：GPU、CPU 插座同主板供電。畫出由過濾入風口經過呢啲零件去出風口嘅最短路線。',
            '揀清楚邊把係入風、邊把係出風，令氣流保持單向；避免隔籬兩把扇面對面互吹。',
            '平衡總風量：入風同出風相若，或者入風略多，可以減少入塵又保持足夠換氣。',
          ],
          callout: '粗略法則：兩至三把隔塵入風加一至兩把出風，已經足夠大部分打機配置。更多風扇用更低轉速，通常比少數風扇開到 100% 更靜。',
        },
        {
          heading: '砌之前先試一次',
          paragraphs: [
            '喺模擬器揀好機箱（20 款預載），點擊風扇槽位循環切換入風、出風、關閉，即時睇 2D CFD 熱力圖、向量箭咀同粒子點變。溫度面板、氣壓狀態、入塵指數同熱滯留率會同步更新，幾秒鐘就可以比較前後風道同底部到頂部風道。',
          ],
        },
      ],
      faqs: [
        {
          q: '一部機箱需要幾多把風扇？',
          a: '大部分打機同工作站配置，兩至三把隔塵入風加一至兩把出風已經非常足夠。風道路線合理之後，加風扇主要嘅好處係可以每把都開得更慢、更靜。',
        },
        {
          q: '頂部風扇應該做入風定出風？',
          a: '幾乎一定係出風。頂部入風會對抗熱空氣上升，將熱空氣壓返向 CPU 散熱器同 GPU，令熱滯留增加。模擬器會直接計算呢個效果；將頂部風扇改做出風，通常即刻見到 CPU 同 GPU 溫度下降。',
        },
        {
          q: '前後風道係咪仍然最好？',
          a: '對傳統塔式機箱嚟講係可靠嘅預設。雙艙式機箱用側面同底部入風、頂部同機尾出風一樣好。重點唔係風扇裝喺邊幅牆，而係有冇一條清晰單向路徑經過熱源再排出。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'positive-vs-negative-pressure',
    category: 'basics',
    updated: '2026-12-25',
    readMinutes: 5,
    related: ['case-airflow-basics', 'fan-count-rpm-and-noise-tradeoff', 'glass-top-vs-mesh-top'],
    en: {
      title: 'Positive vs Negative Pressure: Temps, Dust and What Actually Matters',
      description: 'What positive and negative pressure mean for a PC case, which one keeps dust out, whether either cools better, and how to set up a slightly positive layout.',
      lead: 'Case pressure debates never end, usually because temperature and dust get mixed together. Here is what the two pressure states actually change, and why a slightly positive layout is the usual recommendation.',
      sections: [
        {
          heading: 'What the two states mean',
          paragraphs: [
            'Pressure simply compares how much air your intake fans push in with how much your exhaust fans pull out. If intake exceeds exhaust, the case runs positive: the extra air escapes through every unfiltered gap. If exhaust exceeds intake, the case runs negative: the missing air is sucked in through those same gaps. Within about ±8% the simulator calls it balanced.',
          ],
        },
        {
          heading: 'The dust argument',
          paragraphs: [
            'Dust follows air. In a positive case most dust enters through the filtered intakes, and the surplus air leaks outward through seams and rear vents, which makes it harder for dust to settle inside. In a negative case unfiltered room air is pulled in through every opening that has no filter, so dust builds up faster and in awkward places.',
            'The simulator turns the negative-pressure gap flow into a 0–100 dust-ingress index. A balanced or slightly positive layout with filtered intakes typically lands in the low band; an all-exhaust configuration jumps to the high band immediately.',
          ],
        },
        {
          heading: 'The temperature argument',
          paragraphs: [
            'When every intake has a filter and every fan is the same model, the difference in component temperature between +10% and −10% pressure is usually small — a degree or two at most. What matters far more is whether the air path crosses the heat sources and how much air is actually exchanged.',
            'Negative pressure can look attractive because hot air is actively pulled out, but it also drags unfiltered air (and dust) in through gaps and can increase recirculation. Positive pressure is not automatically cooler either: if the extra intake blows straight back out of a nearby exhaust, you have simply created a short circuit.',
          ],
          callout: 'Set intake about 5–15% above exhaust, put all intakes behind dust filters, and keep the route through the case one-way.',
        },
        {
          heading: 'How to set it up',
          bullets: [
            'Make every front, bottom or side fan that draws from outside an intake with a filter.',
            'Keep rear and top fans as exhaust.',
            'If your exhaust total is higher than intake, turn the exhaust fans down a little or add one more intake fan instead of raising everything to 100%.',
            'Check the pressure state and dust index after every change — and use the advisor to see whether flipping a single fan improves the score.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Is positive pressure better for cooling?',
          a: 'Not automatically. Temperatures are driven mainly by airflow path and total exchange. A slightly positive layout is recommended because it keeps dust out without sacrificing cooling, as long as the intakes are not short-circuiting straight to an exhaust.',
        },
        {
          q: 'How do I make my PC positive pressure?',
          a: 'Count the effective CFM of your intake and exhaust fans (rated CFM multiplied by RPM and reduced by panel and radiator impedance). Aim for intake to be roughly 5–15% higher than exhaust, then confirm the pressure state in the simulator.',
        },
        {
          q: 'Why does my case show negative pressure when my fan counts are equal?',
          a: 'Fans differ in rated CFM, RPM and the impedance of the panel or radiator they push through. A radiator adds fin impedance to the fans attached to it, so three equal-count exhaust fans on a radiator can move less air than three open intakes.',
        },
      ],
    },
    'zh-HK': {
      title: '正壓 vs 負壓：溫度、入塵與實際取捨',
      description: '正壓同負壓對機箱嘅真正影響：邊種少啲塵、邊種散熱好啲，以及點樣設定略為正壓嘅風扇佈局。',
      lead: '機箱氣壓嘅爭論沒完沒了，多數係因為將溫度同入塵撈埋一齊講。以下拆開講兩種氣壓狀態實際改變咗啲咩，同埋點解「略為正壓」通常係最穩陣嘅建議。',
      sections: [
        {
          heading: '兩種狀態係咩意思',
          paragraphs: [
            '氣壓只係比較入風扇推入嘅風量同出風扇抽出嘅風量。入風多過出風 = 正壓：多出嚟嘅空氣會經所有冇隔塵網嘅罅隙滲出。出風多過入風 = 負壓：少咗嘅空氣會經同一批罅隙被吸入。差距喺 ±8% 以內，模擬器會當係平衡。',
          ],
        },
        {
          heading: '入塵角度',
          paragraphs: [
            '塵會跟住空氣走。正壓機箱大部分塵會經隔塵入風口入嚟，多餘空氣由接縫同機尾向外漏，塵較難喺機內積聚。負壓機箱就會經每一個冇濾網嘅開口吸入未過濾嘅室內空氣，所以積塵更快，而且會藏喺難清理嘅位。',
            '模擬器會將負壓時嘅縫隙漏風換算成 0–100 入塵指數。有隔塵網、平衡或略為正壓嘅佈局通常落喺「低」；全出風設定就會即刻跳去「高」。',
          ],
        },
        {
          heading: '溫度角度',
          paragraphs: [
            '如果所有入風位都有隔塵網、風扇型號一樣，+10% 同 −10% 氣壓之間嘅零件溫度差別通常好細，最多一兩度。真正影響大嘅係氣流有冇經過熱源，以及實際換氣量有幾多。',
            '負壓睇落好似「主動抽出熱空氣」好吸引，但同時會經罅隙扯入未過濾空氣同塵，亦可能增加回流。正壓亦唔代表一定凍啲：如果多出嘅入風直接由附近嘅出風口走返，咁只係製造咗短路。',
          ],
          callout: '將入風設定為出風嘅大約 +5% 至 +15%，所有入風位加隔塵網，並確保氣流喺機箱內係單向行。',
        },
        {
          heading: '點樣設定',
          bullets: [
            '所有由外面抽風嘅前置、底部或側面風扇都做入風並加隔塵網。',
            '機尾同頂部風扇保持出風。',
            '如果總出風多過總入風，將出風扇轉慢少少，或者加多一把入風扇，而唔係將全部風扇開到 100%。',
            '每次改動之後睇下氣壓狀態同入塵指數，再用顧問建議睇下改動單一把風扇會唔會令評分更好。',
          ],
        },
      ],
      faqs: [
        {
          q: '正壓係咪一定散熱好啲？',
          a: '唔一定。溫度主要取決於風道路線同總換氣量。建議略為正壓，係因為佢喺唔犧牲散熱嘅前提下減少入塵；前提係入風唔好直接短路去出風口。',
        },
        {
          q: '點樣令機箱變成正壓？',
          a: '計一計入風同出風嘅有效 CFM（額定 CFM × 轉速百分比，再扣面板同冷排風阻）。目標係入風比出風高大約 5–15%，然後喺模擬器確認氣壓狀態。',
        },
        {
          q: '點解風扇數量一樣都顯示負壓？',
          a: '每款風扇嘅額定風量、轉速同所經面板／冷排風阻都唔同。冷排會為掛喺上面嘅風扇加風阻，所以三把裝喺冷排上嘅出風扇，實際風量可以少過三把無阻擋嘅入風扇。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'aio-radiator-placement',
    category: 'cooling',
    updated: '2026-12-25',
    readMinutes: 6,
    related: ['glass-top-vs-mesh-top', 'gpu-flow-through-and-case-airflow', 'how-the-simulator-works'],
    en: {
      title: 'AIO Radiator Placement: Top, Side, Front or Bottom?',
      description: 'Compare top, side, front and bottom mounting for an all-in-one liquid cooler: CPU intake temperatures, GPU heat, thickness clearance and glass-top cases.',
      lead: 'An all-in-one liquid cooler moves CPU heat to a radiator somewhere else in the case. Where that radiator sits decides whether it breathes fresh outside air or pre-warmed case air — and where the heat ends up afterwards.',
      sections: [
        {
          heading: 'Top exhaust: the classic choice',
          paragraphs: [
            'Mounting the radiator at the top with fans exhausting upward aligns with the natural rise of warm air. It keeps the front and bottom intakes free for the graphics card and produces a tidy bottom-to-top flow. The CPU is cooled by air that has already passed over the GPU, so a hot graphics card adds a few degrees to the CPU intake temperature — a coupling the simulator reports as the GPU plume contribution.',
          ],
        },
        {
          heading: 'Side or front intake: fresh air for the CPU',
          paragraphs: [
            'Flip the radiator fans to intake and the radiator now breathes outside air directly. CPU intake temperatures drop towards ambient, which is ideal for a hot CPU. The trade-off is that the CPU heat is now dumped into the case, where it warms the GPU intake and, in a front-mounted tower layout, blows across the memory. The simulator shows this as the CPU-dump-to-GPU rise.',
            'Dual-chamber cases such as the Lian Li O11 family make the side mount very convenient: the side radiator is physically separated from the graphics card and the front glass stays clean.',
          ],
        },
        {
          heading: 'Thickness, clearance and bottom mounts',
          paragraphs: [
            'Radiator plus fan thickness is what the case actually has to fit. A 27 mm radiator with 25 mm fans is 52 mm, while a thick 38 mm radiator with fans reaches 63 mm. Cases quote a maximum thickness per mount (for example 60, 65 or 68 mm), and a radiator that exceeds it by only a few millimetres still gets a warning card in the simulator.',
            'Bottom mounting is possible in some cases and feeds cool air up through the radiator, but it sits right above the floor dust and competes with bottom intake fans for the same space. Large 420 mm radiators need a short list of cases that explicitly support them — check the cooler page for the live list.',
          ],
          callout: 'Lowest CPU temperature: intake radiator. Best all-round balance with a hot GPU: top exhaust radiator. Always check thickness headroom before buying.',
        },
        {
          heading: 'How to choose in practice',
          bullets: [
            'Hot CPU, moderate GPU: side or front intake radiator keeps the CPU intake close to room temperature.',
            'Hot GPU and CPU together: top exhaust radiator plus strong GPU intake keeps the heat moving in one direction.',
            'Glass-top case: top mounts are unavailable, so pick a side or front mount and check the mount list on the case page.',
            'Small case: measure radiator thickness against the mount limit, and remember that a 280 mm AIO needs case support for 140 mm fans.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Is a top or front radiator better for CPU temperatures?',
          a: 'A front or side intake radiator gives the CPU the coolest possible intake air, so CPU temperatures are lowest. A top exhaust radiator gets air that has already picked up GPU heat, so expect a few degrees more on the CPU while the rest of the case stays tidier.',
        },
        {
          q: 'Does an intake radiator heat up my GPU?',
          a: 'Yes, to a degree. With the radiator on intake, CPU waste heat is pushed into the case and raises the GPU intake temperature. The simulator quantifies this as cpu_dump_to_gpu and includes it in the GPU estimate.',
        },
        {
          q: 'Can I mount a 360 mm AIO in a compact case?',
          a: 'Sometimes, if the case lists a 360 mm mount and the radiator is thin enough. Use the AIO compatibility table on the cooler page: it lists every case that accepts the radiator, the mount zones and whether the thickness fits within the limit.',
        },
      ],
    },
    'zh-HK': {
      title: '一體式水冷冷排裝邊度好？頂、側、前、底比較',
      description: '比較一體式水冷冷排裝頂、裝側、裝前、裝底嘅分別：CPU 進氣溫度、GPU 受熱、厚度限制同玻璃頂機箱嘅影響。',
      lead: '一體式水冷會將 CPU 熱量搬到機箱另一個位置嘅冷排。冷排裝邊度，決定咗佢吸入嘅係外面凍空氣定機箱內預熱咗嘅空氣，以及 CPU 廢熱之後會去邊。',
      sections: [
        {
          heading: '頂部出風：最經典嘅選擇',
          paragraphs: [
            '冷排裝頂、風扇向上抽，同暖空氣自然上升方向一致，亦唔會阻住前面同底部入風去餵顯示卡，形成由底到頂嘅順暢氣流。不過 CPU 冷排吸入嘅係已經經過 GPU 嘅空氣，所以高熱顯示卡會令 CPU 進氣溫度升幾度——模擬器會以 GPU 熱羽流影響顯示出嚟。',
          ],
        },
        {
          heading: '側面或前面入風：畀 CPU 最新鮮嘅風',
          paragraphs: [
            '將冷排風扇改做入風，冷排就直接吸入室外空氣，CPU 進氣溫度會貼近室溫，對高熱 CPU 最有利。代價係 CPU 廢熱會排入機箱，加熱 GPU 進氣；喺傳統前置安裝嘅塔式機箱，廢熱仲會吹過記憶體。模擬器會以 CPU 廢熱令 GPU 進氣升溫顯示呢個影響。',
            '雙艙式機箱（例如 Lian Li O11 系列）好適合側置冷排：側面冷排同顯示卡分開，前面玻璃又保持靚仔。',
          ],
        },
        {
          heading: '厚度、空間同底部安裝',
          paragraphs: [
            '機箱要容納嘅係「冷排＋風扇」總厚度：27 mm 冷排加 25 mm 風扇 = 52 mm；38 mm 厚排加風扇就到 63 mm。每個安裝位都有上限（例如 60、65 或 68 mm），超咗幾 mm 模擬器都會出警告卡。',
            '部分機箱可以裝底部冷排，由下向上吹過冷排入風，但位置貼近地板塵埃，又会同底部入風扇爭位。420 mm 大冷排只有少數機箱支援，去散熱器頁面睇即時相容清單最實際。',
          ],
          callout: '想 CPU 最低溫：入風冷排。想 GPU 同 CPU 平衡、機箱內部順暢：頂部出風冷排。買之前一定要核對厚度餘量。',
        },
        {
          heading: '實際點揀',
          bullets: [
            'CPU 好熱、GPU 中等：側面或前面入風冷排，令 CPU 進氣接近室溫。',
            'CPU 同 GPU 都係高熱：頂部出風冷排，加埋強力 GPU 入風，令熱空氣單向排走。',
            '玻璃頂機箱：頂部安裝位停用，要揀側面或前面，並去機箱頁面睇清楚可用安裝位。',
            '細機箱：對清楚冷排厚度同安裝上限；280 mm 水冷要機箱支援 140 mm 風扇位。',
          ],
        },
      ],
      faqs: [
        {
          q: '冷排裝頂定裝前，CPU 溫度邊個好？',
          a: '前面或側面入風冷排畀 CPU 最凍嘅進氣，所以 CPU 溫度最低。頂部出風冷排吸入嘅風已經帶有 GPU 廢熱，CPU 會高幾度，但機箱其他地方會清爽啲。',
        },
        {
          q: '入風冷排會唔會整熱張顯示卡？',
          a: '會有少少影響。冷排做入風時，CPU 廢熱會吹入機箱並提高 GPU 進氣溫度；模擬器以 cpu_dump_to_gpu 量化呢個效應，並計入 GPU 溫度估算。',
        },
        {
          q: '細機箱裝得落 360 mm 水冷嗎？',
          a: '要視乎機箱有冇 360 mm 安裝位同冷排夠唔夠薄。去散熱器頁面嘅 AIO 相容表睇：會列出所有裝得落嘅機箱、可用安裝區同厚度有冇超限。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'air-cooler-direction-and-clearance',
    category: 'cooling',
    updated: '2026-12-25',
    readMinutes: 5,
    related: ['case-airflow-basics', 'gpu-flow-through-and-case-airflow', 'positive-vs-negative-pressure'],
    en: {
      title: 'Air Cooler Direction and Height Clearance: R→L vs L→R',
      description: 'Which way a tower CPU air cooler should blow, when left-to-right makes sense, and how to check cooler height clearance before buying.',
      lead: 'A tower air cooler is a small wind tunnel: fans on one side push air through the fin stack and out the other. The direction you choose decides whether that stream joins your exhaust path or fights it.',
      sections: [
        {
          heading: 'Right → left: the default for a reason',
          paragraphs: [
            'In a classic tower with front intake and rear exhaust, air travels front-to-back. A cooler blowing right-to-left (from the memory side toward the rear of the motherboard) hands its heated exhaust straight to the rear fan, which is already pulling air out. Nothing fights the case stream, and the rear exhaust gets warm air at the ideal spot.',
          ],
        },
        {
          heading: 'Left → right: when it makes sense',
          paragraphs: [
            'Flipping the cooler to left-to-right only works well when the rear of the case is also flipped to intake. The rear fan then feeds cool outside air directly into the cooler, so the CPU intake temperature drops towards ambient. The catch: heated air is now blown across the DIMM slots and toward the front of the case, where it collides with front intake fans.',
            'The simulator models both effects. The advisor will suggest flipping the direction when the overall score improves, and the diagnostics warn about rear collision and hotter memory when the layout is working against itself.',
          ],
        },
        {
          heading: 'Height, width and what the data covers',
          paragraphs: [
            'Every case lists a maximum CPU cooler height and every air cooler lists its height. When the cooler is taller than the limit, the simulator raises a compatibility warning — one millimetre over is still one millimetre over for a glass side panel. A small overrun (up to 10 mm) is shown as a warning, larger ones as danger.',
            'For example, the Noctua NH-D15 G2 is 168 mm tall. That fits cases with a limit of 170 mm or more, but conflicts with the Lian Li O11 Vision Compact (167 mm) and is clearly too tall for the Antec C5 (160 mm). RAM height clearance and PCIe slot reach are not in the data set, so check the official cooler specification for those two numbers.',
          ],
          callout: 'Keep the cooler blowing toward the rear exhaust unless you deliberately run a rear-intake layout. Check the height limit on the case page before ordering.',
        },
        {
          heading: 'Test both directions',
          bullets: [
            'Open any build in the simulator and click the cooler tower to flip its airflow direction instantly.',
            'Watch the CPU and RAM temperature tiles, the derate factor and the advisor suggestions.',
            'Open a specific air cooler page to see its height, TDP rating and which of the 20 cases it fits.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Which way should my CPU air cooler fan blow?',
          a: 'Toward the rear exhaust (right to left on a standard motherboard layout). That matches the front-to-back case airflow and avoids blowing hot air into front intake fans. Left to right is only worthwhile together with a rear intake fan.',
        },
        {
          q: 'Does the Noctua NH-D15 G2 fit in a Lian Li O11 Vision Compact?',
          a: 'The NH-D15 G2 is 168 mm tall and the O11 Vision Compact allows 167 mm, so it exceeds the limit by 1 mm and the simulator shows a height warning. Cases with 170 mm or more clearance, such as the Corsair 3500X, fit it cleanly.',
        },
        {
          q: 'Does a left-to-right air cooler heat up the RAM?',
          a: 'Yes. Blowing the cooler exhaust toward the DIMM slots raises the air temperature around the memory. The simulator adds this to its RAM estimate and raises a warning when the memory gets hot.',
        },
      ],
    },
    'zh-HK': {
      title: '風冷塔方向與限高：右→左 vs 左→右',
      description: '塔式風冷應該向邊面吹、幾時適合左→右，以及買之前點樣檢查散熱器限高同空間。',
      lead: '塔式風冷就好似一條小型風洞：一邊嘅風扇將空氣推過散熱鰭片，再由另一邊吹出。你揀嘅方向，決定咗呢股熱風係匯入機箱排風路線，定係同佢對抗。',
      sections: [
        {
          heading: '右→左：預設方向有原因',
          paragraphs: [
            '傳統塔式機箱前面入風、機尾出風，空氣由前向後行。風冷塔由右向左吹（由記憶體嗰邊吹向主板機尾），會將加熱咗嘅排風直接交畀機尾風扇抽出，同機箱氣流一致，機尾出風扇又剛好喺最理想位置接到暖空氣。',
          ],
        },
        {
          heading: '左→右：幾時先合理',
          paragraphs: [
            '要將風冷塔反轉做左→右，最好同時將機尾風扇改做入風。咁樣機尾風扇會直接將室外凍空氣送入風冷塔，CPU 進氣溫度可以貼近室溫。代價係熱風會吹過記憶體插槽再吹向機箱前面，同前置入風扇正面對沖。',
            '模擬器兩個效果都會計：顧問會喺整體評分改善時建議反轉方向；診斷則會喺機尾對沖或者記憶體過熱時發出警示。',
          ],
        },
        {
          heading: '高度、闊度與資料範圍',
          paragraphs: [
            '每個機箱都有 CPU 散熱器限高，每款風冷都有高度。當散熱器高過上限，模擬器會出相容性警示——玻璃側板就係差 1 mm 都裝唔落。超出 10 mm 以內顯示為黃色警告，更大的超出會升級為紅色危險。',
            '例如 Noctua NH-D15 G2 高 168 mm：裝得落限高 170 mm 或以上嘅機箱，但同 Lian Li O11 Vision Compact（167 mm）衝突，Antec C5（160 mm）就明顯太高。資料庫冇收錄記憶體限高同 PCIe 槽距離，呢兩項要查官方散熱器規格。',
          ],
          callout: '除非你刻意玩機尾入風，否則風冷塔保持吹向機尾出風；落單前喺機箱頁面核對限高。',
        },
        {
          heading: '兩個方向都試下',
          bullets: [
            '喺模擬器開任何配置，直接點擊風冷塔就可以即時反轉吹風方向。',
            '留意 CPU 同 RAM 溫度格、氣流折減因子同顧問新建議。',
            '開指定風冷頁面，睇佢嘅高度、TDP 評級同 20 款機箱邊款裝得落。',
          ],
        },
      ],
      faqs: [
        {
          q: 'CPU 風冷扇應該向邊面吹？',
          a: '吹向機尾出風（標準主板佈局即右→左）。咁樣同前後風道一致，亦唔會將熱風吹向前置入風扇。只有配合機尾入風扇時，左→右才值得考慮。',
        },
        {
          q: 'Noctua NH-D15 G2 裝得落 Lian Li O11 Vision Compact 嗎？',
          a: 'NH-D15 G2 高 168 mm，而 O11 Vision Compact 限高 167 mm，超出 1 mm，模擬器會出限高警告。限高 170 mm 或以上嘅機箱（例如 Corsair 3500X）就裝得落。',
        },
        {
          q: '風冷左→右會唔會整熱記憶體？',
          a: '會。風冷排風吹向記憶體插槽會提高 RAM 周圍空氣溫度。模擬器會將呢個影響計入 RAM 溫度估算，過熱時發出警示。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'gpu-flow-through-and-case-airflow',
    category: 'cooling',
    updated: '2026-12-25',
    readMinutes: 5,
    related: ['case-airflow-basics', 'aio-radiator-placement', 'how-the-simulator-works'],
    en: {
      title: 'GPU Flow-Through Cooling and What It Does to CPU Temperatures',
      description: 'How modern graphics cards move heat, why flow-through coolers warm the CPU zone, and which fan layouts keep a high-power GPU under control.',
      lead: 'Graphics cards have become the biggest heat source in a gaming PC. How their coolers exhaust that heat — into the case or out the back bracket — shapes the airflow you need around them.',
      sections: [
        {
          heading: 'How a modern GPU moves air',
          paragraphs: [
            'Open-fan graphics cards pull air through the fins and push it out along the sides, the top edge and increasingly straight through the card. The flow-through fraction is the share of the GPU air heat that rises into the CPU zone above the card rather than heating the GPU zone itself. Budget cards sit around 30–40%, while flagship blowers of heat such as the RTX 5090 move about 60% upward.',
            'A second share leaves straight out of the rear I/O bracket. The simulator splits GPU waste heat between these paths, then solves a zoned energy balance to estimate the CPU and GPU intake temperatures.',
          ],
        },
        {
          heading: 'Why GPU heat reaches the CPU',
          paragraphs: [
            'In a bottom-to-top airflow layout, the air that cools the CPU has usually passed over the graphics card first. That is why a 500 W graphics card can add several degrees to the CPU intake temperature even when the CPU cooler itself is excellent.',
            'The fix is rarely a bigger CPU cooler. Instead, supply the GPU with as much fresh front, bottom or side intake air as possible, and give the warmed air a short route out through top and rear exhausts. Front-to-back tower layouts and bottom-to-top dual-chamber layouts both work, as long as the warm air is not trapped under the card.',
          ],
        },
        {
          heading: 'Vertical mounts, rear exhaust and intake choices',
          paragraphs: [
            'Vertical GPU mounts move the card away from the motherboard, which can look great but changes how its exhaust interacts with side and bottom fans. Rear exhaust fans pull the warm air out of the CPU zone before it can be recycled. A top exhaust above the CPU cooler is the single most reliable way to remove the GPU plume.',
          ],
          callout: 'With a high-power GPU: keep intake coming from below or in front of the card, exhaust at the top and rear, and avoid top intake fans that push the warm plume back down.',
        },
        {
          heading: 'Check clearance and thermals before buying',
          bullets: [
            'Every GPU page lists length, thickness in slots, idle / gaming / stress power and a live fit table for all 20 cases.',
            'Every case page lists the maximum GPU length and the remaining clearance for the longest supported cards.',
            'Reference temperatures for each GPU are computed on the default O11 build with a 360 mm AIO and the Ryzen 7 9800X3D so you can compare cards like for like.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Does GPU flow-through cooling hurt CPU temperatures?',
          a: 'It adds some heat to the CPU zone, but it also cools the GPU much more effectively than a closed shroud would. The net effect is almost always positive; pair it with strong top exhaust so the warmed air leaves quickly.',
        },
        {
          q: 'What is the best fan layout for a high-power GPU?',
          a: 'Two or three filtered intakes feeding the card from the front, bottom or side; top and rear exhausts above and behind it. Slightly positive pressure keeps dust down without trapping the GPU plume inside.',
        },
        {
          q: 'Which cases fit the RTX 5090 in this database?',
          a: 'The RTX 5090 is 355 mm long. Open its GPU page to see the live compatibility table across all 20 cases, with clearance or overrun for each one, and open any case page to see the full list of cards that fit.',
        },
      ],
    },
    'zh-HK': {
      title: '顯示卡吹透散熱同 CPU／機箱氣流',
      description: '現代顯示卡點樣排熱、點解吹透式散熱會加熱 CPU 區，以及高功耗顯示卡配咩風扇佈局最穩陣。',
      lead: '喺打機電腦入面，顯示卡已經係最大熱源。佢嘅散熱器點處理廢熱——排入機箱定由機尾擋板排出——直接決定你需要點樣安排周圍嘅氣流。',
      sections: [
        {
          heading: '現代顯示卡點樣移動空氣',
          paragraphs: [
            '開放式風扇顯示卡會將空氣抽過鰭片，再由卡邊、頂邊，甚至直接由卡背吹出。吹透比例（flow-through ratio）代表 GPU 空氣廢熱有幾多成會升上顯示卡上方嘅 CPU 區，而唔係留喺 GPU 區；入門卡大約 30–40%，RTX 5090 呢類旗艦卡去到約 60%。',
            '另一部分廢熱會直接由機尾 I/O 擋板排出。模擬器會將 GPU 廢熱分去呢兩條路徑，再解四區能量平衡，估算 CPU 同 GPU 嘅進氣溫度。',
          ],
        },
        {
          heading: '點解 GPU 熱會影響 CPU',
          paragraphs: [
            '喺底到頂嘅風道入面，冷卻 CPU 嘅空氣通常已經先經過顯示卡。所以就算 CPU 散熱器好勁，一張 500 W 級數嘅顯示卡都可以令 CPU 進氣溫度升幾度。',
            '解決方法通常唔係換更大嘅 CPU 散熱器，而係畀顯示卡最多嘅前置、底部或側面鮮風，再畀暖空氣經頂部同機尾快速排走。傳統前後風道同底到頂雙艙風道都行得通，關鍵係暖空氣唔好被困喺顯示卡下面。',
          ],
        },
        {
          heading: '豎裝、機尾排風同入風選擇',
          paragraphs: [
            '豎裝顯示卡會令佢遠離主板，外觀好正，但排風同側面、底部風扇嘅互動會改變。機尾排風扇可以喺暖空氣被循環再用之前抽出 CPU 區；CPU 散熱器上方嘅頂部出風扇，就係帶走 GPU 熱羽流最可靠嘅方法。',
          ],
          callout: '配高功耗顯示卡：入風由顯示卡下方或前方嚟，頂部同機尾做排風，避免頂部入風將熱羽流壓返落去。',
        },
        {
          heading: '買之前檢查空間同溫度',
          bullets: [
            '每張顯示卡頁面都列出長度、厚度（槽數）、待機／打機／滿載功耗，以及 20 款機箱嘅即時相容表。',
            '每個機箱頁面列出顯示卡限長，同最長支援卡仲剩幾多空間。',
            '每張卡嘅參考溫度以預設 O11 配置（360 水冷＋Ryzen 7 9800X3D）計算，方便同其他卡直接比較。',
          ],
        },
      ],
      faqs: [
        {
          q: '顯示卡吹透散熱會唔會令 CPU 更熱？',
          a: '會令 CPU 區多咗少少熱，但佢令顯示卡本身涼好多，整體效果幾乎一定係正面。配埋強力頂部排風，等暖空氣好快走就得。',
        },
        {
          q: '高功耗顯示卡配咩風扇佈局最好？',
          a: '兩至三把有隔塵網嘅入風扇由前、底或側面餵顯示卡；頂部同機尾做排風。略為正壓可以減少入塵，又唔會困住 GPU 熱羽流。',
        },
        {
          q: '呢個資料庫入面邊啲機箱裝得落 RTX 5090？',
          a: 'RTX 5090 長 355 mm。打開佢嘅顯示卡頁面，可以睇齊 20 款機箱嘅即時相容表同每款機箱嘅剩餘或超出空間；亦可以喺機箱頁面睇晒所有裝得落嘅卡。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'glass-top-vs-mesh-top',
    category: 'basics',
    updated: '2026-12-25',
    readMinutes: 4,
    related: ['aio-radiator-placement', 'case-airflow-basics', 'how-the-simulator-works'],
    en: {
      title: 'Glass Top vs Mesh Top: Looks, Airflow and Heat Retention',
      description: 'What changes when a case has a glass top panel instead of mesh: disabled top fans, radiator mounting options, heat retention and when it is still fine.',
      lead: 'A tempered glass top looks clean and shows off your build. It also removes every top fan slot and top radiator mount. Here is how to decide whether that trade suits your hardware.',
      sections: [
        {
          heading: 'What a glass top changes',
          paragraphs: [
            'In glass-top mode all top fan slots are disabled and no radiator can be mounted at the top. Warm air that would normally leave straight through the roof now has to find the rear, side or bottom openings instead. If nothing pulls it out, it pools in the upper part of the case, raising the intake temperature of both the CPU cooler and the graphics card.',
            'The simulator models this directly: switching to the glass top disables the top slots, remounts an AIO to the best remaining mount and recalculates the zoned temperatures and heat-retention ratio. The case diagnostic card also flags the change.',
          ],
        },
        {
          heading: 'When glass top is fine',
          bullets: [
            'Low to mid-range gaming builds with a modest CPU and GPU, where the remaining side, rear or bottom fans can still move enough air.',
            'Dual-chamber cases that still offer a strong side or rear exhaust path and a side-mounted radiator for the CPU.',
            'Builds where looks matter more than the last few degrees, as long as you test the layout and keep intake positive.',
          ],
        },
        {
          heading: 'When to keep the mesh top',
          bullets: [
            'High-TDP CPUs (Core i9, Ryzen 9) or flagship graphics cards under sustained load.',
            'A top-mounted 360 or 420 mm AIO — the most common and often quietest radiator position.',
            'Any configuration where the simulator already reports high heat retention, negative pressure or temperatures close to the thermal limit.',
          ],
          callout: 'Use the top-panel toggle in the simulator: if switching to glass top pushes CPU or GPU temperatures close to their limits, pick a mesh top or plan a side-mounted radiator.',
        },
        {
          heading: 'Test your own build',
          paragraphs: [
            'Open one of the glass-top-capable cases from the hardware database — the Lian Li O11 Vision Compact is the obvious example — and flip the top panel mode in the configurator. Compare the temperatures, pressure state and heat-retention ratio side by side, then check the case page for clearance and radiator mount details.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Is a glass top bad for airflow?',
          a: 'It depends on the rest of the case. Closing the top removes the natural exit for rising warm air, so glass-top builds rely more on side, rear and bottom exhausts. With strong remaining airflow it can still work, especially for mid-range hardware.',
        },
        {
          q: 'Where should I mount my AIO if my case has a glass top?',
          a: 'At a side or front mount if the case supports one for your radiator size. The simulator automatically remounts the AIO to the best available position when you enable glass-top mode and shows a warning if no mount is left.',
        },
        {
          q: 'How much hotter is a glass-top build?',
          a: 'It varies with the case and hardware. Because top exhaust is lost, hot air lingers and intake temperatures rise. In the simulator, switch to glass top and compare the CPU, GPU and case temperatures against mesh mode for your exact configuration.',
        },
      ],
    },
    'zh-HK': {
      title: '玻璃頂 vs 網孔頂：外觀、氣流與熱滯留',
      description: '玻璃頂面板同網孔頂嘅實際分別：頂部風扇停用、冷排安裝選擇、熱滯留，以及邊啲配置用玻璃頂都冇問題。',
      lead: '鋼化玻璃頂好靚，亦可以展示你嘅配置，但同時會移除所有頂部風扇槽位同頂部冷排安裝位。以下幫你判斷呢個取捨啱唔啱你嘅硬件。',
      sections: [
        {
          heading: '玻璃頂改變咗啲咩',
          paragraphs: [
            '玻璃頂模式下所有頂部風扇槽位停用，亦唔可以裝頂部冷排。平時由機頂直接排走嘅暖空氣，而家要經機尾、側面或底部開口走。如果冇風扇將佢抽出，暖空氣會積聚喺機箱上半部，令 CPU 散熱器同顯示卡嘅進氣溫度都升高。',
            '模擬器會直接計算：一開玻璃頂，頂部槽位即時停用，水冷排自動改掛去最佳剩餘位置，再重新計算分區溫度同熱滯留率；機箱診斷卡亦會提示。',
          ],
        },
        {
          heading: '幾時用玻璃頂都冇問題',
          bullets: [
            '入門至中階打機配置，CPU 同 GPU 功耗唔高，剩低嘅側面、機尾或底部風扇仍然夠力換氣。',
            '雙艙式機箱，側面或機尾仍有強力排風路線，CPU 水冷排可以裝側面。',
            '你最重視外觀，又願意花時間試佈局兼保持正壓，接受差幾度嘅代價。',
          ],
        },
        {
          heading: '幾時應該保留網孔頂',
          bullets: [
            '高 TDP 處理器（Core i9、Ryzen 9）或者旗艦顯示卡長時間滿載。',
            '想裝 360 或 420 mm 頂置水冷——最常見、通常亦最靜嘅冷排位置。',
            '模擬器已經顯示熱滯留偏高、負壓或者溫度接近上限嘅配置。',
          ],
          callout: '喺模擬器試下頂部面板切換：如果轉玻璃頂會令 CPU 或 GPU 溫度逼近上限，就揀網孔頂或者計劃側置冷排。',
        },
        {
          heading: '試下自己嘅配置',
          paragraphs: [
            '喺硬件資料庫開一款支援玻璃頂嘅機箱（Lian Li O11 Vision Compact 就係最明顯例子），喺設定面板切換頂部面板模式，並排比較溫度、氣壓狀態同熱滯留率；再去機箱頁面睇空間同冷排安裝位細節。',
          ],
        },
      ],
      faqs: [
        {
          q: '玻璃頂係咪一定影響風道？',
          a: '要睇成個機箱設計。封住頂部等於冇咗暖空氣最自然嘅出口，玻璃頂配置會更依賴側面、機尾同底部排風；其餘風扇夠強嘅話仍然可行，中階硬件尤其明顯。',
        },
        {
          q: '玻璃頂機箱嘅水冷排應該裝邊？',
          a: '如果機箱支援你嘅冷排尺寸，優先裝側面或前面。模擬器開玻璃頂模式時會自動將水冷排改掛去最佳可用位置；如果冇任何安裝位就會出警告。',
        },
        {
          q: '玻璃頂配置會熱幾多？',
          a: '視乎機箱同硬件。冇咗頂部排風，熱空氣會留喺箱內令進氣溫度上升。最準確係喺模擬器用你嘅配置切換玻璃頂同網孔頂，直接比較 CPU、GPU 同機箱溫度。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'fan-count-rpm-and-noise-tradeoff',
    category: 'basics',
    updated: '2026-12-25',
    readMinutes: 5,
    related: ['case-airflow-basics', 'positive-vs-negative-pressure', 'how-the-simulator-works'],
    en: {
      title: 'Fan Count, RPM and the Quiet-vs-Cool Trade-Off',
      description: 'Why more fans at lower RPM usually beat fewer fans at full speed, where RPM matters most, and how to use the simulator advisor to tune a quiet profile.',
      lead: 'Once your airflow path is right, the remaining question is how fast everything should spin. The answer is usually: more fans, lower RPM, and a little patience for the curves.',
      sections: [
        {
          heading: 'More fans, lower RPM',
          paragraphs: [
            'Fan noise grows quickly with speed — roughly with the square or cube of RPM — while airflow grows only linearly. Two fans at 60% therefore move more air, more quietly, than one fan at 100%. The catch is that the fans must actually contribute to the through-flow; five fans all fighting over the same corner of the case adds noise and cost without adding cooling.',
          ],
        },
        {
          heading: 'Where RPM matters most',
          bullets: [
            'CPU cooler and radiator fans: they push through dense fins and have the highest static-pressure demand, so speed changes here move temperatures the most.',
            'Case intakes: moderate speed is usually enough; raising them a little improves GPU temperatures on open-fan cards.',
            'Case exhausts: keep them high enough to clear the warm air, but there is no benefit in running rear and top fans at 100% when the case is barely warm.',
            'GPU fans: set by the card firmware; they are not tied to case fan curves.',
          ],
        },
        {
          heading: 'Using the advisor and RPM sliders',
          paragraphs: [
            'In the simulator, select any fan on the canvas or in the fan strip to drag its RPM between 0 and 100%. The advisor scores candidate changes on CPU, GPU, RAM and case temperatures plus a dust penalty and a small penalty for total RPM — so it will not recommend 100% everywhere unless it actually helps.',
            'Typical outcomes: going from 70% to 100% on every fan often improves CPU and GPU temperatures by only a fraction of a degree to a degree or two, while a reversed fan direction or a better radiator mount can be worth several times more.',
          ],
          callout: 'Start with all fans around 60–70%, keep intake slightly ahead of exhaust, then use the advisor to find the one or two changes that actually matter.',
        },
        {
          heading: 'A practical quiet profile',
          bullets: [
            'Set intakes to roughly 55–70% and exhausts to 50–65% as a baseline.',
            'Keep a gentle ramp on the CPU fan or AIO pump driven by CPU temperature rather than a fixed 100%.',
            'Recheck pressure and dust: slowing exhausts without slowing intakes can tip the case from balanced to positive — usually a good thing.',
            'Compare the predicted noise proxy in the advisor card and accept small temperature rises for a large drop in RPM.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Is it better to have more fans at low RPM?',
          a: 'Usually yes, as long as they contribute to a one-way airflow path. More fans at low RPM move the same air with less noise per fan, and give headroom to slow down further when the system is idle.',
        },
        {
          q: 'Does 100% fan speed lower temperatures much?',
          a: 'Often less than people expect. Once the airflow path is sensible, jumping from 70% to 100% typically buys a degree or two on the CPU and GPU while adding a lot of noise. A better layout usually beats raw RPM.',
        },
        {
          q: 'How does the simulator score fan setups?',
          a: 'Each candidate change is re-simulated and scored mainly on CPU, GPU and RAM temperatures, with smaller weights for case air temperature, the dust index and the sum of active fan RPM percentages. Only clear improvements above a small threshold are suggested.',
        },
      ],
    },
    'zh-HK': {
      title: '風扇數量、轉速與靜音取捨',
      description: '點解多風扇低轉速通常好過少風扇全速、邊啲位嘅轉速最影響溫度，以及點樣用模擬器顧問調出安靜設定。',
      lead: '風道路線搞好之後，剩低嘅問題就係每把風扇應該轉幾快。答案通常係：多啲風扇、低啲轉速，再畀少少耐性調風扇曲線。',
      sections: [
        {
          heading: '多風扇，低轉速',
          paragraphs: [
            '風扇噪音隨轉速上升得好快（大約同 RPM 嘅平方至立方成正比），但風量只係線性增長。所以兩把 60% 轉速嘅風扇，通常比一把 100% 嘅風扇風量更大、更靜。前提係呢啲風扇真係對單向氣流有貢獻；五把風扇全部喺同一個角落互吹，只會帶嚟噪音同成本，唔會令硬件更涼。',
          ],
        },
        {
          heading: '邊啲位置嘅轉速最關鍵',
          bullets: [
            'CPU 散熱器同冷排風扇：要推過密集鰭片，風阻最高，所以轉速對溫度影響最大。',
            '機箱入風扇：中等轉速通常已經夠；開高少少對開放式風扇顯示卡嘅溫度有幫助。',
            '機箱出風扇：夠力帶走暖空氣就得，機箱本身唔熱嗰陣，機尾同頂部開到 100% 冇乜額外好處。',
            '顯示卡風扇：由顯示卡韌體控制，唔會跟機箱風扇曲線。',
          ],
        },
        {
          heading: '用顧問建議同轉速滑桿',
          paragraphs: [
            '喺模擬器點選畫布或風扇列上嘅風扇，就可以拖動 0–100% 轉速。顧問會用 CPU、GPU、RAM、機箱溫度，加埋入塵罰分同總轉速小罰分去為每個改動評分——所以佢唔會無端端叫你全部開 100%。',
            '典型結果：所有風扇由 70% 開到 100%，CPU 同 GPU 溫度通常只係改善零點幾度至一兩度；但反轉一把風扇方向或者換個更好嘅冷排位置，效果可以大好幾倍。',
          ],
          callout: '先將所有風扇設定喺 60–70% 左右，保持入風略多過出風，再用顧問找出真正有效嘅一兩個改動。',
        },
        {
          heading: '實用靜音設定',
          bullets: [
            '入風扇大約 55–70%、出風扇大約 50–65% 作為起點。',
            'CPU 風扇或水冷泵用 CPU 溫度驅動嘅溫和曲線，而唔係固定 100%。',
            '再檢查氣壓同入塵：只減慢出風而唔減入風，會令機箱由平衡變正壓——通常係好事。',
            '比較顧問卡上嘅噪音近似值，接受溫度升少少換取總轉速大幅下降。',
          ],
        },
      ],
      faqs: [
        {
          q: '多風扇低轉速係咪一定好？',
          a: '只要每把風扇都對單向風道有貢獻，通常係。多風扇低轉速可以用更低每扇噪音搬運同樣風量，亦方便待機時再調慢。',
        },
        {
          q: '風扇開到 100% 係咪會涼好多？',
          a: '通常比想像中少。風道合理之後，由 70% 跳到 100% 好多時只換嚟 CPU 同 GPU 一兩度，但噪音增加好多。好嘅佈局通常比單純拉高轉速有效。',
        },
        {
          q: '模擬器點樣為風扇設定評分？',
          a: '每個改動都會重新模擬，主要按 CPU、GPU、RAM 溫度評分，另外以較小權重計入機箱平均氣溫、入塵指數同運作中風扇轉速總和。只有改善幅度超過門檻嘅建議才會列出。',
        },
      ],
    },
  },

  // -------------------------------------------------------------------------
  {
    slug: 'how-the-simulator-works',
    category: 'method',
    updated: '2026-12-25',
    readMinutes: 6,
    related: ['case-airflow-basics', 'gpu-flow-through-and-case-airflow', 'aio-radiator-placement'],
    en: {
      title: 'How the Simulator Works: 2D CFD, the 4-Zone Thermal Model and Its Limits',
      description: 'A transparent look at the methods behind PC Airflow & Thermal Simulator: D2Q9/D2Q5 lattice Boltzmann CFD, the 4-zone energy balance, dust and retention estimates, and what the numbers are not.',
      lead: 'PC Airflow & Thermal Simulator is a browser tool: it has no backend, no account and no hidden test rig. Everything it shows is computed live from published hardware specifications and two transparent models. This page explains both — including what they cannot tell you.',
      sections: [
        {
          heading: 'Two models, one dashboard',
          paragraphs: [
            'The temperature numbers (CPU, GPU, RAM, case average), pressure state, dust index, heat-retention ratio and fan advisor come from a fast zoned thermal model built for comparison. The heatmap, vector arrows and particles come from a real-time 2D Lattice-Boltzmann CFD simulation that runs in your browser on WebGPU, or in a Web Worker when WebGPU is not available.',
            'Both models read the same 120 hardware entries: 20 cases, 20 CPU coolers (10 air and 10 AIO), 20 CPUs, 20 GPUs, 20 case fans and 20 power supplies. A selected fan model replaces the rated CFM of matching 120 / 140 mm case fan slots (160 / 170 mm slots and radiator fans keep their own ratings). PSU waste heat is DC load (CPU + GPU + 40 W platform baseline) × (1 / efficiency − 1). The case’s representative mount determines whether that heat enters the main chamber or vents outside. Specifications such as dimensions, clearances, radiator mount limits, power by load, thermal resistance, airflow and efficiency ratings were compiled from public manufacturer and retailer documentation.',
          ],
        },
        {
          heading: 'The 2D CFD slice: D2Q9 flow and D2Q5 temperature',
          paragraphs: [
            'Flow is solved with a D2Q9 Lattice-Boltzmann method on a grid that covers the case plus a 12% exterior air halo on every side — 180 rows on WebGPU or 92 rows in the CPU worker. Each cell relaxes toward a local equilibrium with a single relaxation time, while forces for fan jets, porous drag and Boussinesq buoyancy push the air around. The case walls are solid except at the fan-slot vent openings, and the outer edge of the exterior halo is an open ambient-pressure reservoir.',
            'Temperature is a passive scalar on a D2Q5 lattice: hot cells sit in the GPU block, the CPU air cooler, the radiator or the pump ring, and the scalar is advected by the flow and diffused. Because the grid includes the air just outside the case, exhaust plumes visibly leave through the vents, drift outside and can be pulled straight back into a nearby intake fan — a qualitative picture of exhaust recirculation that complements the zoned thermal model numeric estimate. Even with every fan off, a buoyant plume still leaves through the top and rear vents.',
          ],
          callout: 'The CFD view is a qualitative 2D side-slice with a small exterior air halo: it shows direction, plumes, outside-the-case recirculation and heat pooling. It is not a 3D engineering CFD package.',
        },
        {
          heading: 'The 4-zone thermal model in one minute',
          paragraphs: [
            'Every fan has an effective CFM: rated airflow times RPM share, reduced by the panel impedance and, for radiator-bound slots, by fin impedance. Short circuits, rear collisions, side collisions and top-fan steal then reduce the exchange rate further (the derate factor).',
            'The case air is divided into four stacked zones — bottom, GPU, CPU and top — linked by the net upward flow across each boundary, a mixing term and a small passive exchange. Solving the steady energy balance gives a temperature rise for each zone; closed-loop heat retention (rho) adds a gain of 1/(1−rho) to intake temperatures. Final component temperatures combine ambient, intake rise, hotspot offsets and power multiplied by thermal resistance, then cap at each part thermal limit.',
          ],
          bullets: [
            'Dust index: unfiltered gap inflow during negative pressure, mapped to 0–100.',
            'Heat retention: a penalty for top-panel intake fans plus low overall exchange.',
            'Exhaust recirculation: hot air blown out by an exhaust fan is pulled straight back in by a nearby intake fan (same panel, or around an in-plane corner), warming that intake air.',
            'Advisor: candidate fan changes are re-simulated and scored on CPU, GPU, RAM and case temperatures, dust and total RPM.',
          ],
        },
        {
          heading: 'What the numbers are not',
          paragraphs: [
            'They are estimates for comparison, not laboratory measurements. Real systems vary with silicon lottery, thermal paste and mounting pressure, fan curves, ambient temperature, dust build-up, case sample variance and GPU or CPU power limits. The models were tuned so that relative comparisons — layout A versus layout B, fan direction, radiator position, adding or removing a fan — behave sensibly, and the verification suite locks those behaviours with hundreds of assertions.',
            'Use the simulator to explore options and spot problems early, then confirm clearances and cooler height or radiator thickness against the official specifications before buying. If you spot a wrong specification, the contact page is the fastest way to get it fixed.',
          ],
        },
      ],
      faqs: [
        {
          q: 'Is the simulator accurate compared to real reviews?',
          a: 'It is in the right ballpark for comparing layouts and often matches the direction and rough size of real-world differences, but it is not a lab measurement. Treat every temperature as an estimate with several degrees of uncertainty.',
        },
        {
          q: 'Why is the CFD only 2D?',
          a: 'A 2D slice can run in real time in any browser, including on CPUs without WebGPU, while still showing the behaviour that matters for fan layout: plumes, recirculation, short circuits and rising heat. The grid also includes a narrow exterior halo around the case, so you can watch exhaust plumes leave the case and nearby intake fans pull that warm air back in. Full 3D CFD is far too heavy for a free instant web tool.',
        },
        {
          q: 'Where does the hardware data come from?',
          a: 'Public manufacturer specification pages and reputable retailer listings, normalised into one schema per category. Specs change and mistakes happen: verify critical clearances with the official documentation, and report any error via the contact page.',
        },
      ],
    },
    'zh-HK': {
      title: '模擬器方法論：2D CFD、四區熱模型與佢嘅限制',
      description: '透明拆解 PC Airflow & Thermal Simulator 背後嘅方法：D2Q9／D2Q5 Lattice-Boltzmann CFD、四區能量平衡、入塵同熱滯留估算，以及呢啲數字唔代表啲咩。',
      lead: 'PC Airflow & Thermal Simulator 係一個瀏覽器工具：冇後端、冇帳戶、冇隱藏實測平台。佢顯示嘅所有嘢都係由公開硬件規格同兩套透明模型即時計算出嚟。呢一頁會解釋兩套模型——包括佢哋答唔到嘅問題。',
      sections: [
        {
          heading: '兩套模型，一個面板',
          paragraphs: [
            '溫度數字（CPU、GPU、RAM、機箱平均）、氣壓狀態、入塵指數、熱滯留率同風扇顧問，嚟自一套為比較而設嘅快速分區熱模型。熱力圖、向量箭咀同粒子，就嚟自即時 2D Lattice-Boltzmann CFD 模擬：支援 WebGPU 時喺 GPU 計，否則自動改用 Web Worker 喺 CPU 計。',
            '兩套模型讀同一批 120 款硬件資料：20 個機箱、20 款散熱器（10 風冷＋10 一體式水冷）、20 款 CPU、20 款 GPU、20 款機箱風扇、20 款電源供應器。所選風扇型號會取代同尺寸（120／140 mm）機箱風扇槽位嘅額定 CFM；160／170 mm 槽位同冷排風扇維持本身額定值。電源廢熱係直流負載（CPU＋GPU＋40 W 平台基線）×（1／效率 − 1）。模型按每款機箱嘅代表性安裝位置，將廢熱排入主艙或直接排出機外。尺寸、空間、冷排安裝位上限、各負載功耗、熱阻、風量同效率等規格，整理自公開嘅官方及零售商資料。',
          ],
        },
        {
          heading: '2D CFD 切片：D2Q9 流場＋D2Q5 溫度場',
          paragraphs: [
            '流場用 D2Q9 Lattice-Boltzmann 方法求解：網格覆蓋機箱內部，再加四周各 12% 機箱高度嘅外部空氣 halo —— WebGPU 總共 180 行，CPU Worker 92 行。每個格仔以單一鬆弛時間趨向局部平衡，同時受風扇噴流、多孔阻力同 Boussinesq 浮力推動。機箱牆身係固體，只喺風扇槽位開通風口；外部 halo 嘅最外圈係開放嘅環境壓力水庫。',
            '溫度係 D2Q5 晶格上嘅被動純量：熱源放喺 GPU 多孔區、風冷塔、冷排或冷頭外圍空氣環，跟住流場對流同擴散。因為網格包埋機箱外面嘅空氣，排風羽流會見到經通風口噴出、喺外面飄散，再被附近入風扇直接吸返入機箱 —— 作為排風熱空氣回吸嘅定性畫面，同分區熱模型嘅數值估算互相配合。就算所有風扇關閉，浮力熱羽流仍然會由頂部同機尾通風口自然排出。',
          ],
          callout: 'CFD 畫面係定性嘅 2D 側視切片（連埋機箱外一小圈空氣 halo）：用嚟睇風向、熱羽流、機箱外回流同熱空氣積聚，唔係 3D 工程級 CFD 軟件。',
        },
        {
          heading: '四區熱模型一分鐘版',
          paragraphs: [
            '每把風扇都有有效 CFM：額定風量 × 轉速比例，再扣面板風阻；同冷排聯動嘅槽位再扣鰭片風阻。之後相鄰短路、機尾對沖、側／前對沖同頂部抽風會再扣減換氣效率（氣流折減因子）。',
            '機箱空氣分為四層：底部、GPU、CPU、頂部。每層之間由淨向上流量、混合項同少量被動換氣連繫；解穩態能量平衡得到各區升溫；閉環熱滯留（ρ）再為進氣溫度加上 1/(1−ρ) 增益。最終零件溫度 = 室溫＋進氣升溫＋熱點偏移＋功耗 × 熱阻，最後以各零件溫度上限封頂。',
          ],
          bullets: [
            '入塵指數：負壓時經無濾網罅隙吸入嘅風量，映射成 0–100。',
            '熱滯留：頂部入風扇懲罰，加上整體換氣不足懲罰。',
            '排風熱空氣回吸：排出機箱嘅熱空氣被附近入風扇（同一面板，或同一平面嘅轉角位）直接吸返入嚟，令進氣升溫。',
            '顧問建議：每個候選風扇改動都會重新模擬，按 CPU、GPU、RAM、機箱溫度、入塵同總轉速評分。',
          ],
        },
        {
          heading: '呢啲數字唔係啲咩',
          paragraphs: [
            '佢哋係用嚟比較嘅估算，唔係實驗室測量。真實系統會受處理器體質、散熱膏同安裝壓力、風扇曲線、室溫、積塵、機箱個體差異同功耗上限影響。模型校準目標係令相對比較——佈局 A 對 B、風扇方向、冷排位置、加減風扇——行為合理，而驗證套件用幾百項 assertion 鎖住呢啲行為。',
            '用模擬器探索唔同選項、及早發現問題，購買前再對照官方規格確認空間、散熱器限高同冷排厚度。如果你發現規格有錯，經「聯絡」頁話我知就最快修正。',
          ],
        },
      ],
      faqs: [
        {
          q: '模擬器同真實評測準唔準？',
          a: '用嚟比較佈局係合理嘅，好多時方向同幅度都近似真實差異，但佢唔係實驗室測量。所有溫度都應該當係有幾度誤差嘅估算。',
        },
        {
          q: '點解 CFD 只有 2D？',
          a: '2D 切片可以喺任何瀏覽器即時運行（包括冇 WebGPU 嘅 CPU），同時展示到風扇佈局最關鍵嘅行為：羽流、回流、短路同上升熱流。網格亦包埋機箱外一小圈 halo，所以排風羽流點樣噴出、再被附近風扇吸返入機箱都睇得到。完整 3D CFD 對免費即時網頁工具嚟講太重。',
        },
        {
          q: '硬件資料邊度嚟？',
          a: '公開嘅官方規格頁同可靠零售商資料，整理成每類一套 schema。規格會變、亦可能有人為錯誤：關鍵空間請以官方文件為準，並經「聯絡」頁回報錯漏。',
        },
      ],
    },
  },
];

export const GUIDES: Guide[] = GUIDES_BASE.map((g) => ({ ...g, ja: GUIDE_TEXT_JA[g.slug], ko: GUIDE_TEXT_KO[g.slug] }));

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
