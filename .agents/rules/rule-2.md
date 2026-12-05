---
trigger: glob
globs: apps/api/src/modules/**
---
# API module boundaries & authorization
- Controller → Service → Repository. Repositories are module-private.
- Import other modules only via their index.ts public API.
- Each controller method: @CheckPolicies(...). Each mutation service method: load row → ability.throwUnlessCan(action, subject(...)).
- Add a row to test/authz-matrix for every new route.
