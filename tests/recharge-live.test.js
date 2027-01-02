import test from "node:test";
import assert from "node:assert/strict";
import { getRechargePlans, resetRechargeCache } from "../src/services/rechargePlans.js";

test("live recharge endpoint returns real parsed plans or official unavailable links", { timeout: 45000 }, async () => {
  resetRechargeCache();
  const prepaid = await getRechargePlans({ operator: "all", planType: "prepaid", dailyGb: 1.2, refresh: true });
  assert.ok(prepaid.fetchedAt);
  assert.equal(prepaid.operators.length, 4);
  const vi = prepaid.operators.find((row) => row.operator === "vi");
  assert.ok(vi);
  if (vi.liveStatus === "live") {
    assert.ok(vi.plans.length > 0);
    for (const plan of vi.plans) {
      assert.ok(plan.priceInr > 0);
      assert.equal(typeof plan.costPerDay, "number");
      if (vi.sourceKind === "third-party") {
        assert.match(vi.sourceDate, /^\d{4}-\d{2}-\d{2}$/);
        assert.match(plan.sourceUrl, /rechargecompare\.com/);
      } else {
        assert.ok(plan.sourceUrl.includes("myvi.in"));
      }
    }
  } else {
    assert.equal(vi.plans.length, 0);
    assert.match(vi.sourceUrl, /^https:\/\//);
  }
  for (const row of prepaid.operators) {
    if (row.liveStatus !== "live") {
      assert.equal(row.plans.length, 0);
      assert.match(row.sourceUrl, /^https:\/\//);
    } else if (row.sourceKind === "third-party") {
      assert.match(row.sourceDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(row.note, /Third-party/);
      assert.ok(row.plans.length > 0);
    }
  }
});
