import type { HardwareData } from '../data';
import { sanitizeConfig } from '../engine/build';
import type { SimConfig } from '../types/hardware';

/**
 * Auto-save of the visitor's build in this browser (localStorage, no account / no backend).
 *
 * - Key: `pc-airflow-config-v1` stores the sanitized SimConfig (hardware IDs, fans, AIO mount /
 *   direction / RPM, ambient, load, glass-top mode, air direction).
 * - A shared URL hash (`#v=1&…`) always takes precedence when the page is opened; otherwise the
 *   saved build is restored on the next visit.
 * - Every read passes through sanitizeConfig(), so stale IDs or malformed fields can never crash
 *   the app — they simply fall back to valid defaults.
 */
export const SAVED_CONFIG_KEY = 'pc-airflow-config-v1';

/** Restore the saved build, or null when nothing valid is stored / storage is unavailable. */
export function readSavedConfig(data: HardwareData): SimConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SAVED_CONFIG_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return sanitizeConfig(parsed as Partial<SimConfig>, data);
  } catch {
    return null;
  }
}

/** Persist the current build. Best effort: silently ignores blocked / full storage. */
export function writeSavedConfig(config: SimConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SAVED_CONFIG_KEY, JSON.stringify(config));
  } catch {
    /* storage unavailable (private mode, quota exceeded) */
  }
}

/** Remove the saved build (used by tests / future "reset" actions). */
export function clearSavedConfig(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(SAVED_CONFIG_KEY);
  } catch {
    /* ignore */
  }
}
