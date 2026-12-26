# Core and published levels come from separate sources

The game fetches core levels from its own `levels/` folder and published levels from an optional second address, each with its own index. We want to publish levels without a release and accept that the live set differs from the repo, so a single shared index would be overwritten, and published levels dropped, on every deploy.

## Consequences

- Core levels are listed first and win when both sources use the same `id`.
- If the published source is unset or unreachable, the core levels still work.
- Published files skip the build, so the game validates every level file when it loads it.
