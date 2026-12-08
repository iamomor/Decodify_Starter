import type { HintRequest } from '../guide/guide';

/** Short on purpose: the authored hint is already on screen while this runs. */
export const HINT_TIMEOUT_MS = 7000;

export type HintFetch = (request: HintRequest) => Promise<string | null>;

/**
 * POST the bounded game state to our own /api/hint. Resolves to the strategy
 * id the server chose, or `null` on any failure (no endpoint, offline,
 * timeout, bad status, bad JSON). Callers still validate the id.
 */
export const requestHint: HintFetch = async (request) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HINT_TIMEOUT_MS);
  try {
    const response = await fetch('/api/hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const strategy = (data as { ok?: unknown; strategy?: unknown } | null)?.strategy;
    return (data as { ok?: unknown })?.ok === true && typeof strategy === 'string' ? strategy : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};
