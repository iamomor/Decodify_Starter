# Decodify submission checklist

Status legend: **Done** (verified) · **Partial** · **Missing** · **Unverified**.
Last audit: 2026-12-08, branch `main`, base commit `0e229a9`.

Baseline evidence: `npm ci` then `npm run check` → `[PASS] All submission checks passed` (identity, secret scan, validate, typecheck, 25 unit tests, build). Build emits one 1.24 MB chunk warning (not an error).

| Req | Requirement | Status | Location | Evidence | Remaining work |
| --- | --- | --- | --- | --- | --- |
| R1 | Keep the name "Decodify" | Done | `src/scenes/BootScene.ts` (TitleScene), `index.html`, `README.md` line 1, `package.json` name | `npm run check` identity step passes. README heading is `# Decodify: ...`; package name is `decodify-starter` | Re-run check after every edit. Replace the title subtitle "a platformer starter kit" and footer "Workshop build 0.1" |
| R2 | Playable end to end, no crashes | Partial | `GameScene`, `src/levels/worlds.ts` | `npm run test:e2e`: 18 pass (smoke + `tests/e2e/regression.spec.ts`: wall/spring/platform/relay lifecycle, 1-1 to 1-4 progression by goal teleport, game over, retry). Key-event bot cleared 1-3 and 1-4 | Human playthrough of 1-1 to 1-4 (pacing unverified) |
| R3 | At least 2 new levels | Done | `src/levels/world1/1-3.json` (Signal Garden), `1-4.json` (Broken Relay); registered in `src/levels/worlds.ts` | `npm run validate`: 4 levels, 0 warnings; `tests/unit/levels.test.ts`; U unlock and clear-to-unlock checked in browser | Playtest feel by hand |
| R4 | At least 1 original mechanic | Done | Signal Pulse: `src/systems/SignalNetwork.ts`, `SignalSystem.ts`, `src/entities/SignalRelay.ts`, `SignalBridge.ts`; registered in `src/content/index.ts` | 14 unit tests in `tests/unit/signalNetwork.test.ts`; browser-verified | none |
| R5 | Polish: feel, sound, visuals, HUD, dialogue, progression | Partial (sound, HUD, identity, effects done; see below) | Player feel exists (`src/entities/Player.ts`: accel, variable jump, coyote, buffer). Particles and camera shake in `GameScene` | `npm run check` 50 unit tests; `tests/e2e/polish.spec.ts` (no-AudioContext run, M/V, reduced fx, HUD bounds, 5 restarts + pause + menu trips with no leaked handlers). Sound itself was not heard by a human. No checkpoints | Done: synthesized audio (`Audio.ts`), M mute and V reduced effects (`Settings.ts`), relay range ring and countdowns, HUD controls strip, signal-restoration identity. Left: music, checkpoints, README rewrite (R6) |
| R6 | README: levels, mechanics, controls, credits, offline AI | Missing | `README.md` is still the starter README | Starter text only | Rewrite after features land. Credit Phaser and any asset or AI service |
| R7 | Clean repo, check passes, 2–5 min video | Partial | `npm run check` passes; `.gitignore` covers `.env*` (except `.env.example`) and `node_modules` | Check output above; `git check-ignore` confirms `.env.local` ignored. Working tree clean | Record the video (40% gameplay, 30% architecture, 20% AI + offline proof, 10% close). Prepare slides |
| AI | Runtime AI bonus with offline fallback | Done (live verified on hosted build) | Signal Guide: `src/guide/*`, `src/systems/GuideSystem.ts`, `src/ai/hintClient.ts`, `server/hintHandler.ts`, `api/hint.ts`; hosted at https://decodify-starter-flax.vercel.app/ | Hosted: 1-3 and 1-4 `H` gave `Guide:` at once, then real `/api/hint` 200 `cross-now` (1-3) and `stair-pulse` (1-4) shown as `AI Guide:`; blocked endpoint kept `Guide:` and the level stayed playable. Earlier fixes needed: reasoning disabled in the request (the routed model otherwise returned empty replies). Unit + mocked e2e tests cover selection, invalid output, stale replies | Prompt 6: full Playwright run on the final revision. Free model occasionally times out (falls back). Rotate any key pasted in chat |

## Persistent constraints

| # | Constraint | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Keep Decodify on title, tab, README, package | Done | check identity step |
| 2 | `U` on Level Select unlocks every registered level | Unverified | Code in `LevelSelectScene.ts` calls `save.unlockAll`; confirm it covers new levels after adding them |
| 3 | Playable from Level 1 to the final added level | Unverified | Needs playthrough |
| 4 | No hardcoded credentials; no committed `.env.local` or `node_modules` | Done (so far) | Secret scan passes (scans `src/` only); gitignore verified |
| 5 | AI never blocks offline gameplay | Unverified | Client returns `null`; no caller yet |
| 6 | Attribution for external assets and libraries | Missing | README credits section not written yet |
| 7 | No unchanged Bouncer/Gem tutorial examples | Done (so far) | No such entities exist in `src/entities/` |
| 8 | Validators, tests, checks not weakened | Done | No edits made to them |
| 9 | Existing architecture preserved | Done | No source edits made in this audit |

## Known gaps to keep in mind

- Starter wording still on screen: title subtitle, footer, and the level 1-2 NPC line "Welcome to the workshop!".
- Lives and score carry across levels; HUD assumes 3 lives.
- `npm run check` skips e2e tests and scans only `src/` for key patterns.
- Rulebook PDF and the submission screenshot are untracked in the main checkout (`D:\Decodify_Starter\docs`) and absent from this worktree.
