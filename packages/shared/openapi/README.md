# Lumio OpenAPI contract

`lumio-api.json` is generated from the NestJS decorators and is the checked-in
HTTP contract snapshot shared by the mobile app, admin app, and API.

Regenerate it after changing API DTOs or controllers:

```bash
pnpm openapi
```

Do not edit the JSON snapshot by hand.
