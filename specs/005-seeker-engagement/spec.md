# 005 — Seeker engagement

**Source** · Master plan §§15.5, 15.6 and 24, with §§8.6, 10 and 11 for data and permissions.

## User scenarios and testing

- **US1 (P1)** · A signed-in user saves a property or saves the filters used to find it. They can revisit and remove each item. A matching approved listing reaches them by immediate email or in a Cairo-day digest.
- **US2 (P1)** · A signed-in user reveals a contact number, opens WhatsApp with a localized draft or calls, then proposes up to three viewing times. Both participants can see the outcome and who made the change.
- **US3 (P2)** · A user reports a listing or an image. A lister sees engagement counts and their own viewing inbox.

## Functional requirements

- **E01 — Favorites (§24)** · Adding the same eligible property concurrently produces one favorite. Removing it twice leaves it absent. The owner alone can query their list and pagination returns each entry once.
- **E02 — Saved searches (§24)** · An active account can create, update, list and delete a search with a name, valid discovery filters, locale, instant or daily email, and a price-drop preference. Foreign IDs return 404. Invalid filters fail the same validation used for discovery. Disabling or deleting a search suppresses queued email.
- **E03 — New matches and digest (§15.5, §24)** · Publishing one eligible matching listing yields one immediate email or one item in the recipient’s Cairo-day digest. An unapproved, hidden, expired or nonmatching listing yields no item. Replaying the publication or running two workers leaves one delivery row per search, trigger, key and channel. A digest groups multiple eligible matches and owns a stable envelope ID.
- **E04 — Price drops and recovery (§15.5)** · A newly approved matching revision with a drop of at least 5% from the last sent price is eligible when the option is enabled. A smaller drop, increase or copy edit is silent. The test kills the worker after provider acceptance and before marking SENT, then recovers by the same provider key and observes exactly one inbox message. A provider that cannot establish acceptance keeps the claim in an observable ambiguous state until reconciliation.
- **E05 — Contact (§24)** · Guests receive a sign-in prompt. An active account can reveal up to 30 numbers per Cairo day under concurrent calls, with a challenge when configured. Each successful reveal yields a record with actor, property, channel, keyed IP hash and time. The response alone carries the phone, with private no-store caching. WhatsApp opens a localized prefilled message with the public reference and URL.
- **E06 — Viewings (§15.6, §24)** · A seeker proposes 1–3 future times. A lister confirms one, declines, or proposes alternatives for the seeker to confirm. Either participant can cancel with a reason or request a new round within the three-round limit. The seconds and timezone agree across both timelines and email. A stale or racing transition commits at most one accepted result, timeline event and recipient notification. A third party sees 404.
- **E07 — Reports (§24)** · An active account can report an eligible property or one of its eligible images. Retrying the same report leaves one row, including when no image is selected. An image from a different listing is rejected. A moderator can access the queue.
- **E08 — Leads (§24, §18.4)** · Reveal, WhatsApp, call, viewing request and share are recorded with the correct listing and owner. Replaying a client action leaves one event. A lister sees own aggregates and viewing requests only. The dashboard distinguishes a contact action from a completed call.
- **E09 — Definition of done (§24)** · A new seeker registers, saves a search, receives an approved listing in Mailpit, reveals the phone, requests three slots, and sees the lister confirm the second slot. Both parties see the same time and actor in Cairo timezone. Continue through C11.

## Key entities

Favorite, SavedSearch, SavedSearchDelivery, ContactReveal, ViewingRequest, ViewingSlot, ViewingEvent, Report, LeadEvent.

## Assumptions and success criteria

- The immediate message carries an approved public link. Daily delivery groups eligible results per search and Cairo date. Push lands with the mobile phase.
- A targeted verified synthetic test proves the full acceptance-to-email path and the provider crash case. Race tests show one committed record per dedupe key or state transition.
