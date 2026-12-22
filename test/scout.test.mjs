import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeMatch, heatmap, utilityMix, playerTendencies, insights, buildView, hottestCell } from "../src/scout.js";

const sample = JSON.parse(readFileSync(new URL("../data/sample-ascent.json", import.meta.url)));

test("normalizeMatch rejects a file with no rounds", () => {
  assert.throws(() => normalizeMatch({ map: "Ascent" }), /rounds/);
});

test("normalizeMatch clamps coordinates and fills defaults", () => {
  const m = normalizeMatch({
    map: "Ascent",
    rounds: [{ side: "attack", site: "a", events: [{ player: "Rook", type: "trapwire", x: 1.4, y: -0.2 }] }]
  });
  assert.equal(m.rounds[0].events[0].x, 1);
  assert.equal(m.rounds[0].events[0].y, 0);
  assert.equal(m.rounds[0].site, "A");
  assert.equal(m.rounds[0].events[0].team, "them");
});

test("heatmap counts only the filtered team and type", () => {
  const m = normalizeMatch(sample);
  const all = heatmap(m, { team: "them", type: "all", grid: 10 });
  const trap = heatmap(m, { team: "them", type: "trapwire", grid: 10 });
  assert.ok(all.total > trap.total);
  assert.equal(trap.total, m.rounds.flatMap((r) => r.events).filter((e) => e.team === "them" && e.type === "trapwire").length);
});

test("heatmap bins sum to the total", () => {
  const m = normalizeMatch(sample);
  const hm = heatmap(m, { team: "them", grid: 8 });
  const sum = hm.bins.flat().reduce((a, b) => a + b, 0);
  assert.equal(sum, hm.total);
});

test("site filter narrows the heat", () => {
  const m = normalizeMatch(sample);
  const a = heatmap(m, { team: "them", site: "A", grid: 8 });
  const all = heatmap(m, { team: "them", grid: 8 });
  assert.ok(a.total < all.total);
  assert.ok(a.total > 0);
});

test("utility mix is sorted and labelled", () => {
  const m = normalizeMatch(sample);
  const mix = utilityMix(m, { team: "them" });
  assert.ok(mix.rows.length > 0);
  for (let i = 1; i < mix.rows.length; i++) assert.ok(mix.rows[i - 1].count >= mix.rows[i].count);
  assert.ok(mix.rows.every((r) => r.label && r.label !== r.type));
});

test("player tendencies name a lean when the player appears", () => {
  const m = normalizeMatch(sample);
  const t = playerTendencies(m, "Rook");
  assert.ok(t.rounds > 0);
  assert.ok(["A", "B", "MID"].includes(t.siteLean));
  assert.equal(playerTendencies(m, "Nobody").rounds, 0);
});

test("insights are sentences with counts, never empty strings", () => {
  const m = normalizeMatch(sample);
  const lines = insights(m, { team: "them" });
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.length > 20));
  assert.ok(lines.some((l) => /\d/.test(l)));
});

test("hottest cell matches the max bin", () => {
  const m = normalizeMatch(sample);
  const hm = heatmap(m, { team: "them", grid: 8 });
  const cell = hottestCell(hm);
  assert.equal(hm.bins[cell.gy][cell.gx], hm.max);
});

test("buildView returns everything the page renders", () => {
  const v = buildView(sample, { team: "them", site: "all", type: "all" });
  assert.ok(v.heat.total > 0);
  assert.ok(v.mix.rows.length > 0);
  assert.ok(v.insights.length > 0);
  assert.ok(v.players.includes("Rook"));
});
