---
name: add-nest-module
description: Add a NestJS business module or endpoint to Makani.
---

Keep repositories private and expose cross-module imports through the module’s `index.ts`. Register the new module with the application or owning feature.

Define request and response schemas in `@makani/validation`. Apply the CASL policy and enforce row ownership when the route accesses private records. Update `tests/authz-matrix.md`, cover the changed behavior, and run the API contract generation workflow.
