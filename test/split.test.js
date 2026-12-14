import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseAmountToUnits,
  formatUnits,
  percentToBps,
  splitAmount,
  isStellarAddress,
} from "../src/split.js";

test("parses and formats amounts with 7 decimals", () => {
  assert.equal(parseAmountToUnits("100"), 1_000_000_000n);
  assert.equal(parseAmountToUnits("12.50"), 125_000_000n);
  assert.equal(parseAmountToUnits("0.0000001"), 1n);
  assert.equal(formatUnits(1_000_000_000n), "100");
  assert.equal(formatUnits(125_000_000n), "12.5");
  assert.throws(() => parseAmountToUnits("1.00000001"), /decimal places/);
  assert.throws(() => parseAmountToUnits("-5"), /Invalid amount/);
});

test("splits 100 USDC 70/20/10", () => {
  const shares = splitAmount(parseAmountToUnits("100"), [7000, 2000, 1000]);
  assert.deepEqual(shares.map((s) => formatUnits(s)), ["70", "20", "10"]);
});

test("rounding dust goes to the last recipient and total is exact", () => {
  // 0.0000010 split in thirds cannot divide evenly in integer units.
  const total = parseAmountToUnits("0.0000010");
  const shares = splitAmount(total, [3333, 3333, 3334]);
  assert.equal(shares.reduce((a, b) => a + b, 0n), total);
});

test("rejects percentages that do not add up to 100", () => {
  assert.throws(() => splitAmount(1000n, [5000, 4000]), /add up to 100/);
  assert.throws(() => splitAmount(0n, [10000]), /greater than zero/);
});

test("percentToBps converts whole and fractional percents", () => {
  assert.equal(percentToBps(70), 7000);
  assert.equal(percentToBps(12.5), 1250);
  assert.throws(() => percentToBps(0), /Invalid percentage/);
});

test("recognises Stellar address shapes", () => {
  assert.equal(isStellarAddress("G" + "A".repeat(55)), true);
  assert.equal(isStellarAddress("C" + "B".repeat(55)), true);
  assert.equal(isStellarAddress("not-an-address"), false);
  assert.equal(isStellarAddress("G" + "A".repeat(54)), false);
});
