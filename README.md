# Agora Auto Service Advisor Demo

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

Describe a vehicle issue by voice or click. Check a cited US owner’s manual or choose a service and review an opening at fictional Harborline Auto Service. Configured Cal.com bookings are real. The hosted demo and published npm version may differ from this checkout.

**[Try the live demo →](https://agora-vehicle-service-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Auto Service Advisor recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[Features](#features) · [Tech stack](#tech-stack) · [Run locally](#run-locally) · [Deploy to Vercel](#deploy-to-vercel) · [How it works](#how-it-works) · [Customize](#customize) · [FAQ](#faq) · [More](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## Features

- Try a sample or supply year, make, model and a short symptom.
- Check the linked Mazda manual and excerpt for a low washer-fluid warning. Unmatched requests receive an explanation and a service option.
- Select an appointment by voice or click. Correct the selection before confirming the exact date, time and time zone. Only an accepted provider response confirms a visit.
- **Feedback:** after a call, tell us how it went and what you want to build. If the demo is not your use case, choose **Don't see your use case?** under the start button. For a self-hosted demo, configure delivery in `lib/submit-feedback.ts` to collect responses.

## Tech Stack

- **Frontend:** Next.js, React, TypeScript.
- **Voice AI:** Agora Conversational AI v3 (`agora-agents` 3.x, Platform API `https://agents.api.agora.io`), RTC and RTM. The v2 implementation is kept on the [`v2` branch](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/tree/v2).
- **Models:** Deepgram STT, OpenAI LLM, MiniMax TTS.

<a id="quick-start"></a>
<a id="run-it"></a>
<a id="try-it"></a>
<a id="conversation"></a>

## Getting Started

### Create with npm

Use Node.js 24 to create a complete editable project:

```bash
npx agora-vehicle-service-demo@latest my-app
cd my-app
```

Then follow the installation and configuration steps below. The destination must be new or empty; the creator does not install dependencies or configure credentials. `@latest` uses the latest published version, which may differ from this repository. Maintainers: see [npm releases and Vercel automation](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md).

### Run Locally

Use Node.js 24 and pnpm 9.15.9. For a click-only demo, copy the template and skip the voice credentials and doctor. Voice requires an [Agora project](https://console.agora.io/) with Conversational AI enabled.

**1. Install and configure**

Clone or download this repository and open a terminal in its directory. If you used npm above, continue in the generated directory.

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

The first local install records its start time in `.agora-demo-install-time`. pnpm writes it before dependency resolution. With `npm install`, the install script reads the npm process start time when available. Reinstalling preserves the original value.

Create or select a project in [Agora Console](https://console.agora.io/). Open **Manage credentials** and copy its **App ID** and **Primary certificate** into `.env.local` ([instructions](https://docs.agora.io/en/introduction/console-setup)):

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

You don’t need separate API keys for the default speech and language models. Put the App Certificate in `.env.local` and never expose it in browser code.

See [env.local.example](env.local.example) for the configuration template.

### Service configuration

| Server variable | Purpose |
| --- | --- |
| `AGENT_TOOL_SERVER_URL` | Public HTTPS origin of this deployment, without a path. Enables three voice lookups. Booking-enabled calls also get review and confirmation tools. Without an origin, use the on-screen controls. |
| `AGORA_CUSTOMER_ID`, `AGORA_CUSTOMER_SECRET` | Optional Agora REST credentials for RTM change notifications. Without these credentials, entering speaking or listening refreshes the view. Completed turns also trigger a refresh. |
| `REDIS_URL` | Redis 6+ server URL for multi-instance sessions. Use TLS and the same server-side App Certificate on all instances. Omit for a single local process. |
| `SERVICE_STARTS_PER_MINUTE` | New sessions per environment in a fixed minute. Defaults to 10. |
| `SERVICE_STARTS_PER_DAY` | New sessions per environment per UTC day. Defaults to 100. |
| `SERVICE_STARTS_PER_IP_PER_MINUTE` | Starts per Vercel-provided IP per minute. Defaults to 3. |
| `CAL_API_KEY` | Dedicated Cal.com demo calendar key. Availability is unavailable without it. |
| `CAL_INSPECTION_EVENT_TYPE_ID` | General inspection, 30 minutes |
| `CAL_MAINTENANCE_EVENT_TYPE_ID` | Routine maintenance, 60 minutes |
| `CAL_ALLOW_BOOKING` | Blank by default for read-only availability. Only `true` enables real writes, which may send invitations. |

Configure distinct individual event IDs, fixed durations, name and email only, weekdays 09:00–17:00 America/New_York. Never point this demo at a production calendar. Restrict access and verify provider mutation and recovery behavior separately before enabling writes. No external write is needed for local verification.

Manual retrieval uses a server-side allowlist with no search key. Supported US manuals cover [2023 CX-5](https://www.mazdausa.com/static/manuals/2023/cx-5/contents/07030901.html), [2024 CX-5](https://www.mazdausa.com/static/manuals/2024/cx-5/contents/07030901.html) and [2023 Mazda3](https://www.mazdausa.com/static/manuals/2023/mazda3/contents/07030901.html). No other procedure, trim or market is inferred.

**2. Start the app**

```bash
pnpm run doctor
pnpm run dev --port 3213
```

Open [http://localhost:3213](http://localhost:3213), choose **Use without voice** or select **Talk to a service advisor**, and allow microphone access. Ask the assistant to summarize the conversation if needed, then click the hang-up button (**End session**).

Each session ends automatically after 10 minutes; choose Start again to continue.

<a id="deployment"></a>

### Protect a shared Redis instance

Both entry points share a counter per environment. HTTP 429 includes `Retry-After` in seconds. Existing sessions, status checks, hang-up and token renewal remain available. A start that fails after admission still counts. Redis keeps counters for the UTC day. Without Redis, each process maintains its own counters. Only Vercel's platform header is used for the additional IP limit. Counters contain no raw IP addresses.

**Monthly warning.** Run `pnpm run check:redis-usage` from an operator shell or existing monitor with `UPSTASH_DATABASE_ID`, `UPSTASH_EMAIL` and `UPSTASH_API_KEY` supplied securely to that process. Keep this management credential outside the app and browser. The command reads [Upstash database stats](https://upstash.com/docs/devops/developer-api/redis/get_database_stats) for the entire shared database. The default limit is 500,000 monthly requests. Set `REDIS_MONTHLY_COMMAND_LIMIT` for other plans. Exit 0 means below 80%, exit 1 means at least 80% (400,000 by default), and exit 2 means usage is unknown. The command sends no messages and installs no scheduler. A session cap alone cannot guarantee a monthly command ceiling. Consider edge rate limits on public routes for high traffic.

### Deploy to Vercel

The shortcut below sets up basic voice. Configure `REDIS_URL` for service sessions on Vercel, including read-only lookups. Use the same environment and store for the page, invite route and HTTPS callback. Without shared storage on Vercel the voice agent starts without tools and the service API refuses new sessions. Keep writes disabled until the dedicated calendar and recovery behavior have been tested separately.

[![Import into Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-vehicle-service-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-vehicle-service-demo&repository-name=agora-vehicle-service-demo)

1. Click the button to clone this repository into your Git account and import it into Vercel.
2. Select **Next.js** and Node.js 24.
3. Add `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE` under **Environment Variables**, then deploy.

The maintained Community demo uses GitHub Actions for production deployment after verification. README/documentation-only updates do not deploy; application, asset, dependency and build configuration changes on `main` do. See [maintainer deployment setup](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions) for credentials, path filters and manual deployment. The production workflow runs only in the Community repository.

## How It Works

1. Try “My 2023 Mazda CX-5 has a low washer fluid warning.” Check the manual link and excerpt.
2. Correct the year to 2022. The source clears when no matching procedure is available.
3. Choose inspection or maintenance. Review the date, Boston time and contact details. Change the selection to invalidate the earlier review.
4. Only confirm against an authorized demo calendar. For a pending or unresolved response, choose **Check status** or ask the advisor to check the original request. If no unique match can be verified, contact the shop before making another request.

### Architecture

RTC carries audio. RTM delivers captions and change notifications. Both the browser and Agent call the same service route. A validated click sends a committed selection to the model. The server keeps short-lived state in local memory or encrypted Redis entries and sends only booking details to Cal.com. See [ARCHITECTURE.md](ARCHITECTURE.md).

<a id="faq-and-limitations"></a>

## FAQ

### What should I say?

My 2023 Mazda3 rattles over bumps. Can I book a general inspection?

### What is available?

Use fictional vehicle details. The shop catalog is fictional, the cited manuals are real, and availability depends on Cal configuration. Never provide VIN, plate or payment data. Only a booking needs contact details. Prefer the on-screen form because spoken details may appear in the Inspector export.

### What remains outside the demo?

No diagnosis, repair, recall check, tow, pricing, history, cancellation or rescheduling. For dangerous symptoms seek professional or roadside assistance.

### Why can’t I start a voice session?

Check browser microphone permission, the selected input device, and your Agora App ID, App Certificate, and Conversational AI access. Use localhost or HTTPS. Run `pnpm run doctor` for local configuration checks, then use the page’s error message to guide a retry.

### Can I save a copy of the conversation?

Yes. Open Inspector and select **Export session evidence** to download the current or latest call as JSON. Export it before starting another call or refreshing the page.

<a id="customize"></a>

### How do I make this demo more realistic?

Add reviewed vehicle-specific sources and tests to [vehicle-guidance.ts](lib/vehicle-guidance.ts), then adjust the [shop catalog](lib/scenario-knowledge.ts) and corresponding Cal event mapping.

### How do I adapt this demo to my own use case?

Customize the agent’s prompt, business tools, and interface for your scenario.

### How do I verify a change?

Run `pnpm run check:redis` with a local `redis-server` executable for isolated two-process regression tests. Run `pnpm run verify` to check the template, mocked API contracts and production build. Use `pnpm run check:manuals` for read-only retrieval and `pnpm run check:ui` for simulated Chrome flows on port 3213. Verify live voice separately. See the [scenario guide](RECIPE.md).

## License and Attribution

Licensed under the [MIT License](LICENSE). Retain the [third-party notices](THIRD_PARTY_NOTICES.md).

This scenario draws on the [LiveKit homepage examples](https://github.com/livekit/agents/tree/main/examples/homepage) and uses original prompts and fictional examples.

## More

- **[Recipes](https://recipes.agora.io/):** Explore more Agora demos and integrations.
- **[Docs](https://docs.agora.io/en/ai):** Learn how to build and extend voice agents.
- **[Console](https://console.agora.io/):** Create projects and manage credentials and usage.
