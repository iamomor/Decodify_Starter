# Signal Guide: live hints (this project's AI feature)

Press **H** in levels 1-3 and 1-4. An authored **Guide** hint shows immediately. With live AI configured, an OpenRouter model then *selects* the most helpful authored strategy for the current state and the game shows it as **AI Guide**.

## How it works

| Piece | File | Role |
| --- | --- | --- |
| Authored sections and strategies | `src/guide/sections.ts` | Tile ranges per puzzle, 3 to 5 strategies each (id, cue, text) |
| Pure rules | `src/guide/guide.ts` | Section lookup, offline picker, request validation, provider prompt, reply parsing |
| Game runtime | `src/systems/GuideSystem.ts` | H key, death counts, request cooldown, stale-response guard |
| Browser client | `src/ai/hintClient.ts` | `POST /api/hint`, 7 s timeout, `null` on any failure |
| Server handler | `server/hintHandler.ts` | Validation, throttle, dedupe, OpenRouter call, id check |
| Vercel function | `api/hint.ts` | Thin wrapper over the handler |

The browser sends only: level id, section id, deaths in the section, near-a-relay flag, up to 8 channel states, and up to 3 strategy ids already shown. The server rebuilds the prompt itself from authored data (client text is never forwarded), asks for `{"strategy":"<id>"}`, and returns the id only. The client validates the id against the section again and displays the authored text. A model cannot invent a jump or a control.

Failure behaviour: no key (503), no endpoint (404), timeout, 429, provider error or an id that is not in the section all leave the authored hint on screen. Gameplay and timers never wait for the request. A reply is dropped if the player died, restarted, changed section, started a new request or left the level in the meantime.

## Run without secrets

```bash
npm install
npm run dev      # or: npm run build && npm run preview
```

H shows authored hints. `/api/hint` answers 503 locally (dev server) or 404 (static preview), and the game falls back.

## Run with live AI locally

Copy `.env.example` to `.env.local` and fill in `OPENROUTER_API_KEY`. `OPENROUTER_MODEL` defaults to `openrouter/free`. These are **server-side** names: never prefix them with `VITE_`, which would publish them in the browser bundle. `npm run dev` serves `/api/hint` with the same handler as production.

## Deploy on Vercel

Import the Git repository as a new project, then:

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root directory | repository root |
| Build command | `npm run build` |
| Output directory | `dist` |
| Install command | `npm install` |
| Node.js version | 22.x |

Environment variables (Project Settings, Environment Variables, enter them yourself; all environments you deploy):

| Name | Value |
| --- | --- |
| `OPENROUTER_API_KEY` | your OpenRouter key (mark it Sensitive) |
| `OPENROUTER_MODEL` | `openrouter/free` (optional; must be `openrouter/free` or end in `:free`) |

Redeploy after adding variables. `vercel.json` sets the function's max duration to 10 s.

### Safety limits

- Only `server/hintHandler.ts` reads the key. Only models named `openrouter/free` or ending in `:free` are called; anything else is refused (`paid-model-blocked`) so a typo cannot start billing.
- Request body is capped at 2 KB; level, section, channel names and numbers are validated and clamped; unknown fields are dropped. `max_tokens` is 500 (free routed models may reason before answering, and a smaller budget returned empty replies in the live test), reasoning effort is requested low, and the provider call times out after 8.5 s.
- Same-origin check: a browser request whose `Origin` host differs from the site is refused. This is not authentication.
- Identical situations are answered from a 20 s cache (no second provider call). The client also reuses a hint for the same state and waits 15 s between requests.
- Per client address: at least 3 s apart and 8 per minute. **This counter lives in one serverless instance's memory, so it smooths bursts but is not a global quota.** For a real limit add a Vercel Firewall rate-limit rule on `/api/hint` (Project, Firewall, Add Rule, path equals `/api/hint`, rate limit around 10 requests per minute per IP) or an external store such as Upstash.
- Free OpenRouter models have their own provider rate limits and can be slow or unavailable; that only means authored hints.

## Verify

1. `npm run check` and `npm run test:e2e` (provider mocked with `page.route`; unit tests mock `fetch`).
2. Hosted live check (needs your key in Vercel): open the deployed URL, enter 1-3, press H. You should see `Guide:` immediately and, within a few seconds, `AI Guide:`. In DevTools Network, `/api/hint` returns `{"ok":true,"strategy":"..."}`.
3. Fallback: in DevTools Network, block request URL `*/api/hint`, reload, press H: the `Guide:` hint stays and the game plays on.

Attribution: hints are generated through [OpenRouter](https://openrouter.ai). The app sends `X-Title: Decodify` and an `HTTP-Referer` of its own origin.

---

# Optional AI track (up to +15% bonus): dynamic content

> **How scoring works:** The base game accounts for 100% of the core rubric (`30% Gameplay, 25% Technical, 25% Creativity, 20% Craft`). Shipping a working runtime AI feature (generated levels, NPCs, or dialogue) earns **up to +15% bonus**, provided the game still plays normally when the model is slow, wrong, or offline.

This guide is optional. The base game never imports an AI module and never makes a network request. Everything below is a seam you can wire in when ready.

---

## The rules

1. **The game must be complete without AI.** Hand-authored levels, NPCs, and
   dialogue are the fallback. AI adds variety, never a gate.
2. **Never await a model inside the game loop.** Start the request, keep
   playing, apply the result when it arrives.
3. **Validate everything.** A model can return a ragged map, an unknown entity,
   or prose inside JSON. Treat output as untrusted input.
4. **Keep keys out of git.** Endpoint and key come from `.env.local` (ignored)
   or a proxy you control. Never hardcode them.
5. **Time-box it.** One strong demo beats three half-wired ones.

---

## What the kit already provides

| File                         | What it does                                                          |
| ---------------------------- | --------------------------------------------------------------------- |
| `src/ai/client.ts`           | `ask`, `askJson`, `askLines` for any OpenAI-compatible `/v1` endpoint |
| `.env.example`               | The three variables you copy into `.env.local`                        |
| `vite.config.ts`             | `/llm` dev proxy → `FREELLMAPI_URL` (default `http://localhost:3001`) |
| `src/levels/worlds.ts`       | `registerLevel(level)` + `getLevel(id)` for runtime levels            |
| `src/entities/Npc.ts`        | `setLines(lines)` to replace dialogue after creation                  |
| `src/utils/validateLevel.ts` | `validateLevel()` / `assertValidLevel()` for generated maps           |

Nothing is wired in. You choose the feature.

---

## 1. Set up the gateway

You can use **[FreeLLMAPI](https://freellmapi.co)** ([source](https://github.com/tashfeenahmed/freellmapi), MIT) locally on `http://localhost:3001`, **or** point `.env.local` at any OpenAI-compatible `/v1` endpoint (such as Groq, Gemini's OpenAI-compatible endpoint, or OpenRouter) during development.

### Option A: Local FreeLLMAPI gateway

FreeLLMAPI runs on `http://localhost:3001` by default and exposes:

- dashboard / API root: `http://localhost:3001`
- OpenAI-compatible base URL: `http://localhost:3001/v1`
- model name: `auto` (the router picks a provider)

Follow the FreeLLMAPI README to start it, create a unified API key in its dashboard, then configure `.env.local`:

```bash
cp .env.example .env.local
```

```dotenv
VITE_AI_BASE_URL=/llm/v1
VITE_AI_API_KEY=your-unified-key
VITE_AI_MODEL=auto
FREELLMAPI_URL=http://localhost:3001
```

### Option B: Any OpenAI-compatible `/v1` endpoint

Point `FREELLMAPI_URL` at the provider's base URL (e.g., `https://api.groq.com/openai` or `https://generativelanguage.googleapis.com/v1beta/openai` with `VITE_AI_BASE_URL=/llm`), and set `VITE_AI_API_KEY` and `VITE_AI_MODEL` in `.env.local`. Never commit `.env.local`.

Start the game:

```bash
npm run dev
```

The browser calls `/llm/v1/chat/completions`; Vite forwards it to
`http://localhost:3001/v1/chat/completions`. That avoids CORS without writing a
server.

### Verify in ten seconds

Open the game in the browser, open DevTools → Console, and run:

```js
const r = await fetch('/llm/v1/models');
console.log(r.status, await r.text());
```

`200` means the proxy and gateway agree. If it fails, the problem is the
gateway or the proxy — not your game code.

> **Judges:** point `FREELLMAPI_URL` at your own local gateway. If you use a
> different OpenAI-compatible server, keep the same shape (`/v1/models`,
> `/v1/chat/completions`) and the kit works unchanged.

---

## 2. Call the model

```ts
import { ask, askJson, askLines } from '@/ai/client';

const text = await ask('Write one friendly sentence about jumping.');

const lines = await askLines('Write three short lines for a grumpy shopkeeper.');

const data = await askJson('Return {"title":"..."}', (value): value is { title: string } => {
  return typeof (value as { title?: unknown })?.title === 'string';
});
```

All three return `null` on timeout, CORS, a non-2xx status, an empty reply, or a
JSON parse failure. You never need a `try/catch` at the call site, and a dead
gateway cannot crash the game.

`askLines` strips list markers and blank lines, so `- Hello` becomes `Hello`.

---

## 3. Demo A — dynamic dialogue

**Highest impact for the least code.** The NPC already has fallback lines in
level JSON; the model rewrites them for the current level.

In `src/scenes/GameScene.ts`, after the level is built and groups exist, add:

```ts
import { askLines } from '@/ai/client';
import { Npc } from '@/entities/Npc';

// ...inside create(), after this.level.build() and groups are populated:

const npc = this.groups.npcs.getChildren()[0] as Npc | undefined;
if (npc) {
  void askLines(
    `You are ${npc.npcName}, a character in a 2D platformer called Decodify.
     The player is in "${this.levelDef.name}".
     Write three short lines (max 12 words each) that hint at the level's hazard.
     No quotes, no numbering.`,
  ).then((lines) => {
    if (lines && npc.active) npc.setLines(lines);
  });
}
```

Why this works:

- the level is already playable with the authored lines;
- the request runs in the background, so movement is never blocked;
- if the model fails, the player sees the authored lines and nothing breaks;
- `npc.active` prevents writing to an NPC after a scene restart.

**Make it feel authored, not random:** pass the level name, the theme, and the
NPC's role. A prompt with context is the difference between a demo and a gimmick.

---

## 4. Demo B — generate a level

Generate a **valid `LevelDef`**, validate it, register it, and start it. The
level loader and validator already exist, so this is mostly prompt engineering.

```ts
import { askJson } from '@/ai/client';
import { registerLevel } from '@/levels/worlds';
import { validateLevel } from '@/utils/validateLevel';
import type { LevelDef } from '@/types';

const SYSTEM = `You design levels for a 2D platformer. Return one JSON object only.
Schema:
{
  "id": string, "world": number, "name": string, "theme": "meadow" | "cave" | "dusk",
  "playerStart": { "x": number, "y": number },
  "legend": { "#": "solid", "=": "oneway", "^": "spike", "S": "spring" },
  "map": string[],            // rectangular, same length every row, 40x13
  "objects": { "type": string, "x": number, "y": number, ... }[],
  "hint": string
}
Rules:
- '.' is empty. Every other map character must be in "legend".
- playerStart is a tile coordinate on an empty tile.
- Include exactly one "goal" object, on solid ground, reachable from playerStart.
- 5-10 "coin" objects. 1-3 "enemy.walker" objects on solid ground.
- Coordinates are in tiles (column, row), not pixels.
- No prose. No markdown.`;

const prompt = `Design level "2-1": a gentle introduction to springs, 40x13 tiles.`;

const level = await askJson<LevelDef>(prompt, (value): value is LevelDef => {
  return validateLevel(value, 'generated').errors.length === 0;
});

if (level) {
  registerLevel({ ...level, id: 'ai-2-1', world: 2 });
  this.scene.start(SCENES.GAME, { levelId: 'ai-2-1' });
}
```

Prefer `validateLevel` in the guard over checking a few fields by hand. It
catches ragged rows, unknown legend characters, spawns inside walls, and a
missing goal — the exact failure modes of generated maps.

**Make it a button, not a black box.** A “Generate level” button on level select
with a fixed seed/theme is easier to judge than a level that silently changes.
Show a short “thinking…” state, and keep a hand-authored level one key away.

**Retry once, then fall back.** Models occasionally wrap JSON in fences; the
client strips them. If the first attempt fails validation, ask again with the
validator's error messages appended. After one retry, use a hand-authored level.

---

## 5. Demo C — a generated cast

Combine the seams: generate NPC identities, then place them as real objects.

```ts
interface CastMember {
  name: string;
  role: string;
  lines: string[];
}

const cast = await askJson<CastMember[]>(
  `Create 3 NPCs for "${this.levelDef.name}". Each is { "name", "role", "lines": [3 short lines] }.
   Return a JSON array only.`,
  (value): value is CastMember[] =>
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry?.name === 'string' &&
        typeof entry?.role === 'string' &&
        Array.isArray(entry?.lines) &&
        entry.lines.every((line: unknown) => typeof line === 'string'),
    ),
);
```

Then either:

- populate existing `npc.*` objects with `setLines`, or
- add NPC objects to a level before registering it (see Demo B), or
- register a runtime entity type whose factory closes over the generated cast.

The last one is the most impressive: the cast is not just text, it is part of
the generated level.

---

## 6. Prompting that survives a demo

| Do                                                   | Don't                                           |
| ---------------------------------------------------- | ----------------------------------------------- |
| Give the exact JSON schema and a size (40×13)        | “Make a cool level”                             |
| Name the available entity types                      | Invent types the registry does not know         |
| State tile coordinates explicitly                    | Mix tiles and pixels                            |
| Ask for JSON only, no markdown                       | Accept fenced prose and `JSON.parse` it blindly |
| Keep lines short (≤ 12 words)                        | Ask for paragraphs in a speech bubble           |
| Pass level name/theme/role as context                | Ask for “funny dialogue” with no context        |
| Validate, retry once with the errors, then fall back | Trust the first response                        |

A useful pattern is a **small schema + a concrete example**. One valid sample
level in the system prompt teaches more than a page of adjectives.

---

## 7. Failure behaviour (this is what judges test)

| Failure                     | What should happen                                            |
| --------------------------- | ------------------------------------------------------------- |
| Gateway is not running      | Game loads and plays; AI feature is hidden or shows fallback  |
| Request times out           | Same; `ask` resolves `null` after ~25 s                       |
| Model returns prose         | `askJson` returns `null`; fallback level/dialogue remains     |
| Model returns invalid map   | `validateLevel` rejects it; retry once, then fallback         |
| Player restarts mid-request | Callback checks `npc.active` / scene state before applying    |
| API key missing             | No crash; the gateway returns an error, client returns `null` |

**Demo the failure on purpose.** Turn the gateway off, start the game, and show
that everything still works. That single minute is worth more than a flashy
success case.

---

## 8. Shipping safely

The Vite proxy only exists in `npm run dev`. A production build is static, so:

- **Best:** a tiny serverless function (Vercel/Netlify) that holds the key and
  forwards `/api/llm/*` to your gateway. Point `VITE_AI_BASE_URL` at it.
- **Acceptable for a local demo:** run the gateway on the judging machine and
  keep the dev server. Do not ship a real key in the bundle.
- **Never:** commit `.env.local`, or put a provider key in `import.meta.env`
  with a `VITE_` prefix. Anything `VITE_`-prefixed is public.

`VITE_AI_BASE_URL` is public by design (it is a URL). `VITE_AI_API_KEY` is only
acceptable for a throwaway local key on a machine you control.

---

## 9. Judging checklist

- [ ] Game boots and completes with the gateway **off**.
- [ ] One AI feature visibly changes the game (level, cast, or dialogue).
- [ ] Generated levels pass `validateLevel` before they load.
- [ ] Dialogue lines are short and readable in the speech bubble.
- [ ] The feature is discoverable in under 10 seconds (a button, a sign, a key).
- [ ] No key in git; `.env.local` is ignored.
- [ ] A failed request never blocks movement, pause, restart, or completion.
- [ ] You can explain, in one sentence, what the model decides and what the
      game guarantees.

---

## Troubleshooting

| Symptom                          | Cause                                      | Fix                                                          |
| -------------------------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `fetch('/llm/v1/models')` is 404 | gateway not on `:3001`, or wrong base path | set `FREELLMAPI_URL`; confirm `/v1` is the API root          |
| Browser CORS error               | calling the gateway URL directly           | use `/llm/v1` through the dev proxy                          |
| `401` / `403`                    | missing or wrong unified key               | set `VITE_AI_API_KEY` in `.env.local`, restart `npm run dev` |
| Always `null`                    | gateway down, timeout, or model error      | check the gateway logs; call `/v1/models` first              |
| Level starts then crashes        | invalid LevelDef slipped past validation   | call `validateLevel` in the `askJson` guard                  |
| Dialogue never changes           | request finished after scene restart       | guard with `npc.active`; keep authored fallback lines        |
| Works in dev, not in `dist/`     | no proxy in production                     | add a serverless proxy; never call the gateway directly      |

---

## The one-paragraph version

Run FreeLLMAPI locally, copy `.env.example` to `.env.local`, and the kit can ask
an OpenAI-compatible model for text and JSON. Use `askLines` to rewrite NPC
dialogue, `askJson` + `validateLevel` + `registerLevel` to generate a playable
level, and the same seams to build a cast. Keep authored content as the
fallback, never await inside the game loop, validate every response, and demo
the game with the gateway switched off. That is a real AI bonus feature.
