CREATE TABLE "UserPoolFavorite" (
    "userId" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserPoolFavorite_pkey" PRIMARY KEY ("userId", "poolId")
);

CREATE TABLE "UserPoolHistory" (
    "userId" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserPoolHistory_pkey" PRIMARY KEY ("userId", "poolId")
);

CREATE INDEX "UserPoolFavorite_userId_recordedAt_poolId_idx" ON "UserPoolFavorite"("userId", "recordedAt", "poolId");
CREATE INDEX "UserPoolFavorite_poolId_idx" ON "UserPoolFavorite"("poolId");
CREATE INDEX "UserPoolHistory_userId_recordedAt_poolId_idx" ON "UserPoolHistory"("userId", "recordedAt", "poolId");
CREATE INDEX "UserPoolHistory_poolId_idx" ON "UserPoolHistory"("poolId");

ALTER TABLE "UserPoolFavorite" ADD CONSTRAINT "UserPoolFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserPoolFavorite" ADD CONSTRAINT "UserPoolFavorite_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UserPoolHistory" ADD CONSTRAINT "UserPoolHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserPoolHistory" ADD CONSTRAINT "UserPoolHistory_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
