import { useEffect, useRef, useState } from 'react';
import { SCENE } from './engine';
import type { Frame, RunTrace } from './engine';
import { renderScene } from './render';

export function BridgeCanvas({ run, frame }: { run: RunTrace; frame: Frame }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    const bump = () => setFontTick((v) => v + 1);
    fonts.ready.then(bump).catch(() => {});
    fonts.addEventListener?.('loadingdone', bump);
    return () => fonts.removeEventListener?.('loadingdone', bump);
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = canvas.clientWidth || SCENE.w;
    const ch = canvas.clientHeight || (cw * SCENE.h) / SCENE.w;
    const bw = Math.max(1, Math.round(cw * dpr));
    const bh = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    g.setTransform(bw / SCENE.w, 0, 0, bh / SCENE.h, 0, 0);
    renderScene(g, run, frame);
  }, [run, frame, fontTick]);

  return (
    <canvas
      ref={ref}
      className="br-canvas"
      role="img"
      aria-label="双裂隙菌丝架桥生长预览：土壤剖面、两条裂隙、孔壁接触、桥丝拉力与粮粒运输"
    />
  );
}
