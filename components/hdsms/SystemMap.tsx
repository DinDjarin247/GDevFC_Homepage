'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  NODE_H,
  NODE_W,
  ZONES,
  isAgenda,
  statusLabel,
  zoneBox,
  type GameSystem,
  type Note,
} from '@/lib/hdsms/model';
import styles from './Hdsms.module.css';

type Camera = { x: number; y: number; k: number };
type Props = {
  systems: GameSystem[];
  notes: Note[];
  /** 구역 칸과 이름을 그린다 (전체 연결도) */
  zoned: boolean;
  selected: string | null;
  /** 이 안에 없는 시스템은 흐리게 (null = 모두 보인다) */
  lit: Set<string> | null;
  /** 바뀔 때마다 그 시스템을 화면 가운데로 옮긴다 */
  focus: { id: string; n: number } | null;
  arranging: boolean;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
};

const MIN_K = 0.25;
const MAX_K = 1.8;
const DRAG_START = 5;
/** 아래쪽 단추와 범례가 놓이는 높이 */
const FOOT = 56;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
const snap = (v: number) => Math.round(v / 4) * 4;

/** 두 칸의 마주 보는 변을 잇는 곡선 */
function edgePath(a: GameSystem, b: GameSystem) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ax = a.x + NODE_W / 2;
  const ay = a.y + NODE_H / 2;
  const bx = b.x + NODE_W / 2;
  const by = b.y + NODE_H / 2;
  const sideways = Math.abs(dx) >= NODE_W;
  const [hw, hh] = [(NODE_W / 2) * Math.sign(dx), (NODE_H / 2) * Math.sign(dy)];
  // 같은 변에 선이 겹치지 않게, 비스듬한 선은 오가는 쪽으로 조금 비켜 붙인다
  const slip = 20 * Math.sign(dy);
  // 화살촉이 칸에 묻히지 않게 끝을 조금 띄운다
  const [x1, y1, x2, y2] = sideways
    ? [ax + hw, ay + slip, bx - hw - 5 * Math.sign(dx), by - slip]
    : [ax, ay + hh, bx, by - hh - 5 * Math.sign(dy)];
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return sideways
    ? `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
    : `M${x1} ${y1}C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
}

export default function SystemMap({
  systems,
  notes,
  zoned,
  selected,
  lit,
  focus,
  arranging,
  onSelect,
  onMove,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Camera>({ x: 0, y: 0, k: 0.6 });
  const [ready, setReady] = useState(false);
  const [gliding, setGliding] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);

  const placed = useMemo(
    () => (drag ? systems.map((s) => (s.id === drag.id ? { ...s, x: drag.x, y: drag.y } : s)) : systems),
    [systems, drag]
  );
  const byId = useMemo(() => new Map(placed.map((s) => [s.id, s])), [placed]);
  const zones = useMemo(
    () => ZONES.flatMap((z) => {
      const b = zoneBox(placed, z.id);
      return b ? [{ ...z, ...b }] : [];
    }),
    [placed]
  );
  const agendaCount = useMemo(() => {
    const m = new Map<string, number>();
    notes.filter(isAgenda).forEach((n) => m.set(n.system_id, (m.get(n.system_id) ?? 0) + 1));
    return m;
  }, [notes]);

  const latest = useRef({ zones, byId, view });
  latest.current = { zones, byId, view };

  /** minK: 좁은 화면에서 글자가 안 보일 만큼 줄어드는 것을 막는다 */
  const fitted = useCallback((minK = MIN_K): Camera | null => {
    const el = box.current;
    const { zones: z } = latest.current;
    if (!el?.clientWidth || !z.length) return null;
    const x = Math.min(...z.map((b) => b.x));
    const y = Math.min(...z.map((b) => b.y));
    const w = Math.max(...z.map((b) => b.x + b.w)) - x;
    const h = Math.max(...z.map((b) => b.y + b.h)) - y;
    const k = clampK(Math.min((el.clientWidth - 32) / w, (el.clientHeight - FOOT - 32) / h, 1.35));
    if (k < minK) return { k: minK, x: 16 - x * minK, y: 16 - y * minK };
    return { k, x: (el.clientWidth - w * k) / 2 - x * k, y: (el.clientHeight - FOOT - h * k) / 2 - y * k };
  }, []);
  const fit = useCallback((minK?: number) => setView((v) => fitted(minK) ?? v), [fitted]);

  const zoomAt = useCallback((cx: number, cy: number, by: number) => {
    setView((v) => {
      const k = clampK(v.k * by);
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
    });
  }, []);

  // 처음 크기를 알게 되면 지도를 맞추고, 사람이 움직이기 전까지는 창 크기를 따라간다
  const touched = useRef(false);
  const hasZones = zones.length > 0;
  useEffect(() => {
    const el = box.current;
    if (!el || !hasZones) return;
    const ro = new ResizeObserver(() => {
      if (!touched.current) fit(0.55);
      setReady(true);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, hasZones]);

  // React 의 onWheel 은 passive 라 페이지 스크롤을 막지 못한다
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      setGliding(false);
      const r = el.getBoundingClientRect();
      const px = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-px * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  useEffect(() => {
    const el = box.current;
    const s = focus && latest.current.byId.get(focus.id);
    if (!el || !s) return;
    setGliding(true);
    // 이미 보이는 칸이면 지도를 흔들지 않는다
    const now = (!touched.current && fitted(0.55)) || latest.current.view;
    const [left, top] = [now.x + s.x * now.k, now.y + s.y * now.k];
    if (
      left >= 0 &&
      top >= 0 &&
      left + NODE_W * now.k <= el.clientWidth &&
      top + NODE_H * now.k <= el.clientHeight - FOOT
    ) {
      setView(now);
      return;
    }
    touched.current = true;
    setView((v) => {
      const k = Math.max(v.k, 0.8);
      return {
        k,
        x: el.clientWidth / 2 - (s.x + NODE_W / 2) * k,
        y: el.clientHeight / 2 - (s.y + NODE_H / 2) * k,
      };
    });
  }, [focus, fitted]);

  // ---------- 끌기 · 두 손가락 확대 ----------
  const points = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; view: Camera; node: GameSystem | null } | null>(null);
  const moved = useRef(false);

  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    points.current.set(e.pointerId, at(e));
    if (points.current.size > 1) {
      moved.current = true;
      setDrag(null);
      return;
    }
    moved.current = false;
    const id = (e.target as Element).closest<HTMLElement>('[data-node]')?.dataset.node;
    start.current = { ...at(e), view: latest.current.view, node: (arranging && id && byId.get(id)) || null };
  };

  const onPointerMove = (e: PointerEvent) => {
    const before = points.current.get(e.pointerId);
    if (!before || !start.current) return;
    const p = at(e);
    if (points.current.size === 2) {
      const other = [...points.current].find(([id]) => id !== e.pointerId)![1];
      const mid = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      if (was > 0) zoomAt(mid.x, mid.y, Math.hypot(p.x - other.x, p.y - other.y) / was);
      points.current.set(e.pointerId, p);
      start.current = null;
      return;
    }
    points.current.set(e.pointerId, p);
    const s = start.current;
    const [dx, dy] = [p.x - s.x, p.y - s.y];
    if (!moved.current) {
      if (Math.hypot(dx, dy) < DRAG_START) return;
      moved.current = true;
      touched.current = true;
      setGliding(false);
      box.current!.setPointerCapture(e.pointerId);
    }
    if (s.node) {
      setDrag({ id: s.node.id, x: snap(s.node.x + dx / s.view.k), y: snap(s.node.y + dy / s.view.k) });
    } else {
      setView({ ...s.view, x: s.view.x + dx, y: s.view.y + dy });
    }
  };

  const onPointerEnd = (e: PointerEvent) => {
    if (!points.current.delete(e.pointerId)) return;
    if (drag && e.type === 'pointerup') onMove(drag.id, drag.x, drag.y);
    setDrag(null);
    // 두 손가락 중 하나를 떼면 남은 손가락으로 이어서 민다
    const [rest] = points.current.values();
    start.current = rest ? { ...rest, view: latest.current.view, node: null } : null;
  };

  const zoomCenter = (by: number) => {
    const el = box.current!;
    touched.current = true;
    setGliding(true);
    zoomAt(el.clientWidth / 2, el.clientHeight / 2, by);
  };

  const edges = placed.flatMap((a) =>
    a.links.flatMap((l) => {
      const b = byId.get(l.to);
      if (!b) return [];
      const near = selected === a.id || selected === b.id;
      const off = lit && !(lit.has(a.id) && lit.has(b.id));
      return [{ key: `${a.id}>${b.id}`, d: edgePath(a, b), core: l.core, near, off }];
    })
  );
  // 고른 시스템의 선이 위에 오게
  edges.sort((a, b) => Number(a.near) - Number(b.near));

  return (
    <div className={styles.mapWrap}>
      <div
        ref={box}
        className={`${styles.map} ${arranging ? styles.arranging : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={(e) => {
          if (moved.current) return;
          onSelect((e.target as Element).closest<HTMLElement>('[data-node]')?.dataset.node ?? null);
        }}
      >
        <div
          className={`${styles.world} ${gliding ? styles.gliding : ''}`}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            visibility: ready ? 'visible' : 'hidden',
          }}
        >
          {zoned && zones.map((z) => (
            <section
              key={z.id}
              className={styles.zone}
              style={{ left: z.x, top: z.y, width: z.w, height: z.h }}
            >
              <h2>{z.name}</h2>
            </section>
          ))}

          <svg className={styles.edges} width="1" height="1" aria-hidden="true">
            <defs>
              {(['thin', 'core', 'near'] as const).map((m) => (
                <marker
                  key={m}
                  id={`hdsms-${m}`}
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="13"
                  markerHeight="13"
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M0 0L10 5L0 10z" className={styles[`tip_${m}`]} />
                </marker>
              ))}
            </defs>
            {edges.map((e) => (
              <path
                key={e.key}
                d={e.d}
                markerEnd={`url(#hdsms-${e.near ? 'near' : e.core ? 'core' : 'thin'})`}
                className={`${styles.edge} ${e.core ? styles.core : ''} ${e.near ? styles.near : ''} ${
                  e.off && !e.near ? styles.off : ''
                }`}
              />
            ))}
          </svg>

          {placed.map((s) => {
            const count = agendaCount.get(s.id) ?? 0;
            const done = s.parts.filter((p) => p.done).length;
            return (
              <button
                key={s.id}
                type="button"
                data-node={s.id}
                aria-pressed={selected === s.id}
                className={`${styles.node} ${
                  lit && !lit.has(s.id) ? styles.dim : ''
                }`}
                style={{ left: s.x, top: s.y, width: NODE_W, height: NODE_H }}
              >
                <strong>{s.name}</strong>
                <span className={styles.nodeMeta}>
                  <i className={`${styles.dot} ${styles[`st_${s.status}`]}`} aria-hidden="true" />
                  {statusLabel(s.status)}
                  {count > 0 && <em>안건 {count}</em>}
                </span>
                {done > 0 && (
                  <i className={styles.gauge} aria-hidden="true">
                    <i style={{ width: `${(done / s.parts.length) * 100}%` }} />
                  </i>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.zoom}>
        <button type="button" onClick={() => zoomCenter(1.25)} aria-label="확대">
          +
        </button>
        <button type="button" onClick={() => zoomCenter(0.8)} aria-label="축소">
          −
        </button>
        <button
          type="button"
          onClick={() => {
            setGliding(true);
            fit();
          }}
        >
          맞춤
        </button>
      </div>
    </div>
  );
}
