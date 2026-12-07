import type { ReactNode } from 'react';
import {
  AlertTriangle, Check, ChevronRight, Droplets, GitBranch, Link2,
  RotateCcw, ScrollText, ShieldCheck, SlidersHorizontal, Wheat, X,
} from 'lucide-react';
import type { Frame, RunTrace, SimParams, VerifyCheck } from './engine';
import { utilColor } from './render';

/* ================= 通用滑块 ================= */
export function SliderRow(props: {
  label: string; value: number; min: number; max: number; step: number;
  display: string; onChange: (v: number) => void; hint?: string;
}) {
  return (
    <label className="br-slider-row">
      <span className="br-slider-head">
        <span>{props.label}</span>
        <b>{props.display}</b>
      </span>
      <input
        type="range" min={props.min} max={props.max} step={props.step} value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        aria-label={props.label}
      />
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

function Panel({ title, icon, extra, children, className = '' }: {
  title: string; icon: ReactNode; extra?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`panel br-panel ${className}`}>
      <header className="panel-title">
        <h2>{icon}{title}</h2>
        {extra}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

/* ================= 参数面板 ================= */
export function ParamPanel({ params, onChange, onReset }: {
  params: SimParams; onChange: (p: SimParams) => void; onReset: () => void;
}) {
  const set = <K extends keyof SimParams>(key: K, value: SimParams[K]) => onChange({ ...params, [key]: value });
  return (
    <Panel title="架设条件" icon={<SlidersHorizontal size={17} />}
      extra={<button className="br-icon-btn" title="恢复默认检验场景" onClick={onReset}><RotateCcw size={15} /></button>}>
      <div className="br-group">
        <h3>裂隙几何 · 可附着孔壁</h3>
        <SliderRow label="裂隙 Ⅰ 跨距" value={params.spanA} min={96} max={204} step={2}
          display={`${(params.spanA / 12).toFixed(1)} cm`} onChange={(v) => set('spanA', v)} />
        <SliderRow label="裂隙 Ⅱ 跨距" value={params.spanB} min={120} max={252} step={2}
          display={`${(params.spanB / 12).toFixed(1)} cm`} onChange={(v) => set('spanB', v)} />
        <SliderRow label="Ⅰ 左壁孔附着" value={params.wallA_l} min={0.2} max={1} step={0.01}
          display={`${Math.round(params.wallA_l * 100)}%`} onChange={(v) => set('wallA_l', v)} />
        <SliderRow label="Ⅰ 右壁孔附着" value={params.wallA_r} min={0.2} max={1} step={0.01}
          display={`${Math.round(params.wallA_r * 100)}%`} onChange={(v) => set('wallA_r', v)} />
        <SliderRow label="Ⅱ 左壁孔附着（短板）" value={params.wallB_l} min={0.2} max={1} step={0.01}
          display={`${Math.round(params.wallB_l * 100)}%`} onChange={(v) => set('wallB_l', v)} />
        <SliderRow label="Ⅱ 右壁孔附着" value={params.wallB_r} min={0.2} max={1} step={0.01}
          display={`${Math.round(params.wallB_r * 100)}%`} onChange={(v) => set('wallB_r', v)} />
      </div>
      <div className="br-group">
        <h3>桥丝松弛 · 最大拉力 · 黏结材料</h3>
        <SliderRow label="桥丝松弛（干态垂度比）" value={params.slack} min={0.03} max={0.28} step={0.005}
          display={`${Math.round(params.slack * 100)}%`}
          hint="松弛越大垂度越深：水平拉力越小，但弧长与自重增加，吸水后还会继续伸长下垂。"
          onChange={(v) => set('slack', v)} />
        <SliderRow label="桥丝最大拉力 σ" value={params.strength} min={20} max={90} step={1}
          display={`${params.strength}`} onChange={(v) => set('strength', v)} />
        <SliderRow label="分泌黏结材料预算" value={params.budget} min={30} max={120} step={1}
          display={`${params.budget} 单位`}
          hint="两座桥共享：基础架桥各耗 8，加粗量从同一预算支出。"
          onChange={(v) => set('budget', v)} />
      </div>
      <div className="br-group">
        <h3><Droplets size={13} /> 第一次大回流 · 供粮目标</h3>
        <SliderRow label="回流峰值时刻" value={params.surgeTime} min={12} max={30} step={0.5}
          display={`t=${params.surgeTime.toFixed(1)}s`} onChange={(v) => set('surgeTime', v)} />
        <SliderRow label="回流强度" value={params.surgePower} min={0.5} max={1.8} step={0.05}
          display={`×${params.surgePower.toFixed(2)}`} onChange={(v) => set('surgePower', v)} />
        <SliderRow label="供粮配额" value={params.quota} min={30} max={110} step={2}
          display={`${params.quota} 粒`} onChange={(v) => set('quota', v)} />
        <SliderRow label="计划需求通量" value={params.demand} min={4} max={14} step={0.5}
          display={`${params.demand.toFixed(1)} 粒/s`}
          hint="运输容量 = 流量系数 × 丝径²；该值用于容量限制条的需求侧。"
          onChange={(v) => set('demand', v)} />
      </div>
      <button className="br-secondary-btn" onClick={onReset}><RotateCcw size={14} />恢复默认双裂隙检验场景</button>
    </Panel>
  );
}

/* ================= 顺序比较卡片 ================= */
function VerdictBadge({ run }: { run: RunTrace }) {
  const o = run.outcome;
  if (o.status === 'delivered' && o.breakBridge === null)
    return <span className="br-badge br-badge-ok"><Check size={12} />可完成供粮</span>;
  if (o.status === 'delivered')
    return <span className="br-badge br-badge-warn"><AlertTriangle size={12} />供粮后断桥</span>;
  if (o.status === 'broken')
    return <span className="br-badge br-badge-bad"><X size={12} />回流中断</span>;
  if (o.status === 'blocked')
    return <span className="br-badge br-badge-bad"><X size={12} />材料不足</span>;
  return <span className="br-badge br-badge-warn"><AlertTriangle size={12} />未达配额</span>;
}

function MiniUtil({ label, u, title }: { label: string; u: number; title?: string }) {
  return (
    <div className="br-mini" title={title}>
      <span>{label}</span>
      <i><b style={{ width: `${Math.min(100, (u / 1.2) * 100)}%`, background: utilColor(u) }} /></i>
      <em style={{ color: utilColor(u) }}>{u.toFixed(2)}</em>
    </div>
  );
}

export function PlanCompare({ runs, selectedId, onSelect }: {
  runs: RunTrace[]; selectedId: string; onSelect: (id: string) => void;
}) {
  return (
    <Panel title="架设顺序比较 · 生长预览方案" icon={<GitBranch size={17} />}
      extra={<span className="br-panel-hint">同参数 · 同回流时钟</span>} className="br-compare-panel">
      <div className="br-plan-grid">
        {runs.map((run) => {
          const plan = run.plan;
          const o = run.outcome;
          const pk = o.peak;
          const contactB = Math.max(pk.uCL[1], pk.uCR[1]);
          // 容量取竣工（末帧）丝径对应的需求/容量，避免把刚接触未加粗的瞬态峰值当作方案指标
          const finalFlowU = run.frames[run.frames.length - 1].bridges[1].mech?.uFlowDemand ?? pk.uFlow[1];
          const selected = plan.id === selectedId;
          return (
            <article key={plan.id}
              className={`br-plan-card ${selected ? 'is-selected' : ''} ${o.status === 'delivered' && o.breakBridge === null ? 'is-win' : ''}`}
              onClick={() => onSelect(plan.id)}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(plan.id); } }}
              aria-pressed={selected}>
              <div className="br-plan-top">
                <h4>{plan.name}{plan.recommended && <em className="br-rec">推荐</em>}</h4>
                <VerdictBadge run={run} />
              </div>
              <p className="br-plan-strategy">{plan.strategy}</p>
              <div className="br-plan-metric">
                {o.status === 'delivered' ? (
                  <span className="br-metric-ok">供粮完成 <b>t={o.completeT?.toFixed(1)}s</b></span>
                ) : o.status === 'broken' ? (
                  <span className="br-metric-bad">桥 {run.layout.fissures[o.breakBridge ?? 0].code} 断于 <b>t={o.breakT?.toFixed(1)}s</b> · 送达 {o.delivered.toFixed(0)}/{o.quota}</span>
                ) : (
                  <span>状态 {o.status} · 送达 {o.delivered.toFixed(0)}/{o.quota}</span>
                )}
                <span className="br-metric-mat">用料 {o.materialUsed.toFixed(0)}</span>
              </div>
              <div className="br-mini-group">
                <span className="br-mini-title">桥Ⅱ 全程峰值利用率</span>
                <MiniUtil label="接触" u={contactB} title={`回流全程峰值：左壁 ${pk.uCL[1].toFixed(2)} / 右壁 ${pk.uCR[1].toFixed(2)}`} />
                <MiniUtil label="拉力" u={pk.uT[1]} />
                <MiniUtil label="容量" u={finalFlowU} title={`竣工丝径的需求通量/运输容量（需求 ${run.params.demand} 粒/s）；加粗前瞬态峰值另见限制面板`} />
              </div>
              <p className="br-plan-blurb">{plan.blurb}</p>
              <button className="br-load-btn" onClick={(e) => { e.stopPropagation(); onSelect(plan.id); }}>
                载入生长预览 <ChevronRight size={14} />
              </button>
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

/* ================= 每段共同限制 ================= */
function MeterBar({ u, label, value, sub, tone }: { u: number; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="br-meter">
      <div className="br-meter-head">
        <span>{label}</span>
        <b style={{ color: tone ?? utilColor(u) }}>{value}</b>
      </div>
      <div className="br-meter-track">
        <i style={{ width: `${Math.min(100, (clampU(u) / 1.2) * 100)}%`, background: utilColor(u) }} />
        <span className="br-meter-threshold" title="利用率=1 极限" />
      </div>
      {sub && <small>{sub}</small>}
    </div>
  );
}
const clampU = (u: number) => Math.max(0, u);

function SegmentSpark({ seg }: { seg: number[] }) {
  const w = 260, h = 34;
  const bw = w / seg.length;
  return (
    <svg className="br-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="16 段拉力利用率剖面">
      <line x1={0} x2={w} y1={h - (1 / 1.2) * h} y2={h - (1 / 1.2) * h} stroke="rgba(217,107,84,0.7)" strokeDasharray="4 3" strokeWidth={1} />
      {seg.map((u, i) => {
        const bh = Math.max(2, Math.min(h, (clampU(u) / 1.2) * h));
        return <rect key={i} x={i * bw + 1} y={h - bh} width={bw - 2} height={bh} rx={1.5} fill={utilColor(u)} />;
      })}
    </svg>
  );
}

const PHASE_TEXT: Record<string, string> = { idle: '未架设', growing: '尖端生长中', linked: '已接触 · 受力中', broken: '已断裂' };

export function ConstraintPanel({ run, frame }: { run: RunTrace; frame: Frame }) {
  const p = run.params;
  const rows = [0, 1] as const;
  const bottlenecks: string[] = [];
  for (const id of rows) {
    const b = frame.bridges[id];
    if (b.mech) {
      const m = b.mech;
      const uC = Math.max(m.uCL, m.uCR);
      const uMax = Math.max(uC, m.uT, m.uFlowDemand);
      if (uMax > 1) {
        if (uC >= m.uT && uC >= m.uFlowDemand) bottlenecks.push(`桥${run.layout.fissures[id].code}·孔壁接触`);
        else if (m.uT >= m.uFlowDemand) bottlenecks.push(`桥${run.layout.fissures[id].code}·桥丝拉力`);
        else bottlenecks.push(`桥${run.layout.fissures[id].code}·运输容量`);
      }
    }
  }
  return (
    <Panel title="每段接触 · 拉力 · 运输容量" icon={<Link2 size={17} />}
      extra={<span className={`br-joint-chip ${bottlenecks.length ? 'is-bad' : 'is-ok'}`}>
        {bottlenecks.length ? `共同限制瓶颈：${bottlenecks.join('、')}` : '三类限制均在限内'}
      </span>}>
      {rows.map((id) => {
        const f = run.layout.fissures[id];
        const b = frame.bridges[id];
        const m = b.mech;
        return (
          <div key={id} className={`br-bridge-limits ${b.phase === 'broken' ? 'is-broken' : ''}`}>
            <div className="br-bridge-head">
              <h4>桥 {f.code} · {f.name} <span className={`br-phase br-phase-${b.phase}`}>{PHASE_TEXT[b.phase]}</span></h4>
              <span className="br-bridge-spec">W={f.W}px · 附着 L{Math.round(f.adhesion.l * 100)}/R{Math.round(f.adhesion.r * 100)} · d={b.thick.toFixed(2)}</span>
            </div>
            {b.phase === 'growing' && (
              <div className="br-grow-progress"><i style={{ width: `${b.grow * 100}%` }} /></div>
            )}
            {m ? (
              <>
                <MeterBar u={Math.max(m.uCL, m.uCR)} label="孔壁接触（黏结层拔出）"
                  value={`${Math.max(m.uCL, m.uCR).toFixed(2)} / 1.00`}
                  sub={`拉力 T=${m.tension.toFixed(1)}；左壁容量 ${m.capContactL.toFixed(0)}（利用率 ${m.uCL.toFixed(2)}），右壁 ${m.capContactR.toFixed(0)}（${m.uCR.toFixed(2)}）`} />
                <MeterBar u={m.uT} label="桥丝拉力（最大索端张力 / σ·d）"
                  value={`${m.uT.toFixed(2)} / 1.00`}
                  sub={`T=${m.tension.toFixed(1)}（H=${m.H.toFixed(1)} V=${m.V.toFixed(1)}），抗拉上限 ${m.capTension.toFixed(0)}；当前垂度 ${m.sag.toFixed(1)}px`} />
                <div className="br-seg-wrap">
                  <span>16 段拉力剖面（红虚线为断裂限）</span>
                  <SegmentSpark seg={m.segUtil} />
                </div>
                <MeterBar u={m.uFlowDemand} label="运输容量（需求通量 / k·d²）"
                  value={`${m.uFlowDemand.toFixed(2)} / 1.00`}
                  sub={`需求 ${p.demand.toFixed(1)} 粒/s；容量 ${m.capFlow.toFixed(1)} 粒/s；当前实测 ${b.q.toFixed(1)} 粒/s`} />
              </>
            ) : (
              <p className="br-muted-note">
                {b.phase === 'growing'
                  ? '尖端尚未抵达对侧孔壁，接触/拉力约束在附着后才生效；生长段暂不计入断桥校核。'
                  : '该桥尚未开始架设。'}
              </p>
            )}
            {b.failure && (
              <div className="br-fail-note"><AlertTriangle size={13} /> t={b.failure.t.toFixed(1)}s 失效：{b.failure.reason}</div>
            )}
          </div>
        );
      })}
    </Panel>
  );
}

/* ================= 残枝存粮 ================= */
export function ResidualPanel({ run }: { run: RunTrace }) {
  const o = run.outcome;
  const lastFrame = run.frames[run.frames.length - 1];
  const failures = lastFrame.bridges.filter((b) => b.failure).map((b) => b.failure!);
  const branchSum = o.residual.reduce((s, g) => s + g.grain, 0);
  return (
    <Panel title="断桥后的真实残留支路" icon={<GitBranch size={17} />}
      extra={<span className="br-panel-hint">图论连通分量 · 粮不消失</span>}>
      {failures.length === 0 && (
        <p className="br-muted-note">当前方案全程未断桥：五条边构成一条完整供粮路径，{o.delivered.toFixed(0)} 粒已到达食物堆。</p>
      )}
      {failures.map((fl, i) => (
        <div key={i} className="br-fail-card">
          <div><AlertTriangle size={13} /> 桥 {run.layout.fissures[fl.bridge].code} · t={fl.t.toFixed(1)}s · {fl.mode === 'contact' ? `接触脱开（${fl.wall === 'L' ? '左' : '右'}壁）` : '桥丝拉断'}</div>
          <p>{fl.reason}</p>
          <small>桥内余粮 { (fl.grainLeft + fl.grainRight).toFixed(1) } 粒 → 左端点 {fl.grainLeft.toFixed(1)}、右端点 {fl.grainRight.toFixed(1)}，进入仍连通的残枝节点。</small>
        </div>
      ))}
      <div className="br-residual-list">
        {o.residual.map((g) => (
          <div key={g.component} className="br-residual-row">
            <span className="br-residual-title">{g.title}</span>
            <b><Wheat size={13} />{g.grain.toFixed(1)}</b>
          </div>
        ))}
      </div>
      <div className="br-conservation">
        <ShieldCheck size={14} />
        <span>存粮守恒：初始 {run.params.grainStock} = 各残枝/食物堆合计 <b>{branchSum.toFixed(1)}</b>；记账误差 {o.conservationErr.toExponential(1)}</span>
      </div>
    </Panel>
  );
}

/* ================= 检验清单 ================= */
export function VerifyPanel({ checks }: { checks: VerifyCheck[] }) {
  const passed = checks.filter((c) => c.pass).length;
  return (
    <Panel title="双裂隙检验" icon={<ShieldCheck size={17} />}
      extra={<span className={`br-verify-count ${passed === checks.length ? 'is-ok' : 'is-bad'}`}>{passed}/{checks.length} 通过</span>}>
      <ul className="br-checks">
        {checks.map((c) => (
          <li key={c.id} className={c.pass ? 'is-pass' : 'is-fail'}>
            <span className="br-check-icon">{c.pass ? <Check size={13} /> : <X size={13} />}</span>
            <div>
              <h5>{c.title}</h5>
              <p>{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="br-muted-note">同一套断言可在工程目录运行 <code>npm run verify</code>（<code>scripts/verify.ts</code>，无外部依赖）。调整滑块后本清单实时重算；点参数面板的重置可回到默认检验场景。</p>
    </Panel>
  );
}

/* ================= 事件日志 ================= */
export function EventLog({ run }: { run: RunTrace }) {
  const events = [...run.events].reverse();
  const color: Record<string, string> = {
    plan: '#c7d5a5', contact: '#9fc7d8', reinforce: '#d9a56a', material: '#e0c06a',
    surge: '#8fb8cc', break: '#d96b54', deliver: '#bdd294', blocked: '#d96b54', done: '#c7d5a5',
  };
  return (
    <Panel title="生长与回流日志" icon={<ScrollText size={17} />}
      extra={<span className="br-panel-hint">{run.plan.name}</span>}>
      <ol className="br-event-log">
        {events.map((e, i) => (
          <li key={i}>
            <time>{e.t.toFixed(1)}s</time>
            <i style={{ background: color[e.kind] ?? '#b0b59d' }} />
            <span>{e.text}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
