import seed from '@/data/hdmsm.json';
import type { TidyLog } from './tidy';

/** H.DMSM (Hell Dev Status Monitoring System) — 게임 시스템 지도의 자료 모양과 계산 */

export type Status = 'idea' | 'plan' | 'dev' | 'done';
export type NoteKind = 'opinion' | 'support' | 'detail' | 'question';

export type Part = { text: string; done: boolean };
/** core: 게임의 핵심 순환을 이루는 연결 (굵은 선) */
export type SystemLink = { to: string; label: string; core: boolean };

export type GameSystem = {
  id: string;
  zone: string;
  name: string;
  status: Status;
  /** true = 기획자가 정한 것, false = 아직 제안 */
  decided: boolean;
  owner: string;
  descr: string;
  parts: Part[];
  links: SystemLink[];
  x: number;
  y: number;
  updated_at?: string;
  updated_name?: string | null;
};

export type Note = {
  id: string;
  system_id: string;
  kind: NoteKind;
  body: string;
  author_id: string | null;
  author_name: string;
  created_at: string;
  closed_at: string | null;
  conclusion: string | null;
};

export type BoardData = {
  systems: GameSystem[];
  notes: Note[];
  /** 마지막 <업데이트>. Claude 를 부를 수 있는 저장소에만 있다 */
  update?: TidyLog | null;
};
export type Me = { id: string; name: string; admin: boolean };

export type Zone = {
  id: string;
  name: string;
  lead: string;
  /** 첫 화면의 그림. 없으면 순환 밖의 구역이라 아래 띠로 보인다 */
  image: string | null;
  /** 다음 구역으로 무엇이 넘어가는지 — 적힌 순서대로 돌아 처음으로 온다 */
  next: string | null;
};
export const ZONES = seed.zones as Zone[];
export const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name ?? id;

/** 보고 있는 화면: 첫 화면, 구역 하나, 전체 연결도 */
export type View = 'home' | 'all' | (string & {});
export const SEED_SYSTEMS = seed.systems as GameSystem[];
export const SEED_NOTES = seed.notes as Pick<Note, 'system_id' | 'kind' | 'body'>[];

export const STATUSES: { id: Status; label: string }[] = [
  { id: 'idea', label: '구상' },
  { id: 'plan', label: '기획 중' },
  { id: 'dev', label: '개발 중' },
  { id: 'done', label: '완성' },
];

export const NOTE_KINDS: { id: NoteKind; label: string }[] = [
  { id: 'opinion', label: '의견' },
  { id: 'support', label: '보조 시스템 필요' },
  { id: 'detail', label: '디테일 부족' },
  { id: 'question', label: '결정 필요' },
];

export const statusLabel = (s: Status) => STATUSES.find((x) => x.id === s)?.label ?? s;
export const kindLabel = (k: NoteKind) => NOTE_KINDS.find((x) => x.id === k)?.label ?? k;

/** 회의에서 다룰 것 — 의견은 이야기일 뿐이고, 나머지는 닫을 때까지 안건으로 남는다 */
export const isAgenda = (n: Note) => n.kind !== 'opinion' && !n.closed_at;

/** 세부 항목이 이보다 적으면 사람이 표시하지 않아도 "디테일 부족"으로 본다 */
export const MIN_PARTS = 3;

export type Lens = Status | 'support' | 'detail' | 'unowned';

export function matchesLens(s: GameSystem, notes: Note[], lens: Lens): boolean {
  if (lens === 'unowned') return !s.owner.trim();
  if (lens === 'support' || lens === 'detail') {
    const flagged = notes.some((n) => n.system_id === s.id && n.kind === lens && isAgenda(n));
    return flagged || (lens === 'detail' && s.parts.length < MIN_PARTS);
  }
  return s.status === lens;
}

export const NODE_W = 188;
export const NODE_H = 88;

export type Box = { x: number; y: number; w: number; h: number };

/** 구역 칸은 안에 든 시스템의 자리에서 계산한다 — 시스템을 옮기면 칸도 따라간다 */
export function zoneBox(systems: GameSystem[], zone: string): Box | null {
  const own = systems.filter((s) => s.zone === zone);
  if (!own.length) return null;
  const x = Math.min(...own.map((s) => s.x)) - 18;
  const y = Math.min(...own.map((s) => s.y)) - 46;
  return {
    x,
    y,
    w: Math.max(...own.map((s) => s.x)) + NODE_W + 18 - x,
    h: Math.max(...own.map((s) => s.y)) + NODE_H + 18 - y,
  };
}

/** near 근처에서 다른 시스템과 겹치지 않는 가장 가까운 빈자리 */
export function freeSpot(systems: GameSystem[], near: { x: number; y: number }) {
  const spots: { x: number; y: number; d: number }[] = [];
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const p = { x: near.x + i * 224, y: near.y + j * 116 };
      const hit = systems.some(
        (s) => Math.abs(s.x - p.x) < NODE_W + 12 && Math.abs(s.y - p.y) < NODE_H + 12
      );
      if (!hit) spots.push({ ...p, d: Math.hypot(i * 224, j * 116) });
    }
  }
  spots.sort((a, b) => a.d - b.d);
  return spots[0] ?? near;
}
