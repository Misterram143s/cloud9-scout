// Scout Desk - pure logic for turning a match export into tactical tendencies.
// No DOM here, so the same code runs in the browser and under node --test.

export const UTILITY_LABELS = {
  trapwire: "Trapwire",
  cage: "Cage",
  lockdown: "Lockdown",
  smoke: "Smoke",
  flash: "Flash",
  recon: "Recon dart",
  sniper_angle: "Sniper angle"
};

// A match export is:
// {
//   map: "Ascent",
//   teams: { us: "Cloud9", them: "Opponent" },
//   rounds: [
//     { number, side: "attack"|"defense", site: "A"|"B"|"C"|"mid",
//       events: [ { player, agent, team, type, x, y, round_time } ] }
//   ]
// }
// x/y are normalised 0..1 across the minimap so any map image can be used.

export function normalizeMatch(raw) {
  if (!raw || !Array.isArray(raw.rounds)) {
    throw new Error("match export must have a rounds array");
  }
  const rounds = raw.rounds.map((r, i) => {
    const events = (r.events || []).map((e) => ({
      player: String(e.player || "unknown"),
      agent: String(e.agent || "unknown"),
      team: e.team === "us" ? "us" : "them",
      type: UTILITY_LABELS[e.type] ? e.type : "smoke",
      x: clamp01(e.x),
      y: clamp01(e.y),
      roundTime: Number(e.round_time ?? e.roundTime ?? 0)
    }));
    return {
      number: Number(r.number ?? i + 1),
      side: r.side === "defense" ? "defense" : "attack",
      site: String(r.site || "mid").toUpperCase(),
      events
    };
  });
  return {
    map: String(raw.map || "Unknown"),
    us: raw.teams?.us || "Us",
    them: raw.teams?.them || "Them",
    rounds
  };
}

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

// Bin events into a grid for a heatmap. Returns counts plus the max bin so a
// caller can normalise colours without a second pass.
export function heatmap(match, { team = "them", type = "all", site = "all", grid = 12 } = {}) {
  const bins = Array.from({ length: grid }, () => new Array(grid).fill(0));
  let total = 0;
  for (const round of match.rounds) {
    if (site !== "all" && round.site !== site) continue;
    for (const e of round.events) {
      if (team !== "all" && e.team !== team) continue;
      if (type !== "all" && e.type !== type) continue;
      const gx = Math.min(grid - 1, Math.floor(e.x * grid));
      const gy = Math.min(grid - 1, Math.floor(e.y * grid));
      bins[gy][gx] += 1;
      total += 1;
    }
  }
  const max = bins.reduce((m, row) => Math.max(m, ...row), 0);
  return { grid, bins, max, total };
}

// Which utilities a team leans on, and on which site.
export function utilityMix(match, { team = "them" } = {}) {
  const byType = new Map();
  const bySiteType = new Map();
  for (const round of match.rounds) {
    for (const e of round.events) {
      if (e.team !== team) continue;
      byType.set(e.type, (byType.get(e.type) || 0) + 1);
      const key = `${round.site}:${e.type}`;
      bySiteType.set(key, (bySiteType.get(key) || 0) + 1);
    }
  }
  const rows = [...byType.entries()]
    .map(([type, count]) => ({ type, label: UTILITY_LABELS[type] || type, count }))
    .sort((a, b) => b.count - a.count);
  return { rows, bySiteType };
}

// Where a player sets up, round after round. Useful for the sniper/star-player read.
export function playerTendencies(match, player) {
  const spots = [];
  let rounds = 0;
  for (const round of match.rounds) {
    const own = round.events.filter((e) => e.player === player);
    if (own.length) rounds += 1;
    for (const e of own) spots.push({ x: e.x, y: e.y, site: round.site, side: round.side, type: e.type, round: round.number });
  }
  if (!spots.length) return { player, rounds: 0, spots: [], siteLean: null, sideLean: null };
  const siteCount = countBy(spots, (s) => s.site);
  const sideCount = countBy(spots, (s) => s.side);
  return {
    player,
    rounds,
    spots,
    siteLean: topKey(siteCount),
    sideLean: topKey(sideCount)
  };
}

function countBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const k = keyFn(it);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

function topKey(map) {
  let best = null;
  for (const [k, v] of map) if (!best || v > best.count) best = { key: k, count: v };
  return best ? best.key : null;
}

// Plain-language lines a coach can read in five seconds. Every line is derived
// from counted events, and it says the count so nobody has to trust a black box.
export function insights(match, { team = "them", minRounds = 3 } = {}) {
  const out = [];
  const roundsOn = new Map();
  for (const r of match.rounds) roundsOn.set(r.site, (roundsOn.get(r.site) || 0) + 1);

  const mix = utilityMix(match, { team });
  for (const row of mix.rows.slice(0, 3)) {
    const siteRows = [...mix.bySiteType.entries()].filter(([k]) => k.endsWith(":" + row.type));
    const best = siteRows.sort((a, b) => b[1] - a[1])[0];
    if (best) {
      const [site] = best[0].split(":");
      const roundsThere = roundsOn.get(site) || 0;
      if (roundsThere >= minRounds) {
        out.push(
          `${row.label} shows up ${best[1]} time${best[1] === 1 ? "" : "s"} on ${site} across ${roundsThere} round${roundsThere === 1 ? "" : "s"} - their default ${site} setup leans on it.`
        );
      }
    }
  }

  const hm = heatmap(match, { team, grid: 8 });
  const hottest = hottestCell(hm);
  if (hottest) {
    out.push(
      `The busiest eighth of the map for their utility is grid (${hottest.gx + 1}, ${hottest.gy + 1}) with ${hottest.count} placement${hottest.count === 1 ? "" : "s"} - that is where the pre-plant fight starts.`
    );
  }

  const players = new Map();
  for (const r of match.rounds) for (const e of r.events) if (e.team === team) players.set(e.player, (players.get(e.player) || 0) + 1);
  const busiest = [...players.entries()].sort((a, b) => b[1] - a[1])[0];
  if (busiest) out.push(`${busiest[0]} accounts for ${busiest[1]} of their ${mix.rows.reduce((n, r) => n + r.count, 0)} tracked placements.`);

  const sides = new Map();
  for (const r of match.rounds) if (r.events.some((e) => e.team === team)) sides.set(r.side, (sides.get(r.side) || 0) + 1);
  const sideLine = [...sides.entries()].map(([s, n]) => `${n} on ${s}`).join(", ");
  if (sideLine) out.push(`Sample covers ${sideLine}.`);

  return out;
}

export function hottestCell(hm) {
  let best = null;
  for (let y = 0; y < hm.grid; y++) {
    for (let x = 0; x < hm.grid; x++) {
      const c = hm.bins[y][x];
      if (c > 0 && (!best || c > best.count)) best = { gx: x, gy: y, count: c };
    }
  }
  return best;
}

// Everything the page needs for one view, in one call.
export function buildView(rawMatch, filters = {}) {
  const match = normalizeMatch(rawMatch);
  const team = filters.team || "them";
  const site = filters.site || "all";
  const type = filters.type || "all";
  return {
    match,
    heat: heatmap(match, { team, site, type }),
    mix: utilityMix(match, { team }),
    insights: insights(match, { team }),
    players: [...new Set(match.rounds.flatMap((r) => r.events.filter((e) => e.team === team).map((e) => e.player)))].sort()
  };
}
