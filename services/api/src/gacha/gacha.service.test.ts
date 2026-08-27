import assert from "node:assert/strict";
import test from "node:test";

import { UnprocessableEntityException } from "@nestjs/common";

import { calculateDrawCost, shanghaiDateKey } from "./gacha.service";

test("钻石池优先用券抵抽，五连折扣只计算剩余钻石", () => {
  assert.deepEqual(
    calculateDrawCost({
      mode: "five",
      quantity: 5,
      unitPriceAmount: 10,
      currency: "diamond",
      wallet: { diamonds: 100, gachaTickets: 2 },
      membershipTier: "annual",
    }),
    { diamonds: 24, tickets: 2 },
  );
});

test("抱盒不套用五连会员折扣", () => {
  assert.deepEqual(
    calculateDrawCost({
      mode: "box",
      quantity: 6,
      unitPriceAmount: 10,
      currency: "diamond",
      wallet: { diamonds: 100, gachaTickets: 1 },
      membershipTier: "annual",
    }),
    { diamonds: 50, tickets: 1 },
  );
});

test("扭蛋券定价不允许用钻石补差，人民币池拒绝直接抽取", () => {
  assert.deepEqual(
    calculateDrawCost({
      mode: "single",
      quantity: 1,
      unitPriceAmount: 2,
      currency: "gacha_ticket",
      wallet: { diamonds: 100, gachaTickets: 0 },
      membershipTier: "none",
    }),
    { diamonds: 0, tickets: 2 },
  );
  assert.throws(
    () =>
      calculateDrawCost({
        mode: "single",
        quantity: 1,
        unitPriceAmount: 10,
        currency: "cny",
        wallet: { diamonds: 100, gachaTickets: 100 },
        membershipTier: "none",
      }),
    UnprocessableEntityException,
  );
});

test("每日配额按上海时区切日", () => {
  assert.equal(
    shanghaiDateKey(new Date("2026-08-17T15:59:59.999Z")),
    "2026-08-17",
  );
  assert.equal(
    shanghaiDateKey(new Date("2026-08-17T16:00:00.000Z")),
    "2026-08-18",
  );
});
