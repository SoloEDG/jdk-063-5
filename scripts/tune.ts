/* 标定搜索 v3：以“回流峰值+全含水”的设计利用率区间为硬目标，
 * 再用完整推演确认五个顺序的状态/时刻。 */
import { defaultParams, runPlan, PRESET_PLANS, computeLayout, computeMechanics } from '../src/bridge/engine.ts';
import type { SimParams, Mechanics } from '../src/bridge/engine.ts';

function designU(p: SimParams, id: 0 | 1, r: number): { u: number; m: Mechanics } {
  const layout = computeLayout(p);
  const f = layout.fissures[id];
  const m = computeMechanics({
    p, W: f.W, adhesionL: f.adhesion.l, adhesionR: f.adhesion.r,
    binder: p.baseBinder + r, thick: p.baseThick + p.thickPerBinder * r,
    hydration: 1, env: 1, carry: 0,
  });
  return { u: Math.max(m.uT, m.uCL, m.uCR), m };
}

function score(p: SimParams): { score: number; notes: string[] } {
  const notes: string[] = [];
  let s = 0;
  const band = (u: number, lo: number, hi: number, pts: number, label: string) => {
    if (u >= lo && u <= hi) s += pts; else notes.push(`${label}=${u.toFixed(2)}不在[${lo},${hi}]`);
  };
  // 桥Ⅱ（关键短板）材料阈值
  band(designU(p, 1, 0).u, 1.5, 3.2, 8, 'B r0');
  band(designU(p, 1, 14).u, 1.2, 1.7, 10, 'B r14');
  band(designU(p, 1, 24).u, 1.1, 1.45, 12, 'B r24');
  band(designU(p, 1, 30).u, 0.8, 0.97, 14, 'B r30');
  band(designU(p, 1, 32).u, 0.75, 0.93, 8, 'B r32');
  band(designU(p, 1, 56).u, 0.45, 0.8, 8, 'B r56solo');
  // 桥Ⅰ（壁好、跨短）在赢家分配下必须稳
  band(designU(p, 0, 16).u, 0.4, 0.9, 6, 'A r16');
  band(designU(p, 0, 18).u, 0.4, 0.9, 6, 'A r18');
  band(designU(p, 0, 24).u, 0.4, 0.95, 4, 'A r24');
  band(designU(p, 0, 34).u, 0.35, 0.9, 4, 'A r34');

  // 完整推演
  const runs = PRESET_PLANS.map((plan) => runPlan(p, plan));
  const byId = new Map(runs.map((r) => [r.plan.id, r]));
  const even = byId.get('even')!;
  const heavy = byId.get('a-heavy')!;
  const first = byId.get('b-first')!;
  const margin = byId.get('b-margin')!;
  const race = byId.get('race')!;
  if (even.outcome.status === 'broken' && even.outcome.breakBridge === 1 && (even.outcome.breakT ?? 0) >= 17.5) s += 10;
  else notes.push(`even ${even.outcome.status}@${even.outcome.breakT?.toFixed(1)}`);
  if (heavy.outcome.status === 'broken' && heavy.outcome.breakBridge === 1 && (heavy.outcome.breakT ?? 0) >= 16) s += 10;
  else notes.push(`heavy ${heavy.outcome.status}@${heavy.outcome.breakT?.toFixed(1)}`);
  if (first.outcome.status === 'delivered' && first.outcome.breakBridge === null && (first.outcome.completeT ?? 0) <= 29) s += 12;
  else notes.push(`first ${first.outcome.status}`);
  if (margin.outcome.status === 'delivered' && margin.outcome.breakBridge === null) s += 8;
  else notes.push(`margin ${margin.outcome.status}`);
  if (race.outcome.status === 'broken') s += 4; else notes.push('race未断');
  // 残粮守恒
  if (runs.every((r) => r.outcome.conservationErr < 1e-6)) s += 4;
  return { score: s, notes };
}

const grid: Partial<SimParams>[] = [];
for (const adhesionCoeff of [7, 8, 9, 10, 11]) {
  for (const contactBase of [0.2, 0.35, 0.5]) {
    for (const contactCementK of [0.55, 0.7, 0.85]) {
      for (const cementPower of [1.45, 1.6, 1.75]) {
        for (const surgeCoeff of [26, 30, 34]) {
          for (const surgeTime of [20.5, 21.5]) {
            grid.push({ adhesionCoeff, contactBase, contactCementK, cementPower, surgeCoeff, surgeTime, quota: 70 });
          }
        }
      }
    }
  }
}

let best: { p: SimParams; score: number; notes: string[] } | null = null;
const ranked: { p: SimParams; score: number; notes: string[] }[] = [];
for (const over of grid) {
  const p = { ...defaultParams(), ...over };
  const r = score(p);
  ranked.push({ p, ...r });
  if (!best || r.score > best.score) best = { p, ...r };
}
ranked.sort((a, b) => b.score - a.score);
for (const c of ranked.slice(0, 5)) {
  const p = c.p;
  const runs = PRESET_PLANS.map((plan) => runPlan(p, plan));
  const summ = runs.map((r) => {
    const o = r.outcome;
    return `${r.plan.id}:${o.status}${o.breakBridge !== null ? `@${o.breakT?.toFixed(1)}b${o.breakBridge}F${o.delivered.toFixed(0)}` : `✓@${o.completeT?.toFixed(1)}`}`;
  }).join(' | ');
  const u = (id: 0 | 1, r: number) => designU(p, id, r).u.toFixed(2);
  console.log(`score=${c.score} τ=${p.adhesionCoeff} base=${p.contactBase} K=${p.contactCementK} pow=${p.cementPower} ks=${p.surgeCoeff} tS=${p.surgeTime}`);
  console.log(`  U B: r0=${u(1, 0)} r14=${u(1, 14)} r24=${u(1, 24)} r30=${u(1, 30)} r32=${u(1, 32)} r56=${u(1, 56)} | A r16=${u(0, 16)} r18=${u(0, 18)}`);
  console.log(`  ${summ}`);
  if (c.notes.length) console.log(`  notes: ${c.notes.join('; ')}`);
}
