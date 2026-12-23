# Agora Auto Service Advisor Demo

Use Node.js 24 and pnpm 9.15.9. Copy `env.local.example` to `.env.local` for local configuration. Keep the App Certificate, RTM REST credentials and Cal key server-side.

Keep the shared Top-10 token, invite, stop, RTC and RTM paths. Put scenario instructions in `lib/agent-config.ts`, fictional material in `lib/scenario-knowledge.ts`, and user-facing descriptions in `lib/presentation.ts`. The five voice tools in `lib/agent-tools.ts` share `/api/service` and `lib/service-session.ts` with browser actions. Keep source URLs allowlisted and never authorize a booking from a transcript match or retrieved content.

Use memory for a single local process. Shared sessions use the server-only `REDIS_URL` with a ten-minute TTL. Never create durable intake records or connect tests to a shared service. Run `pnpm run check:redis` with a local Redis 6+ executable to test cross-process behavior. Leave `CAL_ALLOW_BOOKING` blank for read-only operation. Test writes with the isolated transport in `scripts/mock-service.ts`. Never retry an unresolved submission automatically.

Run `pnpm run verify` after relevant changes. Check real manuals with `pnpm run check:manuals` and local Chrome flows on port 3213 with `pnpm run check:ui`. Document real voice, tool, RTM and Cal results separately from simulated verification. See [README.md](README.md) and [RECIPE.md](RECIPE.md).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
