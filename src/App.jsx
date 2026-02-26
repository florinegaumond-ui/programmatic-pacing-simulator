import { useState, useEffect, useRef } from "react";

// ─────────────────────────────────────────────────────────────
// CONSTANTS & CONFIG
// ─────────────────────────────────────────────────────────────
const TACTICS = ["OE", "PMP", "PG"];
const TACTIC_FULL = { OE: "Open Exchange", PMP: "Private Marketplace", PG: "Prog. Guaranteed" };
const TACTIC_DESC = { OE: "High scale, volatile", PMP: "Mid-scale, stable", PG: "Lowest scale, predictable" };
const T_COLOR = { OE: "#f97316", PMP: "#818cf8", PG: "#2dd4bf" };
const T_BG    = { OE: "rgba(249,115,22,0.07)", PMP: "rgba(129,140,248,0.07)", PG: "rgba(45,212,191,0.07)" };
const BASE_TCPA = { OE: 60, PMP: 45, PG: 40 };

// 10-level pacing checkpoints
const LEVELS = [
  { idx: 0, pct: 0.03, label: "Day 1",  phase: "early",  dayNum: 1  },
  { idx: 1, pct: 0.08, label: "Day 2",  phase: "early",  dayNum: 2  },
  { idx: 2, pct: 0.15, label: "Day 5",  phase: "early",  dayNum: 5  },
  { idx: 3, pct: 0.25, label: "Day 8",  phase: "emerge", dayNum: 8  },
  { idx: 4, pct: 0.40, label: "Day 12", phase: "mid",    dayNum: 12 },
  { idx: 5, pct: 0.55, label: "Day 17", phase: "mid",    dayNum: 17 },
  { idx: 6, pct: 0.70, label: "Day 21", phase: "late",   dayNum: 21 },
  { idx: 7, pct: 0.82, label: "Day 25", phase: "late",   dayNum: 25 },
  { idx: 8, pct: 0.92, label: "Day 28", phase: "close",  dayNum: 28 },
  { idx: 9, pct: 1.00, label: "Day 30", phase: "close",  dayNum: 30 },
];

const PHASE_LABEL = { early: "Learning Phase", emerge: "Signal Emerging", mid: "Mid-Month", late: "Late Pressure", close: "Closeout" };
const PHASE_COLOR = { early: "#64748b", emerge: "#f59e0b", mid: "#818cf8", late: "#f97316", close: "#ef4444" };

// ─────────────────────────────────────────────────────────────
// UTILITIES
// ─────────────────────────────────────────────────────────────
const rnd  = (lo, hi) => Math.random() * (hi - lo) + lo;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt$ = (v) => "$" + Math.round(v).toLocaleString();
const fmtPct = (v, dec = 1) => (v * 100).toFixed(dec) + "%";
const fmtCPA = (v) => "$" + v.toFixed(2);

// ─────────────────────────────────────────────────────────────
// BUDGET GENERATOR
// ─────────────────────────────────────────────────────────────
function genBudgets() {
  const OE  = Math.round(rnd(5000, 10000) / 500) * 500;
  const PMP = Math.round(rnd(2500,  6000) / 500) * 500;
  const PG  = Math.round(rnd(1000, Math.min(PMP - 500, 3000)) / 500) * 500;
  return { OE, PMP, PG };
}

// ─────────────────────────────────────────────────────────────
// SUPPLY EVENT GENERATOR
// ─────────────────────────────────────────────────────────────
function genSupplyEvents(levelIdx) {
  const events = {};
  const oeFloorProb  = levelIdx <= 2 ? 0.15 : levelIdx <= 6 ? 0.30 : 0.40;
  const pmpCapProb   = levelIdx <= 2 ? 0.00 : levelIdx <= 6 ? 0.20 : 0.30;
  const pgTightenProb = levelIdx >= 7 ? 0.40 : 0.00;

  if (Math.random() < oeFloorProb) {
    events.OE_floor = rnd(1.05, 1.20); // floor raised → spend drops, CPA worsens
  }
  if (Math.random() < pmpCapProb) {
    events.PMP_cap = rnd(0.80, 0.95); // deal cap hit → spend constrained
  }
  if (Math.random() < pgTightenProb) {
    events.PG_tight = rnd(0.75, 0.90); // inventory tightens → underpacing
  }
  return events;
}

// ─────────────────────────────────────────────────────────────
// CPA VOLATILITY MULTIPLIER
// ─────────────────────────────────────────────────────────────
function cpaVolMult(levelIdx) {
  if (levelIdx <= 2) return rnd(0.95, 1.05);
  if (levelIdx <= 5) return rnd(0.90, 1.10);
  return rnd(0.85, 1.15);
}

// ─────────────────────────────────────────────────────────────
// LEVEL DATA GENERATOR
// ─────────────────────────────────────────────────────────────
function generateLevelData(budgets, levelIdx, prevActions, cooldown) {
  const { pct } = LEVELS[levelIdx];
  const supplyEvents = genSupplyEvents(levelIdx);
  const phase = LEVELS[levelIdx].phase;
  const data = {};

  // Determine which tactic gets the pacing problem (only 1 extreme at a time)
  let extremeTactic = null;
  let extremeType   = null;

  // Early levels: mostly on-pace with mild noise
  // Later levels: force one clear problem tactic
  if (phase === "early" && Math.random() < 0.35) {
    extremeTactic = pick(TACTICS);
    extremeType   = Math.random() < 0.5 ? "over" : "under";
  } else if (phase === "emerge") {
    // At least one tactic shows a real signal
    extremeTactic = Math.random() < 0.5 ? "OE" : "PMP";
    extremeType   = Math.random() < 0.6 ? "over" : "under";
  } else if (phase === "mid") {
    extremeTactic = pick(TACTICS);
    extremeType   = Math.random() < 0.5 ? "over" : "under";
  } else if (phase === "late") {
    // Late pressure: PG often tightens
    extremeTactic = supplyEvents.PG_tight ? "PG" : pick(["OE", "PMP"]);
    extremeType   = supplyEvents.PG_tight ? "under" : pick(["over", "under"]);
  } else if (phase === "close") {
    // Closeout: real misalignments
    extremeTactic = pick(TACTICS);
    extremeType   = Math.random() < 0.5 ? "over" : "under";
  }

  TACTICS.forEach((t) => {
    const monthly = budgets[t];
    const daily   = monthly / 30;
    const expected = monthly * pct;
    const tcpa     = BASE_TCPA[t];

    // Pacing state
    let ps = "on";
    if (t === extremeTactic) ps = extremeType;

    // Apply post-action carry-forward from previous decisions
    let spendMult = 1;
    let cpaMult   = cpaVolMult(levelIdx);

    if (prevActions) {
      if (prevActions.realloc_from === t) spendMult *= rnd(0.87, 0.95);
      if (prevActions.realloc_to   === t) {
        spendMult *= rnd(1.05, 1.18);
        cpaMult   *= rnd(0.95, 1.15); // learning volatility
      }
      if (prevActions.bid_up === t) {
        spendMult *= rnd(1.05, 1.15);
        cpaMult   *= rnd(1.00, 1.08);
      }
      if (prevActions.bid_down === t) {
        spendMult *= rnd(0.88, 0.95);
        cpaMult   *= rnd(0.92, 1.00);
      }
    }

    // Apply supply events
    if (t === "OE" && supplyEvents.OE_floor) {
      spendMult *= rnd(0.82, 0.93); // floor shock drops spend
      cpaMult   *= supplyEvents.OE_floor;
    }
    if (t === "PMP" && supplyEvents.PMP_cap) {
      spendMult *= supplyEvents.PMP_cap;
    }
    if (t === "PG" && supplyEvents.PG_tight) {
      spendMult *= supplyEvents.PG_tight;
      if (ps === "on") ps = "under";
    }

    // Spend to date
    let baseSpend;
    if (ps === "over")  baseSpend = expected * rnd(1.08, 1.20);
    else if (ps === "under") baseSpend = expected * rnd(0.78, 0.92);
    else                baseSpend = expected * rnd(0.95, 1.05);
    const spendToDate = Math.max(0, baseSpend * spendMult);

    // Saturation (level 5+)
    const saturation = spendToDate / monthly;
    let satMult = 1;
    if (levelIdx >= 4 && saturation > 0.60) {
      satMult = 1 + (saturation - 0.60) * rnd(0.05, 0.12) / 0.01 * 0.01;
      satMult = Math.min(satMult, 1.18);
    }

    // Supply quality drives CPA
    const supplyGood = t === "PG" || (t === "PMP" && Math.random() > 0.25) || (t === "OE" && Math.random() > 0.40);

    let cpa;
    if (ps === "on") {
      cpa = tcpa * rnd(0.95, 1.05);
    } else if (ps === "over" && supplyGood) {
      cpa = tcpa * rnd(0.97, 1.10);
    } else if (ps === "over" && !supplyGood) {
      cpa = tcpa * rnd(1.10, 1.28);
    } else if (ps === "under" && supplyGood) {
      cpa = tcpa * rnd(0.75, 0.93);
    } else {
      cpa = tcpa * rnd(1.04, 1.18);
    }
    cpa *= cpaMult * satMult;

    // Yesterday spend (pacing elasticity)
    const deviation = (spendToDate - expected) / Math.max(expected, 1);
    let yesterday;
    if (deviation >  0.08) yesterday = daily * rnd(0.80, 0.95); // self-correct
    else if (deviation < -0.08) yesterday = daily * rnd(1.05, 1.28); // surge
    else yesterday = daily * rnd(0.95, 1.05);
    yesterday = Math.max(0, yesterday * spendMult);

    // Viewability & win rate
    const viewability = t === "PG" ? rnd(0.70, 0.85) : t === "PMP" ? rnd(0.58, 0.76) : rnd(0.42, 0.65);
    const winRate     = t === "PG" ? rnd(0.85, 0.96) : t === "PMP" ? rnd(0.28, 0.55) : rnd(0.08, 0.28);

    data[t] = {
      monthly, daily, spendToDate, expected, cpa, tcpa,
      yesterday, pacingState: ps, supplyGood, viewability, winRate, saturation,
      supplyEvents: {
        OE_floor: t === "OE" ? supplyEvents.OE_floor : null,
        PMP_cap:  t === "PMP" ? supplyEvents.PMP_cap : null,
        PG_tight: t === "PG"  ? supplyEvents.PG_tight : null,
      },
    };
  });

  return { tacticsData: data, supplyEvents };
}

// ─────────────────────────────────────────────────────────────
// URGENCY ENGINE  (the scoring backbone)
// ─────────────────────────────────────────────────────────────
function calcUrgency(td) {
  const paceGap = (td.spendToDate - td.expected) / Math.max(td.expected, 1);
  const cpaGap  = (td.cpa - td.tcpa) / td.tcpa;
  const urgency = 0.6 * Math.abs(paceGap) + 0.4 * Math.max(0, cpaGap);
  return { urgency, paceGap, cpaGap };
}

function blendedUrgency(tacticsData) {
  let maxU = 0;
  let dominant = null;
  TACTICS.forEach((t) => {
    const { urgency } = calcUrgency(tacticsData[t]);
    if (urgency > maxU) { maxU = urgency; dominant = t; }
  });
  return { maxUrgency: maxU, dominant };
}

// ─────────────────────────────────────────────────────────────
// CORRECT ACTION EVALUATOR
// ─────────────────────────────────────────────────────────────
function evalCorrectAction(tacticsData, levelIdx, cooldown) {
  const phase = LEVELS[levelIdx].phase;
  const { maxUrgency, dominant } = blendedUrgency(tacticsData);

  // Early phase: almost always Do Nothing
  if (phase === "early") {
    // Fail only if user acts, unless urgency extremely high (rare)
    if (maxUrgency < 0.25) {
      return {
        action: "nothing",
        reason: `You're in the learning phase (${fmtPct(LEVELS[levelIdx].pct)} through budget). Urgency is ${(maxUrgency * 100).toFixed(0)}% — below the 18% threshold. Early reallocation disrupts auction learning.`,
      };
    }
  }

  // Level 10 closeout: very conservative
  if (levelIdx === 9) {
    if (maxUrgency < 0.15) {
      return {
        action: "nothing",
        reason: `Final closeout: urgency is ${(maxUrgency * 100).toFixed(0)}%. Total spend is within acceptable range. Do not disturb pacing — land the plane.`,
        isCloseout: true,
      };
    }
    // Small adjustment only
    const d = dominant;
    const td = tacticsData[d];
    const { paceGap, cpaGap } = calcUrgency(td);
    const targets = TACTICS.filter((x) => x !== d);
    const to = paceGap > 0 ? targets.find((x) => calcUrgency(tacticsData[x]).paceGap < 0) || targets[0] : null;
    const from = paceGap < 0 ? targets.find((x) => calcUrgency(tacticsData[x]).paceGap > 0) || targets[0] : null;
    if (to && paceGap > 0.08 && cpaGap > 0.05) {
      const sb = Math.min(td.monthly, tacticsData[to].monthly);
      return {
        action: "reallocate",
        from: d, to,
        minAmount: Math.round(sb * 0.03),
        maxAmount: Math.round(sb * 0.05),
        maxShift:  0.05,
        reason: `Closeout: ${TACTIC_FULL[d]} is overspending with worsening CPA. A tiny shift (3–5%) to ${TACTIC_FULL[to]} stabilises delivery. Anything larger risks underspend.`,
        isCloseout: true,
      };
    }
    return { action: "nothing", reason: "Closeout: system is aligned. Do Nothing to secure a clean landing.", isCloseout: true };
  }

  // ── Standard levels ─────────────────────────────────────────

  if (maxUrgency < 0.10) {
    return {
      action: "nothing",
      reason: `Urgency across all tactics is ${(maxUrgency * 100).toFixed(0)}% — below the 10% threshold. All tactics are within acceptable pacing and CPA bands.`,
    };
  }

  if (maxUrgency >= 0.10 && maxUrgency < 0.18) {
    // Minor bid tweak only
    const td = tacticsData[dominant];
    const { paceGap, cpaGap } = calcUrgency(td);
    if (cpaGap > 0.05 && paceGap > 0.05) {
      return {
        action: "bid_down",
        tactic: dominant,
        reason: `${TACTIC_FULL[dominant]} urgency is ${(maxUrgency * 100).toFixed(0)}% (minor). It's overspending with a rising CPA. A small bid decrease (5–10%) is appropriate — no budget move needed yet.`,
      };
    }
    if (paceGap < -0.10 && td.supplyGood) {
      return {
        action: "bid_up",
        tactic: dominant,
        reason: `${TACTIC_FULL[dominant]} is underpacing but efficient. A small bid increase (5–10%) will recapture volume without a full budget shift.`,
      };
    }
    return { action: "nothing", reason: `Urgency at ${(maxUrgency * 100).toFixed(0)}% — monitor closely but no action yet.` };
  }

  // Urgency ≥ 0.18 → major action
  const td = tacticsData[dominant];
  const { paceGap, cpaGap } = calcUrgency(td);

  // Self-correcting signal → hold
  const yestVsDaily = td.yesterday / td.daily;
  if (paceGap > 0.08 && yestVsDaily < 0.93) {
    return {
      action: "nothing",
      reason: `${TACTIC_FULL[dominant]} is overpacing but yesterday's spend (${fmt$(td.yesterday)} vs ${fmt$(td.daily)} daily) shows self-correction. Hold — the system is rebalancing.`,
    };
  }
  if (paceGap < -0.08 && yestVsDaily > 1.10) {
    return {
      action: "nothing",
      reason: `${TACTIC_FULL[dominant]} is underpacing but yesterday surged (${fmt$(td.yesterday)}), signalling catch-up. Hold.`,
    };
  }

  // Cooldown check
  const maxShiftAllowed = cooldown ? 0.07 : 0.12;

  // Identify best destination
  const others = TACTICS.filter((x) => x !== dominant);
  let to, from;

  if (paceGap > 0) {
    // Dominant is overspending → pull budget out
    to = others
      .filter((x) => calcUrgency(tacticsData[x]).paceGap < 0)
      .sort((a, b) => {
        const da = calcUrgency(tacticsData[a]);
        const db = calcUrgency(tacticsData[b]);
        return (da.cpaGap) - (db.cpaGap);
      })[0] || others[0];
    const sb = Math.min(td.monthly, tacticsData[to].monthly);
    return {
      action: "reallocate",
      from: dominant, to,
      minAmount: Math.round(sb * 0.05),
      maxAmount: Math.round(sb * maxShiftAllowed),
      maxShift: maxShiftAllowed,
      reason: `${TACTIC_FULL[dominant]} urgency is ${(maxUrgency * 100).toFixed(0)}% — overpacing ${fmtPct(paceGap)} with CPA ${cpaGap > 0 ? `${fmtPct(cpaGap)} above` : "near"} target. Reallocate to ${TACTIC_FULL[to]} which has headroom.${cooldown ? " Cooldown in effect: max 7% shift." : ""}`,
    };
  } else {
    // Dominant is underspending
    from = others
      .filter((x) => calcUrgency(tacticsData[x]).paceGap > 0)
      .sort((a, b) => calcUrgency(tacticsData[b]).urgency - calcUrgency(tacticsData[a]).urgency)[0] || others[0];
    if (!from) {
      return {
        action: "bid_up",
        tactic: dominant,
        reason: `${TACTIC_FULL[dominant]} is underpacing but no other tactic has surplus. Increase bids 5–10% to capture more volume.`,
      };
    }
    const sb = Math.min(td.monthly, tacticsData[from].monthly);
    return {
      action: "reallocate",
      from, to: dominant,
      minAmount: Math.round(sb * 0.05),
      maxAmount: Math.round(sb * maxShiftAllowed),
      maxShift: maxShiftAllowed,
      reason: `${TACTIC_FULL[dominant]} is underpacing ${fmtPct(Math.abs(paceGap))} with ${td.supplyGood ? "efficient" : "weak"} CPA. Pull budget from ${TACTIC_FULL[from]} (overspending) to fill the gap.${cooldown ? " Cooldown active: max 7% shift." : ""}`,
    };
  }
}

// ─────────────────────────────────────────────────────────────
// DECISION VALIDATOR
// ─────────────────────────────────────────────────────────────
function validateDecision(userAction, correctAction, tacticsData, levelIdx) {
  const ca = correctAction;

  // ── Do Nothing ───────────────────────────────────────────────
  if (userAction.type === "nothing") {
    if (ca.action === "nothing") return { pass: true };
    return {
      pass: false,
      msg: ca.action === "reallocate"
        ? `You chose Do Nothing, but action was needed. Correct answer: Reallocate from ${TACTIC_FULL[ca.from]} → ${TACTIC_FULL[ca.to]}.`
        : `You chose Do Nothing, but a bid ${ca.action === "bid_up" ? "increase" : "decrease"} on ${TACTIC_FULL[ca.tactic]} was needed.`,
    };
  }

  // ── Bid Tweak ─────────────────────────────────────────────────
  if (userAction.type === "bid_up" || userAction.type === "bid_down") {
    if (ca.action === "nothing") return { pass: false, msg: `No action was needed. The system was self-correcting or urgency was below threshold.` };
    if (ca.action === "reallocate") return { pass: false, msg: `A bid tweak is insufficient here. A full reallocation from ${TACTIC_FULL[ca.from]} to ${TACTIC_FULL[ca.to]} was required.` };
    if (userAction.type !== ca.action) {
      return { pass: false, msg: `Wrong direction: you ${userAction.type === "bid_up" ? "raised" : "lowered"} bids, but a bid ${ca.action === "bid_up" ? "increase" : "decrease"} on ${TACTIC_FULL[ca.tactic]} was correct.` };
    }
    if (userAction.tactic !== ca.tactic) {
      return { pass: false, msg: `Wrong tactic: you adjusted ${TACTIC_FULL[userAction.tactic]}, but ${TACTIC_FULL[ca.tactic]} was the right lever.` };
    }
    const pct = userAction.pct || 0;
    if (pct < 5) return { pass: false, msg: `Too small: a 5–10% bid adjustment was needed.` };
    if (pct > 10) return { pass: false, msg: `Too aggressive: stay within 5–10% to avoid bid shading shock.` };
    return { pass: true };
  }

  // ── Reallocate ───────────────────────────────────────────────
  if (userAction.type === "reallocate") {
    if (ca.action === "nothing") return { pass: false, msg: `You reallocated when the correct answer was Do Nothing. Urgency was below threshold — the system was self-correcting.` };
    if (ca.action === "bid_up" || ca.action === "bid_down") return { pass: false, msg: `A full reallocation was too aggressive here. A minor bid ${ca.action === "bid_up" ? "increase" : "decrease"} on ${TACTIC_FULL[ca.tactic]} was the right move.` };

    if (userAction.from !== ca.from) {
      return { pass: false, msg: `Wrong source: you pulled from ${TACTIC_FULL[userAction.from]}, but the correct source was ${TACTIC_FULL[ca.from]}.` };
    }
    if (userAction.to !== ca.to) {
      return { pass: false, msg: `Wrong destination: you moved to ${TACTIC_FULL[userAction.to]}, but the correct destination was ${TACTIC_FULL[ca.to]}.` };
    }
    const amt = userAction.amount;
    if (!amt || isNaN(amt) || amt <= 0) return { pass: false, msg: `Please enter a valid dollar amount.` };

    if (levelIdx === 9 && ca.isCloseout) {
      if (amt > ca.maxAmount) return { pass: false, msg: `Too much for closeout. Maximum allowed: ${fmt$(ca.maxAmount)}. Large shifts at closeout guarantee underspend.` };
    } else {
      if (amt < ca.minAmount) return { pass: false, msg: `Too small to move the needle. Minimum effective shift: ${fmt$(ca.minAmount)}.` };
      if (amt > ca.maxAmount) return { pass: false, msg: `Overcorrection. Large shifts harm auction learning. Maximum: ${fmt$(ca.maxAmount)}.` };
    }
    return { pass: true };
  }

  return { pass: false, msg: "Unknown decision type." };
}

// ─────────────────────────────────────────────────────────────
// WIN CONDITION CHECK (Level 10)
// ─────────────────────────────────────────────────────────────
function checkWinCondition(tacticsData, budgets) {
  const totalBudget = Object.values(budgets).reduce((a, b) => a + b, 0);
  const totalSpend  = TACTICS.reduce((s, t) => s + tacticsData[t].spendToDate, 0);
  const spendRatio  = totalSpend / totalBudget;

  const weightedTargetCPA = TACTICS.reduce((s, t) => s + BASE_TCPA[t] * budgets[t], 0) / totalBudget;
  const blendedCPA = TACTICS.reduce((s, t) => s + tacticsData[t].cpa * (budgets[t] / totalBudget), 0);
  const cpaRatio   = blendedCPA / weightedTargetCPA;

  const noTacticOver = TACTICS.every((t) => {
    const paceGap = (tacticsData[t].spendToDate - tacticsData[t].expected) / Math.max(tacticsData[t].expected, 1);
    return paceGap <= 0.15;
  });

  const spendOk = spendRatio >= 0.98 && spendRatio <= 1.02;
  const cpaOk   = cpaRatio <= 1.03;

  return { spendOk, cpaOk, noTacticOver, spendRatio, blendedCPA, weightedTargetCPA, totalSpend, totalBudget };
}

// ─────────────────────────────────────────────────────────────
// UI COMPONENTS
// ─────────────────────────────────────────────────────────────

function PaceBar({ spend, expected, monthly, color }) {
  const pct = clamp(spend / monthly, 0, 1.25);
  const expPct = clamp(expected / monthly, 0, 1);
  const over = spend / expected > 1.12;
  const under = spend / expected < 0.88;
  const barColor = over ? "#ef4444" : under ? "#f59e0b" : color;

  return (
    <div style={{ position: "relative", height: 6, background: "#1c2537", borderRadius: 3, overflow: "visible", margin: "6px 0" }}>
      {/* Expected marker */}
      <div style={{ position: "absolute", left: `${clamp(expPct * 100, 0, 100)}%`, top: -3, bottom: -3, width: 2, background: "rgba(255,255,255,0.25)", borderRadius: 1, zIndex: 2 }} />
      <div style={{
        position: "absolute", left: 0, top: 0, height: "100%",
        width: `${clamp(pct * 100, 0, 100)}%`,
        background: barColor,
        borderRadius: 3,
        transition: "width 0.5s ease",
        boxShadow: `0 0 6px ${barColor}80`,
      }} />
    </div>
  );
}

function UrgencyMeter({ value }) {
  const color = value >= 0.18 ? "#ef4444" : value >= 0.10 ? "#f59e0b" : "#22d3ee";
  const label = value >= 0.18 ? "MAJOR ACTION" : value >= 0.10 ? "MINOR TWEAK" : "MONITOR";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, height: 4, background: "#1c2537", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${clamp(value / 0.25, 0, 1) * 100}%`, background: color, transition: "width 0.4s", borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 10, fontWeight: 700, color, letterSpacing: "0.08em", minWidth: 96, textAlign: "right" }}>{label}</span>
    </div>
  );
}

function TacticCard({ tactic, data }) {
  const c = T_COLOR[tactic];
  const { urgency, paceGap, cpaGap } = calcUrgency(data);
  const pctBudget = data.spendToDate / data.monthly;
  const se = data.supplyEvents;

  return (
    <div style={{
      background: "#080f1e",
      border: `1px solid ${urgency >= 0.18 ? c + "80" : "rgba(255,255,255,0.07)"}`,
      borderRadius: 14,
      padding: "18px 20px",
      position: "relative",
      overflow: "hidden",
      transition: "border-color 0.3s",
    }}>
      {/* Top accent */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, background: c, borderRadius: "14px 14px 0 0", opacity: 0.8 }} />

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: c, fontWeight: 700, letterSpacing: "0.12em" }}>{tactic}</div>
          <div style={{ fontSize: 12, color: "#475569", marginTop: 1 }}>{TACTIC_FULL[tactic]}</div>
        </div>
        <div style={{
          fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase",
          padding: "3px 8px", borderRadius: 4,
          background: urgency >= 0.18 ? "rgba(239,68,68,0.15)" : urgency >= 0.10 ? "rgba(245,158,11,0.15)" : "rgba(34,211,238,0.10)",
          color: urgency >= 0.18 ? "#ef4444" : urgency >= 0.10 ? "#f59e0b" : "#22d3ee",
          border: `1px solid ${urgency >= 0.18 ? "rgba(239,68,68,0.3)" : urgency >= 0.10 ? "rgba(245,158,11,0.3)" : "rgba(34,211,238,0.2)"}`,
        }}>
          {urgency >= 0.18 ? "⚠ ACTION" : urgency >= 0.10 ? "△ WATCH" : "● OK"}
        </div>
      </div>

      {/* Supply events */}
      {(se.OE_floor || se.PMP_cap || se.PG_tight) && (
        <div style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 6, padding: "5px 10px", marginBottom: 10, fontSize: 10, color: "#fca5a5" }}>
          {se.OE_floor && `⚡ Floor shock: +${((se.OE_floor - 1) * 100).toFixed(0)}% auction floor`}
          {se.PMP_cap && `⚡ Deal cap hit: delivery constrained`}
          {se.PG_tight && `⚡ Late inventory tightening`}
        </div>
      )}

      {/* Stats grid */}
      {[
        ["Monthly Budget", fmt$(data.monthly)],
        ["Spend to Date", fmt$(data.spendToDate), paceGap > 0.12 ? "#ef4444" : paceGap < -0.12 ? "#f59e0b" : "#e2e8f0"],
        ["Expected Pace", fmt$(data.expected)],
        ["Spend Yesterday", fmt$(data.yesterday)],
      ].map(([label, val, col]) => (
        <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
          <span style={{ fontSize: 11, color: "#475569", letterSpacing: "0.04em" }}>{label}</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, fontWeight: 600, color: col || "#94a3b8" }}>{val}</span>
        </div>
      ))}

      {/* Pacing bar */}
      <div style={{ marginTop: 4 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
          <span style={{ fontSize: 10, color: "#334155" }}>Pacing</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: Math.abs(paceGap) > 0.12 ? (paceGap > 0 ? "#ef4444" : "#f59e0b") : "#64748b" }}>
            {paceGap >= 0 ? "+" : ""}{(paceGap * 100).toFixed(1)}% vs expected
          </span>
        </div>
        <PaceBar spend={data.spendToDate} expected={data.expected} monthly={data.monthly} color={c} />
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 2, fontSize: 9, color: "#334155" }}>
          <span>$0</span>
          <span style={{ color: "#475569" }}>Expected ↑</span>
          <span>{fmt$(data.monthly)}</span>
        </div>
      </div>

      {/* CPA */}
      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0 4px", borderTop: "1px solid rgba(255,255,255,0.04)", marginTop: 6 }}>
        <span style={{ fontSize: 11, color: "#475569" }}>Current CPA</span>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700, color: cpaGap > 0.10 ? "#ef4444" : cpaGap < -0.10 ? "#22d3ee" : "#e2e8f0" }}>
          {fmtCPA(data.cpa)}
        </span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
        <span style={{ fontSize: 11, color: "#334155" }}>Target CPA</span>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#475569" }}>{fmtCPA(data.tcpa)}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
        <span style={{ fontSize: 11, color: "#334155" }}>CPA Gap</span>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: cpaGap > 0.05 ? "#ef4444" : cpaGap < -0.05 ? "#22d3ee" : "#64748b" }}>
          {cpaGap >= 0 ? "+" : ""}{(cpaGap * 100).toFixed(1)}%
        </span>
      </div>

      {/* Urgency meter */}
      <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.04)" }}>
        <div style={{ fontSize: 10, color: "#334155", marginBottom: 5, letterSpacing: "0.08em" }}>URGENCY SCORE: {(urgency * 100).toFixed(0)}%</div>
        <UrgencyMeter value={urgency} />
      </div>

      {/* Viewability / Win Rate */}
      <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
        {[["View%", (data.viewability * 100).toFixed(0) + "%"], ["Win Rate", (data.winRate * 100).toFixed(0) + "%"]].map(([l, v]) => (
          <div key={l} style={{ flex: 1, background: "#0d1525", borderRadius: 6, padding: "5px 8px", textAlign: "center" }}>
            <div style={{ fontSize: 9, color: "#334155", letterSpacing: "0.08em" }}>{l}</div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#64748b", marginTop: 2 }}>{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// START SCREEN
// ─────────────────────────────────────────────────────────────
function StartScreen({ onStart }) {
  return (
    <div style={{ minHeight: "100vh", background: "#030913", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;600;700&family=Syne:wght@700;800&display=swap');
        @keyframes fadeUp { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        .fu { animation: fadeUp 0.5s ease forwards; opacity:0; }
        .fu1 { animation-delay: 0.1s; }
        .fu2 { animation-delay: 0.25s; }
        .fu3 { animation-delay: 0.4s; }
        .fu4 { animation-delay: 0.55s; }
        .fu5 { animation-delay: 0.7s; }
        .startbtn:hover { transform: translateY(-2px); box-shadow: 0 0 40px rgba(99,102,241,0.5) !important; }
      `}</style>
      <div style={{ maxWidth: 800, width: "100%" }}>
        <div className="fu fu1" style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{ display: "inline-block", border: "1px solid rgba(99,102,241,0.3)", borderRadius: 6, padding: "4px 16px", fontSize: 10, color: "#6366f1", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: 20 }}>
            Training Simulation · Scenario 1
          </div>
          <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 44, fontWeight: 800, color: "#f1f5f9", margin: 0, lineHeight: 1.1 }}>
            Programmatic<br /><span style={{ color: "#6366f1" }}>Pacing Simulator</span>
          </h1>
          <p style={{ color: "#475569", fontSize: 15, marginTop: 14, lineHeight: 1.6 }}>
            10-level progression · Urgency-based scoring · Realistic supply dynamics
          </p>
        </div>

        <div className="fu fu2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
          {[
            { icon: "⛓", label: "Open Exchange", sub: "High scale, volatile floors" },
            { icon: "🔒", label: "Private Marketplace", sub: "Stable deals, capped supply" },
            { icon: "📋", label: "Prog. Guaranteed", sub: "Fixed price, predictable" },
          ].map(({ icon, label, sub }) => (
            <div key={label} style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: "14px 16px" }}>
              <div style={{ fontSize: 20, marginBottom: 6 }}>{icon}</div>
              <div style={{ fontWeight: 600, color: "#cbd5e1", fontSize: 13, marginBottom: 3 }}>{label}</div>
              <div style={{ fontSize: 11, color: "#334155" }}>{sub}</div>
            </div>
          ))}
        </div>

        <div className="fu fu3" style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: 24, marginBottom: 20 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 14, alignItems: "center" }}>
            <div style={{ width: 3, height: 14, background: "#6366f1", borderRadius: 2 }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: "#6366f1", letterSpacing: "0.1em", textTransform: "uppercase" }}>Urgency Scoring Engine</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            {[
              { label: "< 10%", col: "#22d3ee", action: "Do Nothing", bg: "rgba(34,211,238,0.08)" },
              { label: "10–18%", col: "#f59e0b", action: "Minor Bid Tweak", bg: "rgba(245,158,11,0.08)" },
              { label: "> 18%", col: "#ef4444", action: "Major Reallocation", bg: "rgba(239,68,68,0.08)" },
            ].map(({ label, col, action, bg }) => (
              <div key={label} style={{ background: bg, border: `1px solid ${col}30`, borderRadius: 8, padding: "12px 14px" }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 15, fontWeight: 700, color: col }}>{label}</div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>{action}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, fontSize: 11, color: "#334155", lineHeight: 1.7 }}>
            Urgency = 0.6 × |Pacing Gap| + 0.4 × max(0, CPA Gap) &nbsp;·&nbsp; One extreme tactic allowed at a time
          </div>
        </div>

        <div className="fu fu4" style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: 24, marginBottom: 28 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 14, alignItems: "center" }}>
            <div style={{ width: 3, height: 14, background: "#22d3ee", borderRadius: 2 }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: "#22d3ee", letterSpacing: "0.1em", textTransform: "uppercase" }}>Best Practices</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              "Never act in the learning phase without clear urgency signal.",
              "Small incremental shifts (5–12%) preserve auction learning.",
              "Yesterday's spend below daily budget = self-correction in progress.",
              "After any move >10%, max shift next level is capped at 7%.",
              "Saturation accelerates CPA after 60% of budget is spent.",
              "Level 10 closeout: max 5% shift. Land the plane — don't chase.",
            ].map((tip, i) => (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <span style={{ color: "#22d3ee", fontSize: 10, marginTop: 3 }}>▸</span>
                <span style={{ fontSize: 12, color: "#475569", lineHeight: 1.5 }}>{tip}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="fu fu5" style={{ textAlign: "center" }}>
          <button
            className="startbtn"
            onClick={onStart}
            style={{
              background: "linear-gradient(135deg, #4338ca, #6366f1)",
              border: "none", borderRadius: 10, padding: "16px 60px",
              color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer",
              letterSpacing: "0.1em", textTransform: "uppercase",
              boxShadow: "0 0 28px rgba(99,102,241,0.35)",
              transition: "all 0.2s",
            }}
          >
            Begin Simulation →
          </button>
          <div style={{ fontSize: 11, color: "#1e293b", marginTop: 12 }}>Win condition: 98–102% budget delivered · Blended CPA ≤ target +3%</div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// FEEDBACK OVERLAY
// ─────────────────────────────────────────────────────────────
function FeedbackOverlay({ pass, msg, correctAction, onNext, isLast, winData }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(3,9,19,0.93)", zIndex: 200,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
      backdropFilter: "blur(6px)",
    }}>
      <div style={{
        background: "#080f1e",
        border: `2px solid ${pass ? "#22d3ee" : "#ef4444"}`,
        borderRadius: 16, padding: 36, maxWidth: 560, width: "100%",
        boxShadow: `0 0 60px ${pass ? "rgba(34,211,238,0.15)" : "rgba(239,68,68,0.15)"}`,
        fontFamily: "'DM Sans', sans-serif",
      }}>
        <div style={{ textAlign: "center", fontSize: 44, marginBottom: 12 }}>{pass ? "✅" : "❌"}</div>
        <div style={{ fontFamily: "'Syne', sans-serif", textAlign: "center", fontSize: 24, fontWeight: 800, color: pass ? "#22d3ee" : "#ef4444", marginBottom: 20 }}>
          {pass ? "Correct Decision" : "Wrong Call"}
        </div>

        {!pass && (
          <div style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)", borderRadius: 8, padding: 16, marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: "#ef4444", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 8 }}>What Went Wrong</div>
            <p style={{ color: "#fca5a5", fontSize: 13, margin: 0, lineHeight: 1.65 }}>{msg}</p>
          </div>
        )}

        <div style={{ background: "rgba(99,102,241,0.07)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 8, padding: 16, marginBottom: winData ? 16 : 0 }}>
          <div style={{ fontSize: 11, color: "#818cf8", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 8 }}>
            {pass ? "Why This Was Right" : "Correct Answer"}
          </div>
          <p style={{ color: "#c7d2fe", fontSize: 13, margin: 0, lineHeight: 1.65 }}>{correctAction.reason}</p>
          {correctAction.action === "reallocate" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <span style={{ background: "rgba(249,115,22,0.12)", border: "1px solid rgba(249,115,22,0.25)", borderRadius: 6, padding: "3px 10px", fontSize: 11, color: "#fb923c" }}>
                From: {TACTIC_FULL[correctAction.from]}
              </span>
              <span style={{ color: "#334155", alignSelf: "center" }}>→</span>
              <span style={{ background: "rgba(34,211,238,0.10)", border: "1px solid rgba(34,211,238,0.2)", borderRadius: 6, padding: "3px 10px", fontSize: 11, color: "#2dd4bf" }}>
                To: {TACTIC_FULL[correctAction.to]}
              </span>
              <span style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 6, padding: "3px 10px", fontSize: 11, color: "#818cf8" }}>
                {fmt$(correctAction.minAmount)} – {fmt$(correctAction.maxAmount)}
              </span>
            </div>
          )}
          {(correctAction.action === "bid_up" || correctAction.action === "bid_down") && (
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <span style={{ background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 6, padding: "3px 10px", fontSize: 11, color: "#818cf8" }}>
                {correctAction.action === "bid_up" ? "↑ Increase" : "↓ Decrease"} bids on {TACTIC_FULL[correctAction.tactic]} by 5–10%
              </span>
            </div>
          )}
        </div>

        {winData && (
          <div style={{ background: "rgba(34,211,238,0.07)", border: "1px solid rgba(34,211,238,0.2)", borderRadius: 8, padding: 16, marginTop: 16 }}>
            <div style={{ fontSize: 11, color: "#22d3ee", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 10 }}>Closeout Preview</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {[
                ["Total Spend", fmt$(winData.totalSpend), winData.spendOk ? "#22d3ee" : "#ef4444"],
                ["Budget", fmt$(winData.totalBudget), "#64748b"],
                ["Blended CPA", fmtCPA(winData.blendedCPA), winData.cpaOk ? "#22d3ee" : "#ef4444"],
                ["CPA Target", fmtCPA(winData.weightedTargetCPA), "#64748b"],
              ].map(([l, v, c]) => (
                <div key={l} style={{ background: "#0d1525", borderRadius: 6, padding: "8px 12px" }}>
                  <div style={{ fontSize: 10, color: "#334155" }}>{l}</div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 14, fontWeight: 700, color: c || "#94a3b8", marginTop: 2 }}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 24, textAlign: "center" }}>
          <button
            onClick={onNext}
            style={{
              background: pass ? "linear-gradient(135deg, #0891b2, #22d3ee)" : "linear-gradient(135deg, #4338ca, #6366f1)",
              border: "none", borderRadius: 8, padding: "13px 44px",
              color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer",
              letterSpacing: "0.08em", textTransform: "uppercase",
              transition: "all 0.2s",
            }}
          >
            {pass ? (isLast ? "See Final Results →" : "Continue →") : "Restart Simulation"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// WIN SCREEN
// ─────────────────────────────────────────────────────────────
function WinScreen({ score, win, winData, onRestart }) {
  return (
    <div style={{ minHeight: "100vh", background: "#030913", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ maxWidth: 600, width: "100%", textAlign: "center" }}>
        <div style={{ fontSize: 72, marginBottom: 20 }}>{win ? "🏆" : "📉"}</div>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 36, fontWeight: 800, color: win ? "#22d3ee" : "#ef4444", marginBottom: 8 }}>
          {win ? "You Win" : "Simulation Failed"}
        </h1>
        <p style={{ color: "#475569", fontSize: 14, marginBottom: 32, lineHeight: 1.6 }}>
          {win
            ? "You successfully balanced pacing pressure, auction volatility, and CPA efficiency across 10 checkpoints."
            : "The campaign missed its delivery or efficiency targets. Review your decisions and try again."}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            ["Score", `${score}/10`, score >= 8 ? "#22d3ee" : score >= 6 ? "#f59e0b" : "#ef4444"],
            ["Total Spend", fmt$(winData.totalSpend), winData.spendOk ? "#22d3ee" : "#ef4444"],
            ["Blended CPA", fmtCPA(winData.blendedCPA), winData.cpaOk ? "#22d3ee" : "#ef4444"],
          ].map(([l, v, c]) => (
            <div key={l} style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: "16px" }}>
              <div style={{ fontSize: 10, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>{l}</div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 22, fontWeight: 700, color: c }}>{v}</div>
            </div>
          ))}
        </div>

        <div style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: 20, marginBottom: 28, textAlign: "left" }}>
          <div style={{ fontSize: 11, color: "#334155", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 12 }}>Win Conditions</div>
          {[
            ["98–102% budget delivered", winData.spendOk, `${(winData.spendRatio * 100).toFixed(1)}% delivered`],
            ["Blended CPA ≤ target +3%", winData.cpaOk, `${fmtCPA(winData.blendedCPA)} vs ${fmtCPA(winData.weightedTargetCPA)} target`],
            ["No tactic >15% overspent", winData.noTacticOver, winData.noTacticOver ? "Passed" : "One tactic exceeded"],
          ].map(([label, passed, detail]) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: passed ? "#22d3ee" : "#ef4444", fontSize: 13 }}>{passed ? "✓" : "✗"}</span>
                <span style={{ fontSize: 13, color: "#94a3b8" }}>{label}</span>
              </div>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: passed ? "#22d3ee" : "#ef4444" }}>{detail}</span>
            </div>
          ))}
        </div>

        <button
          onClick={onRestart}
          style={{
            background: "linear-gradient(135deg, #4338ca, #6366f1)",
            border: "none", borderRadius: 10, padding: "14px 48px",
            color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer",
            textTransform: "uppercase", letterSpacing: "0.1em",
          }}
        >
          Play Again
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN GAME SCREEN
// ─────────────────────────────────────────────────────────────
function GameScreen({ state, onDecision }) {
  const { budgets, levelIdx, levelData, correctAction, score, cooldown } = state;
  const level = LEVELS[levelIdx];
  const [decision, setDecision] = useState("nothing");
  const [reallocFrom, setReallocFrom] = useState("OE");
  const [reallocTo, setReallocTo]   = useState("PMP");
  const [amount, setAmount]         = useState("");
  const [bidTactic, setBidTactic]   = useState("OE");
  const [bidPct, setBidPct]         = useState("");
  const [showTips, setShowTips]     = useState(false);

  const totalBudget = Object.values(budgets).reduce((a, b) => a + b, 0);
  const totalSpend  = TACTICS.reduce((s, t) => s + levelData[t].spendToDate, 0);
  const { maxUrgency } = blendedUrgency(levelData);
  const phaseColor  = PHASE_COLOR[level.phase];

  const handleSubmit = () => {
    let userAction;
    if (decision === "nothing") {
      userAction = { type: "nothing" };
    } else if (decision === "reallocate") {
      userAction = { type: "reallocate", from: reallocFrom, to: reallocTo, amount: parseFloat(amount) };
    } else {
      userAction = { type: decision, tactic: bidTactic, pct: parseFloat(bidPct) };
    }
    const result = validateDecision(userAction, correctAction, levelData, levelIdx);
    onDecision(userAction, result);
  };

  return (
    <div style={{ minHeight: "100vh", background: "#030913", fontFamily: "'DM Sans', sans-serif", color: "#e2e8f0" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;600;700&family=Syne:wght@700;800&display=swap');
        select, input { font-family: 'DM Sans', sans-serif; }
        select option { background: #0d1525; }
        .decbtn { transition: all 0.15s; }
        .decbtn:hover { filter: brightness(1.1); }
        .submitbtn:hover { transform: translateY(-1px); }
      `}</style>

      {/* ── TOP NAV ── */}
      <div style={{ background: "#030913", borderBottom: "1px solid rgba(255,255,255,0.05)", padding: "12px 28px", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span style={{ fontFamily: "'Syne', sans-serif", fontSize: 13, fontWeight: 800, color: "#6366f1", letterSpacing: "0.08em" }}>PACING SIM</span>
          <div style={{ display: "flex", gap: 3 }}>
            {LEVELS.map((l, i) => (
              <div key={i} style={{
                width: i <= levelIdx ? 20 : 8, height: 4, borderRadius: 2,
                background: i < levelIdx ? "#6366f1" : i === levelIdx ? "#818cf8" : "#0f1929",
                transition: "all 0.3s",
              }} />
            ))}
          </div>
          <span style={{ fontSize: 11, color: "#334155" }}>Level {levelIdx + 1} / 10</span>
        </div>
        <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 9, color: "#334155", letterSpacing: "0.08em", textTransform: "uppercase" }}>Day</div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: "#e2e8f0" }}>{level.dayNum}<span style={{ fontSize: 10, color: "#334155" }}>/30</span></div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 9, color: "#334155", letterSpacing: "0.08em", textTransform: "uppercase" }}>Score</div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: "#22d3ee" }}>{score}<span style={{ fontSize: 10, color: "#334155" }}>/{levelIdx}</span></div>
          </div>
          <div style={{
            fontSize: 10, fontWeight: 700, padding: "4px 12px", borderRadius: 6, letterSpacing: "0.1em",
            background: `${phaseColor}15`, color: phaseColor, border: `1px solid ${phaseColor}30`,
          }}>
            {PHASE_LABEL[level.phase].toUpperCase()}
          </div>
          {cooldown && (
            <div style={{ fontSize: 10, fontWeight: 700, padding: "4px 10px", borderRadius: 6, background: "rgba(249,115,22,0.12)", color: "#f97316", border: "1px solid rgba(249,115,22,0.25)" }}>
              ⚡ COOLDOWN: MAX 7%
            </div>
          )}
          <button
            onClick={() => setShowTips(!showTips)}
            style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 6, padding: "5px 12px", color: "#818cf8", fontSize: 11, cursor: "pointer", fontWeight: 600 }}
          >
            {showTips ? "Hide Tips" : "📋 Tips"}
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "24px 24px 40px" }}>
        {/* ── SUMMARY BAR ── */}
        <div style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12, padding: "14px 22px", marginBottom: 20, display: "flex", gap: 28, flexWrap: "wrap", alignItems: "center" }}>
          {[
            ["Total Budget", fmt$(totalBudget)],
            ["Total Spend", fmt$(totalSpend)],
            ["Month Pct", fmtPct(level.dayNum / 30)],
            ["Expected Pace", fmt$(totalBudget * level.pct)],
          ].map(([label, val]) => (
            <div key={label}>
              <div style={{ fontSize: 9, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: "#94a3b8", marginTop: 2 }}>{val}</div>
            </div>
          ))}
          <div style={{ marginLeft: "auto", textAlign: "right" }}>
            <div style={{ fontSize: 9, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em" }}>Overall Urgency</div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: maxUrgency >= 0.18 ? "#ef4444" : maxUrgency >= 0.10 ? "#f59e0b" : "#22d3ee", marginTop: 2 }}>
              {(maxUrgency * 100).toFixed(0)}%
            </div>
          </div>
        </div>

        {/* ── TIPS ── */}
        {showTips && (
          <div style={{ background: "#080f1e", border: "1px solid rgba(99,102,241,0.2)", borderRadius: 10, padding: 18, marginBottom: 18 }}>
            <div style={{ fontSize: 11, color: "#818cf8", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 10 }}>Best Practices</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              {["Never act in the learning phase without clear urgency.", "5–12% shifts preserve auction learning.", "Yesterday spend < daily = system self-correcting.", "After >10% move, cooldown limits next shift to 7%.", "Saturation kicks in past 60% of budget spent.", "Level 10: max 5% shift. Don't chase."].map((t, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <span style={{ color: "#22d3ee", fontSize: 9, marginTop: 4 }}>▸</span>
                  <span style={{ fontSize: 11, color: "#475569", lineHeight: 1.5 }}>{t}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── TACTIC CARDS ── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
          {TACTICS.map((t) => <TacticCard key={t} tactic={t} data={levelData[t]} />)}
        </div>

        {/* ── DECISION PANEL ── */}
        <div style={{ background: "#080f1e", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 26 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <div style={{ width: 3, height: 14, background: "#6366f1", borderRadius: 2 }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: "#6366f1", letterSpacing: "0.1em", textTransform: "uppercase" }}>Your Decision — {level.label}</span>
          </div>

          {/* Decision type row */}
          <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
            {[
              { id: "nothing",    label: "⏸  Do Nothing" },
              { id: "reallocate", label: "⇄  Reallocate Budget" },
              { id: "bid_up",     label: "↑  Increase Bids" },
              { id: "bid_down",   label: "↓  Decrease Bids" },
            ].map(({ id, label }) => (
              <button
                key={id}
                className="decbtn"
                onClick={() => setDecision(id)}
                style={{
                  flex: 1, padding: "11px 8px", borderRadius: 8, cursor: "pointer",
                  border: `1.5px solid ${decision === id ? "#6366f1" : "rgba(255,255,255,0.08)"}`,
                  background: decision === id ? "rgba(99,102,241,0.12)" : "#030913",
                  color: decision === id ? "#818cf8" : "#334155",
                  fontSize: 12, fontWeight: 700, letterSpacing: "0.04em",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Conditional inputs */}
          <div style={{ opacity: decision === "nothing" ? 0.25 : 1, pointerEvents: decision === "nothing" ? "none" : "auto", transition: "opacity 0.2s" }}>
            {decision === "reallocate" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
                {[
                  { label: "From Tactic", val: reallocFrom, set: setReallocFrom, opts: TACTICS },
                  { label: "To Tactic",   val: reallocTo,   set: setReallocTo,   opts: TACTICS.filter(t => t !== reallocFrom) },
                ].map(({ label, val, set, opts }) => (
                  <div key={label}>
                    <label style={{ fontSize: 10, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>{label}</label>
                    <select value={val} onChange={e => set(e.target.value)} style={{ width: "100%", background: "#0d1525", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, padding: "9px 12px", color: "#e2e8f0", fontSize: 13, outline: "none" }}>
                      {opts.map(t => <option key={t} value={t}>{TACTIC_FULL[t]}</option>)}
                    </select>
                  </div>
                ))}
                <div>
                  <label style={{ fontSize: 10, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>Amount ($)</label>
                  <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 450" style={{ width: "100%", background: "#0d1525", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, padding: "9px 12px", color: "#e2e8f0", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
                </div>
              </div>
            )}
            {(decision === "bid_up" || decision === "bid_down") && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ fontSize: 10, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>Tactic</label>
                  <select value={bidTactic} onChange={e => setBidTactic(e.target.value)} style={{ width: "100%", background: "#0d1525", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, padding: "9px 12px", color: "#e2e8f0", fontSize: 13, outline: "none" }}>
                    {TACTICS.map(t => <option key={t} value={t}>{TACTIC_FULL[t]}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 10, color: "#334155", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 }}>Adjustment % (5–10)</label>
                  <input type="number" value={bidPct} onChange={e => setBidPct(e.target.value)} placeholder="e.g. 7" min="1" max="20" style={{ width: "100%", background: "#0d1525", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, padding: "9px 12px", color: "#e2e8f0", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
                </div>
              </div>
            )}
          </div>

          <button
            className="submitbtn"
            onClick={handleSubmit}
            style={{
              width: "100%", background: "linear-gradient(135deg, #3730a3, #6366f1)",
              border: "none", borderRadius: 9, padding: "15px",
              color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer",
              textTransform: "uppercase", letterSpacing: "0.1em",
              boxShadow: "0 0 24px rgba(99,102,241,0.25)",
              transition: "all 0.2s",
            }}
          >
            Submit Decision
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// APP ORCHESTRATOR
// ─────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("start");
  const [gameState, setGameState] = useState(null);
  const [feedback, setFeedback] = useState(null); // { pass, msg, correctAction, winData }
  const [finalWinData, setFinalWinData] = useState(null);
  const [won, setWon] = useState(false);

  const startGame = () => {
    const budgets = genBudgets();
    const { tacticsData } = generateLevelData(budgets, 0, null, false);
    const correctAction = evalCorrectAction(tacticsData, 0, false);
    setGameState({ budgets, levelIdx: 0, levelData: tacticsData, correctAction, score: 0, cooldown: false, prevActions: null });
    setFeedback(null);
    setFinalWinData(null);
    setScreen("game");
  };

  const handleDecision = (userAction, result) => {
    const gs = gameState;
    const newScore = result.pass ? gs.score + 1 : gs.score;

    // Track cooldown: if reallocated > 10% of smaller tactic, cooldown next level
    let nextCooldown = false;
    if (result.pass && userAction.type === "reallocate") {
      const smaller = Math.min(gs.budgets[userAction.from], gs.budgets[userAction.to]);
      if (userAction.amount / smaller > 0.10) nextCooldown = true;
    }

    // Build winData for closeout preview
    let winData = null;
    if (gs.levelIdx === 9) {
      winData = checkWinCondition(gs.levelData, gs.budgets);
    }

    setGameState({ ...gs, score: newScore });
    setFeedback({ pass: result.pass, msg: result.msg, correctAction: gs.correctAction, winData, nextCooldown });
    setScreen("feedback");
  };

  const handleNext = () => {
    const gs = gameState;
    const fb = feedback;

    if (!fb.pass) {
      setScreen("start");
      return;
    }

    const nextIdx = gs.levelIdx + 1;

    // End of game
    if (nextIdx >= LEVELS.length) {
      const wd = checkWinCondition(gs.levelData, gs.budgets);
      const didWin = wd.spendOk && wd.cpaOk && wd.noTacticOver;
      setFinalWinData(wd);
      setWon(didWin);
      setScreen("win");
      return;
    }

    // Build carry-forward actions
    const prevActions = {};
    const lastAction = feedback.correctAction;
    if (lastAction.action === "reallocate") {
      prevActions.realloc_from = lastAction.from;
      prevActions.realloc_to   = lastAction.to;
    } else if (lastAction.action === "bid_up")   prevActions.bid_up   = lastAction.tactic;
    else if (lastAction.action === "bid_down") prevActions.bid_down = lastAction.tactic;

    const cooldown = fb.nextCooldown;
    const { tacticsData } = generateLevelData(gs.budgets, nextIdx, prevActions, cooldown);
    const correctAction = evalCorrectAction(tacticsData, nextIdx, cooldown);

    setGameState({ ...gs, levelIdx: nextIdx, levelData: tacticsData, correctAction, cooldown });
    setFeedback(null);
    setScreen("game");
  };

  if (screen === "start") return <StartScreen onStart={startGame} />;
  if (screen === "win")   return <WinScreen score={gameState?.score || 0} win={won} winData={finalWinData} onRestart={() => setScreen("start")} />;

  if (screen === "feedback") {
    return (
      <>
        <GameScreen state={gameState} onDecision={() => {}} />
        <FeedbackOverlay
          pass={feedback.pass}
          msg={feedback.msg}
          correctAction={feedback.correctAction}
          onNext={handleNext}
          isLast={gameState.levelIdx === 9}
          winData={feedback.winData}
        />
      </>
    );
  }

  if (screen === "game") {
    return <GameScreen state={gameState} onDecision={handleDecision} />;
  }

  return null;
}
