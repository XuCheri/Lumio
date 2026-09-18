-- Read-only account libraries use stable keyset anchors. No business rows change.
BEGIN;
CREATE INDEX "Owned_userId_id_idx" ON "Owned" ("userId", id);
CREATE INDEX "GachaDraw_userId_createdAt_id_idx" ON "GachaDraw" ("userId", "createdAt", id);
CREATE INDEX "Entitlement_userId_acquiredAt_id_idx" ON "Entitlement" ("userId", "acquiredAt", id);
COMMIT;
