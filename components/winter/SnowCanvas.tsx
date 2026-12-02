'use client';

import { useEffect, useRef } from 'react';

/**
 * 화면 전체에 내리는 픽셀 눈 — 겨울캠프 페이지 배경 위에 얹는다.
 * 캔버스를 화면의 절반 해상도로 그리고 CSS 로 키워(pixelated) 눈송이가 2픽셀 네모로 보이게 한다.
 * 세 겹(멀리 · 가운데 · 가까이)으로 빠르기와 크기가 다르다. 움직임 줄이기를 켠 사람에게는 멈춘 눈만 그린다.
 */
export default function SnowCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const S = 2; // 캔버스 1픽셀 = 화면 2픽셀
    let w = 0, h = 0, raf = 0, last = performance.now();
    type Flake = { x: number; y: number; vy: number; sway: number; ph: number; size: number; a: number };
    let flakes: Flake[] = [];

    const make = (y?: number): Flake => {
      const layer = Math.random();
      const near = layer > 0.82, mid = layer > 0.45;
      return {
        x: Math.random() * w,
        y: y ?? Math.random() * h,
        vy: near ? 26 + Math.random() * 10 : mid ? 15 + Math.random() * 6 : 7 + Math.random() * 4,
        sway: near ? 9 : mid ? 6 : 3,
        ph: Math.random() * Math.PI * 2,
        size: near ? 2 : 1,
        a: near ? 0.95 : mid ? 0.75 : 0.45,
      };
    };

    function resize() {
      w = Math.ceil(window.innerWidth / S);
      h = Math.ceil(window.innerHeight / S);
      canvas!.width = w;
      canvas!.height = h;
      const want = Math.min(260, Math.round((w * h) / 380));
      while (flakes.length < want) flakes.push(make());
      flakes.length = want;
      if (reduced) draw(0);
    }

    function draw(t: number) {
      ctx!.clearRect(0, 0, w, h);
      for (const f of flakes) {
        ctx!.globalAlpha = f.a;
        ctx!.fillStyle = '#f7fbff';
        ctx!.fillRect(Math.round(f.x + Math.sin(t * 0.8 + f.ph) * f.sway), Math.round(f.y), f.size, f.size);
      }
      ctx!.globalAlpha = 1;
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x -= 3 * dt;
        if (f.y > h + 2) Object.assign(f, make(-2));
        if (f.x < -10) f.x = w + 5;
      }
      draw(now / 1000);
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
