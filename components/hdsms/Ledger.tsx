'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AXES,
  FIELDS,
  GRADES,
  KINDS,
  MATERIAL_TYPES,
  changed,
  withEdits,
  type Combo,
  type Demon,
  type Grade,
  type LedgerData,
  type LedgerKind,
  type LedgerPatch,
  type LedgerStore,
  type Material,
  type Sinner,
} from '@/lib/hdsms/ledger';
import base from './Hdsms.module.css';
import styles from './Ledger.module.css';

type Props = { store: LedgerStore; onHome: () => void };
type Spot = { kind: LedgerKind; n: number };
/** demon: 이 악마가 들어간 것만 */
/** grade: 시설 재료에서는 등급 대신 종류(시설, 특징, 일꾼) */
type Filter = { query: string; grade: string; group: string; demon: number | null };

const PAGE = 60;
const NO_FILTER: Filter = { query: '', grade: '', group: '', demon: null };
const GROUP_LABEL: Record<LedgerKind, string> = { demons: '모든 갈래', combos: '모든 원리', sinners: '모든 죄목', materials: '모든 기능' };
const GRADE_LABEL: Record<LedgerKind, string> = {
  demons: '모든 등급',
  combos: '모든 등급',
  sinners: '모든 형벌 등급',
  materials: '모든 종류',
};
const HINT: Record<LedgerKind, string> = {
  demons: '이름, 고통, 장면',
  combos: '이름, 고통, 장면',
  sinners: '이름, 죄명, 사연',
  materials: '이름, 하는 일, 배경지식',
};
type Row = { n: number; grade?: Grade; type?: string; title: string; sub: string; side: string };

function Mark({ grade }: { grade: Grade }) {
  return (
    <b className={`${styles.mark} ${styles[`g_${grade}`]}`} aria-label={`${grade} 등급`}>
      {grade}
    </b>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.part}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** 지옥 장부 — 고르기 전에는 이름만 보여 주고, 고른 하나만 옆에 펼친다 */
export default function Ledger({ store, onHome }: Props) {
  const [raw, setRaw] = useState<LedgerData | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<LedgerKind>('demons');
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [count, setCount] = useState(PAGE);
  /** 이어서 열어 본 자리. 마지막이 지금 펼친 것 */
  const [trail, setTrail] = useState<Spot[]>([]);
  const [draft, setDraft] = useState<LedgerPatch | null>(null);
  const [saveState, setSaveState] = useState<'saving' | 'failed' | null>(null);
  const panel = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const load = () => {
    setFailed(false);
    store.load().then(setRaw, () => setFailed(true));
  };
  useEffect(load, [store]);

  const data = useMemo(() => raw && withEdits(raw), [raw]);
  const maps = useMemo(
    () =>
      data && {
        demons: new Map(data.demons.map((x) => [x.n, x])),
        combos: new Map(data.combos.map((x) => [x.n, x])),
        sinners: new Map(data.sinners.map((x) => [x.n, x])),
        materials: new Map(data.materials.map((x) => [x.n, x])),
      },
    [data]
  );
  const spot = trail[trail.length - 1] as Spot | undefined;
  /** 시설 재료는 한꺼번에 쏟지 않고 필요한 기능부터 고르게 한다 */
  const choosing = kind === 'materials' && !filter.query.trim() && !filter.grade && !filter.group;

  const open = (next: Spot) => {
    setTrail((t) => [...t, next]);
    setDraft(null);
    setSaveState(null);
  };
  const back = () => {
    setTrail((t) => t.slice(0, -1));
    setDraft(null);
    setSaveState(null);
  };
  const close = () => {
    setTrail([]);
    setDraft(null);
    setSaveState(null);
  };
  const list = (next: LedgerKind, f: Partial<Filter> = {}) => {
    setKind(next);
    setFilter({ ...NO_FILTER, ...f });
    setCount(PAGE);
    close();
  };
  const narrow = (f: Partial<Filter>) => {
    setFilter((was) => ({ ...was, ...f }));
    setCount(PAGE);
  };

  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [spot]);
  useEffect(() => {
    stage.current?.scrollTo(0, 0);
  }, [kind, filter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as Element).closest('input, textarea, select')) return;
      if (draft) setDraft(null);
      else if (spot) close();
      else if (kind === 'materials' && !choosing) setFilter(NO_FILTER);
      else onHome();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [draft, spot, kind, choosing, onHome]);

  const rows = useMemo((): Row[] => {
    if (!data || !maps) return [];
    const words = filter.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const has = (...texts: string[]) => {
      const all = texts.join(' ').toLowerCase();
      return words.every((w) => all.includes(w));
    };
    const demon = (n: number) => maps.demons.get(n)!;
    const fits = (grade: string, group: string) =>
      (!filter.grade || filter.grade === grade) && (!filter.group || filter.group === group);

    if (kind === 'demons') {
      return data.demons
        .filter((d) => fits(d.grade, d.kind) && has(d.name, d.pain, d.what, d.job, d.look, d.temper))
        .map((d) => ({ n: d.n, grade: d.grade, title: d.name, sub: d.pain, side: d.kind }));
    }
    if (kind === 'combos') {
      return data.combos
        .filter((c) => fits(c.grade, c.rule) && (!filter.demon || c.team.includes(filter.demon)))
        .map((c) => ({ c, team: c.team.map((n) => demon(n).name).join(' · ') }))
        .filter(({ c, team }) => has(c.name, c.scene, team, ...c.team.map((n) => demon(n).pain)))
        .map(({ c, team }) => ({ n: c.n, grade: c.grade, title: c.name, sub: team, side: data.principles[c.rule] }));
    }
    if (kind === 'materials') {
      const useName = new Map(data.uses.map((u) => [u.id, u.name]));
      return data.materials
        .filter((m) => fits(m.type, m.use))
        .filter((m) => has(m.name, m.does, m.how, m.trouble, m.spot, m.twist, m.lore, m.culture, m.memo))
        .map((m) => ({ n: m.n, type: m.type, title: m.name, sub: m.does, side: filter.group ? '' : useName.get(m.use)! }));
    }
    return data.sinners
      .map((s) => ({ s, grade: maps.combos.get(s.combo)!.grade }))
      .filter(({ s, grade }) => fits(grade, String(s.sin)) && (!filter.demon || s.weak === filter.demon))
      .filter(({ s }) => has(s.name, s.crime, s.story, s.excuse, s.job, s.place, s.death))
      .map(({ s, grade }) => ({ n: s.n, grade, title: s.name, sub: s.crime, side: `${s.born}~${s.died}` }));
  }, [data, maps, kind, filter]);

  if (!data || !maps || !raw) {
    return (
      <div className={styles.wait}>
        {failed ? (
          <>
            <p>장부를 불러오지 못했습니다.</p>
            <button type="button" onClick={load}>
              다시 불러오기
            </button>
          </>
        ) : (
          <p>{data === null ? '아직 장부가 비어 있습니다.' : '장부를 펼치는 중입니다.'}</p>
        )}
      </div>
    );
  }

  const groups: [string, string][] =
    kind === 'demons'
      ? [...new Set(data.demons.map((d) => d.kind))].map((k) => [k, k])
      : kind === 'combos'
        ? Object.entries(data.principles)
        : kind === 'materials'
          ? data.uses.map((u) => [u.id, u.name])
          : data.sins.map((name, i) => [String(i + 1), name]);

  const demonLink = (n: number) => {
    const d = maps.demons.get(n)!;
    return (
      <button key={n} type="button" className={styles.link} onClick={() => open({ kind: 'demons', n })}>
        <Mark grade={d.grade} />
        <span>
          {d.name}
          <small>{d.pain}</small>
        </span>
      </button>
    );
  };
  const comboLink = (c: Combo) => (
    <button key={c.n} type="button" className={styles.link} onClick={() => open({ kind: 'combos', n: c.n })}>
      <Mark grade={c.grade} />
      <span>
        {c.name}
        <small>{c.team.map((t) => maps.demons.get(t)!.name).join(' · ')}</small>
      </span>
    </button>
  );
  const sinnerLink = (s: Sinner) => (
    <button key={s.n} type="button" className={styles.link} onClick={() => open({ kind: 'sinners', n: s.n })}>
      <span>
        {s.name}
        <small>{s.crime}</small>
      </span>
    </button>
  );

  const demonView = (d: Demon) => {
    const combos = data.combos.filter((c) => c.team.includes(d.n));
    const sinners = data.sinners.filter((s) => s.weak === d.n);
    return (
      <>
        <header>
          <p className={styles.kicker}>
            <Mark grade={d.grade} /> 악마 {d.n}번, {d.kind}
          </p>
          <h2>{d.name}</h2>
          <p className={styles.lead}>{d.pain}</p>
        </header>
        <p>{d.what}</p>
        <Part title="왜 아픈가">
          <p>{d.why}</p>
          <p className={styles.source}>
            근거:{' '}
            <a href={d.url} target="_blank" rel="noreferrer">
              {d.basis}
            </a>
          </p>
        </Part>
        <Part title="형벌에서 하는 일">
          <p>{d.job}</p>
        </Part>
        <Part title="고통의 크기">
          <ul className={styles.axes}>
            {AXES.map((label, i) => (
              <li key={label}>
                <span>{label}</span>
                <i aria-hidden="true">
                  <b style={{ width: `${d.axes[i] * 10}%` }} />
                </i>
                <span>{d.axes[i]}</span>
              </li>
            ))}
          </ul>
          <p className={styles.source}>다섯 칸을 더해 두 배 한 점수 {d.score}. 게임을 위한 눈금이며 의학 수치가 아닙니다.</p>
        </Part>
        <Part title="겉모습과 성격">
          <p>
            {d.look} {d.temper}
          </p>
        </Part>
        <Part title="찾아가서 설득하기">
          <p>{d.home}</p>
          <p>{d.key}</p>
        </Part>
        <Part title={`함께하는 조합 ${combos.length}`}>
          {combos.slice(0, 4).map(comboLink)}
          {combos.length > 4 && (
            <button type="button" className={styles.all} onClick={() => list('combos', { demon: d.n })}>
              모두 보기
            </button>
          )}
        </Part>
        {sinners.length > 0 && (
          <Part title={`이 고통이 유독 아픈 죄인 ${sinners.length}`}>
            {sinners.slice(0, 4).map(sinnerLink)}
            {sinners.length > 4 && (
              <button type="button" className={styles.all} onClick={() => list('sinners', { demon: d.n })}>
                모두 보기
              </button>
            )}
          </Part>
        )}
      </>
    );
  };

  const comboView = (c: Combo) => {
    const sinners = data.sinners.filter((s) => s.combo === c.n);
    return (
      <>
        <header>
          <p className={styles.kicker}>
            <Mark grade={c.grade} /> 조합 {c.n}번, {data.principles[c.rule]}
          </p>
          <h2>{c.name}</h2>
        </header>
        <p>{c.scene}</p>
        <Part title="함께하는 악마">{c.team.map(demonLink)}</Part>
        <Part title="어울리는 죄">
          <p>{c.sins.map((s) => data.sins[s - 1]).join(', ')}</p>
        </Part>
        {sinners.length > 0 && <Part title={`이 벌이 어울리는 죄인 ${sinners.length}`}>{sinners.map(sinnerLink)}</Part>}
        <p className={styles.source}>
          {c.rule === '꺼'
            ? `두 고통이 서로를 끄는 실패한 조합이라 가장 센 악마보다 점수가 낮습니다. 점수 ${c.score}.`
            : `가장 센 악마의 점수에 나머지의 일부와 원리 점수를 더했습니다. 점수 ${c.score}.`}
        </p>
      </>
    );
  };

  const sinnerView = (s: Sinner) => (
    <>
      <header>
        <p className={styles.kicker}>
          죄인 {s.n}번, {data.sins[s.sin - 1]}
        </p>
        <h2>{s.name}</h2>
        <p className={styles.lead}>{s.crime}</p>
      </header>
      <dl className={styles.facts}>
        <dt>성별</dt>
        <dd>{s.sex}</dd>
        <dt>살다 간 때</dt>
        <dd>
          {s.born}~{s.died}년
        </dd>
        <dt>하던 일</dt>
        <dd>{s.job}</dd>
        {s.place && (
          <>
            <dt>살던 곳</dt>
            <dd>{s.place}</dd>
          </>
        )}
        <dt>죽은 까닭</dt>
        <dd>{s.death}</dd>
      </dl>
      <Part title="사연">
        <p>{s.story}</p>
      </Part>
      <Part title="염라 앞에서 한 변명">
        <blockquote>{s.excuse}</blockquote>
      </Part>
      <Part title="추천 형벌">
        {comboLink(maps.combos.get(s.combo)!)}
        <p>{maps.combos.get(s.combo)!.scene}</p>
      </Part>
      <Part title="유독 아픈 고통">{demonLink(s.weak)}</Part>
      <Part title="코웃음 치는 고통">{demonLink(s.dull)}</Part>
    </>
  );

  const materialView = (m: Material) => (
    <>
      <header>
        <p className={styles.kicker}>
          {m.type} 재료 {m.n}번, {data.uses.find((u) => u.id === m.use)!.name}
        </p>
        <h2>{m.name}</h2>
        <p className={styles.lead}>{m.does}</p>
      </header>
      {m.memo && (
        <Part title="내 메모">
          <p className={styles.memo}>{m.memo}</p>
        </Part>
      )}
      <Part title="돌아가는 법">
        <p>{m.how}</p>
      </Part>
      <Part title="플레이어가 고민할 것">
        <p>{m.choice}</p>
      </Part>
      <Part title="생길 수 있는 말썽">
        <p>{m.trouble}</p>
      </Part>
      <Part title="비틀어 보기">
        <p>{m.twist}</p>
      </Part>
      <Part title="놓을 자리">
        <p>{m.spot}</p>
      </Part>
      <Part title="함께 쓰면 좋은 재료">
        {m.near.map((n) => {
          const x = maps.materials.get(n)!;
          return (
            <button key={n} type="button" className={styles.link} onClick={() => open({ kind: 'materials', n })}>
              <span>
                {x.name}
                <small>{x.does}</small>
              </span>
            </button>
          );
        })}
      </Part>
      <Part title={`배경지식, ${m.culture}`}>
        <p>{m.lore}</p>
        <p className={styles.source}>
          더 읽기:{' '}
          <a href={m.url} target="_blank" rel="noreferrer">
            {m.basis}
          </a>
        </p>
      </Part>
    </>
  );

  const item = spot && maps[spot.kind].get(spot.n);
  const original = spot && raw[spot.kind].find((x) => x.n === spot.n);
  const edited = spot && raw.edits[spot.kind][spot.n];
  const startEdit = () => {
    const now = item as unknown as Record<string, unknown>;
    setDraft(Object.fromEntries(FIELDS[spot!.kind].map((f) => [f.key, String(now[f.key])])));
  };
  const save = async (patch: LedgerPatch) => {
    if (!spot) return;
    setSaveState('saving');
    try {
      await store.save(spot.kind, spot.n, patch);
    } catch {
      setSaveState('failed');
      return;
    }
    setSaveState(null);
    setDraft(null);
    setRaw((r) => {
      if (!r) return r;
      const own = { ...r.edits[spot.kind], [spot.n]: patch };
      if (!Object.keys(patch).length) delete own[spot.n];
      return { ...r, edits: { ...r.edits, [spot.kind]: own } };
    });
  };

  return (
    <div className={`${styles.ledger} ${spot ? styles.opened : ''}`}>
      <div className={styles.stage} ref={stage}>
        <div className={styles.head}>
          <div className={styles.tabs} role="group" aria-label="장부 고르기">
            {KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => list(k.id)}>
                {k.label} <small>{data[k.id].length.toLocaleString('ko')}</small>
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <input
              id="ledger-search"
              type="search"
              value={filter.query}
              placeholder={HINT[kind]}
              aria-label="장부에서 찾기"
              onChange={(e) => narrow({ query: e.target.value })}
            />
            <select
              aria-label={kind === 'materials' ? '종류' : '등급'}
              value={filter.grade}
              onChange={(e) => narrow({ grade: e.target.value })}
            >
              <option value="">{GRADE_LABEL[kind]}</option>
              {(kind === 'materials' ? MATERIAL_TYPES : GRADES).map((g) => (
                <option key={g} value={g}>
                  {kind === 'materials' ? g : `${g} 등급`}
                </option>
              ))}
            </select>
            <select aria-label={GROUP_LABEL[kind]} value={filter.group} onChange={(e) => narrow({ group: e.target.value })}>
              <option value="">{GROUP_LABEL[kind]}</option>
              {groups.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {kind === 'materials' && filter.group && (
            <p className={styles.only}>
              {data.uses.find((u) => u.id === filter.group)!.when}
              <button type="button" onClick={() => list('materials')}>
                다른 기능 고르기
              </button>
            </p>
          )}
          {filter.demon && (
            <p className={styles.only}>
              {maps.demons.get(filter.demon)!.name}, {kind === 'combos' ? '함께하는 조합' : '유독 아파하는 죄인'}
              <button type="button" onClick={() => narrow({ demon: null })}>
                모두 보기
              </button>
            </p>
          )}
        </div>
        {choosing && data.materials.length ? (
          <>
            <p className={styles.ask}>어떤 기능이 필요한가요?</p>
            <ul className={`${styles.rows} ${styles.uses}`}>
              {data.uses.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => narrow({ group: u.id })}>
                    <strong>{u.name}</strong>
                    <span>{u.when}</span>
                    <small>{data.materials.filter((m) => m.use === u.id).length}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : rows.length ? (
          <ul className={styles.rows}>
            {rows.slice(0, count).map((r) => (
              <li key={r.n}>
                <button
                  type="button"
                  aria-pressed={spot?.kind === kind && spot.n === r.n}
                  onClick={() => {
                    close();
                    open({ kind, n: r.n });
                  }}
                >
                  {r.grade ? <Mark grade={r.grade} /> : <small className={styles.type}>{r.type}</small>}
                  <strong>{r.title}</strong>
                  <span>{r.sub}</span>
                  <small>{r.side}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.none}>맞는 것이 없습니다.</p>
        )}
        {!choosing && rows.length > count && (
          <button type="button" className={styles.next} onClick={() => setCount(count + PAGE)}>
            더 보기 ({(rows.length - count).toLocaleString('ko')} 남음)
          </button>
        )}
      </div>

      {spot && item && (
        <aside className={`${base.panel} ${styles.panel}`} ref={panel}>
          <div className={base.panelHead}>
            <button type="button" onClick={trail.length > 1 ? back : close}>
              {trail.length > 1 ? '‹ 앞에 본 것' : '접기'}
            </button>
            {!draft && (
              <button type="button" onClick={startEdit}>
                고치기
              </button>
            )}
          </div>
          {draft ? (
            <form
              className={styles.detail}
              onSubmit={(e) => {
                e.preventDefault();
                void save(changed(spot.kind, original!, draft));
              }}
            >
              {FIELDS[spot.kind].map((f) => (
                <label key={f.key} className={styles.field}>
                  {f.label}
                  {f.long ? (
                    <textarea rows={3} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                  ) : (
                    <input value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                  )}
                </label>
              ))}
              {saveState === 'failed' && <p role="alert">저장하지 못했습니다. 다시 눌러 주세요.</p>}
              <div className={styles.actions}>
                <button type="submit" className={base.primary} disabled={saveState === 'saving'}>
                  저장
                </button>
                <button type="button" onClick={() => setDraft(null)}>
                  그만두기
                </button>
                {edited && (
                  <button type="button" disabled={saveState === 'saving'} onClick={() => void save({})}>
                    처음 글로 되돌리기
                  </button>
                )}
              </div>
            </form>
          ) : (
            <article className={styles.detail}>
              {spot.kind === 'demons'
                ? demonView(item as Demon)
                : spot.kind === 'combos'
                  ? comboView(item as Combo)
                  : spot.kind === 'sinners'
                    ? sinnerView(item as Sinner)
                    : materialView(item as Material)}
            </article>
          )}
        </aside>
      )}
    </div>
  );
}
