/* 调试指定候选参数下 even / race 桥Ⅱ 的逐拍力学 */
import { defaultParams, runPlan, PRESET_PLANS } from '../src/bridge/engine.ts';

const p = { ...defaultParams(), adhesionCoeff: 9, contactCementK: 0.65, cementPower: 1.5, surgeCoeff: 28, surgeTime: 20.5, quota: 70 };

for (const id of ['even', 'race']) {
  const plan = PRESET_PLANS.find((x) => x.id === id)!;
  const run = runPlan(p, plan);
  console.log(`\n===== ${id} outcome=${run.outcome.status} breakT=${run.outcome.breakT} reason=${run.outcome.breakReason}`);
  for (const ev of run.events) console.log(`  [${ev.t.toFixed(2)}] ${ev.kind}: ${ev.text}`);
  // 打印桥Ⅱ每个帧的关键量（每 0.25s）
  for (const fr of run.frames) {
    if (fr.t < 10 || fr.t > 22) continue;
    const b = fr.bridges[1];
    if (Math.abs((fr.t * 4) % 1) > 0.01) continue;
    const m = b.mech;
    console.log(
      `t=${fr.t.toFixed(2)} ${b.phase.padEnd(7)} h=${b.hydration.toFixed(2)} env=${fr.surgeEnv[1].toFixed(3)} binder=${b.binder.toFixed(1)} d=${b.thick.toFixed(2)} ` +
      (m ? `P=${m.load.toFixed(1)} sag=${m.sag.toFixed(1)} T=${m.tension.toFixed(2)} CcL=${m.capContactL.toFixed(2)} uCL=${m.uCL.toFixed(3)} uT=${m.uT.toFixed(3)}` : '-') +
      (b.failure ? ` FAIL@${b.failure.t.toFixed(2)} ${b.failure.mode}${b.failure.wall ?? ''} util=${b.failure.util.toFixed(2)}` : '')
    );
  }
}
