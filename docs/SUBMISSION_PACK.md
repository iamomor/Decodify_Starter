# Decodify submission pack

Prepared 8 Dec 2026. This file is a working document: project text, slide content, the demo script, and what to show on screen. Nothing here is a recording, a slide file, or an upload.

## 1. Title and summary

**Title:** Decodify: Restore the Signal

**Summary (about 60 words):** Decodify is a Phaser 3 + TypeScript platformer. The Relay Grid has gone dark, and you restore it by pulsing signal relays to power timed bridges. Our original mechanic, Signal Pulse, drives two new levels (1-3 Signal Garden, 1-4 Broken Relay). Signal Guide, our runtime AI feature, gives an immediate authored hint on `H`, then lets a free model pick the best authored hint for your situation, with an offline fallback.

**Links:** repository <https://github.com/iamomor/Decodify_Starter> (branch `main`), hosted build <https://decodify-starter-flax.vercel.app/> (optional).

## 2. Four-slide deck (exact content)

No slide file has been generated. Paste this into any slide tool (16:9, dark background, one accent colour `#7ef2d0`).

**Slide 1: Concept**
- Title: *Decodify: Restore the Signal*
- The Relay Grid across Meadow Grid has gone dark. Run, jump, stomp, and relight the bridges.
- Built on the organizers' Phaser 3 + TypeScript starter; kept the name, the `U` judge shortcut, the architecture.
- Visual: title screen screenshot (DECODIFY, hero, story line).

**Slide 2: Original mechanic and levels**
- **Signal Pulse:** stand in a relay's circle, press `E`; every bridge on that channel switches on for a timer.
- Off, on, warning (red blink), grace ("step off": a bridge never drops you mid-step). Symbols and letters (`▲ A`, `● B`, `■ C`, `◆ D`), not colour alone.
- **1-3 Signal Garden** teaches it: first trench (12 s), optional stash, tighter crossing (7 s), one channel powering two bridges.
- **1-4 Broken Relay** combines it with spikes, a moving platform, recovery springs, and a staircase finale.
- Visual: screenshot of a powered bridge with countdown and relay range ring.

**Slide 3: Architecture and AI**
- Level JSON -> registered entities -> `SignalNetwork` (pure state) -> HUD and events.
- **Signal Guide:** game snapshot -> `POST /api/hint` -> server validates, throttles, asks a free OpenRouter model to choose an id from authored strategies -> client re-validates -> `AI Guide:` or keep `Guide:`.
- The model chooses; it never writes the hint. Key is server-side only. No key, offline, timeout, bad output: authored hint stays, gameplay never waits.

**Slide 4: Verification and contribution**
- `npm run check`: 4 levels valid, 76 unit tests, build OK. Playwright: 35 passed (1 worker).
- Hosted build: real `/api/hint` 200 -> `AI Guide`; endpoint blocked -> `Guide` stays, player still moves.
- Our work: Signal Pulse, levels 1-3 and 1-4, Signal Guide, movement fixes, sound, accessibility toggles (`M`, `V`), tests, docs. Starter: scaffold, levels 1-1 and 1-2, engine systems.
- Honest gaps: human playtest pending; sound not yet heard by a person; free model can be slow.

## 3. Four-minute demo script

Rehearse once first. Pacing of 1-3 and 1-4 has not been hand-played, so check the route before recording. On Level Select, press `U` so you can jump straight to 1-3 and 1-4.

**0:00-0:20 Title and concept**
- Show the title screen. Say: "Decodify. The Relay Grid has gone dark; you restore it with Signal Pulse."
- Show the browser tab title and press Enter to reach Level Select; press `U`.

**0:20-1:50 Gameplay, both new levels (about 45 s each)**
- *1-3 Signal Garden:* walk to relay `▲ A`, point out the range circle and `[E] Pulse`; press `E`; show the countdown on the bridge and relay; cross. Show a `●` or `◆` bridge with the red warning blink and the grace state if you can do it naturally. Mention the optional coin stash.
- *1-4 Broken Relay:* the relays on rising blocks; fall into a pit and bounce out on the spring; the spiked island and the moving platform; the staircase with the middle relay refreshing the timer.
- Press `Esc` once to show the pause screen with `M` and `V` state.

**1:50-2:40 Key code and tests** (see section 4 for the exact spots)
- `src/content/index.ts` registry entries for `signal.relay` and `signal.bridge`, then a relay and bridge in `src/levels/world1/1-3.json`.
- `SignalNetwork.ts`: the pure state rules; mention it is unit-tested without a browser.
- Terminal: show test names or the last `npm run check` result (do not claim more than you ran).
- `src/guide/sections.ts` (authored strategies) and `server/hintHandler.ts` (validation and free-model guard).

**2:40-3:30 Live AI hint, then fallback**
- Open the hosted build, enter 1-3, press `H`. Say: "Guide appears immediately from authored data." Wait for `AI Guide:`. If the free model is slow or errors, say so plainly and show that `Guide:` stays; wait 15 s and press `H` again.
- Open DevTools, Network tab, show the `/api/hint` request and its response (status and strategy id, nothing else).
- Block the request (right-click the request, Block request URL, or the Network request blocking panel for `*/api/hint`), reload, press `H`: `Guide:` stays. Hold the right arrow to show the player still moves.

**3:30-4:00 Results and contribution**
- Terminal: `npm run check` ends with `[PASS] All submission checks passed.` (run it live or show a recording of the run).
- Say: "We added Signal Pulse, two levels, Signal Guide, sound and accessibility options, and the tests. The starter supplied the engine scaffold and levels 1-1 and 1-2. Gaps: human playtesting and the free model's reliability."

## 4. Exact files and code sections to show

| Segment | File | What to point at |
| :--- | :--- | :--- |
| Registry | `src/content/index.ts:63` and `:72` | `registerEntity('signal.relay'...)`, `registerEntity('signal.bridge'...)` |
| Level data | `src/levels/world1/1-3.json` (relay at `"type": "signal.relay"` near line 47, bridge near line 54) | channel, duration, `w` |
| Mechanic state | `src/systems/SignalNetwork.ts:115` `nearestRelay`, `:133` `activate`, `:153` `update` | reset-to-full on reactivation, off/on/warning/grace |
| Glue and snapshot | `src/systems/SignalSystem.ts:61` `update`, `:81` `snapshot` | visuals and collision from one state; AI snapshot |
| Bridge rendering | `src/entities/SignalBridge.ts:95` `render` | collision enabled exactly when visible |
| Movement fix | `src/entities/Player.ts:135` `clampToWalls`, `:173` `springBounce` | optional, 10 seconds |
| Guide rules | `src/guide/guide.ts:65` `localStrategy`, `:95` `parseHintRequest`, `:161` `parseStrategyId` | offline picker, validation, id check |
| Authored hints | `src/guide/sections.ts` | per-section strategy list |
| Guide runtime | `src/systems/GuideSystem.ts:126` `hint`, `:162` `askModel` (stale guard at `:171`) | background request, stale reply rejected |
| Server | `server/hintHandler.ts:104` `handleHint`, `:65` `isFreeModel` | validation, free-model guard, no key means 503 |
| Tests | `tests/unit/signalNetwork.test.ts`, `tests/unit/guide.test.ts`, `tests/unit/hintHandler.test.ts`, `tests/e2e/regression.spec.ts`, `tests/e2e/guide.spec.ts` (`stale responses are rejected`, line 146) | names of tests |

Line numbers are as of the final commit; if you edit these files, re-check them.
