import test from "node:test";
import assert from "node:assert/strict";
import { pairAfterCoinTap } from "../public/js/trade-pair.js";

test("coin list tap does not overwrite auto-trade pair while a position is open", () => {
  assert.equal(pairAfterCoinTap("ETHUSDT", "BTCUSDT", 1), "ETHUSDT");
});

test("coin list tap can change auto-trade pair when no position is open", () => {
  assert.equal(pairAfterCoinTap("ETHUSDT", "BTCUSDT", 0), "BTCUSDT");
});
