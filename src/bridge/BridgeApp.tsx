import { useEffect, useMemo, useRef, useState } from 'react';
import { Droplets, Leaf, Pause, Play, RotateCcw, Sprout, Timer } from 'lucide-react';
import {
  PRESET_PLANS, comparePlans, defaultParams, runPlan, runVerification, sampleFrame,
} from './engine';
import type { SimParams } from './engine';
import { BridgeCanvas } from './BridgeCanvas';
import { ConstraintPanel, EventLog, ParamPanel, PlanCompare, ResidualPanel, VerifyPanel } from './Panels';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/500.css';
import '@fontsource/noto-sans-sc/600.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/noto-sans-sc/chinese-simplified-400.css';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import './bridge.css';

const SPEEDS = [0.5, 1, 2, 4];

interface Marker { t: number; kind: string; title: string }

export function BridgeApp() {
  const [params, setParams] = useState<SimParams>(() => defaultParams());
  const [planId, setPlanId] = useState<string>('b-first');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const tRef = useRef(0);

  const plan = useMemo(() => PRESET_PLANS.find((p) => p.id === planId) ?? PRESET_PLANS[2], [planId]);
  const run = useMemo(() => runPlan(params, plan), [params, plan]);
  const runs = useMemo(() => comparePlans(params), [params]);
  const checks = useMemo(() => runVerification(params), [params]);
  const frame = useMemo(() => sampleFrame(run, t), [run, t]);
  const horizon = run.params.horizon;
  const passed = checks.filter((c) => c.pass).length;
  const maxEnv = Math.max(frame.surgeEnv[0], frame.surgeEnv[1]);

  useEffect(() => { tRef.current = t; }, [t]);
  useEffect(() => {
    if (tRef.current > horizon) { tRef.current = horizon; setT(horizon); }
  }, [horizon]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dtReal = Math.min(0.06, (now - last) / 1000);
      last = now;
      const nt = Math.min(horizon, tRef.current + dtReal * speed);
      tRef.current = nt;
      setT(nt);
      if (nt >= horizon) { setPlaying(false); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, horizon]);

  const selectPlan = (id: string) => {
    setPlanId(id);
    tRef.current = 0;
    setT(0);
    setPlaying(true);
  };
  const resetAll = () => {
    setParams(defaultParams());
    setPlanId('b-first');
    setSpeed(1);
    tRef.current = 0;
    setT(0);
    setPlaying(true);
  };
  const scrub = (v: number) => { setPlaying(false); tRef.current = v; setT(v); };
  const restart = () => { tRef.current = 0; setT(0); setPlaying(true); };
  const jumpSurge = () => { setPlaying(false); tRef.current = params.surgeTime; setT(params.surgeTime); };

  const markers: Marker[] = useMemo(() => {
    const ms: Marker[] = run.events
      .filter((e) => e.kind === 'contact' || e.kind === 'break' || e.kind === 'deliver')
      .map((e) => ({ t: e.t, kind: e.kind, title: e.text }));
    ms.push({ t: params.surgeTime, kind: 'surge', title: '第一次大回流（桥Ⅱ先到）' });
    return ms.sort((a, b) => a.t - b.t);
  }, [run, params.surgeTime]);

  const deliveryPct = Math.min(100, (frame.delivered / params.quota) * 100);
  const currentPhase = frame.bridges.some((b) => b.phase === 'broken')
    ? '已有桥段失效'
    : frame.delivered >= params.quota ? '供粮配额达成'
    : frame.bridges.every((b) => b.phase === 'idle') ? '等待生长'
    : '生长 / 输运进行中';

  return (
    <main className="workspace br-workspace">
      <header className="masthead">
        <div className="wordmark">
          <Leaf size={34} />
          <div>
            <h1>菌径 · 双裂隙架桥</h1>
            <p>分泌黏结材料架桥 · 孔壁接触 / 桥丝拉力 / 运输容量的共同限制</p>
          </div>
        </div>
        <div className="br-head-status">
          <span className={`br-head-chip ${passed === checks.length ? 'is-ok' : 'is-bad'}`}>
            <ShieldIcon /> 双裂隙检验 {passed}/{checks.length}
          </span>
          <span className="br-head-chip"><Timer size={13} /> 预览 {horizon.toFixed(0)}s 时钟</span>
        </div>
      </header>

      <div className="br-layout">
        <div className="br-main-col">
          <section className="panel br-stage-panel">
            <header className="panel-title">
              <h2><Sprout size={18} />生长预览 · {run.plan.name}</h2>
              <span>{run.plan.strategy}</span>
            </header>
            <div className="br-canvas-wrap">
              <BridgeCanvas run={run} frame={frame} />
              <div className="br-hud br-hud-left">
                <div className="br-hud-card">
                  <div className="br-hud-row"><span>对岸供粮</span><b>{Math.min(frame.delivered, params.quota).toFixed(0)} / {params.quota} 粒</b></div>
                  <div className="br-hud-bar"><i style={{ width: `${deliveryPct}%`, background: frame.delivered >= params.quota ? '#bdd294' : '#d9a56a' }} /></div>
                  <div className="br-hud-row"><span>黏结材料</span><b>{frame.materialUsed.toFixed(0)} / {params.budget}</b></div>
                  <div className="br-hud-bar br-hud-bar-mat"><i style={{ width: `${Math.min(100, (frame.materialUsed / params.budget) * 100)}%` }} /></div>
                  <div className={`br-hud-phase ${frame.bridges.some((b) => b.phase === 'broken') ? 'is-bad' : ''}`}>{currentPhase}</div>
                </div>
              </div>
              <div className="br-hud br-hud-right">
                <div className="br-hud-card br-hud-clock">t = {t.toFixed(1)} s</div>
              </div>
              {maxEnv > 0.45 && (
                <div className="br-surge-banner"><Droplets size={15} /> 第一次大回流经过裂隙，含水桥丝承受动载</div>
              )}
            </div>
            <div className="br-legend">
              <span><i style={{ background: '#d8e3ad' }} />菌丝桥丝（颜色=拉力利用）</span>
              <span><i style={{ background: '#d9a56a' }} />粮粒 / 存粮</span>
              <span><i style={{ background: '#8fb8cc' }} />回流水幕</span>
              <span><i style={{ background: '#d6cd9e' }} />断桥残留支路</span>
              <span><i style={{ background: '#d96b54' }} />超限 / 断裂</span>
            </div>
            <div className="br-timebar">
              <div className="br-time-buttons">
                <button className="br-play-btn" onClick={() => (t >= horizon ? restart() : setPlaying((v) => !v))}
                  aria-label={playing ? '暂停' : '播放'}>
                  {playing ? <Pause size={17} /> : <Play size={17} />}
                </button>
                <button className="br-icon-btn" onClick={restart} title="从头重播"><RotateCcw size={15} /></button>
                <div className="br-speed">
                  {SPEEDS.map((s) => (
                    <button key={s} className={speed === s ? 'is-active' : ''} onClick={() => setSpeed(s)}>{s}×</button>
                  ))}
                </div>
              </div>
              <div className="br-scrub">
                <input type="range" min={0} max={horizon} step={0.05} value={t}
                  onChange={(e) => scrub(Number(e.target.value))} aria-label="预览时间轴" />
                <div className="br-markers">
                  {markers.map((m, i) => (
                    <span key={i} className={`br-marker br-marker-${m.kind}`}
                      style={{ left: `${(m.t / horizon) * 100}%` }} title={`${m.t.toFixed(1)}s ${m.title}`} />
                  ))}
                </div>
              </div>
              <button className="br-surge-btn" onClick={jumpSurge}><Droplets size={14} />跳至回流 t={params.surgeTime.toFixed(1)}s</button>
            </div>
            <p className="br-live-blurb">{run.plan.blurb}</p>
          </section>

          <PlanCompare runs={runs} selectedId={planId} onSelect={selectPlan} />
          <EventLog run={run} />
        </div>

        <aside className="br-side-col">
          <ParamPanel params={params} onChange={setParams} onReset={resetAll} />
          <ConstraintPanel run={run} frame={frame} />
          <ResidualPanel run={run} />
          <VerifyPanel checks={checks} />
        </aside>
      </div>

      <footer className="page-footer">
        <span>两条裂隙单独都能跨过；共享材料与第一次大回流会改变结论——拖动参数或切换顺序，比较谁能完成供粮。</span>
        <span>断桥后存粮按图论连通分量落入真实残留支路，记账守恒。</span>
      </footer>
    </main>
  );
}

function ShieldIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}
