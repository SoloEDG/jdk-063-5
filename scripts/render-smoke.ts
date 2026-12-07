/* 渲染冒烟：用无操作 Canvas2D 桩遍历所有计划/时刻/极端参数，确保 renderScene 不抛错 */
import { defaultParams, runPlan, PRESET_PLANS, sampleFrame } from '../src/bridge/engine.ts';
import type { SimParams } from '../src/bridge/engine.ts';
import { renderScene } from '../src/bridge/render.ts';

function makeCtx() {
  const grad = { addColorStop() {} };
  const store: Record<string, unknown> = {};
  const target: Record<string, unknown> = {
    canvas: { width: 1120, height: 600 },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 42, actualBoundingBoxAscent: 8 }),
    getImageData: () => ({ data: [] }),
    roundRect: (..._a: number[]) => {},
  };
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop in store) return store[prop];
      // 任意方法调用都安全 no-op；属性访问返回可链式调用的函数
      return (..._args: unknown[]) => undefined;
    },
    set(t, prop: string, value) { store[prop] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
}
const fakeCanvas = { width: 1120, height: 600, getContext: () => makeCtx() };
(globalThis as unknown as { document: unknown }).document = { createElement: () => fakeCanvas };

const times = [0, 1, 3, 5, 8, 11, 13, 15, 17, 19, 20.5, 22, 24, 27, 30, 33.9];
const variants: { name: string; over: Partial<SimParams> }[] = [
  { name: '默认', over: {} },
  { name: '低材料', over: { budget: 34 } },
  { name: '高松弛低强度', over: { slack: 0.26, strength: 24 } },
  { name: '强回流', over: { surgePower: 1.7, surgeTime: 16 } },
  { name: '差壁宽跨', over: { spanA: 200, spanB: 248, wallB_l: 0.24, wallA_r: 0.25 } },
  { name: '高附着短跨', over: { spanA: 100, spanB: 124, wallA_l: 1, wallA_r: 1, wallB_l: 0.95, wallB_r: 1 } },
];

let draws = 0;
for (const v of variants) {
  const p = { ...defaultParams(), ...v.over };
  for (const plan of PRESET_PLANS) {
    const run = runPlan(p, plan);
    for (const tt of times) {
      const t = Math.min(tt, run.params.horizon);
      const frame = sampleFrame(run, t);
      renderScene(makeCtx(), run, frame);
      draws++;
    }
  }
}
console.log(`渲染冒烟通过：${draws} 帧绘制无异常（${variants.length} 参数变体 × ${PRESET_PLANS.length} 方案 × ${times.length} 时刻）`);
