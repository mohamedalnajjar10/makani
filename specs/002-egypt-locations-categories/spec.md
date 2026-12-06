# 002 — Egyptian locations and property categories

**Scope** Phase 1 of the master plan, sections 8.3, 8.4, 11.1 and 12.6.

| ID | Scenario | Acceptance test |
|---|---|---|
| REF-01 | Import Egyptian governorates and cities reproducibly | Verify the Tech-Labs version and MIT notice. Run the import twice and compare IDs, slugs and counts. Check curated merges and normalization of Arabic spelling. |
| REF-02 | Find neighborhoods and compounds and resolve hierarchy | Verify sourced coverage in Greater Cairo, October/Zayed, Alexandria, the North Coast, Ain Sokhna and Hurghada. Test path lookup, same-entity aliases, invalid parent relationships, and PostGIS distance checks with real coordinates. Missing coordinates remain null. |
| REF-03 | Select property categories and amenities | Seed all eleven categories and their applicable amenities. Test draft and submission validators for each category, invalid fields and purpose-specific restrictions. Run seeds twice and compare keys and counts. |
| REF-04 | Read reference data through the public API | Exercise every locations and categories route and its public CASL policy. Generate OpenAPI and Orval, check backwards compatibility, and fetch the governorate list through the generated client on Expo. |
| REF-05 | Correct curated reference data through admin operations | Exercise permitted edits and denial to non-admin accounts. Verify hierarchy integrity, audit evidence and idempotent re-import after manual curation. |
