---
name: rebuild-search-index
description: Rebuild Makani's Meilisearch index from PostgreSQL.
---

Once the search pipeline exists, build a versioned replacement index from PostgreSQL, replay intervening changes, and verify document counts, filters and sample queries. Use `swapIndexes` after verification. Retain the former index until rollback is unnecessary and removal is authorized. Use a local index for testing.
