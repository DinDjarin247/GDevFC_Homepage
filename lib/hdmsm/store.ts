import type { TidyLog } from './tidy';
import { SEED_NOTES, SEED_SYSTEMS, type BoardData, type GameSystem, type Me, type Note, type NoteKind, type View } from './model';

export type LinkState = 'connecting' | 'live' | 'offline';
/** 회의 진행자가 보고 있는 곳. name 이 null 이면 진행이 끝난 것 */
export type Lead = { name: string | null; systemId: string | null; view: View };

export type MeetHandlers = {
  onPeople: (names: string[]) => void;
  onLead: (lead: Lead) => void;
};

/** 화면은 이 모양만 안다. 동아리 홈페이지는 Supabase, 바탕화면 앱은 아티팩트 저장소(tools/hdmsm-app), 연습용은 브라우저를 쓴다 */
export type Store = {
  /** 켜지 않은 저장소를 대신하는 연습용인지 */
  local: boolean;
  load: () => Promise<BoardData>;
  watch: (onChange: () => void, onState: (s: LinkState) => void) => () => void;
  meet: (me: Me, handlers: MeetHandlers) => { lead: (l: Lead) => void; stop: () => void };
  seed: (me: Me) => Promise<void>;
  addSystem: (s: GameSystem, me: Me) => Promise<void>;
  saveSystem: (id: string, patch: Partial<GameSystem>, me: Me) => Promise<void>;
  removeSystem: (id: string) => Promise<void>;
  addNote: (note: { system_id: string; kind: NoteKind; body: string }, me: Me) => Promise<void>;
  closeNote: (id: string, conclusion: string | null, closed: boolean) => Promise<void>;
  removeNote: (id: string) => Promise<void>;
  /** <업데이트>: Claude 가 지도를 정리하고 안건을 뽑는다. 부를 수 없는 곳에는 없다 */
  tidy?: {
    run: (me: Me, signal: AbortSignal) => Promise<void>;
    undo: (log: TidyLog, me: Me) => Promise<void>;
  };
};

const KEY = 'hdmsm-local-v1';

function seeded(): BoardData {
  const at = new Date().toISOString();
  return {
    systems: SEED_SYSTEMS,
    notes: SEED_NOTES.map((n, i) => ({
      ...n,
      id: `seed-${i}`,
      author_id: null,
      author_name: 'Claude',
      created_at: at,
      closed_at: null,
      conclusion: null,
    })),
  };
}

/** 이 브라우저에만 저장하는 저장소. 같은 브라우저의 다른 탭과는 맞춰진다 */
export function createLocalStore(): Store {
  let memory: BoardData | null = null;
  const listeners = new Set<() => void>();

  const read = (): BoardData => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw) as BoardData;
    } catch {
      /* 저장소를 못 쓰는 브라우저 — 메모리로 계속한다 */
    }
    return memory ?? (memory = seeded());
  };
  const write = async (next: BoardData) => {
    memory = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* 위와 같음 */
    }
    listeners.forEach((f) => f());
  };

  return {
    local: true,
    load: async () => read(),
    watch(onChange, onState) {
      const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
      listeners.add(onChange);
      window.addEventListener('storage', onStorage);
      onState('live');
      return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', onStorage);
      };
    },
    meet(me, { onPeople }) {
      onPeople([me.name]);
      return { lead: () => {}, stop: () => {} };
    },
    seed: async () => write(seeded()),
    addSystem: async (s) => {
      const d = read();
      await write({ ...d, systems: [...d.systems, s] });
    },
    saveSystem: async (id, patch, me) => {
      const d = read();
      const stamp = { updated_at: new Date().toISOString(), updated_name: me.name };
      await write({ ...d, systems: d.systems.map((s) => (s.id === id ? { ...s, ...patch, ...stamp } : s)) });
    },
    removeSystem: async (id) => {
      const d = read();
      await write({
        systems: d.systems.filter((s) => s.id !== id),
        notes: d.notes.filter((n) => n.system_id !== id),
      });
    },
    addNote: async (note, me) => {
      const d = read();
      const full: Note = {
        ...note,
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        author_id: me.id,
        author_name: me.name,
        created_at: new Date().toISOString(),
        closed_at: null,
        conclusion: null,
      };
      await write({ ...d, notes: [...d.notes, full] });
    },
    closeNote: async (id, conclusion, closed) => {
      const d = read();
      const closed_at = closed ? new Date().toISOString() : null;
      await write({ ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, conclusion, closed_at } : n)) });
    },
    removeNote: async (id) => {
      const d = read();
      await write({ ...d, notes: d.notes.filter((n) => n.id !== id) });
    },
  };
}
