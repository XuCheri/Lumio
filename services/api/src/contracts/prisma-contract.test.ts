import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import { schema as sharedSchema } from "@lumio/shared";

const prismaSchema = readFileSync(
  resolve(__dirname, "../../prisma/schema.prisma"),
  "utf8",
);

const sharedEnums = {
  PoolStatus: sharedSchema.PoolStatus.options,
  CurrencyKind: sharedSchema.CurrencyKind.options,
  LedgerEntryType: sharedSchema.LedgerEntryType.options,
  RelationshipType: sharedSchema.RelationshipType.options,
  RelationshipStatus: sharedSchema.RelationshipStatus.options,
  OrderStatus: sharedSchema.OrderStatus.options,
  AuthProvider: sharedSchema.AuthProvider.options,
} satisfies Record<string, readonly string[]>;

function prismaBlock(kind: "enum" | "model", name: string): string {
  const match = prismaSchema.match(
    new RegExp(`(?:^|\\n)${kind}\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`, "m"),
  );

  if (!match?.[1]) {
    throw new Error(`Prisma ${kind} ${name} is missing`);
  }

  return match[1];
}

function prismaEnumValues(name: string): string[] {
  return prismaBlock("enum", name)
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, "").trim())
    .filter(Boolean)
    .map((line) => line.split(/\s+/)[0]!)
    .filter((value) => !value.startsWith("@@"));
}

for (const [name, options] of Object.entries(sharedEnums)) {
  test(`Prisma ${name} has the same ordered values as Shared`, () => {
    assert.deepEqual(prismaEnumValues(name), [...options]);
  });
}

test("Prisma model fields use the aligned contract enums and defaults", () => {
  assert.match(
    prismaBlock("model", "AuthIdentity"),
    /^\s*provider\s+AuthProvider\s*$/m,
  );
  assert.match(
    prismaBlock("model", "Pool"),
    /^\s*unitPriceCcy\s+CurrencyKind\s+@default\(diamond\)\s*$/m,
  );
  assert.match(
    prismaBlock("model", "Pool"),
    /^\s*status\s+PoolStatus\s+@default\(draft\)\s*$/m,
  );
  assert.match(
    prismaBlock("model", "LedgerEntry"),
    /^\s*kind\s+LedgerEntryType\s*$/m,
  );
  assert.match(
    prismaBlock("model", "Bond"),
    /^\s*type\s+RelationshipType\s*$/m,
  );
  assert.match(
    prismaBlock("model", "Bond"),
    /^\s*status\s+RelationshipStatus\s+@default\(invited\)\s*$/m,
  );
  assert.match(
    prismaBlock("model", "Order"),
    /^\s*status\s+OrderStatus\s+@default\(pending\)\s*$/m,
  );
});
