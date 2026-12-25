/**
 * Purchase links for the currently selected hardware — rendered by SelectedPartsCard as a full-width
 * "Shop the selected parts" section at the very bottom of the simulator page (above the footer).
 *
 * Monetization rules (see README):
 *   - Amazon Associates link: https://www.amazon.com/dp/<ASIN>?tag=<trackingId> when the exact
 *     model has been verified on amazon.com (HARDWARE_OFFERS below);
 *   - otherwise a tagged Amazon search link for that exact model:
 *     https://www.amazon.com/s?k=<model name>&tag=<trackingId>;
 *   - the tracking ID is public (it appears in every affiliate URL); leave it empty to disable
 *     every purchase link (the card is not rendered).
 *
 * Links are purely informational: they never change thermal numbers, diagnostics or advisor rankings.
 */

export type HardwareOfferCategory = 'case' | 'cooler' | 'cpu' | 'gpu' | 'fan' | 'psu';

export const AMAZON_MARKETPLACE = 'www.amazon.com';
/** Amazon Associates tracking ID (public). Empty string = selected-parts purchase card disabled. */
export const AMAZON_TRACKING_ID = 'pcairflowsim-20';
/** Shown as "via {merchant}" on each row. */
export const AMAZON_MERCHANT = 'amazon.com';

export interface HardwareOfferEntry {
  /** Amazon.com ASIN (10 letters/digits) of the exact product; verified via Amazon search. */
  asin?: string;
}

/**
 * Verified Amazon.com ASINs keyed by hardware category + hardware database id.
 * Anything missing or invalid falls back to a tagged Amazon search link for the model name.
 */
export const HARDWARE_OFFERS: Record<HardwareOfferCategory, Record<string, HardwareOfferEntry>> = {
  // Cases — exact model / colour listing on amazon.com (models without a listing fall back to a tagged search).
  case: {
    lian_li_o11_vision_compact: { asin: 'B0DJPV8XG3' },
    antec_c5_argb: { asin: 'B0CWSV3JQR' },
    hyte_y70: { asin: 'B0DKW889MJ' },
    nzxt_h6_flow: { asin: 'B0C89G9QDK' },
    fractal_design_north: { asin: 'B09V8HNWW9' },
    lian_li_lancool_217: { asin: 'B0DWF95QP7' },
    corsair_3500x: { asin: 'B0CZV1KPXL' },
    montech_king_95_pro: { asin: 'B0CN95G1YL' },
    lian_li_a3_matx: { asin: 'B0D5GYY364' },
    lian_li_o11_dynamic_evo_xl: { asin: 'B0CHM7L2V7' },
    nzxt_h7_flow_2024: { asin: 'B0CV4RYKLF' },
    phanteks_nv7: { asin: 'B0BYQXVG4M' },
    coolermaster_td500_mesh_v2: { asin: 'B0BP4B8QX3' },
    asus_prime_ap201: { asin: 'B0B99HTD3B' },
    montech_air_903_max: { asin: 'B0CB26ZFKV' },
    fractal_design_north_xl: { asin: 'B0CJCJ3ZZB' },
    // Tagged search fallback (no exact Amazon.com listing found): phanteks_xt_pro_ultra, corsair_6500x,
    // lian_li_lancool_216, corsair_4000d_airflow.
  },
  // CPU coolers — exact air cooler / AIO listing on amazon.com.
  cooler: {
    thermalright_ps120_se: { asin: 'B0BNDTJVPL' },
    thermalright_pa120_se: { asin: 'B09LGY38L4' },
    noctua_nh_d15_g2: { asin: 'B0D5B6MXJF' },
    bequiet_dark_rock_pro_5: { asin: 'B0CJY3DYQ3' },
    lian_li_hydroshift_360: { asin: 'B0D83QQWDD' },
    corsair_titan_360_rx: { asin: 'B0D6BCSFNC' },
    noctua_nh_d15: { asin: 'B00L7UZMAK' },
    thermalright_ps120_evo: { asin: 'B0CL9W968Y' },
    bequiet_dark_rock_elite: { asin: 'B0CJY2QS2W' },
    scythe_fuma_3: { asin: 'B0CGZHQ223' },
    coolermaster_masterliquid_360_atmos: { asin: 'B0CK57N22Q' },
    thermaltake_th360_v2_argb: { asin: 'B0CCXHZBSV' },
    // Tagged search fallback (not listed / superseded on amazon.com): deepcool_ak400, arctic_lf3_360,
    // nzxt_kraken_elite_360, arctic_lf3_240, idcooling_se214_xt, arctic_lf3_420,
    // corsair_nautilus_360_rs, bequiet_pure_loop_2_280.
  },
  // CPUs — boxed retail processors sold on amazon.com.
  cpu: {
    amd_9800x3d: { asin: 'B0DKFMSMYK' },
    amd_9950x3d: { asin: 'B0DVZSG8D5' },
    amd_7800x3d: { asin: 'B0BTZB7F88' },
    amd_9700x: { asin: 'B0D6NMDNNX' },
    amd_9600x: { asin: 'B0D6NN6TM7' },
    amd_9950x: { asin: 'B0D6NNRBGP' },
    intel_ultra9_285k: { asin: 'B0DFKC99VL' },
    intel_ultra7_265k: { asin: 'B0DFK2MH2D' },
    intel_i9_14900k: { asin: 'B0CGJDKLB8' },
    intel_ultra5_245k: { asin: 'B0HNW281B2' },
    amd_7950x3d: { asin: 'B0BTRH9MNS' },
    amd_7950x: { asin: 'B0BBHD5D8Y' },
    amd_7900x: { asin: 'B0BBJ59WJ4' },
    amd_7700x: { asin: 'B0BBHHT8LY' },
    amd_7600x: { asin: 'B0BBJDS62N' },
    amd_8700g: { asin: 'B0CQ4JBKW3' },
    intel_i9_13900k: { asin: 'B0BCF54SR1' },
    intel_i7_14700k: { asin: 'B0CGJ41C9W' },
    intel_i5_13600k: { asin: 'B0BCDR9M33' },
    intel_i5_14600k: { asin: 'B0CHBGVFHP' },
  },
  // Graphics cards — NVIDIA Founders Edition where sold on amazon.com, otherwise a major AIB card of the
  // same GPU model (the simulator item is the GPU series).
  gpu: {
    rtx_5090: { asin: 'B0DS2X13PH' },
    rtx_5080: { asin: 'B0DYVCGVK4' },
    rtx_5070_ti: { asin: 'B0DXL7GSYC' },
    rtx_5070: { asin: 'B0DS6V1YSY' },
    rtx_5060_ti_16g: { asin: 'B0F7WB6LSH' },
    rtx_4090: { asin: 'B09YCLG5PB' },
    rtx_4070_super: { asin: 'B0CT8LQZ47' },
    rx_9070_xt: { asin: 'B0DS2QG2KW' },
    rx_9070: { asin: 'B0DTTKCTRD' },
    rx_9060_xt_16g: { asin: 'B0FLHBFFX4' },
    rtx_4080_super: { asin: 'B0CVNM2LBK' },
    rtx_4070_ti_super: { asin: 'B0CSK87B4R' },
    rtx_4070: { asin: 'B0C3SPXZJ8' },
    rtx_4060_ti_8g: { asin: 'B0CVPHDLTD' },
    rtx_3080: { asin: 'B09J1QCT9Y' },
    rx_7900_xtx: { asin: 'B0BTPK5J68' },
    rx_7800_xt: { asin: 'B0DCPBWGPD' },
    rx_7600: { asin: 'B0C59RVD98' },
    intel_arc_b580: { asin: 'B0DW9GXBGD' },
    // Tagged search fallback: intel_arc_a770 (16GB model not listed; only an 8GB variant is on amazon.com).
  },
  // Case fans — exact single-fan listing on amazon.com where verified via Amazon search; otherwise tagged search.
  fan: {
    noctua_nf_a12x25_pwm: { asin: 'B07C5VG64V' },
    noctua_nf_p12_redux_1700_pwm: { asin: 'B07CG2PGY6' },
    lian_li_uni_fan_sl_inf_120: { asin: 'B0B4SJ9S8B' },
    corsair_af120_elite: { asin: 'B09XR9LF5N' },
    thermalright_tl_c12c_s: { asin: 'B0BRPMTPBK' },
    nzxt_f120_rgb_duo: { asin: 'B0BS1WQSR5' },
    // Tagged search fallback (no exact single-fan listing found on amazon.com): arctic_p12_pwm_pst,
    // arctic_p12_max, lian_li_uni_fan_tl_120, corsair_ql120, phanteks_d30_120,
    // bequiet_silent_wings_4_120, bequiet_light_wings_120, coolermaster_mf120_halo,
    // noctua_nf_a14_pwm, arctic_p14_pwm_pst, lian_li_uni_fan_tl_140, bequiet_silent_wings_4_140,
    // phanteks_m25_140_gen2, thermaltake_swafan_ex14.
  },
  // Power supplies — exact retail listing on amazon.com where verified via Amazon search; otherwise tagged search.
  psu: {
    corsair_rm1000x: { asin: 'B0DJ1M9C62' },
    corsair_rm850x: { asin: 'B0FLFGG1CC' },
    seasonic_focus_gx_850: { asin: 'B0DLFMTX12' },
    bequiet_dark_power_13_1000w: { asin: 'B0BS91Y54H' },
    superflower_leadex_vii_xg_850: { asin: 'B0CYTVTW83' },
    superflower_leadex_vii_xg_1000: { asin: 'B0CYTJ5YLS' },
    msi_mpg_a850g_pcie5: { asin: 'B0B4345YV7' },
    msi_mag_a750gl_pcie5: { asin: 'B0CC3QBGDL' },
    asus_tuf_gaming_850w_gold: { asin: 'B0BK541686' },
    thermaltake_toughpower_gf3_850w: { asin: 'B0BF3YF9KY' },
    coolermaster_mwe_gold_850_v2: { asin: 'B08M9M6DB9' },
    nzxt_c850_gold_2024: { asin: 'B0D1VDTX8B' },
    // Tagged search fallback (exact model not listed on amazon.com — only a different variant / wattage was found):
    // corsair_hx1200i (2025 ATX 3.1 variant), seasonic_prime_tx_1000 (TX-1300 / TX-1600 only),
    // seasonic_vertex_px_850 (PX-1000 / PX-1200 only), bequiet_straight_power_12_1000w (marketplace listing without price),
    // bequiet_pure_power_12_m_850w, asus_rog_thor_1200p2 (Platinum III only), lian_li_edge_1200w (Platinum V2 / Gold variants),
    // fractal_design_ion_plus_2_platinum_860w (Ion 3 Gold only).
  },
};

export interface SelectedPartOffer {
  category: HardwareOfferCategory;
  hardwareId: string;
  /** Hardware display name from the database (also used for the fallback search query). */
  name: string;
  /** Full https affiliate URL (product page or tagged search). */
  url: string;
  /** Display merchant label, e.g. `amazon.com`. */
  merchant: string;
  /** `product` = verified ASIN product page; `search` = tagged Amazon search fallback. */
  kind: 'product' | 'search';
  /** Present only for direct product links. */
  asin?: string;
}

/** 10-character Amazon ASIN: letters (upper-case) and digits. */
const ASIN_RE = /^[A-Z0-9]{10}$/;
/** Associates tracking IDs look like `storename-20`; reject whitespace / URL metacharacters. */
const TRACKING_ID_RE = /^[A-Za-z0-9-]{3,40}$/;

export interface OfferBuildOptions {
  /** Override the tracking ID (tests / future settings); defaults to AMAZON_TRACKING_ID. */
  trackingId?: string;
  /** Override the ASIN map (tests); defaults to HARDWARE_OFFERS. */
  offers?: Record<HardwareOfferCategory, Record<string, HardwareOfferEntry>>;
  /** Override the marketplace host; defaults to AMAZON_MARKETPLACE. */
  marketplace?: string;
}

/**
 * Build the affiliate link for one selected hardware item.
 * Returns `null` when the tracking ID is empty/invalid (feature off) or the name is blank.
 * Hybrid behaviour: verified ASIN → product page; otherwise → tagged Amazon search for the model.
 */
export function buildSelectedPartOffer(
  category: HardwareOfferCategory,
  hardwareId: string,
  name: string,
  options: OfferBuildOptions = {},
): SelectedPartOffer | null {
  const trackingId = (options.trackingId ?? AMAZON_TRACKING_ID).trim();
  if (!trackingId || !TRACKING_ID_RE.test(trackingId)) return null;
  const trimmedName = name.trim();
  if (!trimmedName) return null;

  const offers = options.offers ?? HARDWARE_OFFERS;
  const marketplace = (options.marketplace ?? AMAZON_MARKETPLACE).trim();
  if (!/^[A-Za-z0-9.-]+$/.test(marketplace)) return null;
  const merchant = marketplace.replace(/^www\./i, '').toLowerCase();
  const tag = encodeURIComponent(trackingId);
  const asinRaw = offers[category]?.[hardwareId]?.asin;
  const asin = typeof asinRaw === 'string' ? asinRaw.trim().toUpperCase() : '';

  if (asin && ASIN_RE.test(asin)) {
    return {
      category,
      hardwareId,
      name: trimmedName,
      url: `https://${marketplace}/dp/${asin}?tag=${tag}`,
      merchant,
      kind: 'product',
      asin,
    };
  }

  return {
    category,
    hardwareId,
    name: trimmedName,
    url: `https://${marketplace}/s?k=${encodeURIComponent(trimmedName)}&tag=${tag}`,
    merchant,
    kind: 'search',
  };
}

/** Build the offers for the currently selected build (case, cooler, CPU, GPU, fan, PSU) in display order. */
export function buildSelectedBuildOffers(
  parts: Array<{ category: HardwareOfferCategory; id: string; name: string }>,
  options: OfferBuildOptions = {},
): SelectedPartOffer[] {
  const out: SelectedPartOffer[] = [];
  for (const part of parts) {
    const offer = buildSelectedPartOffer(part.category, part.id, part.name, options);
    if (offer) out.push(offer);
  }
  return out;
}
