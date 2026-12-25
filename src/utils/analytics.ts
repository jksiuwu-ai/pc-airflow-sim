import { ANALYTICS_ENDPOINT, CF_BEACON_TOKEN, SITE_URL } from '../config/site';

/**
 * Tiny, provider-agnostic analytics helper.
 *
 * By default nothing leaves the browser. When enabled, events are forwarded to whichever sinks exist:
 *   - window.dataLayer   (Google Tag Manager / GA4)
 *   - window.plausible   (Plausible)
 *   - window.umami       (Umami)
 *   - CF_BEACON_TOKEN    (Cloudflare Web Analytics, cookieless beacon loaded from src/config/site.ts)
 *   - ANALYTICS_ENDPOINT (optional first-party collector: POST { event, props, path, ts } via sendBeacon)
 *   - window.__pcAirflowEvents keeps the last 100 events in memory (used by E2E tests).
 *
 * No personal data is ever collected; props are flat primitive values only.
 */

export type AnalyticsProps = Record<string, string | number | boolean | undefined>;

export interface TrackedEvent {
  event: string;
  props: AnalyticsProps;
  ts: number;
}

interface TrackerWindow extends Window {
  dataLayer?: Array<Record<string, unknown>>;
  plausible?: (event: string, options?: { props?: AnalyticsProps }) => void;
  umami?: { track: (event: string, props?: AnalyticsProps) => void };
  __pcAirflowEvents?: TrackedEvent[];
}

let started = false;

/** The Cloudflare beacon is only injected on the deployed production host (SITE_URL) — never on localhost/preview. */
function isProductionHost(): boolean {
  try {
    const expected = new URL(SITE_URL).hostname.toLowerCase();
    const current = typeof window !== 'undefined' && window.location ? window.location.hostname.toLowerCase() : '';
    return current === expected;
  } catch {
    return false;
  }
}

/** Load the optional Cloudflare Web Analytics beacon once (no-op when no token is configured or off-host). */
export function initAnalytics(): void {
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return;
  started = true;
  const w = window as TrackerWindow;
  w.dataLayer = w.dataLayer || [];
  w.__pcAirflowEvents = w.__pcAirflowEvents || [];
  if (CF_BEACON_TOKEN && isProductionHost()) {
    try {
      const script = document.createElement('script');
      script.defer = true;
      script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
      script.setAttribute('data-cf-beacon', JSON.stringify({ token: CF_BEACON_TOKEN }));
      script.setAttribute('data-pc-beacon', 'cloudflare');
      document.head.appendChild(script);
    } catch {
      /* analytics must never break the app */
    }
  }
}

/** Test helper: allow initAnalytics() to run again (not used by the app). */
export function resetAnalyticsForTests(): void {
  started = false;
}

/** Record an anonymous product event. Safe to call from anywhere — never throws. */
export function track(event: string, props: AnalyticsProps = {}): void {
  if (typeof window === 'undefined') return;
  const w = window as TrackerWindow;
  const clean: AnalyticsProps = {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) clean[key] = value;
  }
  try {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event, ...clean });
    w.__pcAirflowEvents = w.__pcAirflowEvents || [];
    w.__pcAirflowEvents.push({ event, props: clean, ts: Date.now() });
    if (w.__pcAirflowEvents.length > 100) w.__pcAirflowEvents.shift();
    if (typeof w.plausible === 'function') w.plausible(event, { props: clean });
    if (w.umami && typeof w.umami.track === 'function') w.umami.track(event, clean);
    if (ANALYTICS_ENDPOINT) {
      const payload = JSON.stringify({ event, props: clean, path: window.location.pathname, ts: Date.now() });
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(ANALYTICS_ENDPOINT, new Blob([payload], { type: 'application/json' }));
      } else {
        void fetch(ANALYTICS_ENDPOINT, {
          method: 'POST',
          body: payload,
          keepalive: true,
          headers: { 'content-type': 'application/json' },
        }).catch(() => undefined);
      }
    }
    if (typeof w.dispatchEvent === 'function') {
      w.dispatchEvent(new CustomEvent('pcairflow:track', { detail: { event, props: clean } }));
    }
  } catch {
    /* analytics must never break the app */
  }
}

/** Copy of the in-memory event buffer (useful for debugging / E2E assertions). */
export function getTrackedEvents(): TrackedEvent[] {
  if (typeof window === 'undefined') return [];
  return [...(((window as TrackerWindow).__pcAirflowEvents) ?? [])];
}
