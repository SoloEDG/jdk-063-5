/*
 * 菌径 · 双裂隙架桥 —— 确定性仿真核心
 * 纯函数 / 无 DOM 依赖：React 预览与 Node 检验脚本共用本文件。
 *
 * 物理模型（示意量纲，单位在参数中统一）：
 *  - 桥丝为抛物线柔索，跨距 W、干态松弛（垂度）f0；吸水后弧长膨胀，
 *    端点不变，垂度由弧长反解。
 *  - 总载荷 P = 菌丝自重 + 持水重量（随丝径平方与水化度）+ 桥内粮重
 *    + 大回流动水载荷（高斯波包，两裂隙到达时刻不同）。
 *  - 索端拉力 T = sqrt(H^2 + V^2)，H = P W / (8 f)，V = P/2。
 *  - 三类共同限制：孔壁接触容量 Cc = τ·附着率·接触敷着系数(随黏结材料)、
 *    拉力容量 Ct = σ·丝径、运输容量 Cf = k·丝径^2。
 *  - 任一利用率 > 1 即失效：接触失效（整桥从该壁脱开，另端成残留长枝）
 *    或拉力断裂（在最大受力段断开，两端各留残枝）。
 *  - 粮粒沿现存边做守恒管道输送；断桥时桥内余粮按断裂弧位比例
 *    落入两端真实节点（残留支路），总量恒等。
 */

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const gauss = (t: number, peak: number, sigma: number) =>
  Math.exp(-0.5 * ((t - peak) / sigma) ** 2);

/* ---------------- 场景几何（逻辑坐标，渲染器按比例缩放） ---------------- */

export const SCENE = { w: 1120, h: 600, surfaceY: 106, deckY: 362, crackBottomY: 566 };

export type BridgeId = 0 | 1;
export type NodeId = 'S' | 'LA' | 'RA' | 'LB' | 'RB' | 'F';

export interface WallAdhesion { l: number; r: number }
export interface FissureLayout {
  id: BridgeId;
  code: string;
  name: string;
  xL: number;
  xR: number;
  W: number;
  adhesion: WallAdhesion;
}
export interface Layout {
  fissures: [FissureLayout, FissureLayout];
  nodes: Record<NodeId, { x: number; y: number; label: string }>;
  /** 五条拓扑边：0=源根枝 1=桥Ⅰ 2=中路残枝 3=桥Ⅱ 4=食根枝 */
  edges: { id: number; a: NodeId; b: NodeId; bridge: BridgeId | null; label: string }[];
}

/** 由可调跨距 / 逐壁附着率生成布局：左壁 x 固定，裂隙向右展开，中间留固定土带 */
export function computeLayout(p: SimParams): Layout {
  const y = SCENE.deckY;
  const aL = 252;
  const wA = p.spanA;
  const aR = aL + wA;
  const midGap = 158;
  const bL = aR + midGap;
  const wB = p.spanB;
  const bR = bL + wB;
  const fX = 1038;
  const fissures: [FissureLayout, FissureLayout] = [
    { id: 0, code: 'Ⅰ', name: '近源裂隙', xL: aL, xR: aR, W: wA, adhesion: { l: p.wallA_l, r: p.wallA_r } },
    { id: 1, code: 'Ⅱ', name: '远源裂隙', xL: bL, xR: bR, W: wB, adhesion: { l: p.wallB_l, r: p.wallB_r } },
  ];
  const nodes: Layout['nodes'] = {
    S: { x: 86, y, label: '菌落存粮仓' },
    LA: { x: aL, y, label: 'Ⅰ·左孔壁' },
    RA: { x: aR, y, label: 'Ⅰ·右孔壁' },
    LB: { x: bL, y, label: 'Ⅱ·左孔壁' },
    RB: { x: bR, y, label: 'Ⅱ·右孔壁' },
    F: { x: fX, y, label: '对岸食物堆' },
  };
  return {
    fissures,
    nodes,
    edges: [
      { id: 0, a: 'S', b: 'LA', bridge: null, label: '源侧根枝' },
      { id: 1, a: 'LA', b: 'RA', bridge: 0, label: '桥 Ⅰ' },
      { id: 2, a: 'RA', b: 'LB', bridge: null, label: '中路土枝' },
      { id: 3, a: 'LB', b: 'RB', bridge: 1, label: '桥 Ⅱ' },
      { id: 4, a: 'RB', b: 'F', bridge: null, label: '食侧根枝' },
    ],
  };
}

/* ---------------- 参数 ---------------- */

export interface SimParams {
  // —— 用户可设置的四类桥接条件 + 材料 ——
  budget: number;          // 黏结材料总量
  spanA: number;           // 裂隙Ⅰ跨距 px
  spanB: number;           // 裂隙Ⅱ跨距 px
  wallA_l: number; wallA_r: number; // Ⅰ 两壁孔附着率 0..1
  wallB_l: number; wallB_r: number; // Ⅱ 两壁孔附着率
  slack: number;           // 干态松弛：垂度/跨距
  strength: number;        // 桥丝最大拉力系数 σ（每单位丝径）
  // —— 回流事件 ——
  surgeTime: number;       // Ⅱ 桥（远源侧先到）回流峰值时刻 s
  surgePower: number;      // 回流强度倍率
  // —— 供粮目标 ——
  quota: number;           // 需送达对岸的粮粒数
  demand: number;          // 计划要求的运输通量（粒/s），用于容量限制表
  // —— 标定系数（一般不动；检验脚本会扫描） ——
  baseBinder: number;
  baseThick: number;
  thickPerBinder: number;
  reinforceRate: number;
  growSpeed: number;
  /** 孔壁接触容量 = adhesionCoeff · 附着率 · (contactBase + contactCementK · cement)
   *  cement = (累计黏料 / 基础分泌量)^cementPower —— 有限材料对接触的加固呈非线性杠杆 */
  contactBase: number;
  contactCementK: number;
  cementPower: number;
  adhesionCoeff: number;
  selfDensity: number;
  waterDensity: number;
  grainWeight: number;
  surgeCoeff: number;
  surgeDrag: number;
  surgeSigma: number;
  surgeDelayA: number;     // Ⅰ 相对 Ⅱ 的波达延迟
  hydrateTime: number;
  swell: number;
  flowCoeff: number;
  transitTau: number;
  grainStock: number;
  dt: number;
  horizon: number;
}

export function defaultParams(): SimParams {
  return {
    budget: 64,
    spanA: 142,
    spanB: 186,
    wallA_l: 0.92,
    wallA_r: 0.76,
    wallB_l: 0.52, // 关键短板：Ⅱ 左壁孔少、附着差
    wallB_r: 0.86,
    slack: 0.11,
    strength: 46,
    surgeTime: 20.5,
    surgePower: 1,
    quota: 70,
    demand: 8,
    baseBinder: 8,
    baseThick: 1,
    thickPerBinder: 0.05,
    reinforceRate: 12,
    growSpeed: 30,
    contactBase: 0.35,
    contactCementK: 0.7,
    cementPower: 1.45,
    adhesionCoeff: 8,
    selfDensity: 0.012,
    waterDensity: 0.004,
    grainWeight: 0.012,
    surgeCoeff: 26,
    surgeDrag: 0,
    surgeSigma: 2.3,
    surgeDelayA: 1.7,
    hydrateTime: 7,
    swell: 0.06,
    flowCoeff: 2.4,
    transitTau: 0.9,
    grainStock: 150,
    dt: 0.05,
    horizon: 34,
  };
}

/** 检验场景用的默认参数快照（UI“恢复默认”与 Node 检验共用） */
export const SCENARIO_ID = 'two-fissures-v1';

/* ---------------- 柔索几何 ---------------- */

/** 抛物线（垂度 f）弧长：L = W/2 * (sqrt(1+z²) + asinh(z)/z), z=4f/W */
export function arcLength(W: number, f: number): number {
  const z = (4 * f) / W;
  if (z < 1e-9) return W;
  const asinhz = Math.log(z + Math.sqrt(1 + z * z));
  return (W / 2) * (Math.sqrt(1 + z * z) + asinhz / z);
}

/** 已知弧长反解垂度（二分） */
export function sagForArc(W: number, L: number): number {
  if (L <= W) return 0;
  let lo = 0;
  let hi = W * 0.8;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (arcLength(W, mid) < L) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 抛物线曲线点（u∈[0,1]，y 向下为正，返回相对锚点的下垂量） */
export function parabolaPoint(W: number, f: number, u: number): { x: number; y: number } {
  return { x: u * W, y: 4 * f * u * (1 - u) };
}

/* ---------------- 力学计算（纯函数） ---------------- */

export interface MechanicsInput {
  p: SimParams;
  W: number;
  adhesionL: number;
  adhesionR: number;
  binder: number;   // 累计黏结材料
  thick: number;    // 当前丝径
  hydration: number;// 0..1
  env: number;       // 回流波包 0..~1
  carry: number;     // 桥内粮量
  sag?: number;      // 可覆盖当前垂度
  arcLen?: number;
}

export interface Mechanics {
  arcDry: number;
  arcLen: number;
  sag: number;
  loadSelf: number;
  loadWater: number;
  loadGrain: number;
  loadSurge: number;
  load: number;
  H: number;
  V: number;
  tension: number;
  capTension: number;
  capContactL: number;
  capContactR: number;
  capFlow: number;
  uT: number;
  uCL: number;
  uCR: number;
  uFlowDemand: number;
  patch: number;
  /** 沿弧 16 段的拉力利用率（用于定位断裂段与绘制受力剖面） */
  segUtil: number[];
  segBreakIndex: number; // 首个超载段，-1 无
}

const SEGMENTS = 16;

export function computeMechanics(m: MechanicsInput): Mechanics {
  const { p } = m;
  const arcDry = arcLength(m.W, p.slack * m.W);
  const arcLen = m.arcLen ?? arcDry * (1 + p.swell * m.hydration);
  const sag = m.sag ?? sagForArc(m.W, arcLen);
  const h = clamp(m.hydration, 0, 1);
  const d = m.thick;

  const loadSelf = p.selfDensity * d * arcLen;
  const loadWater = p.waterDensity * d * d * arcLen * h;
  const loadGrain = p.grainWeight * Math.max(0, m.carry);
  const loadSurge = p.surgeCoeff * m.env * (m.W / 150) * (0.7 + p.surgeDrag * d) * p.surgePower;
  const load = loadSelf + loadWater + loadGrain + loadSurge;

  const H = (load * m.W) / (8 * Math.max(sag, 1e-6));
  const V = load / 2;
  const tension = Math.hypot(H, V);

  const cement = Math.pow(Math.max(m.binder, p.baseBinder) / p.baseBinder, p.cementPower);
  const patch = p.contactBase + p.contactCementK * cement;
  const capTension = p.strength * d;
  const capContactL = p.adhesionCoeff * m.adhesionL * patch;
  const capContactR = p.adhesionCoeff * m.adhesionR * patch;
  const capFlow = p.flowCoeff * d * d;

  // 各段拉力：T(u)=sqrt(H^2 + (P(0.5-u))^2)，段中点取值
  const segUtil: number[] = [];
  let segBreakIndex = -1;
  for (let s = 0; s < SEGMENTS; s++) {
    const uPos = (s + 0.5) / SEGMENTS;
    const shear = load * (0.5 - uPos);
    const Tseg = Math.hypot(H, shear);
    const uSeg = Tseg / Math.max(capTension, 1e-9);
    segUtil.push(uSeg);
    if (uSeg > 1 && segBreakIndex < 0) segBreakIndex = s;
  }

  return {
    arcDry, arcLen, sag,
    loadSelf, loadWater, loadGrain, loadSurge, load,
    H, V, tension,
    capTension, capContactL, capContactR, capFlow,
    uT: tension / Math.max(capTension, 1e-9),
    uCL: tension / Math.max(capContactL, 1e-9),
    uCR: tension / Math.max(capContactR, 1e-9),
    uFlowDemand: p.demand / Math.max(capFlow, 1e-9),
    patch, segUtil, segBreakIndex,
  };
}

/** 单独架设可行性：把全部预算投入一座桥，在回流峰值+完全含水的最不利时刻评估 */
export function soloForecast(p: SimParams, id: BridgeId, layout: Layout): Mechanics {
  const f = layout.fissures[id];
  const r = Math.max(0, p.budget - p.baseBinder);
  const binder = p.baseBinder + r;
  const thick = p.baseThick + p.thickPerBinder * r;
  const peakEnv = gauss(p.surgeTime + (id === 0 ? p.surgeDelayA : 0), p.surgeTime + (id === 0 ? p.surgeDelayA : 0), p.surgeSigma);
  return computeMechanics({
    p, W: f.W, adhesionL: f.adhesion.l, adhesionR: f.adhesion.r,
    binder, thick, hydration: 1, env: peakEnv, carry: 0,
  });
}

/* ---------------- 架设顺序（计划） ---------------- */

export type StepKind = 'grow' | 'reinforce';
export interface PlanStep { kind: StepKind; bridge: BridgeId; amount?: number }
export interface Plan {
  id: string;
  name: string;
  strategy: string;
  blurb: string;
  steps: PlanStep[];
  recommended?: boolean;
}

export const PRESET_PLANS: Plan[] = [
  {
    id: 'even',
    name: '均分共架',
    strategy: 'Ⅰ 加粗后再架 Ⅱ，材料对半',
    blurb: '先把近源桥 Ⅰ 加粗 24，再用剩余材料架 Ⅱ 并加粗 24。两座桥拿到的黏结料相同，但 Ⅱ 更宽、左壁孔更差。',
    steps: [
      { kind: 'grow', bridge: 0 },
      { kind: 'reinforce', bridge: 0, amount: 24 },
      { kind: 'grow', bridge: 1 },
      { kind: 'reinforce', bridge: 1, amount: 24 },
    ],
  },
  {
    id: 'a-heavy',
    name: '先粗近源',
    strategy: '预算压在桥 Ⅰ，Ⅱ 只做薄架',
    blurb: '桥 Ⅰ 吃掉 34 单位加粗料，桥 Ⅱ 仅留 14。近源桥非常稳，远源弱壁在回流时首先脱开。',
    steps: [
      { kind: 'grow', bridge: 0 },
      { kind: 'reinforce', bridge: 0, amount: 34 },
      { kind: 'grow', bridge: 1 },
      { kind: 'reinforce', bridge: 1, amount: 14 },
    ],
  },
  {
    id: 'b-first',
    name: '远端关键壁优先',
    strategy: '双薄架先通，再集中加固 Ⅱ 左孔',
    blurb: '先以基础分泌同时跨过两裂隙抢通路线，再把 30 单位黏料投向附着最差的 Ⅱ 左壁，余 18 单位加粗 Ⅰ。共同限制全部留有余量。',
    recommended: true,
    steps: [
      { kind: 'grow', bridge: 0 },
      { kind: 'grow', bridge: 1 },
      { kind: 'reinforce', bridge: 1, amount: 30 },
      { kind: 'reinforce', bridge: 0, amount: 18 },
    ],
  },
  {
    id: 'b-margin',
    name: '远端余量优先',
    strategy: 'Ⅱ 加固 32，Ⅰ 加固 16，更保守',
    blurb: '与推荐序同构，但给关键的 Ⅱ 多留 2 单位接触敷着、给 Ⅰ 少 2 单位。安全裕度更大，Ⅰ 的运输容量略低，供粮完成更慢。',
    steps: [
      { kind: 'grow', bridge: 0 },
      { kind: 'grow', bridge: 1 },
      { kind: 'reinforce', bridge: 1, amount: 32 },
      { kind: 'reinforce', bridge: 0, amount: 16 },
    ],
  },
  {
    id: 'race',
    name: '双薄抢通',
    strategy: '只架不粗，材料全部留下',
    blurb: '两座桥都只用基础分泌、不做加粗，省下 48 单位材料。运输容量与接触裕度都不足，第一次大回流即断。',
    steps: [
      { kind: 'grow', bridge: 0 },
      { kind: 'grow', bridge: 1 },
    ],
  },
];

/* ---------------- 运行时状态与轨迹 ---------------- */

export type BridgePhase = 'idle' | 'growing' | 'linked' | 'broken';
export type FailureMode = 'contact' | 'tension';
export interface FailureInfo {
  t: number;
  bridge: BridgeId;
  mode: FailureMode;
  wall?: 'L' | 'R';
  f: number;            // 断裂位置（沿弧 0=左壁 1=右壁）
  util: number;         // 触发时主导利用率
  reason: string;
  grainLeft: number;   // 落入左端点节点的粮
  grainRight: number;  // 落入右端点节点的粮
}

export interface BridgeFrame {
  id: BridgeId;
  phase: BridgePhase;
  grow: number;
  arcGrown: number;
  binder: number;
  thick: number;
  hydration: number;
  env: number;
  tContact: number | null;
  mech: Mechanics | null;
  q: number;
  failure: FailureInfo | null;
}

export interface Frame {
  t: number;
  bridges: BridgeFrame[];
  stocks: number[]; // 对应 NODE_ORDER: S,LA,RA,LB,RB,F
  carries: number[]; // 5 条边
  edgeAlive: boolean[];
  materialUsed: number;
  materialLeft: number;
  delivered: number;
  surgeEnv: [number, number];
}

export interface SimEvent {
  t: number;
  kind: 'plan' | 'contact' | 'reinforce' | 'material' | 'surge' | 'break' | 'deliver' | 'blocked' | 'done';
  text: string;
  bridge?: BridgeId;
}

export type OutcomeStatus = 'delivered' | 'broken' | 'timeout' | 'blocked';
export interface ResidualBranch {
  component: number;
  nodes: NodeId[];
  edges: number[];
  grain: number;
  title: string;
}
export interface RunOutcome {
  status: OutcomeStatus;
  completeT: number | null;
  breakBridge: BridgeId | null;
  breakT: number | null;
  breakReason: string | null;
  delivered: number;
  quota: number;
  materialUsed: number;
  conservationErr: number;
  residual: ResidualBranch[];
  peak: {
    uT: [number, number];
    uCL: [number, number];
    uCR: [number, number];
    uFlow: [number, number];
    maxUtil: [number, number];
    minMargin: [number, number];
  };
}

export interface RunTrace {
  params: SimParams;
  layout: Layout;
  plan: Plan;
  frames: Frame[];
  events: SimEvent[];
  outcome: RunOutcome;
}

export const NODE_ORDER: NodeId[] = ['S', 'LA', 'RA', 'LB', 'RB', 'F'];

interface RTBridge {
  id: BridgeId;
  phase: BridgePhase;
  arcGrown: number;
  binder: number;
  thick: number;
  tContact: number | null;
  hydration: number;
  mech: Mechanics | null;
  q: number;
  failure: FailureInfo | null;
  reinforceLeft: number; // 当前加粗步尚待沉积量
  stepDoneAmount: number; // 当前步已沉积
}
interface RTEdge { carry: number; alive: boolean; lastQ: number }

export function runPlan(params: SimParams, plan: Plan): RunTrace {
  const p = params;
  const layout = computeLayout(p);
  const frames: Frame[] = [];
  const events: SimEvent[] = [];

  const bridges: RTBridge[] = [0, 1].map((id) => ({
    id: id as BridgeId, phase: 'idle', arcGrown: 0, binder: 0,
    thick: p.baseThick, tContact: null, hydration: 0, mech: null, q: 0,
    failure: null, reinforceLeft: 0, stepDoneAmount: 0,
  }));
  // 边顺序与 layout.edges 一致
  const edges: RTEdge[] = layout.edges.map((e) => ({
    carry: 0,
    alive: e.bridge === null, // 根枝始终存在；桥边待接触
    lastQ: 0,
  }));
  const stocks = [p.grainStock, 0, 0, 0, 0, 0];
  const nodeIndex = (n: NodeId) => NODE_ORDER.indexOf(n);

  let materialUsed = 0;
  let stepCursor = 0;
  let t = 0;
  let deliveredFlagged = false;
  let conservationErr = 0;
  let blocked = false;

  const peak = {
    uT: [0, 0] as [number, number], uCL: [0, 0] as [number, number],
    uCR: [0, 0] as [number, number], uFlow: [0, 0] as [number, number],
    maxUtil: [0, 0] as [number, number], minMargin: [1, 1] as [number, number],
  };

  const pushEvent = (e: Omit<SimEvent, 't'>) => events.push({ t, ...e });

  const recordFrame = () => {
    const surgeEnv: [number, number] = [
      gauss(t, p.surgeTime + p.surgeDelayA, p.surgeSigma) * p.surgePower,
      gauss(t, p.surgeTime, p.surgeSigma) * p.surgePower,
    ];
    frames.push({
      t,
      bridges: bridges.map((b) => ({
        id: b.id, phase: b.phase,
        grow: b.phase === 'growing' || b.phase === 'linked' || b.phase === 'broken'
          ? clamp(b.arcGrown / arcLength(layout.fissures[b.id].W, p.slack * layout.fissures[b.id].W), 0, 1)
          : 0,
        arcGrown: b.arcGrown, binder: b.binder, thick: b.thick,
        hydration: b.hydration,
        env: surgeEnv[b.id],
        tContact: b.tContact, mech: b.mech ? { ...b.mech, segUtil: [...b.mech.segUtil] } : null,
        q: b.q, failure: b.failure,
      })),
      stocks: [...stocks],
      carries: edges.map((e) => e.carry),
      edgeAlive: edges.map((e) => e.alive),
      materialUsed,
      materialLeft: Math.max(0, p.budget - materialUsed),
      delivered: stocks[nodeIndex('F')],
      surgeEnv,
    });
  };

  /** 执行计划步推进（每个固定步调用一次） */
  const advancePlan = (dt: number) => {
    if (stepCursor >= plan.steps.length) return;
    const step = plan.steps[stepCursor];
    const b = bridges[step.bridge];

    if (step.kind === 'grow') {
      if (b.phase === 'idle') {
        if (p.budget - materialUsed < p.baseBinder - 1e-9) {
          blocked = true;
          pushEvent({ kind: 'blocked', bridge: step.bridge, text: `黏结材料不足 ${p.baseBinder} 单位，桥 ${layout.fissures[step.bridge].code} 无法分泌起始丝。` });
          stepCursor = plan.steps.length;
          return;
        }
        materialUsed += p.baseBinder;
        b.binder += p.baseBinder;
        b.phase = 'growing';
        pushEvent({ kind: 'plan', bridge: step.bridge, text: `桥 ${layout.fissures[step.bridge].code} 开始向对岸生长，分泌起始黏结层（-${p.baseBinder} 料）。` });
      }
      if (b.phase === 'growing') {
        const target = arcLength(layout.fissures[step.bridge].W, p.slack * layout.fissures[step.bridge].W);
        b.arcGrown = Math.min(target, b.arcGrown + p.growSpeed * dt);
        if (b.arcGrown >= target - 1e-6) {
          b.phase = 'linked';
          b.tContact = t;
          edges[layout.edges.findIndex((e) => e.bridge === step.bridge)].alive = true;
          pushEvent({ kind: 'contact', bridge: step.bridge, text: `桥 ${layout.fissures[step.bridge].code} 尖端附着到对岸孔壁，接触点形成；松弛垂度 ${(p.slack * layout.fissures[step.bridge].W).toFixed(0)} px。` });
          stepCursor++;
        }
      }
      return;
    }

    // reinforce
    if (b.reinforceLeft <= 0) {
      b.reinforceLeft = step.amount ?? 0;
      b.stepDoneAmount = 0;
      pushEvent({ kind: 'plan', bridge: step.bridge, text: `开始为桥 ${layout.fissures[step.bridge].code} 加粗，计划投入 ${step.amount} 单位黏结材料。` });
    }
    if (b.reinforceLeft > 0) {
      const available = p.budget - materialUsed;
      const deposit = Math.min(p.reinforceRate * dt, b.reinforceLeft, Math.max(0, available));
      if (deposit > 0) {
        materialUsed += deposit;
        b.binder += deposit;
        b.reinforceLeft -= deposit;
        b.stepDoneAmount += deposit;
        b.thick = p.baseThick + p.thickPerBinder * Math.max(0, b.binder - p.baseBinder);
      }
      if (available <= 1e-9 && b.reinforceLeft > 1e-6) {
        pushEvent({ kind: 'material', bridge: step.bridge, text: `共享材料用尽：桥 ${layout.fissures[step.bridge].code} 仅加粗 ${b.stepDoneAmount.toFixed(1)}/${step.amount} 单位。` });
        b.reinforceLeft = 0;
      }
      if (b.reinforceLeft <= 1e-6) {
        if (b.stepDoneAmount > 0) {
          pushEvent({ kind: 'reinforce', bridge: step.bridge, text: `桥 ${layout.fissures[step.bridge].code} 加粗完成：丝径 ${b.thick.toFixed(2)}，累计黏料 ${b.binder.toFixed(1)}。` });
        }
        stepCursor++;
      }
    } else {
      stepCursor++;
    }
  };

  /** 结构校核 + 失效处理 */
  const updateStructure = (dt: number) => {
    for (const b of bridges) {
      const f = layout.fissures[b.id];
      const env = gauss(t, p.surgeTime + (b.id === 0 ? p.surgeDelayA : 0), p.surgeSigma) * p.surgePower;
      if (b.phase === 'linked') {
        b.hydration = clamp((t - (b.tContact ?? t)) / p.hydrateTime, 0, 1);
        const mech = computeMechanics({
          p, W: f.W, adhesionL: f.adhesion.l, adhesionR: f.adhesion.r,
          binder: b.binder, thick: b.thick, hydration: b.hydration, env,
          carry: edges[layout.edges.findIndex((e) => e.bridge === b.id)].carry,
        });
        b.mech = mech;
        peak.uT[b.id] = Math.max(peak.uT[b.id], mech.uT);
        peak.uCL[b.id] = Math.max(peak.uCL[b.id], mech.uCL);
        peak.uCR[b.id] = Math.max(peak.uCR[b.id], mech.uCR);
        peak.uFlow[b.id] = Math.max(peak.uFlow[b.id], mech.uFlowDemand);
        const maxU = Math.max(mech.uT, mech.uCL, mech.uCR);
        peak.maxUtil[b.id] = Math.max(peak.maxUtil[b.id], maxU);
        peak.minMargin[b.id] = Math.min(peak.minMargin[b.id], 1 / maxU);

        if (maxU > 1 && !b.failure) {
          triggerFailure(b, f, mech, maxU);
        }
      } else if (b.phase === 'broken') {
        // 保留最后力学快照用于绘制残枝
      } else {
        b.mech = null;
      }
    }
    void dt;
  };

  const triggerFailure = (b: RTBridge, f: FissureLayout, mech: Mechanics, maxU: number) => {
    const edgeIdx = layout.edges.findIndex((e) => e.bridge === b.id);
    const edge = edges[edgeIdx];
    const eDef = layout.edges[edgeIdx];
    const leftNode = nodeIndex(eDef.a);
    const rightNode = nodeIndex(eDef.b);

    let mode: FailureMode;
    let wall: 'L' | 'R' | undefined;
    let frac: number;
    let reason: string;
    if (mech.uCL >= maxU - 1e-9 && mech.uCL >= mech.uCR && mech.uCL >= mech.uT) {
      mode = 'contact'; wall = 'L'; frac = 0;
      reason = `左孔壁接触利用率 ${mech.uCL.toFixed(2)} > 1：黏结层从 ${f.code} 左壁孔隙拔出`;
    } else if (mech.uCR >= maxU - 1e-9 && mech.uCR >= mech.uT) {
      mode = 'contact'; wall = 'R'; frac = 1;
      reason = `右孔壁接触利用率 ${mech.uCR.toFixed(2)} > 1：黏结层从 ${f.code} 右壁孔隙拔出`;
    } else {
      mode = 'tension';
      const seg = mech.segBreakIndex >= 0 ? mech.segBreakIndex : SEGMENTS_FALLBACK;
      frac = clamp((seg + 0.5) / 16, 0.03, 0.97);
      reason = `桥丝拉力利用率 ${mech.uT.toFixed(2)} > 1：第 ${seg + 1} 段（靠近锚点的最大受力段）拉断`;
    }

    const grain = edge.carry;
    const grainLeft = grain * frac;
    const grainRight = grain * (1 - frac);
    stocks[leftNode] += grainLeft;
    stocks[rightNode] += grainRight;
    edge.carry = 0;
    edge.alive = false;

    b.phase = 'broken';
    b.failure = {
      t, bridge: b.id, mode, wall, f: frac, util: maxU, reason,
      grainLeft, grainRight,
    };
    pushEvent({
      kind: 'break', bridge: b.id,
      text: `${f.code} 桥失效：${reason}。桥内 ${grain.toFixed(1)} 粒存粮按断裂位置落入两端残留支路（${grainLeft.toFixed(1)} / ${grainRight.toFixed(1)}）。`,
    });
  };

  /** 守恒管道输运：所有存活边按容量/停留时间移动粮粒 */
  const transport = (dt: number) => {
    // 1) 先计算所有边的流出
    const outs = edges.map((e) => {
      if (!e.alive || e.carry <= 0) return 0;
      const cap = edgeCapacity(layout, edges, e, p, bridges);
      const out = Math.min(e.carry, cap * dt, (e.carry * dt) / p.transitTau);
      e.lastQ = out / dt;
      return out;
    });
    edges.forEach((e, i) => {
      if (!e.alive) { e.lastQ = 0; return; }
      const def = layout.edges[i];
      stocks[nodeIndex(def.b)] += outs[i];
      e.carry -= outs[i];
    });
    // 2) 再从上游节点吸入
    edges.forEach((e, i) => {
      if (!e.alive) return;
      const def = layout.edges[i];
      const cap = edgeCapacity(layout, edges, e, p, bridges);
      const inn = Math.min(stocks[nodeIndex(def.a)], cap * dt);
      stocks[nodeIndex(def.a)] -= inn;
      e.carry += inn;
    });
    // 桥的实测通量同步给视图
    for (const b of bridges) {
      const idx = layout.edges.findIndex((e) => e.bridge === b.id);
      b.q = edges[idx].lastQ;
    }
    const total = stocks.reduce((s, v) => s + v, 0) + edges.reduce((s, e) => s + e.carry, 0);
    conservationErr = Math.max(conservationErr, Math.abs(total - p.grainStock));

    const delivered = stocks[nodeIndex('F')];
    if (!deliveredFlagged && delivered >= p.quota) {
      deliveredFlagged = true;
      pushEvent({ kind: 'deliver', text: `对岸食物堆收到 ${delivered.toFixed(0)} 粒粮，达到供粮配额 ${p.quota}。` });
    }
  };

  // 主循环
  const steps = Math.round(p.horizon / p.dt);
  for (let k = 0; k <= steps; k++) {
    recordFrame();
    if (t >= p.horizon - 1e-9) break;
    advancePlan(p.dt);
    updateStructure(p.dt);
    transport(p.dt);
    t = Math.min(p.horizon, t + p.dt);
  }

  const delivered = stocks[nodeIndex('F')];
  const breakBridge = bridges.find((b) => b.failure)?.id ?? null;
  const firstBreak = bridges.map((b) => b.failure).filter(Boolean).sort((a, b) => a!.t - b!.t)[0] ?? null;

  let status: OutcomeStatus;
  let completeT: number | null = null;
  if (delivered >= p.quota) {
    status = 'delivered';
    const df = events.find((e) => e.kind === 'deliver');
    completeT = df ? df.t : null;
  } else if (blocked) {
    status = 'blocked';
  } else if (firstBreak) {
    status = 'broken';
  } else {
    status = 'timeout';
  }

  const residual = computeResidual(layout, stocks, edges);
  const outcome: RunOutcome = {
    status,
    completeT,
    breakBridge: firstBreak ? firstBreak.bridge : null,
    breakT: firstBreak ? firstBreak.t : null,
    breakReason: firstBreak ? firstBreak.reason : null,
    delivered,
    quota: p.quota,
    materialUsed,
    conservationErr,
    residual,
    peak,
  };

  return { params: p, layout, plan, frames, events, outcome };
}

const SEGMENTS_FALLBACK = 0;

function edgeCapacity(layout: Layout, _edges: RTEdge[], e: RTEdge, p: SimParams, bridges: RTBridge[]): number {
  const def = layout.edges[_edges.indexOf(e)];
  if (def.bridge === null) return 80; // 土壤内根枝 / 中路枝容量充足
  const b = bridges[def.bridge];
  return p.flowCoeff * b.thick * b.thick;
}

export function computeResidual(layout: Layout, stocks: number[], edges: RTEdge[]): ResidualBranch[] {
  // 并查集
  const parent = NODE_ORDER.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const union = (a: number, b: number) => { parent[find(a)] = find(b); };
  layout.edges.forEach((e, i) => { if (edges[i].alive) union(NODE_ORDER.indexOf(e.a), NODE_ORDER.indexOf(e.b)); });
  const groups = new Map<number, { nodes: NodeId[]; edgeIds: number[]; grain: number }>();
  NODE_ORDER.forEach((n, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, { nodes: [], edgeIds: [], grain: 0 });
    const g = groups.get(r)!;
    g.nodes.push(n);
    g.grain += stocks[i];
  });
  layout.edges.forEach((e, i) => {
    if (edges[i].alive) {
      const r = find(NODE_ORDER.indexOf(e.a));
      const g = groups.get(r)!;
      g.edgeIds.push(e.id);
      g.grain += edges[i].carry;
    }
  });
  const titles: Record<string, string> = {
    S: '源侧存粮支路', LA: 'Ⅰ左壁残枝', RA: 'Ⅰ右壁—中路残枝',
    LB: 'Ⅱ左壁—中路残枝', RB: 'Ⅱ右壁—食侧残枝', F: '食物堆支路',
  };
  return [...groups.values()].map((g, ci) => ({
    component: ci,
    nodes: g.nodes,
    edges: g.edgeIds,
    grain: g.grain,
    title: g.nodes.map((n) => titles[n]).join(' + '),
  })).sort((a, b) => b.grain - a.grain);
}

/* ---------------- 轨迹取样 ---------------- */

export function sampleFrame(run: RunTrace, t: number): Frame {
  const idx = clamp(Math.round(t / run.params.dt), 0, run.frames.length - 1);
  return run.frames[idx];
}

export function comparePlans(params: SimParams, plans: Plan[] = PRESET_PLANS): RunTrace[] {
  return plans.map((plan) => runPlan(params, plan));
}

/** 供 UI 检验面板使用的结构化检验结果 */
export interface VerifyCheck {
  id: string;
  title: string;
  pass: boolean;
  detail: string;
}
export function runVerification(p: SimParams): VerifyCheck[] {
  const layout = computeLayout(p);
  const soloA = soloForecast(p, 0, layout);
  const soloB = soloForecast(p, 1, layout);
  const traces = comparePlans(p);
  const byId = new Map(traces.map((r) => [r.plan.id, r]));
  const even = byId.get('even')!;
  const aHeavy = byId.get('a-heavy')!;
  const bFirst = byId.get('b-first')!;
  const bMargin = byId.get('b-margin')!;
  const race = byId.get('race')!;

  const soloOK = (m: Mechanics) => Math.max(m.uT, m.uCL, m.uCR) <= 1;
  const checks: VerifyCheck[] = [
    {
      id: 'solo-a',
      title: '裂隙 Ⅰ 单独可跨',
      pass: soloOK(soloA),
      detail: `全部 ${p.budget} 料集中时峰值利用率：接触 max(${soloA.uCL.toFixed(2)}, ${soloA.uCR.toFixed(2)})、拉力 ${soloA.uT.toFixed(2)}（≤1 即稳）`,
    },
    {
      id: 'solo-b',
      title: '裂隙 Ⅱ 单独可跨',
      pass: soloOK(soloB),
      detail: `宽 ${p.spanB}px、左壁附着 ${p.wallB_l.toFixed(2)}：接触 max(${soloB.uCL.toFixed(2)}, ${soloB.uCR.toFixed(2)})、拉力 ${soloB.uT.toFixed(2)}`,
    },
    {
      id: 'shared-fail-even',
      title: '共架·均分顺序在回流中断桥',
      pass: even.outcome.status === 'broken' && even.outcome.breakBridge === 1,
      detail: even.outcome.status === 'broken'
        ? `桥 ${even.layout.fissures[even.outcome.breakBridge!].code} 于 t=${even.outcome.breakT!.toFixed(1)}s 失效；送达 ${even.outcome.delivered.toFixed(0)}/${p.quota}`
        : `状态 ${even.outcome.status}，送达 ${even.outcome.delivered.toFixed(0)}/${p.quota}`,
    },
    {
      id: 'shared-fail-heavy',
      title: '共架·先粗近源顺序同样失败',
      pass: aHeavy.outcome.status === 'broken' && aHeavy.outcome.breakBridge === 1,
      detail: aHeavy.outcome.status === 'broken'
        ? `桥 Ⅱ 于 t=${aHeavy.outcome.breakT!.toFixed(1)}s 脱落（${aHeavy.outcome.breakReason?.slice(0, 28)}…）`
        : `状态 ${aHeavy.outcome.status}`,
    },
    {
      id: 'order-b-first',
      title: '推荐顺序可完成供粮且不断桥',
      pass: bFirst.outcome.status === 'delivered' && bFirst.outcome.breakBridge === null,
      detail: `t=${bFirst.outcome.completeT?.toFixed(1)}s 达到配额；全程峰值 接触L ${bFirst.outcome.peak.uCL[1].toFixed(2)} / 拉力 ${bFirst.outcome.peak.uT[1].toFixed(2)}`,
    },
    {
      id: 'order-b-margin',
      title: '保守优先顺序也能完成供粮',
      pass: bMargin.outcome.status === 'delivered' && bMargin.outcome.breakBridge === null,
      detail: `t=${bMargin.outcome.completeT?.toFixed(1)}s 达到配额；峰值接触L ${bMargin.outcome.peak.uCL[1].toFixed(2)}`,
    },
    {
      id: 'race-fail',
      title: '双薄抢通（留料不加固）失败',
      pass: race.outcome.status === 'broken',
      detail: race.outcome.breakBridge !== null
        ? `桥 ${race.layout.fissures[race.outcome.breakBridge].code} 于 t=${race.outcome.breakT!.toFixed(1)}s 断`
        : `状态 ${race.outcome.status}`,
    },
    {
      id: 'conservation',
      title: '断桥存粮守恒并落入真实残枝',
      pass: traces.every((r) => r.outcome.conservationErr < 1e-6) &&
        even.outcome.residual.some((g) => g.grain > 0.01),
      detail: `最大记账误差 ${Math.max(...traces.map((r) => r.outcome.conservationErr)).toExponential(1)}；失败序残枝存粮：${even.outcome.residual.slice(0, 3).map((g) => `${g.title} ${g.grain.toFixed(1)}`).join('；')}`,
    },
  ];
  return checks;
}
