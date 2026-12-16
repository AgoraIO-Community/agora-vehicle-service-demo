# Agora Auto Service Advisor Demo

## 1. What you build

An English voice and click demo for fictional Harborline Auto Service in Boston. Collect the year, make, model and one symptom. Return a cited US manual passage or offer a shop appointment.

## 2. Prerequisites

Use Node.js 24 and pnpm 9.15.9. Click-only intake needs no credentials. Live voice requires an Agora Conversational AI project. The manual lookup needs outbound HTTPS to Mazda USA. Use a dedicated Cal.com demo calendar for availability.

## 3. Configure the app

Copy [env.local.example](env.local.example) to `.env.local`. See the [configuration table](README.md#service-configuration). Keep booking writes disabled for normal testing. Use one local process or configure `REDIS_URL` on every instance for shared sessions. Vercel requires shared sessions for the service API. Set a public HTTPS origin for voice tools.

## 4. Run the app

```sh
pnpm install --frozen-lockfile
pnpm run dev --port 3213
```

Open [localhost](http://localhost:3213). Choose **Use without voice** or **Talk to a service advisor** with microphone permission. The voice session ends after ten minutes.

## 5. Try a conversation

- “My 2023 Mazda CX-5 has a low washer fluid warning.” Check the manual link and excerpt. Correct the year to 2022 and verify the source clears.
- “My 2023 Mazda3 rattles over bumps.” Choose general inspection. Check a date, select an opening and change it. Use only demo contact details for a review. Confirm only against the local test transport.
- “My brakes failed.” Expect brief safety advice and professional or roadside help.

## 6. Understand the boundary

Only the three listed US manuals and low washer-fluid guidance are indexed. There is no diagnosis, recall lookup, repair estimate, dispatch, appointment history, cancellation or rescheduling. Do not provide VIN, plate, history or payment details. Appointment length describes the event. A review never reserves a slot. An unresolved result requires checking with the shop before trying again.

## 7. Customize the scenario

Change [catalog and samples](lib/scenario-knowledge.ts), [reviewed source matching](lib/vehicle-guidance.ts), [instructions](lib/agent-config.ts) and [UI copy](lib/presentation.ts) together. Keep provider mapping and validation in [cal-provider.ts](lib/cal-provider.ts). See [architecture](ARCHITECTURE.md) for state and recovery limits.

## 8. Verify

Run `pnpm run check:redis` with a local Redis 6+ executable to test cross-process replay and recovery with simulated Cal. Run `pnpm run verify` for offline tests and a production build. The existing doctor expects nonempty Agora settings in `.env.local`. CI uses synthetic placeholders strictly for local checks. Run `pnpm run check:manuals` for real read-only manual retrieval. With the app on 127.0.0.1 port 3213 and Chrome installed, `pnpm run check:ui` drives both viewports against the real handler in the test process with network responses simulated. Screenshots go to `docs/evidence/`.

Check real Cal availability separately with writes disabled. For live voice, check the browser, matching tool results, RTM updates, screen selections, spoken read-back, captions, interruption and hang-up in one call. A passing build or mocked transport cannot verify those services.
