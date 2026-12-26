import { NOTE_KINDS, STATUSES, ZONES, type BoardData, type GameSystem, type Note } from './model';

/** 앱의 지도를 글로 바꿔 홈페이지에 붙여 넣는다. 두 곳은 서로의 저장소에 닿을 수 없다 */

export function boardText({ systems, notes }: BoardData): string {
  return JSON.stringify({
    hdsms: 1,
    systems: systems.map(({ updated_at: _, updated_name: __, ...s }) => s),
    notes: notes.map((n) => ({ ...n, author_name: n.author_name === 'Claude' ? 'Claude' : '' })),
  });
}

type Raw = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** 붙여 넣은 글이 지도가 아니면 null. 모르는 칸은 버린다 */
export function readBoard(pasted: string): BoardData | null {
  let raw: Raw;
  try {
    raw = JSON.parse(pasted);
  } catch {
    return null;
  }
  if (raw?.hdsms !== 1) return null;

  const systems = list(raw.systems).flatMap((s): GameSystem[] => {
    const id = text(s.id, 40);
    const name = text(s.name, 40);
    const zone = ZONES.find((z) => z.id === s.zone)?.id;
    if (!id || !name || !zone || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return [];
    return [
      {
        id,
        zone,
        name,
        status: STATUSES.find((x) => x.id === s.status)?.id ?? 'idea',
        decided: s.decided === true,
        owner: text(s.owner, 40),
        descr: text(s.descr, 2000),
        parts: list(s.parts).map((p) => ({ text: text(p.text, 80), done: p.done === true })),
        links: list(s.links).map((l) => ({ to: text(l.to, 40), label: text(l.label, 40), core: l.core === true })),
        x: s.x as number,
        y: s.y as number,
      },
    ];
  });
  if (!systems.length) return null;

  const known = new Set(systems.map((s) => s.id));
  const notes = list(raw.notes).flatMap((n): Note[] => {
    const kind = NOTE_KINDS.find((k) => k.id === n.kind)?.id;
    const system_id = text(n.system_id, 40);
    if (!kind || !known.has(system_id) || !text(n.body, 1) || Number.isNaN(Date.parse(text(n.created_at, 40)))) return [];
    return [
      {
        id: text(n.id, 60),
        system_id,
        kind,
        body: text(n.body, 2000),
        author_name: text(n.author_name, 40),
        created_at: text(n.created_at, 40),
        closed_at: text(n.closed_at, 40) || null,
        conclusion: text(n.conclusion, 2000) || null,
      },
    ];
  });
  return { systems, notes };
}
