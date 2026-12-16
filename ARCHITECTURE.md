# Auto Service Advisor architecture

## Voice and screen

RTC still carries audio. RTM carries transcripts, agent events and service change notifications. The shared token, invite, renewal, stop and ten-minute session lifecycle remain in place. [LandingPage](components/LandingPage.tsx) mounts the [service panel](components/ServicePanel.tsx) alongside the visualizer, current speaker caption and voice dock. The Inspector keeps the existing call timeline. **Use without voice** starts an independent browser session.

The [invite route](app/api/invite-agent/route.ts) creates an opaque browser capability and a separate tool capability, each bound to the same short-lived session. An explicit HTTPS origin enables the three lookup [tools](lib/agent-tools.ts). The session’s booking flag controls both the [prompt](lib/agent-config.ts) and registration of the review and confirmation tools. Without an origin, calls can still discuss the fictional shop and use the screen independently.

| Tool | Server action |
| --- | --- |
| search_vehicle_guidance | Replace intake, discard previous choices and look up one matching manual |
| list_service_options | Read the catalog, hours and current state |
| find_service_slots | Map one catalog service to its event and replace the time offer |
| prepare_service_booking | Select an offered ID, request contact if missing and recheck the opening before review |
| confirm_service_booking | Handle a decision about the current review, consuming it before any POST |

The [route](app/api/service/route.ts) identifies the audience from the token. [RTM notifications](lib/service-events.ts) carry only the public session ID and revision. The browser reads the private snapshot on entry, a validated RTM notification, reconnect, return to the tab, a completed turn, explicit refresh or offer expiry. When RTM REST notifications are unavailable, entering speaking or listening also triggers a read. Nearby events share one request. Stale responses cannot replace newer revisions. There is no periodic snapshot request. Committed clicks use [sendText](lib/service-client.ts) with APPEND priority to update model context. A sync failure warns the caller. Transcripts never trigger writes.

## Retrieval and safety

[Guidance](lib/vehicle-guidance.ts) indexes three US manuals by exact year, make and model. An English low washer-fluid request selects one fixed HTTPS URL. The GET allows no redirect, has a 4.5 second deadline and reads at most 96 KiB. Year, model, market, title and reviewed sentences must match. The response uses only those fixed sentences. Free-form HTML, scripts and instructions cannot become model instructions or tool inputs. Changes to Mazda markup may disable a match. Unsupported cars, unrelated symptoms or failed retrieval offer a shop visit without a substitute procedure. The safety prompt prioritizes professional help, with a small fallback for obvious dangers entered on screen. This is not a diagnostic system.

## New sessions and shared capacity

[Admission](lib/session-limits.ts) runs before the invite starts an Agent and before a browser-only start allocates a session. One Lua operation checks the shared UTC day, minute and optional client counters for this environment. A successful start normally adds three billable commands (EVAL, HMGET and HSET) plus EXPIRE on the first admission of each day. A rejected start costs two unless blocked from local memory. Expired windows reset independently. Existing calls do not consume new admissions. Preview and production have separate start limits and share any provider quota on the same Redis instance.

The [monthly usage check](scripts/redis-usage.mjs) uses the provider's `total_monthly_requests` only. Missing data returns unknown. The management API is never called from a user session. See the [operator instructions](README.md#protect-a-shared-redis-instance).

## Availability, consent and recovery

[Cal](lib/cal-provider.ts) calls the fixed v2 API. Slots use version `2024-09-04` with range output. Create and detail use `2026-02-25`, and filtered booking lists use `2026-05-01`. Requests time out after seven seconds. Use distinct fixed-duration events with name and email only. Filters enforce Boston weekday hours, duration, local date, future starts and deduplication. A search returns up to eight starts over seven days or a specific date in the next 28 Boston dates, including today. A slot is never a hold.

[Session state](lib/service-session.ts) uses the [session store](lib/service-store.ts). One local process defaults to a bounded map. With `REDIS_URL`, all instances share keys under `auto-service:v1:<environment>:`. The browser and voice capabilities are distinct random tokens. Session payloads use AES-256-GCM with a per-session key derived from the server-side App Certificate. A Lua compare-and-set checks the expected revision before updating, preserves the original expiry and never recreates a deleted session. Vercel requires Redis for service sessions. An unreachable store fails closed. Sessions expire after ten minutes or close, offers after five minutes, and reviews after at most two minutes. New intake, service or time selections invalidate the earlier review. Concurrent reads reserve a revision before awaiting the provider. Only a current unexpired review plus an explicit confirm decision can submit. Spoken consent depends on the model following the read-back and separate-reply instructions. The server verifies the review and decision, without independently interpreting speech.

The server atomically consumes the review and records a pending operation before issuing one POST. Cal receives the event ID, start, attendee and an opaque request ID in metadata. It does not receive the vehicle, symptom or transcript. Only an accepted result with matching event, attendee email, time, duration and a valid reference is confirmed. Pending approval, rejection and unknown outcomes are separate states. A timeout, 5xx, malformed or mismatched success locks further submission for the session. A browser network failure can refresh the original state without replaying the write.

**Check status** and the voice tool `list_service_options` can reconcile a pending or uncertain request. While unresolved, the session retains the review, email and submission time. After a lost worker response a submitting request becomes eligible for a check after ten seconds. A bounded read checks upcoming and unconfirmed appointments for the original attendee, event and time, then verifies one matching metadata ID via a detail GET. A mismatch, missing result or incomplete lookup cannot authorize another POST. The application does not expose general appointment history. Regular snapshot reads do not contact Cal.

Replay protection covers one review within a live session. Session expiry, reload, key loss or independent sessions do not guarantee exactly-once creation. Keep writes disabled until access controls, event settings and Cal recovery have been tested with authorization. If a request remains unresolved, check with the calendar operator. Redis TTL bounds active state. Review retention and backup settings of the selected Redis provider separately.

Spoken data can enter the existing transcript, Inspector export and voice provider context. Prefer private on-screen contact entry. Do not share exported evidence containing personal data. Cal retains actual bookings under its own policies.
