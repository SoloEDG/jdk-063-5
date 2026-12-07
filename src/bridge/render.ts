/* 双裂隙架桥场景的 Canvas 渲染器：所有画面都是 (run, t) 的纯函数，便于回放/拖动 */
import { SCENE, clamp, parabolaPoint } from './engine.ts';
import type { Frame, RunTrace, BridgeFrame, FissureLayout, FailureInfo } from './engine';

/* ---------------- 确定性随机 ---------------- */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- 颜色 ---------------- */
type RGB = [number, number, number];
const C_GREEN: RGB = [207, 224, 166];
const C_AMBER: RGB = [226, 168, 95];
const C_RED: RGB = [217, 107, 84];
function mixRGB(a: RGB, b: RGB, t: number): RGB {
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}
export function utilColor(u: number, alpha = 1): string {
  const x = clamp(u, 0.4, 1.4);
  let c: RGB;
  if (x <= 0.95) c = mixRGB(C_GREEN, C_AMBER, clamp((x - 0.55) / 0.4, 0, 1));
  else c = mixRGB(C_AMBER, C_RED, clamp((x - 0.95) / 0.3, 0, 1));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}
const GRAIN = '#e6b36b';
const HYPH = '#e9efc6';
const CJK_FONT = '"Noto Sans SC","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const MONO_FONT = '"IBM Plex Mono","Noto Sans SC",ui-monospace,monospace';

/* ---------------- 静态土壤底图（懒加载缓存） ---------------- */
let soilBase: HTMLCanvasElement | null = null;
export function getSoilBase(): HTMLCanvasElement {
  if (soilBase) return soilBase;
  const c = document.createElement('canvas');
  c.width = SCENE.w; c.height = SCENE.h;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, SCENE.h);
  grad.addColorStop(0, '#39462f');
  grad.addColorStop(0.35, '#2f3b2c');
  grad.addColorStop(1, '#1e271e');
  g.fillStyle = grad;
  g.fillRect(0, 0, SCENE.w, SCENE.h);

  // 地层波状纹
  const rnd = mulberry32(20261207);
  for (const y0 of [150, 236, 300, 470, 520]) {
    g.strokeStyle = 'rgba(120,110,80,0.10)';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= SCENE.w; x += 18) {
      const y = y0 + Math.sin(x * 0.012 + y0) * 7 + (rnd() - 0.5) * 3;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  // 颗粒 / 碎石
  for (let i = 0; i < 620; i++) {
    const x = rnd() * SCENE.w;
    const y = rnd() * SCENE.h;
    const r = 0.6 + rnd() * 2.1;
    g.fillStyle = ['rgba(154,163,131,0.10)', 'rgba(162,169,138,0.07)', 'rgba(215,201,169,0.10)', 'rgba(90,80,60,0.16)'][i % 4];
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 22; i++) {
    const x = rnd() * SCENE.w, y = 140 + rnd() * 430;
    g.fillStyle = 'rgba(120,122,104,0.18)';
    g.beginPath(); g.ellipse(x, y, 4 + rnd() * 7, 3 + rnd() * 4, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  // 表土带与草簇
  g.fillStyle = 'rgba(28,38,26,0.55)';
  g.fillRect(0, 0, SCENE.w, SCENE.surfaceY - 6);
  g.strokeStyle = 'rgba(168,190,120,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  for (let x = 0; x <= SCENE.w; x += 10) {
    const y = SCENE.surfaceY + Math.sin(x * 0.05) * 2;
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  for (let x = 6; x < SCENE.w; x += 26) {
    const h = 7 + rnd() * 12;
    g.strokeStyle = `rgba(178,200,132,${0.25 + rnd() * 0.3})`;
    g.lineWidth = 1.6;
    for (const dx of [-3, 0, 3]) {
      g.beginPath();
      g.moveTo(x + dx, SCENE.surfaceY);
      g.quadraticCurveTo(x + dx + (rnd() - 0.5) * 6, SCENE.surfaceY - h * 0.6, x + dx + (rnd() - 0.5) * 10, SCENE.surfaceY - h);
      g.stroke();
    }
  }
  soilBase = c;
  return c;
}

/* ---------------- 曲线工具 ---------------- */
interface CurvePoint { x: number; y: number; u: number; arc: number }
interface Curve { pts: CurvePoint[]; total: number }

function buildCurve(x0: number, y0: number, W: number, f: number, n = 56): Curve {
  const pts: CurvePoint[] = [];
  let arc = 0;
  let px = 0, py = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = parabolaPoint(W, f, u);
    const x = x0 + p.x, y = y0 + p.y;
    if (i > 0) arc += Math.hypot(x - px, y - py);
    pts.push({ x, y, u, arc });
    px = x; py = y;
  }
  return { pts, total: arc };
}
function pointAtArc(c: Curve, frac: number): { x: number; y: number } {
  const target = clamp(frac, 0, 1) * c.total;
  for (let i = 1; i < c.pts.length; i++) {
    if (c.pts[i].arc >= target) {
      const a = c.pts[i - 1], b = c.pts[i];
      const span = b.arc - a.arc || 1;
      const k = (target - a.arc) / span;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  const last = c.pts[c.pts.length - 1];
  return { x: last.x, y: last.y };
}
function tracePath(g: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
}

/* ---------------- 裂隙 ---------------- */
function drawFissure(g: CanvasRenderingContext2D, f: FissureLayout, t: number, env: number) {
  const rnd = mulberry32(1000 + f.id * 77);
  const topY = SCENE.surfaceY - 2;
  const botY = SCENE.crackBottomY;
  const deck = SCENE.deckY;

  // 左右锯齿壁（在锚点高度强制经过精确壁坐标）
  const edge = (xWall: number, dir: number) => {
    const upper: { x: number; y: number }[] = [];
    const lower: { x: number; y: number }[] = [];
    const stepsU = 6, stepsL = 9;
    for (let k = 0; k <= stepsU; k++) {
      const y = topY + ((deck - topY) * k) / stepsU;
      const jitter = k === stepsU ? 0 : (rnd() - 0.5) * 16 * dir;
      upper.push({ x: xWall + jitter, y });
    }
    for (let k = 0; k <= stepsL; k++) {
      const y = deck + ((botY - deck) * k) / stepsL;
      const jitter = k === 0 ? 0 : (rnd() - 0.5) * 20 * dir;
      lower.push({ x: xWall + jitter, y });
    }
    return [...upper, ...lower.slice(1)];
  };
  const left = edge(f.xL, -1);
  const right = edge(f.xR, 1);

  // 裂隙暗色腔体
  g.save();
  g.beginPath();
  tracePath(g, left);
  for (let i = right.length - 1; i >= 0; i--) g.lineTo(right[i].x, right[i].y);
  g.closePath();
  const cg = g.createLinearGradient(0, topY, 0, botY);
  cg.addColorStop(0, '#10160f');
  cg.addColorStop(0.5, '#0c120d');
  cg.addColorStop(1, '#070b08');
  g.fillStyle = cg;
  g.fill();
  g.clip();

  // 腔体内壁受光边
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(122,108,74,0.35)';
  tracePath(g, left); g.stroke();
  tracePath(g, right); g.stroke();

  // 回流在裂隙内的蓝色水幕（env 为该桥到达时刻的波包强度）
  if (env > 0.02) {
    const wy = deck + 6;
    const wg = g.createLinearGradient(0, deck - 80, 0, deck + 90);
    wg.addColorStop(0, `rgba(96,150,170,0)`);
    wg.addColorStop(0.5, `rgba(110,170,190,${0.10 + 0.20 * env})`);
    wg.addColorStop(1, `rgba(70,120,140,${0.05 + 0.12 * env})`);
    g.fillStyle = wg;
    g.fillRect(f.xL - 30, deck - 80, f.W + 60, 170);
    for (let w = 0; w < 3; w++) {
      g.strokeStyle = `rgba(160,208,222,${0.10 + 0.22 * env})`;
      g.lineWidth = 1.6;
      g.beginPath();
      for (let x = f.xL - 20; x <= f.xR + 20; x += 8) {
        const y = wy - 18 + w * 22 + Math.sin(x * 0.09 + t * 6 + w * 2) * 3.2;
        if (x === f.xL - 20) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // 向左的回流箭头
    for (const ay of [deck - 30, deck + 34]) {
      const ax = (f.xL + f.xR) / 2 + 10;
      const len = 34 + 52 * env;
      g.strokeStyle = `rgba(159,208,221,${0.25 + 0.45 * env})`;
      g.lineWidth = 2.4;
      g.setLineDash([7, 6]);
      g.lineDashOffset = -t * 46;
      g.beginPath(); g.moveTo(ax + len / 2, ay); g.lineTo(ax - len / 2, ay); g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.moveTo(ax - len / 2, ay);
      g.lineTo(ax - len / 2 + 9, ay - 6);
      g.lineTo(ax - len / 2 + 9, ay + 6);
      g.closePath();
      g.fillStyle = `rgba(159,208,221,${0.3 + 0.5 * env})`;
      g.fill();
    }
  }
  g.restore();

  // 孔壁可附着孔点（锚点上下分布）
  for (const [wx, adh, side] of [[f.xL, f.adhesion.l, -1], [f.xR, f.adhesion.r, 1]] as const) {
    const pr = mulberry32(300 + f.id * 13 + (side > 0 ? 1 : 0));
    for (let k = 0; k < 12; k++) {
      const y = deck - 48 + pr() * 96;
      const x = wx + side * (2 + pr() * 7);
      g.fillStyle = `rgba(20,16,10,${0.5 + pr() * 0.3})`;
      g.beginPath(); g.arc(x, y, 1.4 + pr() * 1.8, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(${adh > 0.7 ? '178,196,132' : '176,150,104'},${0.10 + adh * 0.22})`;
      g.beginPath(); g.arc(x - side * 1.5, y - 1, 1 + pr(), 0, Math.PI * 2); g.fill();
    }
    // 壁缘高光
    g.strokeStyle = 'rgba(138,122,85,0.55)';
    g.lineWidth = 2.4;
    tracePath(g, side < 0 ? left : right);
    g.stroke();
  }

  // 裂隙编号徽章
  const bx = (f.xL + f.xR) / 2;
  const by = SCENE.surfaceY + 26;
  g.font = `700 15px ${CJK_FONT}`;
  const label = `裂隙 ${f.code}`;
  const tw = g.measureText(label).width;
  roundPill(g, bx - tw / 2 - 12, by - 15, tw + 24, 24, 'rgba(24,32,24,0.82)', 'rgba(199,213,165,0.5)');
  g.fillStyle = '#e7ecc9';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, bx, by - 2);

  // 跨距尺寸线
  const dy = deck - 86;
  g.strokeStyle = 'rgba(233,220,174,0.8)';
  g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(f.xL, dy); g.lineTo(f.xR, dy); g.stroke();
  for (const x of [f.xL, f.xR]) {
    g.beginPath(); g.moveTo(x, dy - 5); g.lineTo(x, dy + 5); g.stroke();
  }
  const cm = f.W / 12;
  const dl = `跨距 ${cm.toFixed(1)} cm`;
  g.font = `600 12px ${MONO_FONT}`;
  const dw = g.measureText(dl).width;
  roundPill(g, bx - dw / 2 - 8, dy - 11, dw + 16, 20, 'rgba(20,26,20,0.78)', null);
  g.fillStyle = '#efe6c6';
  g.fillText(dl, bx, dy + 1);
}

function roundPill(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke: string | null) {
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.fillStyle = fill; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
}

/* ---------------- 节点 / 粮堆 / 菌落 ---------------- */
function drawColony(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
  // 接种菌落：土丘 + 放射菌丝
  g.fillStyle = 'rgba(74,64,42,0.9)';
  g.beginPath(); g.ellipse(x, y + 16, 34, 12, 0, 0, Math.PI * 2); g.fill();
  const rnd = mulberry32(42);
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * (0.08 + 0.84 * (i / 13));
    const len = 16 + rnd() * 20;
    const ex = x + Math.cos(a) * len * (i % 2 ? 1 : -1) * 0.7;
    const ey = y + 14 - Math.sin(a) * len;
    g.strokeStyle = `rgba(216,227,173,${0.35 + rnd() * 0.3})`;
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x, y + 12);
    g.quadraticCurveTo((x + ex) / 2 + (rnd() - 0.5) * 10, (y + 12 + ey) / 2 - 6, ex, ey);
    g.stroke();
  }
  g.fillStyle = '#d8e3ad';
  g.beginPath(); g.arc(x, y + 8, 7 + Math.sin(t * 2) * 0.6, 0, Math.PI * 2); g.fill();
}

function drawFoodPile(g: CanvasRenderingContext2D, x: number, y: number, amount: number, quota: number, t: number) {
  // 对岸食物堆（腐叶 + 粮粒）
  g.fillStyle = 'rgba(96,74,44,0.95)';
  g.beginPath(); g.ellipse(x, y + 18, 40, 13, 0, 0, Math.PI * 2); g.fill();
  const rnd = mulberry32(7);
  const grains = clamp(Math.round(amount / 4), 6, 26);
  for (let i = 0; i < grains; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = rnd() * 30;
    const gx = x + Math.cos(a) * rr;
    const gy = y + 12 - rnd() * 16 - (1 - rr / 30) * 8;
    g.fillStyle = i % 3 === 0 ? '#d89d64' : GRAIN;
    g.beginPath(); g.ellipse(gx, gy, 3.1, 2.4, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  // 配额进度环
  const p = clamp(amount / quota, 0, 1);
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 4;
  g.beginPath(); g.arc(x, y - 14, 26, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = p >= 1 ? '#bdd294' : '#e0a85f';
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath(); g.arc(x, y - 14, 26, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.stroke();
  g.lineCap = 'butt';
  if (p >= 1) {
    g.fillStyle = '#cfe0a6';
    g.font = '700 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('✓', x, y - 14 + Math.sin(t * 3) * 0.8);
  }
  label(g, x, y + 40, `对岸食物堆 · ${Math.round(amount)}/${quota}`, '#f0e6c8', 12);
}

function drawStockCluster(g: CanvasRenderingContext2D, x: number, y: number, amount: number, title: string) {
  if (amount < 0.5) return;
  const n = clamp(Math.round(amount / 6), 2, 16);
  const rnd = mulberry32(Math.round(x * 13 + y));
  for (let i = 0; i < n; i++) {
    const gx = x + (rnd() - 0.5) * 26;
    const gy = y + 14 - rnd() * 12;
    g.fillStyle = GRAIN;
    g.beginPath(); g.ellipse(gx, gy, 2.8, 2.1, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  label(g, x, y + 30, `${title} ${Math.round(amount)}`, '#e9d9ac', 11);
}

function label(g: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, size: number) {
  g.font = `600 ${size}px ${CJK_FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(12,18,12,0.55)';
  const w = g.measureText(text).width;
  g.fillRect(x - w / 2 - 5, y - size / 2 - 2, w + 10, size + 5);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/* ---------------- 土壤内根枝（常驻真实支路） ---------------- */
function drawRootBranch(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, seed: number, alive: boolean, t: number, flow: number) {
  const rnd = mulberry32(seed);
  const pts: { x: number; y: number }[] = [];
  const n = 24;
  const amp = 3 + rnd() * 3;
  const phase = rnd() * 6;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push({
      x: x0 + (x1 - x0) * u,
      y: y0 + (y1 - y0) * u + Math.sin(u * Math.PI * 3 + phase) * amp * Math.sin(u * Math.PI),
    });
  }
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = alive ? 'rgba(120,138,92,0.5)' : 'rgba(110,100,74,0.4)';
  g.lineWidth = 7;
  tracePath(g, pts); g.stroke();
  g.strokeStyle = alive ? 'rgba(216,227,173,0.85)' : 'rgba(190,180,140,0.6)';
  g.lineWidth = 2.6;
  tracePath(g, pts); g.stroke();
  g.restore();
  if (alive && flow > 0.05) {
    for (let k = 0; k < Math.min(6, Math.round(flow)); k++) {
      const a = (t * 0.3 + k / 6 + seed * 0.1) % 1;
      const idx = Math.min(n, Math.round(a * n));
      const p = pts[idx];
      g.fillStyle = GRAIN;
      g.beginPath(); g.arc(p.x, p.y, 2.2, 0, Math.PI * 2); g.fill();
    }
  }
}

/* ---------------- 桥 ---------------- */
function bridgeMaxUtil(b: BridgeFrame): number {
  if (!b.mech) return 0;
  return Math.max(b.mech.uT, b.mech.uCL, b.mech.uCR);
}

function drawLinkedBridge(g: CanvasRenderingContext2D, f: FissureLayout, b: BridgeFrame, t: number) {
  const m = b.mech!;
  const x0 = f.xL, y0 = SCENE.deckY;
  const c = buildCurve(x0, y0, f.W, m.sag);
  const d = b.thick;
  const sheathW = 3.4 + d * 2.4;
  const coreW = 1.5 + d * 1.15;
  const uMax = bridgeMaxUtil(b);

  // 黏结鞘（外晕）
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = utilColor(uMax, 0.16);
  g.lineWidth = sheathW + 7;
  tracePath(g, c.pts); g.stroke();
  g.strokeStyle = 'rgba(196,214,158,0.30)';
  g.lineWidth = sheathW;
  tracePath(g, c.pts); g.stroke();
  // 水分光泽
  if (b.hydration > 0.05) {
    g.strokeStyle = `rgba(140,196,214,${0.10 + 0.16 * b.hydration})`;
    g.lineWidth = coreW + 2.5;
    tracePath(g, c.pts); g.stroke();
  }
  g.restore();

  // 16 段按拉力利用率着色（每段拉力的共同限制）
  const segN = m.segUtil.length;
  g.save();
  g.lineCap = 'round';
  for (let s = 0; s < segN; s++) {
    const i0 = Math.floor((s / segN) * (c.pts.length - 1));
    const i1 = Math.floor(((s + 1) / segN) * (c.pts.length - 1));
    const segPts = c.pts.slice(Math.max(0, i0 - (s > 0 ? 1 : 0)), Math.min(c.pts.length, i1 + 1));
    g.strokeStyle = utilColor(m.segUtil[s], 0.95);
    g.lineWidth = coreW;
    tracePath(g, segPts); g.stroke();
  }
  // 高亮芯线
  g.strokeStyle = 'rgba(246,250,224,0.55)';
  g.lineWidth = Math.max(0.8, coreW * 0.32);
  tracePath(g, c.pts); g.stroke();
  g.restore();

  // 粮粒输运点
  if (b.q > 0.05) {
    const n = clamp(Math.round(b.q * 1.1), 0, 16);
    for (let k = 0; k < n; k++) {
      const a = (t * 0.20 + k / Math.max(1, n) + f.id * 0.17) % 1;
      const p = pointAtArc(c, a);
      g.fillStyle = 'rgba(230,179,107,0.35)';
      g.beginPath(); g.arc(p.x, p.y, 4.4, 0, Math.PI * 2); g.fill();
      g.fillStyle = GRAIN;
      g.beginPath(); g.arc(p.x, p.y, 2.5, 0, Math.PI * 2); g.fill();
    }
  }

  // 两端接触黏垫（大小随敷着系数，颜色随接触利用率）
  drawContactPad(g, f.xL, y0, m.patch, m.uCL);
  drawContactPad(g, f.xR, y0, m.patch, m.uCR);

  // 锚点拉力箭头（沿壁外方向，长度随拉力利用率）
  drawTensionArrow(g, f.xL, y0, m.uT, -1);
  drawTensionArrow(g, f.xR, y0, m.uT, 1);
}

function drawGrowingBridge(g: CanvasRenderingContext2D, f: FissureLayout, b: BridgeFrame, t: number) {
  const f0 = p_slack(f);
  const c = buildCurve(f.xL, SCENE.deckY, f.W, f0);
  const frac = b.grow;
  const n = Math.max(2, Math.round(frac * (c.pts.length - 1)));
  const pts = c.pts.slice(0, n + 1);
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(196,214,158,0.25)'; g.lineWidth = 8; tracePath(g, pts); g.stroke();
  g.strokeStyle = HYPH; g.lineWidth = 3.2; tracePath(g, pts); g.stroke();
  g.restore();
  const tip = pts[pts.length - 1];
  const pulse = 1 + Math.sin(t * 6) * 0.25;
  g.fillStyle = 'rgba(216,227,173,0.25)';
  g.beginPath(); g.arc(tip.x, tip.y, 11 * pulse, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f2f6d8';
  g.beginPath(); g.arc(tip.x, tip.y, 4.2 * pulse, 0, Math.PI * 2); g.fill();
  // 生长方向小毛刺
  const rnd = mulberry32(99 + f.id);
  for (let i = 0; i < 5; i++) {
    const p = pts[Math.max(0, pts.length - 1 - i * 3)];
    g.strokeStyle = 'rgba(233,239,198,0.6)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(p.x, p.y);
    g.lineTo(p.x + (rnd() - 0.5) * 12, p.y - 6 - rnd() * 6);
    g.stroke();
  }
}
function p_slack(f: FissureLayout): number {
  // 干态垂度由参数决定；渲染器从帧无法直接拿 slack，用尺寸反推默认 0.11 仅用于生长曲线
  return f.W * 0.11;
}

function drawContactPad(g: CanvasRenderingContext2D, x: number, y: number, patch: number, uContact: number) {
  const r = 5 + clamp(patch, 0, 6) * 1.7;
  const color = utilColor(uContact, 0.85);
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, r * 1.25, r * 0.8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(240,232,200,0.5)';
  g.beginPath(); g.ellipse(x, y - 1.5, r * 0.55, r * 0.34, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawTensionArrow(g: CanvasRenderingContext2D, ax: number, ay: number, uT: number, dir: number) {
  // dir=-1 左壁：箭头朝壁外（左）；dir=+1 右壁：朝右
  const len = 10 + clamp(uT, 0, 1.4) * 22;
  g.save();
  g.strokeStyle = utilColor(uT, 0.8);
  g.fillStyle = utilColor(uT, 0.8);
  g.lineWidth = 2;
  const x2 = ax + dir * len;
  const y2 = ay + 3;
  g.beginPath(); g.moveTo(ax + dir * 3, ay + 2); g.lineTo(x2, y2); g.stroke();
  g.beginPath();
  g.moveTo(x2, y2); g.lineTo(x2 - dir * 7, y2 - 4); g.lineTo(x2 - dir * 7, y2 + 4);
  g.closePath(); g.fill();
  g.restore();
}

/* ---------------- 断桥残枝与落粮动画 ---------------- */
function drawBrokenBridge(g: CanvasRenderingContext2D, f: FissureLayout, b: BridgeFrame, t: number) {
  const fail: FailureInfo = b.failure!;
  const age = Math.max(0, t - fail.t);
  const settle = clamp(age / 1.5, 0, 1);
  const ease = 1 - Math.pow(1 - settle, 3);
  const m = b.mech;
  const sag = m ? m.sag : f.W * 0.11;
  const c = buildCurve(f.xL, SCENE.deckY, f.W, sag);
  const fall = 104 * ease;

  const displace = (u: number, attachU: number, spanU: number) => {
    // attachU=1 表示右端固定；位移向自由端增大
    const k = attachU === 1 ? clamp((1 - u) / spanU, 0, 1) : clamp(u / spanU, 0, 1);
    return { dx: 0, dy: fall * Math.pow(k, 1.5) };
  };

  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';

  if (fail.mode === 'contact') {
    if (fail.wall === 'L') {
      // 左壁脱开：整桥仍挂在右锚，左端坠落
      const pts = c.pts.map((p) => {
        const d = displace(p.u, 1, 1);
        return { x: p.x - 16 * ease * (1 - p.u), y: p.y + d.dy };
      });
      drawStub(g, pts, b.thick);
      drawTornRemnant(g, f.xL, SCENE.deckY, c.pts[1]);
      drawLandingGrains(g, c, fail, age, 'R', pts);
      drawFlash(g, f.xL, SCENE.deckY, age);
    } else {
      const pts = c.pts.map((p) => {
        const d = displace(p.u, 0, 1);
        return { x: p.x + 16 * ease * p.u, y: p.y + d.dy };
      });
      drawStub(g, pts, b.thick);
      drawTornRemnant(g, f.xR, SCENE.deckY, c.pts[c.pts.length - 2]);
      drawLandingGrains(g, c, fail, age, 'L', pts);
      drawFlash(g, f.xR, SCENE.deckY, age);
    }
  } else {
    const fPos = pointAtArc(c, fail.f);
    // 左段（u 0..f）
    const leftPts = c.pts.filter((p) => p.u <= fail.f + 0.01).map((p) => {
      const k = clamp(p.u / Math.max(fail.f, 0.05), 0, 1); // 0=左锚固定, f=断口
      return { x: p.x, y: p.y + fall * Math.pow(k, 1.5) };
    });
    // 右段（u f..1）
    const rightPts = c.pts.filter((p) => p.u >= fail.f - 0.01).map((p) => {
      const k = clamp((p.u - fail.f) / Math.max(1 - fail.f, 0.05), 0, 1); // 1=右锚固定
      return { x: p.x, y: p.y + fall * Math.pow(k, 1.5) };
    });
    drawStub(g, leftPts, b.thick);
    drawStub(g, rightPts, b.thick);
    drawFlash(g, fPos.x, fPos.y, age);
    drawSplitGrains(g, c, fail, age, fPos);
  }
  g.restore();
}

function drawStub(g: CanvasRenderingContext2D, pts: { x: number; y: number }[], thick: number) {
  if (pts.length < 2) return;
  g.strokeStyle = 'rgba(120,110,78,0.55)';
  g.lineWidth = 3.4 + thick * 2.2;
  tracePath(g, pts); g.stroke();
  g.strokeStyle = 'rgba(214,205,158,0.85)';
  g.lineWidth = 1.6 + thick * 0.9;
  tracePath(g, pts); g.stroke();
}

function drawTornRemnant(g: CanvasRenderingContext2D, wx: number, wy: number, near: CurvePoint) {
  const dir = near.x < wx ? -1 : 1; // 索从壁向腔内方向
  g.strokeStyle = 'rgba(214,205,158,0.8)';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(wx, wy);
  g.quadraticCurveTo(wx + dir * 10, wy + 6, wx + dir * 22, wy + 16);
  g.stroke();
  g.fillStyle = 'rgba(180,168,120,0.9)';
  g.beginPath(); g.arc(wx + dir * 22, wy + 16, 2.6, 0, Math.PI * 2); g.fill();
}

function drawFlash(g: CanvasRenderingContext2D, x: number, y: number, age: number) {
  if (age > 0.55) return;
  const k = age / 0.55;
  g.save();
  g.strokeStyle = `rgba(232,120,90,${0.9 * (1 - k)})`;
  g.lineWidth = 3 * (1 - k) + 1;
  g.beginPath(); g.arc(x, y, 6 + k * 34, 0, Math.PI * 2); g.stroke();
  g.fillStyle = `rgba(255,220,170,${0.8 * (1 - k)})`;
  g.beginPath(); g.arc(x, y, 5 * (1 - k) + 1.5, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** 接触失效：整桥余粮沿坠落残索滑向仍附着的一端 */
function drawLandingGrains(g: CanvasRenderingContext2D, c: Curve, fail: FailureInfo, age: number, attach: 'L' | 'R', displacedPts: { x: number; y: number }[]) {
  const amount = attach === 'R' ? fail.grainRight + fail.grainLeft : fail.grainLeft + fail.grainRight;
  const n = clamp(Math.round(amount), 2, 14);
  for (let k = 0; k < n; k++) {
    const delay = (k % 5) * 0.08;
    const prog = clamp((age - delay) / 1.35, 0, 1);
    if (prog <= 0 || prog >= 1) continue;
    const u = attach === 'R' ? prog : 1 - prog;
    const idx = clamp(Math.round(u * (displacedPts.length - 1)), 0, displacedPts.length - 1);
    const p = displacedPts[idx];
    g.fillStyle = GRAIN;
    g.beginPath(); g.arc(p.x + (k % 3 - 1) * 2, p.y + 2, 2.6, 0, Math.PI * 2); g.fill();
  }
  void c;
}

/** 拉力断裂：两侧余粮分别沿两段残枝滑入两端节点 */
function drawSplitGrains(g: CanvasRenderingContext2D, c: Curve, fail: FailureInfo, age: number, _fPos: { x: number; y: number }) {
  const route = (amount: number, fromU: number, toU: number, dir: 1 | -1) => {
    const n = clamp(Math.round(amount), 1, 10);
    for (let k = 0; k < n; k++) {
      const delay = (k % 4) * 0.09;
      const prog = clamp((age - delay) / 1.4, 0, 1);
      if (prog <= 0 || prog >= 1) continue;
      const u = fromU + (toU - fromU) * prog;
      const p = pointAtArc(c, clamp((u - 0) / 1, 0, 1));
      void dir;
      g.fillStyle = GRAIN;
      g.beginPath(); g.arc(p.x, p.y + 30 * prog * prog, 2.5, 0, Math.PI * 2); g.fill();
    }
  };
  route(fail.grainLeft, fail.f, 0, -1);
  route(fail.grainRight, fail.f, 1, 1);
}

/* ---------------- 主渲染 ---------------- */
export function renderScene(g: CanvasRenderingContext2D, run: RunTrace, frame: Frame) {
  const { layout, params: p } = run;
  const t = frame.t;
  g.clearRect(0, 0, SCENE.w, SCENE.h);
  g.drawImage(getSoilBase(), 0, 0);

  // 根枝（先画，位于桥下层）
  const n = layout.nodes;
  drawRootBranch(g, n.S.x, n.S.y, n.LA.x, n.LA.y, 11, frame.edgeAlive[0], t, 1);
  drawRootBranch(g, n.RA.x, n.RA.y, n.LB.x, n.LB.y, 23, frame.edgeAlive[2], t, 1);
  drawRootBranch(g, n.RB.x, n.RB.y, n.F.x, n.F.y, 37, frame.edgeAlive[4], t, 1);

  // 裂隙（含回流视觉）
  for (let i = 0; i < 2; i++) {
    const f = layout.fissures[i];
    drawFissure(g, f, t, frame.surgeEnv[i]);
  }

  // 节点粮堆 / 菌落 / 食物
  drawColony(g, n.S.x, n.S.y, t);
  drawStockCluster(g, n.LA.x, n.LA.y, frame.stocks[1], 'Ⅰ入口存粮');
  drawStockCluster(g, n.RA.x, n.RA.y, frame.stocks[2], '中路');
  drawStockCluster(g, n.LB.x, n.LB.y, frame.stocks[3], 'Ⅱ左壁残枝');
  drawStockCluster(g, n.RB.x, n.RB.y, frame.stocks[4], 'Ⅱ右壁');
  drawFoodPile(g, n.F.x, n.F.y, frame.stocks[5], p.quota, t);
  label(g, n.S.x, n.S.y + 40, '接种菌落 · 存粮仓', '#cdd9a0', 12);

  // 桥
  for (const b of frame.bridges) {
    const f = layout.fissures[b.id];
    if (b.phase === 'growing' || b.phase === 'idle' && b.grow > 0) drawGrowingBridge(g, f, b, t);
    else if (b.phase === 'linked' && b.mech) drawLinkedBridge(g, f, b, t);
    else if (b.phase === 'broken' && b.failure) drawBrokenBridge(g, f, b, t);
  }
}
