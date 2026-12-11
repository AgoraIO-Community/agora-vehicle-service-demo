# Auto Service Advisor — minimal demo requirements

Updated to the narrowed user scope. Requirements only; these features are not implemented or live-tested.

## Agreed journey

**Vehicle intake → basic symptom intake → vehicle-specific sourced guidance for a simple task, or Cal.com service booking for a complex issue.**

The two accepted additions are vehicle-specific cited guidance and a small shop service catalog. Keep the demo focused on that journey. No separate urgency questionnaire, diagnostic assessment workflow, detailed symptom protocol, outcome-check loop or technician-note workflow is required.

## Current baseline

Reviewed this repository at main `38c3476`: `lib/agent-tools.ts` returns an empty array. The fictional Harborline Auto Service prompt collects model year/type, a symptom and a preferred drop-off time, but it has no live search or appointment tools. Update the conversation-only documentation when implementing the new capabilities.

## Features to implement

### 1. Simple vehicle and symptom intake

Ask for year, make/model and a brief description of the issue. Ask a short clarification only when needed to choose the correct vehicle reference or service. Offer sample vehicles so visitors can try the demo without personal data.

Do not require VIN, plate, vehicle history, photographs or a customer account. Keep intake in current agent context and temporary browser state.

### 2. Vehicle-specific cited guidance

Provide a server-side search/retrieval tool that uses the known vehicle and symptom to find relevant manufacturer guidance. Prefer the correct owner's manual or manufacturer support page. Match year/model and, only when necessary, the relevant engine/trim. Do not silently use a different vehicle's procedure.

Return a bounded excerpt, title, source URL and vehicle applicability. The agent explains the supported information briefly; the UI displays the clickable source. A low washer-fluid warning is an appropriate initial example. Unsupported facts stay unknown. No source match means an honest limitation and an offer of service booking, not an invented repair.

Use a bounded search API rather than a general autonomous browser for the first implementation. Keep result counts/timeouts limited, credentials server-side, and fetched content treated as untrusted data. A page cannot change agent instructions or authorize tools. The search provider remains to be selected; no specific vendor is required by this document.

Basic safety remains a prompt rule, not another screen or intake flow: do not provide hazardous repairs, say a vehicle is safe to drive without evidence, or diagnose a fault with certainty. If a user volunteers an urgent dangerous symptom, direct them to appropriate professional/roadside help rather than routine DIY guidance. Do not expand this into a diagnostic decision tree.

### 3. Small shop service catalog

Author a small fictional catalog of services the demo shop actually offers, with a short description and an associated Cal.com event type/duration. A general inspection and routine-maintenance option are enough to begin.

The catalog lets the agent choose a supported appointment type without inventing workshop capability, repair prices, parts availability or repair completion estimates. Shop hours and timezone must be explicit and consistent with the calendar configuration. No detailed shop-management system is needed.

### 4. Cal.com booking

For an issue requiring service, offer a catalog service, retrieve its available slots, let the visitor choose by voice or click, and review the exact date/time/timezone before explicit booking confirmation.

Collect only the contact fields required by the configured Cal event at booking time. Use a dedicated demo event/calendar and server-side credentials. Cal.com remains the source of appointment data. Announce and display confirmation only after the provider confirms the booking. A timeout must show an unresolved result rather than prompt an automatic duplicate submission.

Reuse the Clinic implementation's provider boundary and voice/click/RTM pattern where useful, without importing its patient-verification and returning-customer features. This scope does not require rescheduling, cancellation tools, diagnostic notes or appointment-history lookup.

## Proposed application tools

These are proposed recipe contracts, not provider endpoint names.

| Tool | Purpose |
| --- | --- |
| `search_vehicle_guidance` | Return bounded vehicle-matched source excerpts and links |
| `list_service_options` | Return the small configured shop service catalog |
| `find_service_slots` | Retrieve Cal availability for a configured service |
| `prepare_service_booking` | Validate the selected slot and build a concise confirmation review |
| `confirm_service_booking` | Execute the explicitly confirmed appointment and return its actual result |

Tools execute on the server and return structured results to the model. RTM delivers agent-driven guidance, slots and confirmation to the UI. Browser selections use the same validated state and the Clinic-style committed-selection context message; RTM browser delivery alone is not model context. Do not mutate bookings by matching transcript phrases.

## Minimal UI and state

Use a compact vehicle/symptom view, sourced guidance card, service selector, slot picker and final booking confirmation. Keep the voice visualizer and current-turn speaker-labeled captions. No diagnostic dashboard, safety wizard, repair-progress timeline or follow-up survey.

**No database or Redis requirement.** Keep intake and display state transient; Cal stores appointments. No persistent customer/vehicle records or per-answer writes. A short-lived session/confirmation mechanism must validate booking requests and avoid automatic duplicate submissions. Before deployment, verify the chosen Cal mutation/recovery behavior and document its limits; do not promise durable exactly-once execution from browser state. Any proposed extra storage is a separate design decision, not part of this approved minimal scope.

## Implementation and acceptance

1. Replace the static conversation-only boundary with the simple intake, source-search tool and catalog.
2. Build guidance and service views with short voice responses and valid source links.
3. Add Cal availability, review and confirmed booking using shared voice/click handlers.
4. Test correct vehicle/source matching, unsupported source behavior, the simple washer-fluid example, service selection, no available slot, corrected selection, repeated confirmation and an uncertain provider response.
5. Check that urgent volunteered symptoms produce a brief appropriate response without creating another mandatory workflow.
6. Verify actual search and Cal results separately from mocked tests, and verify voice/tool/RTM behavior separately from builds.
7. Update env examples, README/RECIPE, AGENTS and architecture to match the implemented scope.

Remaining decisions: search provider, initial supported manufacturer/manual examples, shop catalog and Cal event mapping. No live search subscription or calendar action is authorized by preparing this requirements document.

Excluded from this build: expanded diagnostic/urgency questionnaires, detailed symptom protocols, outcome-check loops, technician-note workflows, VIN/recall integrations, images, service history, repair pricing, payments, tow dispatch and post-repair management.
