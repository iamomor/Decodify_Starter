# Decodify final submission checklist

Status legend: **Done** (verified, evidence given) / **Partial** / **Pending** (a human action) / **Unverified**.
Last updated 8 Dec 2026. Repository: <https://github.com/iamomor/Decodify_Starter>, branch `main`.

| Req | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| R1 | Keep the name "Decodify" | Done | `npm run check` identity step; title screen, tab title, README heading, `package.json`; hosted build title checked |
| R2 | Playable from level 1 to the final level, no crashes | **Partial** | Playwright progression test 1-1 to 1-4 by goal teleport; earlier key-bot runs finished 1-3 and 1-4 (not re-run on the final revision); nobody has played 1-1 and 1-2 through. Human playthrough pending |
| R3 | At least 2 new levels | Done | 1-3 Signal Garden, 1-4 Broken Relay; `npm run validate`: 4 levels, 0 warnings |
| R4 | At least 1 original mechanic | Done | Signal Pulse; 14 unit tests plus browser tests for pause, restart, death, re-entry |
| R5 | Polish: sound, HUD, dialogue, feedback | Done, with one gap | Synthesized sound, `M` and `V`, HUD strip, relay range and countdowns, identity text. The sound effects have not been listened to by a person |
| R6 | README: levels, mechanics, controls, credits, AI, offline fallback | Done | `README.md` |
| R7 | Clean repository | Done | 100 tracked files; no `.env*` except `.env.example`, no `node_modules`, `dist`, `test-results` or `.claude` tracked; no key patterns in files or history |
| R7 | `npm run check` passes | Done | Final run: identity pass, secret scan pass, 4 levels valid, 76 of 76 unit tests, build OK (1.24 MB chunk warning only) |
| R7 | 2 to 5 minute video | **Pending (human)** | Script ready in `docs/SUBMISSION_PACK.md`. Not recorded, not uploaded |
| R7 | Brief slides | **Pending (human)** | Exact four-slide content in `docs/SUBMISSION_PACK.md`. No slide file generated |
| AI | Runtime AI with offline fallback | Done | Signal Guide; live `/api/hint` 200 on the hosted build and `AI Guide:` shown; blocked endpoint keeps `Guide:` and the player moves. Free model can be slow or error |
| Live | Hosted deployment (optional) | Done, caveat | <https://decodify-starter-flax.vercel.app/>; GitHub shows a successful Vercel deployment for the checked commit; which deployment the production domain serves was not confirmed in the dashboard |

## Constraints

| Constraint | Status |
| --- | --- |
| `U` on Level Select unlocks every registered level | Done: checked on the hosted build (1-1 to 1-4 unlocked from a fresh profile) |
| No credentials in code, no `.env.local` committed | Done: scans of tracked files, all history and the hosted bundle found nothing |
| AI never blocks offline play | Done: authored hint first; tested with endpoint missing, blocked, invalid and stale |
| Attribution for libraries and services | Done: README credits |
| Tutorial `Bouncer` / `Gem` not used unchanged | Done: not present |
| Validators and tests not weakened | Done |

## Remaining human actions

1. Hand-play 1-1 to 1-4 in order; note anything unfair or too tight (pacing is unverified).
2. Listen to the sound effects; check volume and `M`.
3. Confirm in the Vercel dashboard that Production serves the latest `main` commit.
4. Rotate the OpenRouter key that was pasted into a chat, then update `OPENROUTER_API_KEY` in Vercel.
5. Record the 2 to 5 minute video (script in `docs/SUBMISSION_PACK.md`) and upload it where the submission form asks.
6. Build the four slides from `docs/SUBMISSION_PACK.md`.
7. Check the submission form: which URL it wants (repository, branch, hosted URL), and submit.
