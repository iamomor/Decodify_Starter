import {
  buildMessages,
  parseHintRequest,
  parseStrategyId,
  sectionById,
  stateSignature,
} from '../src/guide/guide.js';

/**
 * POST /api/hint core. Deliberately framework-free (Web `Request`/`Response`)
 * so the Vercel function, the Vite dev server and the unit tests share it.
 *
 * Only this file touches the provider key, and only via server environment
 * variables. The browser sends bounded game state and gets back a strategy id
 * from the authored list; it never receives provider text.
 *
 * Throttling here is best effort: the counters live in one serverless
 * instance's memory, so they smooth bursts but are NOT a global quota. For a
 * real limit use a Vercel Firewall rate-limit rule (see docs/AI.md).
 */

export interface HintEnv {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
}

export interface HintDeps {
  env: HintEnv;
  fetch: typeof fetch;
  now: () => number;
}

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_MODEL = 'openrouter/free';
export const LIMITS = {
  bodyBytes: 2048,
  /** Room for a short reasoning preamble before the one-line answer. */
  maxTokens: 500,
  providerTimeoutMs: 8500,
  /** Minimum time between requests from one client address. */
  minGapMs: 3000,
  /** Requests per client address per minute. */
  perMinute: 8,
  cacheTtlMs: 20_000,
  cacheSize: 200,
  clientsTracked: 500,
};

type Reason =
  | 'not-configured'
  | 'paid-model-blocked'
  | 'bad-request'
  | 'forbidden'
  | 'throttled'
  | 'provider-error'
  | 'invalid-output';

function reply(status: number, body: { ok: true; strategy: string; cached?: boolean } | { ok: false; reason: Reason }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** Only free models, so a typo or a changed env var cannot start billing. */
export function isFreeModel(model: string): boolean {
  return model === 'openrouter/free' || /^[\w.-]+\/[\w.:-]+:free$/.test(model);
}

const clients = new Map<string, number[]>();
const cache = new Map<string, { strategy: string; at: number }>();

/** Tests only. */
export function resetHintState(): void {
  clients.clear();
  cache.clear();
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] ?? request.headers.get('x-real-ip') ?? 'unknown').trim().slice(0, 64);
}

function throttled(key: string, now: number): boolean {
  const recent = (clients.get(key) ?? []).filter((t) => now - t < 60_000);
  const blocked =
    recent.length >= LIMITS.perMinute || (recent.length > 0 && now - recent[recent.length - 1] < LIMITS.minGapMs);
  if (!blocked) recent.push(now);
  clients.delete(key);
  clients.set(key, recent);
  if (clients.size > LIMITS.clientsTracked) clients.delete(clients.keys().next().value as string);
  return blocked;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export async function handleHint(request: Request, deps: HintDeps): Promise<Response> {
  if (request.method !== 'POST') return reply(405, { ok: false, reason: 'bad-request' });
  if (!sameOrigin(request)) return reply(403, { ok: false, reason: 'forbidden' });

  const apiKey = deps.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return reply(503, { ok: false, reason: 'not-configured' });
  const model = deps.env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL;
  if (!isFreeModel(model)) return reply(503, { ok: false, reason: 'paid-model-blocked' });

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > LIMITS.bodyBytes) return reply(400, { ok: false, reason: 'bad-request' });
  const text = await request.text();
  if (text.length > LIMITS.bodyBytes) return reply(400, { ok: false, reason: 'bad-request' });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, reason: 'bad-request' });
  }
  const parsed = parseHintRequest(raw);
  const section = parsed && sectionById(parsed.levelId, parsed.sectionId);
  if (!parsed || !section) return reply(400, { ok: false, reason: 'bad-request' });

  const now = deps.now();
  const cacheKey = `${stateSignature(parsed.sectionId, parsed.state)}|${parsed.levelId}|${parsed.shown.join(',')}`;
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < LIMITS.cacheTtlMs) return reply(200, { ok: true, strategy: hit.strategy, cached: true });

  if (throttled(clientKey(request), now)) return reply(429, { ok: false, reason: 'throttled' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMITS.providerTimeoutMs);
  try {
    const response = await deps.fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        // OpenRouter app attribution.
        'HTTP-Referer': new URL(request.url).origin,
        'X-Title': 'Decodify',
      },
      body: JSON.stringify({
        model,
        messages: buildMessages(section, parsed),
        max_tokens: LIMITS.maxTokens,
        temperature: 0.2,
        reasoning: { enabled: false },
      }),
      signal: controller.signal,
    });
    if (!response.ok) return reply(200, { ok: false, reason: 'provider-error' });

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    const strategy = parseStrategyId(data.choices?.[0]?.message?.content, section);
    if (!strategy) {
      // Short, secret-free snippet for the deployment logs.
      console.warn('hint invalid-output', JSON.stringify(data.choices?.[0]?.message?.content ?? null)?.slice(0, 200));
      // TEMP-DIAG: remove after diagnosis.
      const m = data.choices?.[0] as any;
      return new Response(JSON.stringify({ ok: false, reason: 'invalid-output', diag: { model: (data as any).model, fin: m?.finish_reason, content: String(m?.message?.content ?? null).slice(0, 160), rlen: String(m?.message?.reasoning ?? '').length } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    cache.set(cacheKey, { strategy, at: now });
    if (cache.size > LIMITS.cacheSize) cache.delete(cache.keys().next().value as string);
    return reply(200, { ok: true, strategy });
  } catch {
    return reply(200, { ok: false, reason: 'provider-error' });
  } finally {
    clearTimeout(timer);
  }
}

/** The production wiring: real fetch, real clock, server environment. */
export function handleHintFromEnv(request: Request): Promise<Response> {
  return handleHint(request, {
    env: { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY, OPENROUTER_MODEL: process.env.OPENROUTER_MODEL },
    fetch,
    now: Date.now,
  });
}
