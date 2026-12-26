'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  STATUSES,
  ZONES,
  freeSpot,
  isAgenda,
  matchesLens,
  zoneName,
  type BoardData,
  type GameSystem,
  type Lens,
  type View,
} from '@/lib/hdsms/model';
import type { Store } from '@/lib/hdsms/store';
import Ledger from './Ledger';
import NoteItem from './NoteItem';
import { ReceivePanel, SendPanel } from './SendPanel';
import SystemDetail from './SystemDetail';
import SystemMap from './SystemMap';
import UpdatePanel from './UpdatePanel';
import ZoneHome from './ZoneHome';
import styles from './Hdsms.module.css';

type Props = {
  store: Store;
  /** 맨 아래에 알릴 것 */
  notice?: ReactNode;
};

const GAPS: { id: Lens; label: string }[] = [
  { id: 'support', label: '보조 필요' },
  { id: 'detail', label: '디테일 부족' },
  { id: 'unowned', label: '담당 없음' },
];

const DRAWER_TITLES = { find: '찾기', agenda: '회의 안건', update: '업데이트', send: '홈페이지로 보내기', receive: '앱 지도 올리기' };

/** 부르지 못한 까닭 가운데 사람이 할 일이 있는 것만 나눠 알린다 */
function tidyMessage(e: unknown) {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'not_granted') return 'Claude 사용을 허락해야 정리할 수 있습니다. 창을 새로 열고 다시 눌러 주세요.';
  if (code === 'rate_limited') return 'Claude 사용량을 다 썼거나 너무 자주 불렀습니다. 잠시 뒤에 다시 눌러 주세요.';
  if (code === 'session_expired') return 'Claude 에 다시 로그인해 주세요.';
  return '정리를 끝내지 못했습니다. 다시 눌러 주세요.';
}

const newId = () => `s-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function Hdsms({ store, notice }: Props) {
  const [data, setData] = useState<BoardData | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('home');
  const [drawer, setDrawer] = useState<'find' | 'agenda' | 'update' | 'send' | 'receive' | null>(null);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [tidying, setTidying] = useState<AbortController | null>(null);
  const [tidyError, setTidyError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // ---------- 읽기 · 쓰기 ----------
  const writing = useRef(0);
  const reload = useCallback(async () => {
    try {
      const next = await store.load();
      if (writing.current) return; // 저장 중에 읽은 값은 옛것일 수 있다 — 저장이 끝나면 다시 읽는다
      setData(next);
      setFailed(null);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    }
  }, [store]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 120);
    };
    void reload();
    const stop = store.watch(soon);
    // 노트북을 덮었다 열면 연결이 끊겨 있을 수 있다
    const onShow = () => document.visibilityState === 'visible' && soon();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearTimeout(timer);
      stop();
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [store, reload]);

  /** 화면을 먼저 바꾸고 저장한다. 실패하면 알리고 저장된 값으로 되돌린다 */
  const run = useCallback(
    async (job: () => Promise<void>, optimistic?: (d: BoardData) => BoardData) => {
      if (optimistic) setData((d) => d && optimistic(d));
      writing.current++;
      let ok = true;
      try {
        await job();
      } catch {
        ok = false;
        setToast('저장하지 못했습니다. 연결을 확인하고 다시 해 주세요.');
      }
      writing.current--;
      if (!writing.current) await reload();
      return ok;
    },
    [reload]
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const pick = useCallback((id: string | null) => {
    setSelected(id);
    setEditing(false);
  }, []);

  const show = useCallback(
    (next: View) => {
      setView(next);
      pick(null);
      if (next === 'home' || next === 'ledger') setArranging(false);
      if (next === 'ledger') {
        setDrawer(null);
        setMenu(false);
      }
    },
    [pick]
  );

  const goHome = useCallback(() => show('home'), [show]);

  /** 어디에 있든 그 시스템이 있는 구역을 열고 고른다. 전체 연결도에서는 자리를 옮기기만 한다 */
  const zoneOf = useRef(new Map<string, string>());
  zoneOf.current = new Map(data?.systems.map((s) => [s.id, s.zone]));
  const go = useCallback(
    (id: string) => {
      pick(id);
      setView((v) => (v === 'all' ? v : (zoneOf.current.get(id) ?? v)));
      setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
    },
    [pick]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view === 'ledger') return; // 장부는 제 것부터 접는다
      if (e.key !== 'Escape' || (e.target as Element).closest('input, textarea, select')) return;
      // 겹쳐 펼친 것부터 하나씩 접는다
      if (menu) setMenu(false);
      else if (selected) pick(null);
      else if (drawer) setDrawer(null);
      else show('home');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu, selected, drawer, view, pick, show]);

  // ---------- 보기 ----------
  const systems = useMemo(() => data?.systems ?? [], [data]);
  const notes = useMemo(() => data?.notes ?? [], [data]);
  const inLedger = view === 'ledger';
  const current = systems.find((s) => s.id === selected) ?? null;
  const agenda = notes.filter(isAgenda);
  const closed = notes.filter((n) => n.kind !== 'opinion' && n.closed_at);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!lens && !q) return null;
    return new Set(
      systems
        .filter((s) => !lens || matchesLens(s, notes, lens))
        .filter((s) =>
          [s.name, s.descr, s.owner, ...s.parts.map((p) => p.text)].some((t) => t.toLowerCase().includes(q))
        )
        .map((s) => s.id)
    );
  }, [systems, notes, lens, q]);

  if (!data) {
    return (
      <div className={styles.center}>
        {failed ? (
          <>
            <p>지도를 불러오지 못했습니다.</p>
            <button type="button" onClick={() => void reload()}>
              다시 불러오기
            </button>
          </>
        ) : (
          <p>지도를 펼치는 중입니다.</p>
        )}
      </div>
    );
  }

  const { edit, tidy, receive } = store;
  const receivePanel = receive && <ReceivePanel onReceive={(board) => run(() => receive(board))} />;

  if (!systems.length) {
    return (
      <div className={styles.center}>
        {edit ? (
          <>
            <p>아직 지도가 비어 있습니다. 기획안에서 뽑은 시스템으로 첫 지도를 깔 수 있습니다.</p>
            <button type="button" onClick={() => void run(edit.seed)}>
              첫 지도 깔기
            </button>
          </>
        ) : (
          <>
            <p>아직 올라온 지도가 없습니다.</p>
            {receivePanel}
          </>
        )}
        {toast && <p role="alert">{toast}</p>}
      </div>
    );
  }

  const save = (id: string, patch: Partial<GameSystem>) =>
    run(
      async () => edit?.saveSystem(id, patch),
      (d) => ({ ...d, systems: d.systems.map((s) => (s.id === id ? { ...s, ...patch } : s)) })
    );

  const add = async (parent?: GameSystem) => {
    const zone = parent?.zone ?? ZONES.find((z) => z.id === view)?.id ?? ZONES[0].id;
    const base = parent ?? systems.find((s) => s.zone === zone) ?? systems[0];
    const s: GameSystem = {
      id: newId(),
      zone,
      name: parent ? `${parent.name} 보조`.slice(0, 40) : '새 시스템',
      status: 'idea',
      decided: false,
      owner: '',
      descr: '',
      parts: [],
      links: parent ? [{ to: parent.id, label: '보조', core: false }] : [],
      ...freeSpot(systems, base),
    };
    const ok = await run(
      async () => edit?.addSystem(s),
      (d) => ({ ...d, systems: [...d.systems, s] })
    );
    if (ok) {
      setLens(null);
      setQuery('');
      zoneOf.current.set(s.id, zone);
      go(s.id);
      setEditing(true);
    }
  };

  const closeNote = (id: string, conclusion: string | null, isClosed: boolean) =>
    void run(async () => edit?.closeNote(id, conclusion, isClosed));
  const removeNote = (id: string) =>
    void run(
      async () => edit?.removeNote(id),
      (d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) })
    );

  /** 안건이 걸린 시스템을 차례로 돈다 */
  const nextAgenda = () => {
    const ids = [...new Set(agenda.map((n) => n.system_id))];
    if (ids.length) go(ids[(ids.indexOf(selected ?? '') + 1) % ids.length]);
  };

  const openDrawer = (d: typeof drawer) => {
    pick(null);
    setDrawer(d);
  };
  const update = async () => {
    if (!tidy) return;
    openDrawer('update');
    if (tidying) return;
    const job = new AbortController();
    setTidying(job);
    setTidyError(null);
    try {
      await tidy.run(job.signal);
    } catch (e) {
      if (!job.signal.aborted) setTidyError(tidyMessage(e));
    }
    setTidying(null);
    await reload();
  };

  const chip = (id: Lens, label: string) => (
    <button
      key={id}
      type="button"
      className={`${styles.chip} ${styles[`chip_${id}`] ?? ''}`}
      aria-pressed={lens === id}
      onClick={() => setLens(lens === id ? null : id)}
    >
      {label} <b>{systems.filter((s) => matchesLens(s, notes, id)).length}</b>
    </button>
  );

  // 찾기를 접으면 거르기도 풀린다 — 왜 흐린지 모르는 칸이 남지 않게
  const lit = drawer === 'find' ? shown : null;
  const list = systems.filter((s) => !shown || shown.has(s.id));
  const onMap = view === 'all' ? systems : systems.filter((s) => s.zone === view);
  const links = new Set(onMap.flatMap((s) => [
    ...s.links.map((l) => zoneOf.current.get(l.to)),
    ...systems.filter((x) => x.links.some((l) => l.to === s.id)).map((x) => x.zone),
  ]));
  const nearby = view === 'all' ? [] : ZONES.filter((z) => z.id !== view && links.has(z.id));
  const toggleDrawer = (d: 'find' | 'agenda') => {
    pick(null);
    setDrawer(drawer === d && !selected ? null : d);
  };
  const menuItem = (label: string, act: () => void) => (
    <button
      type="button"
      onClick={() => {
        setMenu(false);
        act();
      }}
    >
      {label}
    </button>
  );

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <nav className={styles.path} aria-label="위치">
          {view === 'home' ? (
            <strong>게임 한눈에 보기</strong>
          ) : (
            <>
              <button type="button" onClick={() => show('home')}>
                ‹ 한눈에 보기
              </button>
              <strong>{view === 'all' ? '전체 연결도' : inLedger ? '지옥 장부' : zoneName(view)}</strong>
            </>
          )}
        </nav>
        {!inLedger && (
          <div className={styles.tools}>
            <button type="button" aria-pressed={drawer === 'find'} onClick={() => toggleDrawer('find')}>
              찾기
            </button>
            <button type="button" aria-pressed={drawer === 'agenda'} onClick={() => toggleDrawer('agenda')}>
              안건 {agenda.length}
            </button>
            <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              더보기
            </button>
            {tidy && (
              <button type="button" className={styles.primary} onClick={() => void update()}>
                {tidying ? '정리하는 중' : '업데이트'}
              </button>
            )}
          </div>
        )}
        {menu && (
          <>
            <div className={styles.veil} onClick={() => setMenu(false)} />
            <div className={styles.menu}>
              {edit && menuItem('시스템 추가', () => void add())}
              {data.update && menuItem('지난 업데이트 보기', () => openDrawer('update'))}
              {view !== 'all' && menuItem('전체 연결도 보기', () => show('all'))}
              {edit &&
                !arranging &&
                menuItem('배치 옮기기', () => {
                  if (view === 'home') show('all');
                  setArranging(true);
                })}
              {edit && menuItem('홈페이지로 보내기', () => openDrawer('send'))}
              {receive && menuItem('앱 지도 올리기', () => openDrawer('receive'))}
            </div>
          </>
        )}
      </div>

      {arranging && (
        <p className={styles.mode}>
          칸을 끌어 옮기세요.
          <button type="button" onClick={() => setArranging(false)}>
            배치 끝내기
          </button>
        </p>
      )}
      {inLedger && store.ledger ? (
        <Ledger store={store.ledger} onHome={goHome} />
      ) : (
        <div className={`${styles.main} ${current || drawer ? styles.withPanel : ''}`}>
          <div className={styles.stage}>
            {view === 'home' ? (
              <ZoneHome systems={systems} notes={notes} onOpen={show} ledger={!!store.ledger} />
            ) : (
              <>
                <SystemMap
                  key={view}
                  systems={onMap}
                  notes={notes}
                  zoned={view === 'all'}
                  selected={selected}
                  lit={lit}
                  focus={focus}
                  arranging={arranging}
                  onSelect={pick}
                  onMove={(id, x, y) => void save(id, { x, y })}
                />
                {nearby.length > 0 && (
                  <p className={styles.nearby}>
                    이어지는 곳
                    {nearby.map((z) => (
                      <button key={z.id} type="button" onClick={() => show(z.id)}>
                        {z.name}
                      </button>
                    ))}
                  </p>
                )}
              </>
            )}
          </div>

          {current ? (
            <aside className={styles.panel}>
              <div className={styles.panelHead}>
                <button type="button" onClick={() => pick(null)}>
                  {drawer ? '‹ 목록' : '접기'}
                </button>
                {drawer === 'agenda' && agenda.length > 0 && (
                  <button type="button" onClick={nextAgenda}>
                    다음 안건 ›
                  </button>
                )}
                {edit && (
                  <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                    {editing ? '다 고침' : '고치기'}
                  </button>
                )}
              </div>
              <SystemDetail
                key={current.id}
                system={current}
                systems={systems}
                notes={notes.filter((n) => n.system_id === current.id)}
                canEdit={!!edit}
                editing={editing}
                onSave={(patch) => void save(current.id, patch)}
                onAddSupport={() => void add(current)}
                onSelect={go}
                onRemove={() => {
                  pick(null);
                  void run(
                    async () => edit?.removeSystem(current.id),
                    (d) => ({ ...d, systems: d.systems.filter((s) => s.id !== current.id) })
                  );
                }}
                onAddNote={(kind, body) => run(async () => edit?.addNote({ system_id: current.id, kind, body }))}
                onCloseNote={closeNote}
                onRemoveNote={removeNote}
              />
            </aside>
          ) : drawer ? (
            <aside className={styles.panel}>
              <div className={styles.panelHead}>
                <h2>{DRAWER_TITLES[drawer]}</h2>
                <button type="button" onClick={() => setDrawer(null)}>
                  접기
                </button>
              </div>
              {drawer === 'send' ? (
                <SendPanel data={data} />
              ) : drawer === 'receive' ? (
                receivePanel
              ) : drawer === 'update' ? (
                <UpdatePanel
                  log={data.update ?? null}
                  systems={systems}
                  running={!!tidying}
                  error={tidyError}
                  onStop={() => tidying?.abort()}
                  onOpen={go}
                  onSend={() => openDrawer('send')}
                  onUndo={(log) => run(() => tidy!.undo(log))}
                />
              ) : drawer === 'find' ? (
                <div className={styles.list}>
                  <input
                    id="hdsms-search"
                    type="search"
                    value={query}
                    placeholder="이름, 설명, 담당"
                    aria-label="시스템 찾기"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <div className={styles.chips} role="group" aria-label="골라 보기">
                    {[...STATUSES, ...GAPS].map((g) => chip(g.id, g.label))}
                  </div>
                  {!list.length && <p className={styles.empty}>맞는 시스템이 없습니다.</p>}
                  {ZONES.map((z) => {
                    const own = list.filter((s) => s.zone === z.id).sort((a, b) => a.y - b.y || a.x - b.x);
                    if (!own.length) return null;
                    return (
                      <section key={z.id}>
                        <h3>{z.name}</h3>
                        <ul>
                          {own.map((s) => (
                            <li key={s.id}>
                              <button type="button" onClick={() => go(s.id)}>
                                <i className={`${styles.dot} ${styles[`st_${s.status}`]}`} aria-hidden="true" />
                                <span>{s.name}</span>
                                <small>
                                  {STATUSES.find((x) => x.id === s.status)?.label}
                                  {s.owner && `, ${s.owner}`}
                                </small>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.list}>
                  {!agenda.length && <p className={styles.empty}>열린 안건이 없습니다.</p>}
                  <ul className={styles.notes}>
                    {agenda.map((n) => (
                      <NoteItem
                        key={n.id}
                        note={n}
                        systemName={systems.find((s) => s.id === n.system_id)?.name}
                        onOpen={() => go(n.system_id)}
                        onClose={edit && closeNote}
                        onRemove={edit && removeNote}
                      />
                    ))}
                  </ul>
                  {closed.length > 0 && (
                    <details className={styles.fold}>
                      <summary>정한 것 {closed.length}</summary>
                      <ul className={styles.notes}>
                        {closed.map((n) => (
                          <NoteItem
                            key={n.id}
                            note={n}
                            systemName={systems.find((s) => s.id === n.system_id)?.name}
                            onOpen={() => go(n.system_id)}
                            onClose={edit && closeNote}
                            onRemove={edit && removeNote}
                          />
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </aside>
          ) : null}
        </div>
      )}

      {notice && <p className={styles.notice}>{notice}</p>}
      {toast && (
        <p className={styles.toast} role="alert">
          {toast}
        </p>
      )}
    </div>
  );
}
