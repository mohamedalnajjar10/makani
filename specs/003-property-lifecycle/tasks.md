# Phase 2 tasks and acceptance criteria

| Task | Phase 2 master-plan item | Verifiable acceptance |
| --- | --- | --- |
| T01 | Properties and related tables, state machine, optimistic locking, status history | Migrate existing Phase 1 DB. A stale edit or competing review returns 409 and only the winner writes state/history. Editing a live property preserves its approved revision. |
| T02 | Lister CRUD, submission, sale/rental, renewal and basic stats | Role/ownership matrix covers private operations. A lister resumes a draft, submits it, changes availability and sees per-state counts. Renew an unchanged expired listing directly and route a materially changed renewal to review. |
| T03 | Upload intents, MinIO/R2, sharp variants, blurhash, pHash and EXIF removal | Upload supported bytes to MinIO and wait for the worker. Inspect all three WebP sizes and metadata. Reject corrupt or mismatched uploads and permit a replacement. Verify drafts and private assets are unavailable to visitors and other listers. |
| T04 | Existing outbox and relay | Verify atomic property and outbox changes, monotonic replay using duplicate and stale events, and existing OTP regression tests. Validate contract fixtures before implementation. |
| T05 | Review API and lock | Acquire a time-limited review lock. Exercise approval, rejection and changes requested. Competing decisions cannot override the winner. Actor, reason and reviewed revision are recorded. |
| T06 | Scheduled expiry, abandoned uploads and idempotency cleanup | Advance an isolated clock or age fixture records. Run maintenance twice. Expired properties disappear immediately and abandoned intents and expired request records are reclaimed. |
| T07 | Dashboard, seven-step wizard, drag-and-drop and initial details | Save and resume the Arabic flow, reorder photos by mouse and keyboard, see validation and processing feedback, and open the approved public page. |
| T08 | Phase 2 definition of done | On localhost create a draft as a lister, upload photos, submit, approve as an admin via API and confirm a visitor sees the approved revision and variants. Verify withdrawal and expiry hide public data. |
