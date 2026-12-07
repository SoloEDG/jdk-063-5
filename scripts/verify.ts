/* 双裂隙架桥场景的无依赖检验脚本：node scripts/verify.ts
 * 同时作为参数标定打印表。退出码非 0 表示不变量被破坏。 */
import {
  defaultParams, computeLayout, soloForecast, runPlan, PRESET_PLANS,
  runVerification, sampleFrame,
} from '../src/bridge/engine.ts';
import type { SimParams } from '../src/bridge/engine.ts';

const p: SimParams = defaultParams();
const layout = computeLayout(p);

console.log('=== 场景布局 ===');
for (const f of layout.fissures) {
  console.log(`桥 ${f.code}: x[${f.xL},${f.xR}] W=${f.W} 附着 L=${f.adhesion.l} R=${f.adhesion.r}`);
}

console.log('\n=== 单独投入全部预算时的峰值力学（回流峰值+全含水）===');
for (const id of [0, 1] as const) {
  const m = soloForecast(p, id, layout);
  console.log(
    `桥 ${layout.fissures[id].code}: d=${(p.baseThick + p.thickPerBinder * (p.budget - p.baseBinder)).toFixed(2)} ` +
    `sag=${m.sag.toFixed(1)} T=${m.tension.toFixed(1)} capT=${m.capTension.toFixed(1)} uT=${m.uT.toFixed(2)} | ` +
    `CcL=${m.capContactL.toFixed(1)} uCL=${m.uCL.toFixed(2)} CcR=${m.capContactR.toFixed(1)} uCR=${m.uCR.toFixed(2)} | ` +
    `Cf=${m.capFlow.toFixed(1)} uFlowReq=${m.uFlowDemand.toFixed(2)}`
  );
}

console.log('\n=== 单桥黏结料扫描（r=加粗料）下的最紧利用率 ===');
for (const id of [0, 1] as const) {
  const f = layout.fissures[id];
  const row: string[] = [];
  for (const r of [0, 8, 14, 18, 24, 30, 32, 34, 40, 48, 56]) {
    const pp = { ...p, budget: p.baseBinder + r };
    const m = soloForecast(pp, id, computeLayout(pp));
    const u = Math.max(m.uT, m.uCL, m.uCR);
    row.push(`r${r}:${u.toFixed(2)}${u <= 1 ? '✓' : '✗'}(CL${m.uCL.toFixed(1)},T${m.uT.toFixed(1)})`);
  }
  console.log(`桥 ${f.code} W=${f.W} aL=${f.adhesion.l}: ${row.join('  ')}`);
}

console.log('\n=== 预设顺序全量推演 ===');
for (const plan of PRESET_PLANS) {
  const run = runPlan(p, plan);
  const o = run.outcome;
  const pk = o.peak;
  console.log(
    `\n[${plan.id}] ${plan.name} -> ${o.status}` +
    (o.completeT != null ? ` 完成t=${o.completeT.toFixed(1)}` : '') +
    (o.breakT != null ? ` 断桥t=${o.breakT.toFixed(1)} 桥${o.breakBridge}` : '') +
    ` 送达=${o.delivered.toFixed(1)}/${p.quota} 用料=${o.materialUsed.toFixed(1)}/${p.budget} 守恒err=${o.conservationErr.toExponential(1)}`
  );
  console.log(
    `  峰值 util 桥Ⅰ: uT=${pk.uT[0].toFixed(2)} uCL=${pk.uCL[0].toFixed(2)} uCR=${pk.uCR[0].toFixed(2)} uFlow=${pk.uFlow[0].toFixed(2)} | ` +
    `桥Ⅱ: uT=${pk.uT[1].toFixed(2)} uCL=${pk.uCL[1].toFixed(2)} uCR=${pk.uCR[1].toFixed(2)} uFlow=${pk.uFlow[1].toFixed(2)}`
  );
  if (o.breakReason) console.log(`  失效原因: ${o.breakReason}`);
  console.log('  残枝存粮: ' + o.residual.slice(0, 4).map((g) => `${g.title}=${g.grain.toFixed(1)}[e${g.edges.join('/')}]`).join('  '));
  // 关键时间点取样
  for (const tt of [8, 12, 16, 19, 21, 26, 33]) {
    const fr = sampleFrame(run, tt);
    const b1 = fr.bridges[1];
    console.log(
      `   t=${String(tt).padStart(2)} F=${fr.delivered.toFixed(4).padStart(6)} stocks=[${fr.stocks.map((s) => s.toFixed(1)).join(',')}] ` +
      `BⅡ=${b1.phase} h=${b1.hydration.toFixed(2)} env=${b1.env.toFixed(2)} uCL=${b1.mech ? b1.mech.uCL.toFixed(2) : '-'} uT=${b1.mech ? b1.mech.uT.toFixed(2) : '-'} q=${b1.q.toFixed(1)}`
    );
  }
}

console.log('\n=== 结构化检验 ===');
const checks = runVerification(p);
let failed = 0;
for (const c of checks) {
  console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.title}\n       ${c.detail}`);
  if (!c.pass) failed++;
}

if (failed > 0) {
  console.error(`\n${failed} 项检验失败`);
  process.exit(1);
}
console.log('\n全部检验通过 ✓');
