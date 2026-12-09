# Feature Specification: Property Lifecycle and Media

**Feature Branch**: `codex/phase2-property-lifecycle`
**Created**: 2026-12-09
**Status**: Draft
**Input**: Makani master plan, Phase 2 / Spec 003 and property lifecycle rules.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Create an Arabic property listing with photos (Priority: P1)

A lister creates a draft, completes the seven-step add/edit flow, uploads and reorders photos, and submits the completed listing for review.

**Independent Test**: Sign in as a lister, save and reopen a partial draft, upload a supported photo, complete all steps, and submit the listing.

1. **Given** a partial draft, **when** its owner returns, **then** saved values and image order persist.
2. **Given** missing required details or an unusable required photo, **when** the lister submits, **then** the listing stays editable and the response identifies what must be fixed.
3. **Given** a complete listing and ready photos, **when** the owner submits, **then** the listing enters review and the dashboard shows its state.

### User Story 2 - Review a submission and publish its approved revision (Priority: P1)

An authorized reviewer opens a submitted revision and approves, rejects, or requests changes. A visitor can open the approved listing on its initial public detail page.

**Independent Test**: Create a submission with photos, confirm its public URL is unavailable, approve via the review API, and confirm the approved content and processed media appear on the public page.

1. **Given** a submitted revision, **when** a reviewer requests changes, **then** the owner can see the reason, edit, and resubmit.
2. **Given** two reviewers act on the same version, **when** the first decision wins, **then** later stale actions cannot replace it or create another transition.
3. **Given** a published listing with a subsequent pending revision, **when** a visitor opens its detail page, **then** the visitor sees only the previously approved revision until a new revision is approved.

### User Story 3 - Manage visibility and listing availability (Priority: P2)

A lister uses the dashboard to view statuses and basic stats, edit listings, record a sale or rental, renew when eligible, or withdraw an owned listing.

**Independent Test**: Publish a listing, mark it sold or rented, and verify that it leaves public visibility while the owner can still inspect its state. Verify expiry with a controlled test clock.

1. **Given** a published listing, **when** its owner completes a valid visibility-changing action, **then** the dashboard reflects the new state and the public page reflects the effective visibility.
2. **Given** an expired listing, **when** the owner requests renewal, **then** the lifecycle rules determine whether the approved revision can return directly or the modified revision must return to review.
3. **Given** a request for a listing owned by another user, **when** the lister attempts a private read or mutation, **then** access is denied and the listing is unchanged.

### Edge Cases

- Concurrent edits, duplicate requests, and competing review decisions preserve one valid transition and its history.
- Interrupted, unsupported, oversized, and abandoned uploads produce no public asset. A lister can recover from an eligible failed upload.
- Retry of background work or delivery of an older event cannot recreate a withdrawn, expired, or otherwise hidden listing.
- An approval or visibility change that fails midway leaves no partial status, history, or publication event.
- Listings with no ready photos and revisions superseded after approval remain governed by the same public visibility rules.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST distinguish listing visibility from revision review state and enforce the transitions and public visibility rules in §9 of the master plan.
- **FR-002**: Owners MUST be able to create, list, read, edit, withdraw, submit, renew and record eligible sale/rental transitions for their own listings, with dashboard status and basic stats.
- **FR-003**: The Arabic web flow MUST support forward and backward navigation through seven steps, saved-draft resumption, accessible image ordering, and clear validation and processing feedback.
- **FR-004**: Uploads MUST be authorized and validated before use. Public variants MUST contain no original EXIF metadata. Image processing MUST produce variants, a visual placeholder descriptor, and a duplicate-detection fingerprint.
- **FR-005**: Authorized reviewers MUST be able to approve, reject or request changes on the submitted revision under an exclusive review decision. The outcome, identity and reason MUST be recorded where required by the plan.
- **FR-006**: Changes to visibility and the current approved revision MUST have a consistent version, history and durable event recorded together. Retries MUST preserve previously committed outcomes and supported Phase 1 delivery flows.
- **FR-007**: The public detail page MUST present the current, eligible approved revision and ready public assets with a privacy-safe location. Private fields and unapproved content MUST remain restricted to authorized workflows.
- **FR-008**: Background work MUST handle listing expiry, cleanup of abandoned uploads and expiration of idempotency records. Re-running the same work MUST preserve correct outcomes.
- **FR-009**: Phase 2 MUST document a versioned public listing and visibility event contract with sample payloads and fixtures for Phase 3. It MUST define IDs, revision/version semantics, publication and removal, ordering, location privacy, pricing/rental periods, media readiness, and canonical URL behavior.

### Key Entities

- **Property listing**: Ownership, category, purpose, effective visibility, lifecycle version and approved revision reference.
- **Property revision**: Draft or submitted content, property details, location, media order and review state.
- **Property media and upload intent**: Ownership and upload lifecycle, processing state, safe public variants and derived image metadata.
- **Review decision and status history**: Actor, action, reason and chronological state changes.
- **Publication event**: Durable record of a listing change that downstream readers can apply consistently.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A local end-to-end scenario saves and resumes an Arabic draft, orders ready photos, submits it, approves it via API, and displays the approved listing and processed photos on its public page.
- **SC-002**: Public checks prove that a new draft, an unapproved edit, a withdrawn listing and an expired listing expose no private listing or media data. The public detail response contains no precise private coordinates.
- **SC-003**: Concurrent review and stale-write tests yield exactly one winning transition and a consistent revision, status history and associated publication outcome.
- **SC-004**: Media checks cover rejected media, recovery from failure, clean public variants and repeated background processing. Expiry and cleanup checks run with isolated data.
- **SC-005**: A replay test executes duplicate and out-of-order publication events without restoring hidden content. The Phase 1 OTP delivery regression suite passes with the existing delivery behavior.
- **SC-006**: A Phase 3 collaborator can validate a publish/update/remove fixture against the handoff contract and reproduce it against the Phase 2 flow using the documented local commands.

## Assumptions

- Local verification uses localhost services and synthetic accounts and media. Hosted object storage validation is tracked for the deployment environment.
- The master plan governs listing state, role and data ownership semantics. Compare it with the shipped Phase 1 behavior before changing shared contracts.
- Phase 2 owns the initial public details route, the authoritative public revision and publication/visibility changes. Phase 3 can use contract fixtures while the Phase 2 integration is in progress.
