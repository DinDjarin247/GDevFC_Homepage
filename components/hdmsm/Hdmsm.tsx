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
  type Me,
  type View,
} from '@/lib/hdmsm/model';
import type { Lead, LinkState, Store } from '@/lib/hdmsm/store';
import NoteItem from './NoteItem';
import SystemDetail from './SystemDetail';
import SystemMap from './SystemMap';
import UpdatePanel from './UpdatePanel';
import ZoneHome from './ZoneHome';
import styles from './Hdmsm.module.css';

type Props = {
  store: Store;
  me: Me;
  /** 저장소가 켜지지 않았을 때처럼 맨 아래에 알릴 것 */
  notice?: ReactNode;
};

const GAPS: { id: Lens; label: string }[] = [
  { id: 'support', label: '보조 필요' },
  { id: 'detail', label: '디테일 부족' },
  { id: 'unowned', label: '담당 없음' },
];

const DRAWER_TITLES = { find: '찾기', agenda: '회의 안건', update: '업데이트' };

/** 부르지 못한 까닭 가운데 사람이 할 일이 있는 것만 나눠 알린다 */
function tidyMessage(e: unknown) {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'not_granted') return 'Claude 사용을 허락해야 정리할 수 있습니다. 창을 새로 열고 다시 눌러 주세요.';
  if (code === 'rate_limited') return 'Claude 사용량을 다 썼거나 너무 자주 불렀습니다. 잠시 뒤에 다시 눌러 주세요.';
  if (code === 'session_expired') return 'Claude 에 다시 로그인해 주세요.';
  return '정리를 끝내지 못했습니다. 다시 눌러 주세요.';
}

const newId = () => `s-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function Hdmsm({ store, me, notice }: Props) {
  const [data, setData] = useState<BoardData | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [link, setLink] = useState<LinkState>('connecting');
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('home');
  const [drawer, setDrawer] = useState<'find' | 'agenda' | 'update' | null>(null);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [tidying, setTidying] = useState<AbortController | null>(null);
  const [tidyError, setTidyError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [lead, setLead] = useState<Lead | null>(null);
  const [following, setFollowing] = useState(true);
  const [leading, setLeading] = useState(false);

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
    const stop = store.watch(soon, setLink);
    // 노트북을 덮었다 열면 실시간 연결이 끊겨 있을 수 있다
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

  // ---------- 함께 보기 ----------
  const meeting = useRef<ReturnType<Store['meet']> | null>(null);
  const { id: myId, name: myName, admin } = me;
  useEffect(() => {
    const room = store.meet(
      { id: myId, name: myName, admin },
      {
        onPeople: setPeople,
        onLead: (l) => {
          setLead(l.name ? l : null);
          if (l.name) setLeading(false); // 진행은 한 번에 한 사람 — 나중에 시작한 사람이 맡는다
        },
      }
    );
    meeting.current = room;
    return () => {
      meeting.current = null;
      room.stop();
    };
  }, [store, myId, myName, admin]);

  // 진행자가 인사 없이 창을 닫으면 따라가기를 끝낸다
  useEffect(() => {
    if (lead?.name && people.length && !people.includes(lead.name)) setLead(null);
  }, [people, lead]);

  const pick = useCallback((id: string | null) => {
    setSelected(id);
    setEditing(false);
  }, []);

  const show = useCallback(
    (next: View) => {
      setView(next);
      pick(null);
      if (next === 'home') setArranging(false);
    },
    [pick]
  );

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
    if (!following || !lead?.name) return;
    show(lead.view);
    if (lead.systemId) go(lead.systemId);
  }, [following, lead, go, show]);

  useEffect(() => {
    if (leading) meeting.current?.lead({ name: myName, systemId: selected, view });
  }, [leading, selected, view, myName]);

  const toggleLeading = () => {
    if (leading) meeting.current?.lead({ name: null, systemId: null, view: 'home' });
    else setLead(null);
    setLeading(!leading);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as Element).closest('input, textarea, select')) return;
      // 겹쳐 펼친 것부터 하나씩 접는다
      if (menu) setMenu(false);
      else if (selected) pick(null);
      else if (drawer) setDrawer(null);
      else show('home');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu, selected, drawer, pick, show]);

  // ---------- 보기 ----------
  const systems = useMemo(() => data?.systems ?? [], [data]);
  const notes = useMemo(() => data?.notes ?? [], [data]);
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

  if (!systems.length) {
    return (
      <div className={styles.center}>
        <p>아직 지도가 비어 있습니다. 기획안에서 뽑은 시스템으로 첫 지도를 깔 수 있습니다.</p>
        <button type="button" onClick={() => void run(() => store.seed(me))}>
          첫 지도 깔기
        </button>
        {toast && <p role="alert">{toast}</p>}
      </div>
    );
  }

  const save = (id: string, patch: Partial<GameSystem>) =>
    run(
      () => store.saveSystem(id, patch, me),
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
      () => store.addSystem(s, me),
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
    void run(() => store.closeNote(id, conclusion, isClosed));
  const removeNote = (id: string) =>
    void run(
      () => store.removeNote(id),
      (d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) })
    );

  /** 안건이 걸린 시스템을 차례로 돈다 */
  const nextAgenda = () => {
    const ids = [...new Set(agenda.map((n) => n.system_id))];
    if (ids.length) go(ids[(ids.indexOf(selected ?? '') + 1) % ids.length]);
  };

  const tidy = store.tidy;
  const update = async () => {
    if (!tidy) return;
    pick(null);
    setDrawer('update');
    if (tidying) return;
    const job = new AbortController();
    setTidying(job);
    setTidyError(null);
    try {
      await tidy.run(me, job.signal);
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
              <strong>{view === 'all' ? '전체 연결도' : zoneName(view)}</strong>
            </>
          )}
        </nav>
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
        {menu && (
          <>
            <div className={styles.veil} onClick={() => setMenu(false)} />
            <div className={styles.menu}>
              {menuItem('시스템 추가', () => void add())}
              {data.update && menuItem('지난 업데이트 보기', () => {
                pick(null);
                setDrawer('update');
              })}
              {view !== 'all' && menuItem('전체 연결도 보기', () => show('all'))}
              {!arranging &&
                menuItem('배치 옮기기', () => {
                  if (view === 'home') show('all');
                  setArranging(true);
                })}
              {!store.local &&
                (lead?.name
                  ? menuItem(following ? '화면 그만 따라가기' : `${lead.name} 화면 따라가기`, () =>
                      setFollowing(!following)
                    )
                  : menuItem(leading ? '회의 진행 끝내기' : '회의 진행하기', toggleLeading))}
              {!store.local && (
                <p>
                  {link === 'live'
                    ? `접속 중: ${people.join(', ') || myName}`
                    : link === 'connecting'
                      ? '연결하는 중'
                      : '실시간 연결이 끊겨 다시 잇는 중'}
                </p>
              )}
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
      {leading && (
        <p className={styles.mode}>
          회의 진행 중입니다. 다른 사람 화면이 함께 움직입니다.
          <button type="button" onClick={toggleLeading}>
            진행 끝내기
          </button>
        </p>
      )}
      {lead?.name && following && (
        <p className={styles.mode}>
          {lead.name} 화면을 따라가는 중입니다.
          <button type="button" onClick={() => setFollowing(false)}>
            그만 따라가기
          </button>
        </p>
      )}

      <div className={`${styles.main} ${current || drawer ? styles.withPanel : ''}`}>
        <div className={styles.stage}>
          {view === 'home' ? (
            <ZoneHome systems={systems} notes={notes} onOpen={show} />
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
              <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                {editing ? '다 고침' : '고치기'}
              </button>
            </div>
            <SystemDetail
              key={current.id}
              system={current}
              systems={systems}
              notes={notes.filter((n) => n.system_id === current.id)}
              me={me}
              editing={editing}
              onSave={(patch) => void save(current.id, patch)}
              onAddSupport={() => void add(current)}
              onSelect={go}
              onRemove={() => {
                pick(null);
                void run(
                  () => store.removeSystem(current.id),
                  (d) => ({ ...d, systems: d.systems.filter((s) => s.id !== current.id) })
                );
              }}
              onAddNote={(kind, body) => run(() => store.addNote({ system_id: current.id, kind, body }, me))}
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
            {drawer === 'update' ? (
              <UpdatePanel
                log={data.update ?? null}
                systems={systems}
                running={!!tidying}
                error={tidyError}
                onStop={() => tidying?.abort()}
                onOpen={go}
                onUndo={(log) => run(() => tidy!.undo(log, me))}
              />
            ) : drawer === 'find' ? (
              <div className={styles.list}>
                <input
                  id="hdmsm-search"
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
                      me={me}
                      systemName={systems.find((s) => s.id === n.system_id)?.name}
                      onOpen={() => go(n.system_id)}
                      onClose={closeNote}
                      onRemove={removeNote}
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
                          me={me}
                          systemName={systems.find((s) => s.id === n.system_id)?.name}
                          onOpen={() => go(n.system_id)}
                          onClose={closeNote}
                          onRemove={removeNote}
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

      {notice && <p className={styles.notice}>{notice}</p>}
      {toast && (
        <p className={styles.toast} role="alert">
          {toast}
        </p>
      )}
    </div>
  );
}
