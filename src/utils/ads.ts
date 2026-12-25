/**
 * Google AdSense loader — only ever called when a valid publisher ID + ad-unit slot are configured
 * AND the visitor has accepted advertising cookies. With the default config no AdSense script is loaded.
 */

const CLIENT_RE = /^ca-pub-\d{10,}$/;

let loadedClient = '';

/** Inject the AdSense loader once per publisher ID. Returns true when the script is present/loaded. */
export function loadAdsenseScript(client: string): boolean {
  if (!CLIENT_RE.test(client) || typeof document === 'undefined') return false;
  if (loadedClient === client) return true;
  try {
    if (document.querySelector(`script[data-pc-adsense="${client}"]`)) {
      loadedClient = client;
      return true;
    }
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    script.setAttribute('data-pc-adsense', client);
    document.head.appendChild(script);
    loadedClient = client;
    return true;
  } catch {
    return false;
  }
}

/** Ask AdSense to fill the <ins class="adsbygoogle"> units currently in the DOM. */
export function requestAdsenseFill(): void {
  if (typeof window === 'undefined') return;
  try {
    const w = window as unknown as { adsbygoogle?: unknown[] };
    w.adsbygoogle = w.adsbygoogle || [];
    w.adsbygoogle.push({});
  } catch {
    /* ads must never break the simulator */
  }
}

/** Test helper: forget which client was loaded (not used by the app). */
export function resetAdsenseLoaderForTests(): void {
  loadedClient = '';
}
