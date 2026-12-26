import { ZONES, type BoardData, type GameSystem, type Me, type Note } from '@/lib/hdmsm/model';
import { createLocalStore, type Lead, type Store } from '@/lib/hdmsm/store';
import { tidyPlan, tidyPrompt, type TidyLog } from '@/lib/hdmsm/tidy';
import type { Db, Peer, Room, Sample, User } from './claude';

/**
 * 아티팩트의 공동 저장소(db)를 쓰는 Store.
 * systems/<id>, notes/<id> 에 한 건씩, log/last 에 마지막 <업데이트> 의 기록을 둔다.
 * 사람은 id 만 저장하고 이름은 읽을 때 찾는다.
 */
type SystemDoc = Omit<GameSystem, 'id' | 'updated_name'> & { updated_by: string | null };
type NoteDoc = Omit<Note, 'id' | 'author_name'>;

const CLAUDE = 'claude';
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

export function createDbStore(db: Db, user: User | null, room: Room | null, sample: Sample | null): Store {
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

  const namesOf = async (ids: (string | null)[]) => {
    const wanted = [...new Set(ids.filter((id): id is string => !!id && id !== CLAUDE))];
    const found = user && wanted.length ? await user.profiles(wanted) : {};
    return (id: string | null) => (id === CLAUDE ? 'Claude' : (id && found[id]?.name) || '팀원');
  };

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
    const nameOf = await namesOf([...rows.map((r) => r.updated_by), ...talk.map((x) => x.author_id)]);
    return {
      systems: rows.map(({ updated_by, ...r }) => ({
        ...r,
        updated_name: r.updated_at ? nameOf(updated_by) : null,
      })),
      notes: talk
        .map((x) => ({ ...x, author_name: nameOf(x.author_id) }))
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

  return {
    local: false,
    load,

    watch(onChange, onState) {
      const heard = () => {
        onState('live');
        onChange();
      };
      const lost = () => onState('offline');
      const stops = [systems().onSnapshot(heard, lost), notes().onSnapshot(heard, lost)];
      return () => stops.forEach((stop) => stop());
    },

    meet: (me, handlers) => (room ? meetIn(room, namesOf, me, handlers) : { lead() {}, stop() {} }),

    /** 미리보기에서 고쳐 둔 것이 이 브라우저에 있으면 그것으로, 없으면 첫 지도로 시작한다 */
    async seed(me) {
      const there = await inTime(systems().get());
      if (there.docs.length || there.metadata.fromCache) return;
      const first = await createLocalStore().load();
      await inBatches(first.notes, ({ id, author_name: _, ...n }) =>
        write(`notes/${id}`, () => db.doc(`notes/${id}`).set({ ...n, author_id: n.author_id ? me.id : CLAUDE }))
      );
      await inBatches(first.systems, ({ id, updated_name: _, ...s }) =>
        write(`systems/${id}`, () => db.doc(`systems/${id}`).set({ ...s, updated_by: me.id }))
      );
    },

    addSystem: ({ id, updated_name: _, ...s }, me) =>
      write(`systems/${id}`, () =>
        db.doc(`systems/${id}`).set({ ...s, updated_by: me.id, updated_at: now() })
      ),
    saveSystem: (id, patch, me) => save(id, patch, me.id),
    async removeSystem(id) {
      await write(`systems/${id}`, () => db.doc(`systems/${id}`).delete());
      const left = (await notes().get()).docs.filter((d) => d.data()?.system_id === id);
      await inBatches(left, (d) => dropNote(d.id));
    },
    addNote: (note, me) => putNote(noteId(), { ...note, author_id: me.id }),
    closeNote: (id, conclusion, closed) =>
      write(`notes/${id}`, () =>
        db.doc(`notes/${id}`).update({ conclusion, closed_at: closed ? now() : null })
      ),
    removeNote: dropNote,

    tidy: sample
      ? {
          async run(me, signal) {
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
              by_name: me.name,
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
          async undo(log, me) {
            await settled();
            const board = await load();
            const mine = new Set(
              board.systems.filter((s) => s.updated_at === log.at).map((s) => s.id)
            );
            const back = log.changes.filter((c) => mine.has(c.system_id));
            const untouched = new Set(board.notes.filter((n) => !n.closed_at).map((n) => n.id));
            await inBatches(back, (c) => save(c.system_id, c.before, me.id));
            await inBatches(log.notes.filter((n) => untouched.has(n.id)), (n) => dropNote(n.id));
            await putLog({ ...log, undone: true });
          },
        }
      : undefined,
  };
}

type Leading = { systemId: string | null; view: string; t: number };

function leadingOf(p: Peer): Leading | null {
  const l = p.presence.lead as Partial<Leading> | null | undefined;
  if (!l || typeof l.t !== 'number') return null;
  const view = l.view === 'all' || ZONES.some((z) => z.id === l.view) ? l.view! : 'home';
  return { systemId: typeof l.systemId === 'string' ? l.systemId : null, view, t: l.t };
}

/** 진행자는 자기 자리(presence)에 보는 곳을 적는다. 늦게 들어온 사람도 그것을 읽는다 */
function meetIn(
  room: Room,
  namesOf: (ids: (string | null)[]) => Promise<(id: string | null) => string>,
  me: Me,
  { onPeople, onLead }: Parameters<Store['meet']>[1]
): ReturnType<Store['meet']> {
  let mine: Leading | null = null;
  let told = '';
  let turn = 0;
  const publish = () => void room.presence({ lead: mine }).catch(() => {});

  const stop = room.onPeers(
    async (change) => {
      const peers = change.peers.filter((p) => p.kind === 'viewer');
      const t = ++turn;
      const nameOf = await namesOf(peers.map((p) => p.by));
      if (t !== turn) return; // 이름을 찾는 사이에 새 소식이 왔다
      const label = (p: Peer) => (p.isMe ? me.name : nameOf(p.by));
      onPeople([...new Set(peers.map(label))].sort());

      const [top] = peers
        .filter((p) => !p.sameTab)
        .flatMap((p) => {
          const l = leadingOf(p);
          return l ? [{ ...l, name: label(p) }] : [];
        })
        .sort((a, b) => b.t - a.t);
      if (mine && top && top.t > mine.t) {
        mine = null; // 다른 사람이 진행을 넘겨받았다
        publish();
      }
      const lead: Lead =
        top && !mine
          ? { name: top.name, systemId: top.systemId, view: top.view }
          : { name: null, systemId: null, view: 'home' };
      const key = JSON.stringify(lead);
      if (key === told) return;
      told = key;
      onLead(lead);
    },
    () => onPeople([me.name])
  );

  return {
    lead(l) {
      mine = l.name ? { systemId: l.systemId, view: l.view, t: mine?.t ?? Date.now() } : null;
      publish();
    },
    stop() {
      turn++;
      stop();
      mine = null;
      publish();
    },
  };
}
