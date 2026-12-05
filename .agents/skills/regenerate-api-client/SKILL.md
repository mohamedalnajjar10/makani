---
name: regenerate-api-client
description: Regenerate Makani's OpenAPI document and Orval client after an API change.
---

Run `pnpm --filter @makani/api api:openapi`. For a proposed merge, compare the generated contract with the base branch using oasdiff. Run `pnpm --filter @makani/api-client generate`, review both output diffs, then run `pnpm typecheck`. Commit generated output with the source change.
