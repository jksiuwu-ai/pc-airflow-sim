import { CONTACT_EMAIL } from './site';

/**
 * Monetization configuration — everything is OFF by default.
 *
 * Nothing in this file is secret: affiliate URLs, the AdSense publisher ID and ad-unit slot IDs
 * are all public in the built page. Fill in real values and push to switch each slot on:
 *
 *   1. Affiliate card (right-hand panel): paste https URLs into AFFILIATE_OFFERS.
 *      Any slot with an empty / non-https URL stays hidden.
 *   2. Google AdSense (footer + result panel): set ADSENSE_CLIENT and ADSENSE_SLOTS.
 *      Ads are only requested after the visitor accepts the consent banner.
 *   3. While no AdSense unit is active, the footer shows a labelled house banner that opens a
 *      sponsorship e-mail to CONTACT_EMAIL.
 */

export type AffiliateOfferId = 'fans' | 'aio' | 'air';
export type AdSlotId = 'footer' | 'result';

export interface AffiliateOffer {
  /** Affiliate URL (https only). Leave empty to hide this offer. */
  url: string;
  /** Optional merchant label override; otherwise derived from the URL hostname. */
  merchant?: string;
}

/** Affiliate offers shown in the "Recommended cooling upgrades" card (clearly labelled as sponsored). */
export const AFFILIATE_OFFERS: Record<AffiliateOfferId, AffiliateOffer> = {
  // High-static-pressure 120 mm fans → affiliate.item1.*
  fans: { url: '', merchant: '' },
  // Slim 240 / 360 AIO → affiliate.item2.*
  aio: { url: '', merchant: '' },
  // Low-profile air cooler → affiliate.item3.*
  air: { url: '', merchant: '' },
};

/** Maps an offer id to the existing translation keys `affiliate.item{n}.name/desc`. */
export const AFFILIATE_ITEM_INDEX: Record<AffiliateOfferId, 1 | 2 | 3> = { fans: 1, aio: 2, air: 3 };
export const AFFILIATE_OFFER_IDS: readonly AffiliateOfferId[] = ['fans', 'aio', 'air'];

/** Google AdSense publisher ID, e.g. 'ca-pub-1234567890123456'. Empty = no ads.
 *  The publisher ID is pub-9393102477320524 (AdSense review pending — public/ads.txt is already in place).
 *  Fill in ADSENSE_CLIENT + the two slot IDs once AdSense is approved and the ad units exist. */
export const ADSENSE_CLIENT = '';

/** AdSense ad-unit slot IDs (digits from AdSense → Ads → By ad unit). Empty = placement off. */
export const ADSENSE_SLOTS: Record<AdSlotId, string> = {
  footer: '',
  result: '',
};

/** Show the "sponsor this slot" house banner in the footer whenever no AdSense unit is displayed. */
export const HOUSE_AD_ENABLED = true;

export interface ActiveAffiliateOffer {
  id: AffiliateOfferId;
  item: 1 | 2 | 3;
  url: string;
  merchant: string;
}

/** Lower-case hostname without `www.` for https URLs; empty string for anything else. */
export function merchantFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return '';
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Active affiliate offers in fixed display order: https URLs only, with a safe merchant label. */
export function getActiveAffiliateOffers(
  offers: Record<AffiliateOfferId, AffiliateOffer> = AFFILIATE_OFFERS,
): ActiveAffiliateOffer[] {
  const out: ActiveAffiliateOffer[] = [];
  for (const id of AFFILIATE_OFFER_IDS) {
    const offer = offers[id];
    if (!offer) continue;
    const host = merchantFromUrl(offer.url);
    if (!host) continue;
    out.push({
      id,
      item: AFFILIATE_ITEM_INDEX[id],
      url: offer.url,
      merchant: (offer.merchant ?? '').trim() || host,
    });
  }
  return out;
}

const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,}$/;
const ADSENSE_SLOT_RE = /^\d{6,}$/;

export function isAdsenseSlotConfigured(
  slot: AdSlotId,
  client: string = ADSENSE_CLIENT,
  slots: Record<AdSlotId, string> = ADSENSE_SLOTS,
): boolean {
  return ADSENSE_CLIENT_RE.test(client) && ADSENSE_SLOT_RE.test(slots[slot] ?? '');
}

export function isAdsenseConfigured(
  client: string = ADSENSE_CLIENT,
  slots: Record<AdSlotId, string> = ADSENSE_SLOTS,
): boolean {
  return (['footer', 'result'] as const).some((slot) => isAdsenseSlotConfigured(slot, client, slots));
}

export type AdPlacement = 'adsense' | 'house' | 'none';

/**
 * Decide what a placement renders:
 *   - a real AdSense unit only when the unit is configured AND the visitor granted ad consent;
 *   - otherwise the house banner in the footer (when HOUSE_AD_ENABLED);
 *   - otherwise nothing.
 */
export function resolveAdPlacement(
  slot: AdSlotId,
  adsGranted: boolean,
  opts: { client?: string; slots?: Record<AdSlotId, string>; house?: boolean } = {},
): AdPlacement {
  const client = opts.client ?? ADSENSE_CLIENT;
  const slots = opts.slots ?? ADSENSE_SLOTS;
  if (adsGranted && isAdsenseSlotConfigured(slot, client, slots)) return 'adsense';
  if (slot === 'footer' && (opts.house ?? HOUSE_AD_ENABLED)) return 'house';
  return 'none';
}

/** mailto: link used by the footer house banner. */
export function sponsorshipMailto(email: string = CONTACT_EMAIL): string {
  const subject = encodeURIComponent('Sponsorship enquiry — PC Airflow & Thermal Simulator (pc-airflow-sim-a7b.pages.dev)');
  return `mailto:${email}?subject=${subject}`;
}
