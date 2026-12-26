import { SEED_NOTES, SEED_SYSTEMS, type BoardData, type GameSystem, type Note } from '@/lib/hdsms/model';
import {
  KINDS,
  type LedgerData,
  type LedgerItems,
  type LedgerKind,
  type LedgerPatch,
  type LedgerStore,
  type Material,
  type MaterialUse,
} from '@/lib/hdsms/ledger';
import type { Store } from '@/lib/hdsms/store';
import { tidyPlan, tidyPrompt, type TidyLog } from '@/lib/hdsms/tidy';
import type { Db, Sample } from './claude';

/**
 * 아티팩트의 저장소(db)를 쓰는 Store. 지도의 원본이고, 주인만 쓴다.
 * systems/<id>, notes/<id> 에 한 건씩, log/last 에 마지막 <업데이트> 의 기록을 둔다.
 * 지옥 장부의 처음 글은 ledger/<묶음>, 사람이 고친 칸은 ledger_<종류>/<번호> 에 둔다.
 * 시설 재료는 목차(ledger/materials-index)도 따로 두어 다른 장부와 따로 올릴 수 있다.
 */
type SystemDoc = Omit<GameSystem, 'id' | 'updated_name'> & { updated_by: string };
type NoteDoc = Omit<Note, 'id' | 'author_name'> & { author_id: string };

const CLAUDE = 'claude';
const ME = 'me';
const nameOf = (id: string) => (id === CLAUDE ? 'Claude' : '나');
const WAIT_MS = 10_000;
const now = () => new Date().toISOString();
const noteId = () => `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function inTime<T>(job: Promise<T>): Promise<T> {
  return Promise.race([
    job,
    new Promise<never>((_, no) => setTimeout(() => no(new Error('저장소가 답하지 않습니다')), WAIT_MS)),
  ]);
}

/** 한꺼번에 너무 많이 보내면 저장소가 거절한다 */
async function inBatches<T>(items: T[], job: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += 5) await Promise.all(items.slice(i, i + 5).map(job));
}

export function createDbStore(db: Db, sample: Sample | null): Store {
  /** 같은 문서에는 한 번에 하나씩 쓴다 */
  const queues = new Map<string, Promise<void>>();
  const write = (path: string, job: () => Promise<void>) => {
    const next = (queues.get(path) ?? Promise.resolve()).catch(() => {}).then(job);
    queues.set(path, next);
    return next;
  };
  const settled = () => Promise.allSettled(queues.values());

  const systems = () => db.collection('systems').limit(1000);
  const notes = () => db.collection('notes').limit(1000);

  const load = async (): Promise<BoardData> => {
    const [s, n, log] = await inTime(
      Promise.all([systems().get(), notes().get(), db.doc('log/last').get()])
    );
    if (!s.docs.length && s.metadata.fromCache) throw new Error('저장소를 아직 확인하지 못했습니다');
    const rows = s.docs.map((d) => ({ id: d.id, ...(d.data() as unknown as SystemDoc) }));
    const known = new Set(rows.map((r) => r.id));
    const talk = n.docs
      .map((d) => ({ id: d.id, ...(d.data() as unknown as NoteDoc) }))
      .filter((x) => known.has(x.system_id));
    return {
      systems: rows.map(({ updated_by, ...r }) => ({
        ...r,
        updated_name: r.updated_at ? nameOf(updated_by) : null,
      })),
      notes: talk
        .map(({ author_id, ...x }) => ({ ...x, author_name: nameOf(author_id) }))
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
      update: log.exists ? (log.data() as unknown as TidyLog) : null,
    };
  };

  const save = (id: string, patch: Partial<GameSystem>, by: string, at = now()) =>
    write(`systems/${id}`, () => db.doc(`systems/${id}`).update({ ...patch, updated_by: by, updated_at: at }));
  const putNote = (id: string, note: Pick<NoteDoc, 'system_id' | 'kind' | 'body' | 'author_id'>) =>
    write(`notes/${id}`, () =>
      db.doc(`notes/${id}`).set({ ...note, created_at: now(), closed_at: null, conclusion: null })
    );
  const dropNote = (id: string) => write(`notes/${id}`, () => db.doc(`notes/${id}`).delete());
  const putLog = (log: TidyLog) => write('log/last', () => db.doc('log/last').set(log));

  type Index = Pick<LedgerData, 'principles' | 'sins'> & { parts: string[] };
  type Part = { kind: LedgerKind; items: LedgerItems[LedgerKind][] };
  const loadMaterials = async (): Promise<Pick<LedgerData, 'materials' | 'uses'>> => {
    const index = await db.doc('ledger/materials-index').get();
    if (!index.exists) return { materials: [], uses: [] };
    const { parts, uses } = index.data() as unknown as { parts: string[]; uses: MaterialUse[] };
    const docs = await Promise.all(parts.map((p) => db.doc(`ledger/${p}`).get()));
    if (docs.some((d) => !d.exists)) throw new Error('시설 재료의 일부가 없습니다');
    const materials = docs.flatMap((d) => (d.data() as unknown as { items: Material[] }).items);
    return { materials: materials.map((m) => ({ ...m, memo: '' })), uses };
  };
  const editPath = (kind: LedgerKind) => `ledger_${kind}`;
  const ledger: LedgerStore = {
    async load() {
      const index = await inTime(db.doc('ledger/index').get());
      if (!index.exists) return null;
      const { parts, principles, sins } = index.data() as unknown as Index;
      const [docs, edits, extra] = await inTime(
        Promise.all([
          Promise.all(parts.map((p) => db.doc(`ledger/${p}`).get())),
          Promise.all(KINDS.map(({ id }) => db.collection(editPath(id)).limit(1000).get())),
          loadMaterials(),
        ])
      );
      if (docs.some((d) => !d.exists)) throw new Error('장부의 일부가 없습니다');
      const read = docs.map((d) => d.data() as unknown as Part);
      const all = <K extends LedgerKind>(kind: K) =>
        read.filter((p) => p.kind === kind).flatMap((p) => p.items) as LedgerItems[K][];
      const patches = Object.fromEntries(
        KINDS.map(({ id }, i) => [
          id,
          Object.fromEntries(edits[i].docs.map((d) => [Number(d.id.slice(1)), d.data() as LedgerPatch])),
        ])
      ) as LedgerData['edits'];
      return {
        demons: all('demons'),
        combos: all('combos'),
        sinners: all('sinners'),
        ...extra,
        principles,
        sins,
        edits: patches,
      };
    },
    save(kind, n, patch) {
      const path = `${editPath(kind)}/n${n}`;
      return write(path, () =>
        Object.keys(patch).length ? db.doc(path).set(patch) : db.doc(path).delete()
      );
    },
  };

  return {
    load,
    ledger,
    watch(onChange) {
      const lost = (e: { code: string }) => console.error('저장소 연결이 끊겼습니다', e.code);
      const stops = [systems().onSnapshot(onChange, lost), notes().onSnapshot(onChange, lost)];
      return () => stops.forEach((stop) => stop());
    },

    edit: {
      async seed() {
        const there = await inTime(systems().get());
        if (there.docs.length || there.metadata.fromCache) return;
        await inBatches(
          SEED_NOTES.map((n, i) => ({ ...n, id: `seed-${i}` })),
          ({ id, ...n }) => putNote(id, { ...n, author_id: CLAUDE })
        );
        await inBatches(SEED_SYSTEMS, ({ id, ...s }) =>
          write(`systems/${id}`, () => db.doc(`systems/${id}`).set({ ...s, updated_by: ME }))
        );
      },
      addSystem: ({ id, updated_name: _, ...s }) =>
        write(`systems/${id}`, () =>
          db.doc(`systems/${id}`).set({ ...s, updated_by: ME, updated_at: now() })
        ),
      saveSystem: (id, patch) => save(id, patch, ME),
      async removeSystem(id) {
        await write(`systems/${id}`, () => db.doc(`systems/${id}`).delete());
        const left = (await notes().get()).docs.filter((d) => d.data()?.system_id === id);
        await inBatches(left, (d) => dropNote(d.id));
      },
      addNote: (note) => putNote(noteId(), { ...note, author_id: ME }),
      closeNote: (id, conclusion, closed) =>
        write(`notes/${id}`, () =>
          db.doc(`notes/${id}`).update({ conclusion, closed_at: closed ? now() : null })
        ),
      removeNote: dropNote,
    },

    tidy: sample
      ? {
          async run(signal) {
            await settled(); // 방금 고친 칸까지 저장된 뒤에 읽는다
            const before = await load();
            const last = before.update;
            const answer = await sample.json(tidyPrompt(before, last && !last.undone ? last.at : null), {
              signal,
              cache: false,
            });
            const plan = tidyPlan(answer, before);
            signal.throwIfAborted();

            // Claude 가 읽는 사이에 사람이 고치거나 지운 시스템은 사람의 것을 남긴다
            await settled();
            const fresh = new Map((await load()).systems.map((s) => [s.id, s.updated_at]));
            const was = new Map(before.systems.map((s) => [s.id, s.updated_at]));
            signal.throwIfAborted();
            const at = now();
            const log: TidyLog = {
              at,
              summary: plan.summary,
              changes: plan.changes.filter(
                (c) => fresh.has(c.system_id) && fresh.get(c.system_id) === was.get(c.system_id)
              ),
              notes: plan.notes
                .filter((n) => fresh.has(n.system_id))
                .map(({ system_id, body }) => ({ id: noteId(), system_id, body })),
              undone: false,
            };
            // 도중에 끊겨도 되돌릴 수 있게 기록을 먼저 남긴다
            await putLog(log);
            await inBatches(log.changes, (c) => save(c.system_id, c.patch, CLAUDE, at));
            await inBatches(log.notes, ({ id, ...n }) =>
              putNote(id, {
                ...n,
                kind: plan.notes.find((p) => p.system_id === n.system_id && p.body === n.body)!.kind,
                author_id: CLAUDE,
              })
            );
          },
          async undo(log) {
            await settled();
            const board = await load();
            const mine = new Set(
              board.systems.filter((s) => s.updated_at === log.at).map((s) => s.id)
            );
            const back = log.changes.filter((c) => mine.has(c.system_id));
            const untouched = new Set(board.notes.filter((n) => !n.closed_at).map((n) => n.id));
            await inBatches(back, (c) => save(c.system_id, c.before, ME));
            await inBatches(log.notes.filter((n) => untouched.has(n.id)), (n) => dropNote(n.id));
            await putLog({ ...log, undone: true });
          },
        }
      : undefined,
  };
}
