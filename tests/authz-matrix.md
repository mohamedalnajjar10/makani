# API authorization matrix

| Route | Caller | Resource | Policy | Verification |
|---|---|---|---|---|
| `GET /health` | Anonymous | Public service status | CASL permits `read` on `Health`. The route reads zero stored rows. | `apps/api/health.test.mjs` |
