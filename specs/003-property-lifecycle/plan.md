# Phase 2 implementation plan

1. Freeze the Phase 3 projection and replay contract with independently validated fixtures.
2. Add the database migration and shared Zod schemas. Implement row-locked lifecycle transactions, version preconditions, history, and moderation.
3. Implement storage intents, image processing, a property-only outbox consumer, and maintenance.
4. Add the lister dashboard, seven-step editor, and public details route using the shared API contract.
5. Verify on localhost with isolated data, run Phase 0/1 regression checks, and submit one PR for review.

See [tasks.md](tasks.md) for the master-plan acceptance matrix.
