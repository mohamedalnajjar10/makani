# API authorization matrix

| Route | Caller | Resource | Policy | Verification |
|---|---|---|---|---|
| `GET /health` | Anonymous | Public service status | CASL permits `read` on `Health`. The route reads zero stored rows. | `apps/api/health.test.mjs` |
| `GET /v1/categories` | Anonymous | Active categories | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/categories/:slug/attributes-schema` | Anonymous | Active category schema | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/amenities` | Anonymous | Public amenities | CASL `read Category` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/governorates` | Anonymous | Active governorates | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/governorates/:slug/cities` | Anonymous | Cities in active governorate | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/cities/:id/districts` | Anonymous | Districts in active city | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/cities/:id/compounds` | Anonymous | Compounds in active city | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/resolve` | Anonymous | Active location path | CASL `read Location` | `apps/api/reference.test.mjs` |
| `GET /v1/locations/autocomplete` | Anonymous | Matching active locations | CASL `read Location` | `apps/api/reference.test.mjs` |
