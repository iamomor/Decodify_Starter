# Decodify: Restore the Signal

**Decodify** is a 2D Phaser 3 + TypeScript platformer built for the **Decode December: Online Preliminary Hackathon**. The Relay Grid across Meadow Grid has gone dark. You run, jump and stomp across four levels, and you restore broken bridges by pulsing signal relays before their timers run out.

- **Hosted build:** <https://decodify-starter-flax.vercel.app/>
- **Repository:** <https://github.com/iamomor/Decodify_Starter> (a fork of the organizers' starter)
- **Original mechanic:** Signal Pulse (relays and timed bridges)
- **Runtime AI feature:** Signal Guide (`H` for a contextual hint, with an authored fallback)

## Contents

1. [Quick start](#quick-start)
2. [Controls](#controls)
3. [What the starter supplied vs. what we added](#what-the-starter-supplied-vs-what-we-added)
4. [Levels](#levels)
5. [Signal Pulse, our original mechanic](#signal-pulse-our-original-mechanic)
6. [Signal Guide, the runtime AI feature](#signal-guide-the-runtime-ai-feature)
7. [Architecture notes for judges](#architecture-notes-for-judges)
8. [Tests and verified results](#tests-and-verified-results)
9. [Credits and licenses](#credits-and-licenses)
10. [Known limitations and unverified items](#known-limitations-and-unverified-items)

## Quick start

Requires **Node 22.12+** (`node -v`). No secrets are needed to build or play.

```bash
npm install
npm run dev        # Vite dev server with hot reload
```

On Windows PowerShell, if `npm` fails with an execution-policy error, use `npm.cmd` or Command Prompt.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev server. Also serves `POST /api/hint` locally (see [Signal Guide](#signal-guide-the-runtime-ai-feature)) |
| `npm run check` | Name check, secret scan (`src/`, `server/`, `api/`), `validate`, `typecheck`, unit tests, `build` |
| `npm run build` | Type-check and build static files into `dist/` |
| `npm run preview` | Serve the production build locally (static: no `/api/hint`) |
| `npm run validate` | Validate every level JSON |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright tests (run `npx playwright install chromium` once). Uses one worker on purpose, see [Tests](#tests-and-verified-results) |
| `npm run format` | Prettier |

On Level Select, press **`U`** to unlock every registered level (judge shortcut, preserved from the starter).

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or Left / Right |
| Jump | `Space`, `W`, `Z`, or Up (hold for a higher jump) |
| **Pulse a signal relay** (new) | `E`, while standing inside a relay's glowing circle |
| **Signal Guide hint** (new) | `H` in levels 1-3 and 1-4 |
| **Mute / unmute sound** (new) | `M` (saved in the browser) |
| **Reduced effects** (new) | `V`: no particles, camera shake or flash (saved; starts on if the OS asks for reduced motion) |
| Pause / resume | `Esc` or `P` |
| Restart level | `R` |
| Unlock all levels (Level Select) | `U` |
| Tuning panel | `~` (backtick) |
| Erase saved progress | `R` twice on the title screen |

A controls strip is shown in the HUD from level 1-1, so `E` and `H` are visible before they are needed. The starter's on-screen touch controls still work for move and jump, but there are no touch buttons for `E` or `H` (see [limitations](#known-limitations-and-unverified-items)).

## What the starter supplied vs. what we added

**Supplied by the organizers' starter** (unchanged in purpose): the Phaser/Vite/TypeScript project, scene flow (Boot, Title, Level Select, Game, HUD, Pause, Result), data-driven level loader and ASCII-map format, entity registry, the player controller (acceleration, variable jump, coyote time, jump buffer), coins, the Walker enemy, springs, spikes, moving platforms, the `npc.keeper` NPC type, procedural art, save system, tuning panel, level validator, the `U` shortcut, the `npm run check` script, levels **1-1** and **1-2**, and the unused `src/ai/client.ts` gateway client.

**Added by us** (this repository's commits on top of the starter):

| Area | What we added |
| :--- | :--- |
| Mechanic | **Signal Pulse**: relays and timed bridges linked by channel, with warning and grace states (`src/systems/SignalNetwork.ts`, `SignalSystem.ts`, `src/entities/SignalRelay.ts`, `SignalBridge.ts`) |
| Levels | **1-3 Signal Garden** and **1-4 Broken Relay** (`src/levels/world1/`) |
| Runtime AI | **Signal Guide** (`src/guide/`, `src/systems/GuideSystem.ts`, `src/ai/hintClient.ts`, `server/hintHandler.ts`, `api/hint.ts`) |
| Movement fixes | Wall clamp in `Player.ts` so jumping while pressed against a wall keeps full height; springs always launch at full power (previously a player not holding jump got about 40% and could be trapped in a pit) |
| Feedback and accessibility | Synthesized sound effects (`src/systems/Audio.ts`, no audio files), `M` mute and `V` reduced effects (`src/systems/Settings.ts`), relay range ring and countdowns, HUD controls strip, camera look-ahead toward the facing side |
| Identity | Signal-restoration story, new subtitle, "Meadow Grid" world name, SIGNAL RESTORED / SIGNAL LOST result screens, shared `◈` mark and relay cyan across HUD and NPC labels, starter "workshop" wording removed |
| Tooling | Level validator rules for relay/bridge channels, extra unit and browser tests, secret scan extended to `server/` and `api/`, Playwright pinned to one worker, Vercel config |

The NPCs in our levels use the starter's `npc.keeper` type with our own authored dialogue. We did not use or ship the tutorial `Bouncer` or `Gem` examples. The starter's demo PNGs in `public/assets/` are not loaded by the game.

An AI coding assistant was used while building this project, as the hackathon rules allow. Contributor of record in git: Md Omor.

## Levels

| ID | Name | Theme / size | Role |
| :--- | :--- | :--- | :--- |
| 1-1 | First Steps | starter | Starter level, kept as is |
| 1-2 | The Toolkit | starter | Starter level; only the hint and NPC text changed to point toward relays |
| **1-3** | **Signal Garden** | meadow, 80x15 | Teaches Signal Pulse |
| **1-4** | **Broken Relay** | cave, 84x18 | Combines Signal Pulse with hazards, a moving platform and springs |

**1-3 Signal Garden** introduces the mechanic in four steps:
1. *First trench*: relay `▲ A` powers a 6-tile bridge for 12 s. The far side is a step up, so the trench cannot be bypassed but is safe to fall into.
2. *Optional stash*: relay `■ C` (6 s) powers a walkway to a one-way island with 7 coins.
3. *Long crossing*: relay `● B` (7 s, 1.2 s warning) powers a 7-tile bridge.
4. *Final bridges*: one `◆ D` channel powers two bridges with two relays, a pillar hop between them, and a Walker before the goal.

**1-4 Broken Relay** raises the stakes:
1. *The ascent*: relays `▲ A` and `● B` sit on blocks that rise two rows each; pits have a spring at the bottom so a fall is recoverable.
2. *Spiked island*: relay `■ C` (5 s) powers a bridge to an island with a spike, then a moving platform carries you to the far block.
3. *Staircase finale*: `◆ D` (8 s) powers two stair bridges; a second relay on the middle block lets you refresh the timer; a spring on the stair floor lifts you back.

**How they differ from tutorial examples:** the tutorial challenges add a standalone entity or enemy. Our levels are built around one rule system: the player must read a timer, position inside a relay's range, pulse, and cross before expiry. 1-3 teaches (safe first use, then a tighter timer, an optional risk/reward route, then one channel driving two bridges). 1-4 combines the same rule with spikes, a moving platform and recovery springs. Level data is checked by `npm run validate` and by `tests/unit/levels.test.ts` (placement on solid ground, channel pairing, registered object types).

## Signal Pulse, our original mechanic

Relays and bridges are linked only by a `channel` string in level JSON.

- Stand inside a relay's glowing circle (default range 96 px) and press **`E`**. The nearest eligible relay (one that has bridges on its channel) fires.
- Every bridge on that channel switches on for the relay's `duration` (default 6 s). Pulsing again resets the timer to full, never adds to it.
- States: **off** (hollow outline, `OFF`), **on** (solid, with seconds left and a shrinking bar), **warning** (red blinking label and `!` for the last `warnMs`, default 1.5 s), **grace** (yellow `GRACE: step off`: if you are standing on the bridge when time runs out it stays until you step off, so you are never dropped mid-step).
- Every channel has a symbol and a letter (`▲ A`, `● B`, `■ C`, `◆ D`), so state is never shown by colour alone. Relays also show a countdown, because the bridge may be off-screen.
- A bridge collides only on its top face, and its collision is enabled exactly when it is visible. Pausing freezes the timers (they use scene time, not wall-clock timers). Restart and death rebuild the state from scratch. Leaving a level removes the `E` listener.
- Authoring example (`src/content/index.ts` registers both types):

```json
{ "type": "signal.relay",  "x": 9,  "y": 10, "channel": "A", "duration": 12000, "range": 96 }
{ "type": "signal.bridge", "x": 12, "y": 11, "channel": "A", "w": 6 }
```

The rules live in a Phaser-free class (`SignalNetwork`), so they are unit-tested without a browser.

## Signal Guide, the runtime AI feature

Press **`H`** in 1-3 or 1-4.

1. **Guide (immediate, offline).** The game finds the current puzzle section from the player's tile column (authored ranges in `src/guide/sections.ts`) and shows an authored hint picked from its state: a bridge about to expire, standing inside a relay's range with nothing powered, repeated deaths, or the section's opening advice. It avoids repeating the hint it just showed.
2. **AI Guide (optional, contextual).** In the background the game sends a small snapshot to our own `POST /api/hint`: level id, section id, deaths in the section, whether the player is in a relay's range, up to 8 channel states with seconds left, and up to 3 hint ids already shown. A server function builds the prompt from authored data and asks a free OpenRouter model to **choose one id** from that section's 3 to 5 authored strategies. The client checks the returned id against the section again and shows the matching authored text as `AI Guide:`. The model never writes the text, so it cannot invent a jump or a control.
3. **Contextual** means both the offline pick and the model's choice depend on live state (relay timers, range, deaths, what was already shown), not just the level name.
4. After 2 deaths in one section, the game shows "Stuck here? Press H for a hint." It sends nothing until `H` is pressed.

**Failure behaviour.** With no key, no endpoint, a timeout (9.5 s client, 8.5 s server), a 4xx/5xx or 429, a provider error, or an id that is not in the section, the `Guide:` hint simply stays. Gameplay and timers never wait for the request. A reply is discarded if the player died, restarted, changed section, asked again, or left the level while it was in flight. The client waits 15 s between requests and backs off after a failure.

**Server safeguards** (`server/hintHandler.ts`): body capped at 2 KB; level, section, channel and number fields validated and clamped; unknown fields dropped; same-origin check; 200 output tokens; reasoning disabled; only `openrouter/free` or `:free` models are allowed (anything else is refused, not billed); 20 s dedupe cache; per-client spacing (3 s) and 8 per minute. That counter lives in one serverless instance, so it smooths bursts but **is not a global quota**; use a Vercel Firewall rate-limit rule for a real limit.

**Where `/api/hint` exists**

| Environment | Behaviour |
| :--- | :--- |
| `npm run dev` | A small Vite plugin serves the same handler; with no key it answers 503 and the game keeps `Guide:` |
| `npm run preview` / any static host | No `/api` route: 404, game keeps `Guide:` |
| Vercel (hosted demo) | `api/hint.ts` runs the handler with server environment variables |

The starter's `/llm` dev proxy and `src/ai/client.ts` are still in the repo but are not used by the game.

**Private configuration (placeholders only).** Copy `.env.example` to `.env.local` (git-ignored) or set these in your host's environment settings. Never prefix them with `VITE_`.

```dotenv
OPENROUTER_API_KEY=your-key-here
OPENROUTER_MODEL=openrouter/free
```

Vercel settings used for the hosted demo: framework preset Vite, build command `npm run build`, output directory `dist`, Node 22.x, the two variables above, then redeploy. `vercel.json` sets the function's max duration to 10 s. More detail and the Firewall suggestion are in [docs/AI.md](docs/AI.md).

Hints are generated through [OpenRouter](https://openrouter.ai); the app sends `X-Title: Decodify` and its own origin as `HTTP-Referer`.

## Architecture notes for judges

**Level data to HUD**

```text
world1/*.json (ASCII map + legend + objects)
  -> levels/worlds.ts (registered, ordered, progression + U unlock)
  -> LevelManager (tiles -> static bodies; spawnObjects converts tile coords to pixels)
  -> core/Registry factories in content/index.ts ("signal.relay", "signal.bridge", coin, walker ...)
  -> SignalRelay / SignalBridge register themselves with SignalSystem
  -> SignalNetwork (pure state: off / on / warning / grace, timers, nearest relay)
  -> SignalSystem.update(delta) each frame: sets bridge visuals AND collision from the same state
  -> core/EventBus ('toast', 'settings:changed', lives/coins/score) -> HudScene
```

**Game snapshot to hint**

```text
GuideSystem: section from tile column + SignalSystem.snapshot() + death count
  -> hintClient POST /api/hint (background; 9.5 s timeout)
  -> server: validate + clamp, origin check, dedupe, throttle, free-model check
  -> prompt built from authored strategies only -> OpenRouter -> parse a strategy id
  -> client: id must belong to the current section, and nothing may have changed since sending
  -> "AI Guide: <authored text>"   otherwise keep "Guide: <authored text>"
```

Pure, shared, unit-tested modules: `src/systems/SignalNetwork.ts`, `src/guide/guide.ts`, `src/guide/sections.ts`, `server/hintHandler.ts` (these use relative imports so the Vercel function and the game share them).

## Tests and verified results

Last full run on commit `fc0d5b1` (README edited afterwards):

| Check | Result |
| :--- | :--- |
| `npm run check` | Pass: 4 levels valid, 0 warnings; 76 unit tests in 9 files; build succeeds |
| `npm run test:e2e` (1 worker, headless Chromium, local build) | 35 passed, 0 failed |

What the tests cover (and what they do not):

- **Unit (76):** Signal Pulse rules (channel matching, nearest relay, expiry, grace, reactivation, reset), level validity and placement, Guide section data, offline picker, request validation, model-reply parsing, the `/api/hint` handler with a **mocked** provider (no key, paid model blocked, invalid output, throttle, dedupe), settings persistence, and a silent audio engine without a browser.
- **E2E, movement and mechanic (16):** wall jumps on both sides, seam running, bridge crossing, platform-edge landing, tap vs held jump, springs, moving platforms, and Signal Pulse state after pause, restart, death and re-entry (one `E` listener, no extra window keydown listeners). When the two movement fixes were temporarily reverted, four of these tests (both wall jumps and both spring tests) failed.
- **E2E, polish (6):** runs with no `AudioContext`, `M` and `V` persistence, the "no relay in range" message, particles gone under `V`, HUD text inside the viewport, and 5 restarts plus pauses plus menu round trips with no errors.
- **E2E, Signal Guide (11):** the provider is **mocked** here: immediate `Guide:` then `AI Guide:`, selection following state, missing or blocked endpoint, invalid ids and statuses, stale replies after a section change, death, restart or leaving, and the stuck offer sending no request.
- **E2E, progression:** 1-1 to 1-4 results, unlocks, lives, game over and retry are tested by teleporting to each goal. **This is a tested transition, not a completed playthrough.** Earlier in development a key-press bot finished 1-3 and 1-4 end to end, but it was not re-run on the final revision, and no run, bot or human, finished 1-1 or 1-2 by playing them.
- **Hosted build, checked with headless Chromium on 8 Dec 2026:** the title and tab say Decodify; `U` unlocked 1-1 to 1-4 on a fresh profile; in 1-3, `H` showed `Guide:` immediately, then a real `POST /api/hint` returned HTTP 200 `{"ok":true,"strategy":"press-e"}` shown as `AI Guide:`. In earlier hosted runs 1-3 returned `cross-now`, 1-4 returned `stair-pulse`, and one run returned `provider-error` (the free model sometimes errors or is slow; the authored hint stays). With `/api/hint` blocked and a fresh load, `Guide:` stayed and the player moved 177 px.
- **Secrets:** a search of tracked files, all git history and the hosted JavaScript bundle found no key patterns; the only tracked env file is `.env.example` with blank placeholders.

The Playwright config uses one worker because these tests depend on real-time physics and one test failed under parallel CPU load.

## Credits and licenses

- **Organizers' starter** ("Decodify Starter", Forkship): project scaffold, levels 1-1 and 1-2, and the systems listed above. The repository contains no separate license file for the starter; its use here is under the hackathon rules.
- **[Phaser](https://phaser.io) 3.90** (MIT): game engine.
- **[Vite](https://vite.dev)** (MIT), **[TypeScript](https://www.typescriptlang.org)** (Apache-2.0), **[Vitest](https://vitest.dev)** (MIT), **[Playwright](https://playwright.dev)** (Apache-2.0), **tsx** (MIT), **Prettier** (MIT): tooling.
- **[OpenRouter](https://openrouter.ai)**: model gateway for Signal Guide (free models only). Hint text itself is authored by us.
- **Hosting:** Vercel.
- **Art and sound:** all art is generated in code (canvas textures, `src/core/textures.ts`) and all sound effects are synthesized with the Web Audio API (`src/systems/Audio.ts`). No external image, audio or font files are bundled; text uses the system "Trebuchet MS" / monospace stacks.

## Known limitations and unverified items

- **Human playtesting is pending.** Difficulty and timer comfort in 1-3 and 1-4 (first trench, final bridges, spiked island and moving platform, staircase finale) are unverified. The sound effects have not been listened to by a person.
- **Deployed commit:** GitHub shows a successful Vercel deployment for `fc0d5b1`; which deployment the production domain serves was not confirmed in the Vercel dashboard.
- **Live AI depends on a free model.** It can be slow, return `provider-error`, or choose a generic strategy (for example, a general staircase hint while standing at the middle relay). The authored hint is always shown first.
- **Throttling is best effort** (per serverless instance); there is no global quota unless a Firewall rule is added.
- **No touch buttons for `E` or `H`.**
- **No music and no checkpoints.** Lives and game-over reset only through Level Select or Retry (starter behaviour).
- The wall clamp and spring change are guarded by browser tests only; there is no Phaser-free unit test for them.
- `npm run build` warns about a roughly 1.24 MB JavaScript chunk (Phaser); it is a warning, not an error.
- The `npm run check` secret scan looks for common key patterns in `src/`, `server/` and `api/`; it is not a full secret-scanning tool.
