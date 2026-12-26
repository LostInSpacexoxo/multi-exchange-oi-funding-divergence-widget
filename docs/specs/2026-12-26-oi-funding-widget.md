# OI and funding widget v0.1.0

## Goal
Deliver a typed Node ESM library and CLI plus an embeddable plain JavaScript meter for comparing perpetual exposure and funding across ten venues.

## Decisions
- Use each published SDK for public data and signed actions. Normalize USD notionals and eight-hour funding before aggregation. Keep spot, missing fields and failures visible without giving them synthetic weights.
- Provide deterministic offline fixtures, a loopback read-only proxy and polling IIFE and ESM clients with safe DOM rendering.
- Keep orders dry by default. Require live opt-in, credentials and bounded sizing. Track exposure and order ownership locally, fail closed on ambiguous submissions, and preserve SDK attribution.
- Ship only compiled code, demo, license and documentation.

## Acceptance criteria
All ten adapters, divergence alerts, crowding summary, snapshot exports, guarded order planning, owned cancellation, script and frame embedding work with documented interfaces. No private actions are exposed by the server. Tarball consumers can use the CLI and types.

## Test plan
Cover math and edge cases, isolation, venue conversions, safe CSV and DOM output, embed routes, limits and ownership, and intercepted signed SDK requests offline. Run typecheck, build, lint, tests and clean package verification. Check the live test refuses to run without its gate. Leave production network tests unexecuted.

## Implementation notes
- Use a 15-second polling interval and shadow DOM. The loopback server coalesces same-symbol requests for ten seconds.
- Submit single post-only limits sized down by venue increment. Bound requested USD by 100 per order, 250 per process and rolling 30 minutes, 500 per UTC day and five outstanding local reservations. Live submissions require explicit environment limits at or below these ceilings.
- Provide a dry-run-first cancel-order command for confirmed owned IDs. Bind records to the exchange and a digest of the account identifier. Preserve uncertain reservations until manual reconciliation.
- Exercise all public and spot fallback adapters, signed broker fields, inter-process limits, DOM controls and consumer-side type narrowing without live API access.
