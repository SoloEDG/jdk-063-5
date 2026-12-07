import { defaultParams, runPlan, PRESET_PLANS, sampleFrame } from '../src/bridge/engine.ts';
const p = defaultParams();
for (const id of ['race', 'b-first', 'even']) {
  const plan = PRESET_PLANS.find((x) => x.id === id)!;
  const run = runPlan(p, plan);
  for (const tt of [15.95, 16.0, 16.05, 20.5, 33.9]) {
    const fr = sampleFrame(run, tt);
    console.log(id, 't=', tt,
      'B0 q=', fr.bridges[0].q.toFixed(2), 'aliveE1=', fr.edgeAlive[1], 'carryE1=', fr.carries[1].toFixed(2),
      'LA=', fr.stocks[1].toFixed(1), 'RA=', fr.stocks[2].toFixed(1), 'LB=', fr.stocks[3].toFixed(1),
      '| B1 q=', fr.bridges[1].q.toFixed(2), 'aliveE3=', fr.edgeAlive[3], 'carryE3=', fr.carries[3].toFixed(2));
  }
}
