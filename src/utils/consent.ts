/**
 * Advertising-cookie consent persistence (client-side only, no cookies).
 * Only relevant when AdSense is configured; with the default config nothing is stored.
 */

export type AdsConsent = 'granted' | 'denied' | null;

export const ADS_CONSENT_KEY = 'pc-airflow-consent-ads';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readAdsConsent(): AdsConsent {
  try {
    const value = storage()?.getItem(ADS_CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

export function writeAdsConsent(value: 'granted' | 'denied'): void {
  try {
    storage()?.setItem(ADS_CONSENT_KEY, value);
  } catch {
    /* storage unavailable (private mode etc.) */
  }
}

export function clearAdsConsent(): void {
  try {
    storage()?.removeItem(ADS_CONSENT_KEY);
  } catch {
    /* ignore */
  }
}
