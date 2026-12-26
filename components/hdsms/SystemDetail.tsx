'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  NOTE_KINDS,
  STATUSES,
  ZONES,
  isAgenda,
  statusLabel,
  type GameSystem,
  type Note,
  type NoteKind,
} from '@/lib/hdsms/model';
import NoteItem from './NoteItem';
import styles from './Hdsms.module.css';

type FieldProps = {
  id: string;
  label: string;
  value: string;
  max: number;
  rows?: number;
  required?: boolean;
  placeholder?: string;
  onSave: (v: string) => void;
};

/** 칸을 벗어날 때 저장한다. 쓰는 동안에는 남이 고친 값이 와도 덮어쓰지 않는다 */
function Field({ id, label, value, max, rows, required, placeholder, onSave }: FieldProps) {
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(value);
  }, [value]);

  const props = {
    id,
    value: draft,
    maxLength: max,
    placeholder,
    onFocus: () => {
      editing.current = true;
    },
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      editing.current = false;
      const next = draft.trim();
      if (required && !next) setDraft(value);
      else if (next !== value) onSave(next);
    },
  };
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {rows ? <textarea {...props} rows={rows} /> : <input {...props} type="text" />}
    </div>
  );
}

type Props = {
  system: GameSystem;
  systems: GameSystem[];
  notes: Note[];
  /** 홈페이지에서는 보기만 한다 */
  canEdit: boolean;
  /** 고치기를 켰을 때만 입력칸과 빼기 단추가 나온다 */
  editing: boolean;
  onSave: (patch: Partial<GameSystem>) => void;
  onAddSupport: () => void;
  onRemove: () => void;
  onSelect: (id: string) => void;
  onAddNote: (kind: NoteKind, body: string) => Promise<boolean>;
  onCloseNote: (id: string, conclusion: string | null, closed: boolean) => void;
  onRemoveNote: (id: string) => void;
};

export default function SystemDetail({
  system: s,
  systems,
  notes,
  canEdit,
  editing,
  onSave,
  onAddSupport,
  onRemove,
  onSelect,
  onAddNote,
  onCloseNote,
  onRemoveNote,
}: Props) {
  const [part, setPart] = useState('');
  const [linkTo, setLinkTo] = useState('');
  const [kind, setKind] = useState<NoteKind>('opinion');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [adding, setAdding] = useState<'part' | 'note' | null>(null);
  const [confirming, setConfirming] = useState(false);

  const nameOf = (id: string) => systems.find((x) => x.id === id)?.name;
  const outgoing = s.links.filter((l) => nameOf(l.to));
  const incoming = systems.filter((x) => x.links.some((l) => l.to === s.id));
  const linkable = systems.filter((x) => x.id !== s.id && !s.links.some((l) => l.to === x.id));
  const open = notes.filter((n) => !n.closed_at);
  const closed = notes.filter((n) => n.closed_at);

  const addPart = (e: FormEvent) => {
    e.preventDefault();
    const text = part.trim();
    if (!text) return;
    onSave({ parts: [...s.parts, { text, done: false }] });
    setPart('');
  };

  const addLink = (to: string) => {
    if (to) onSave({ links: [...s.links, { to, label: '', core: false }] });
    setLinkTo('');
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    if (await onAddNote(kind, text)) {
      setBody('');
      setAdding(null);
    }
    setSending(false);
  };

  return (
    <div className={styles.detail}>
      {editing ? (
        <section className={styles.editBox}>
          <Field id="hdsms-name" label="이름" value={s.name} max={40} required onSave={(name) => onSave({ name })} />
          <Field
            id="hdsms-descr"
            label="설명"
            value={s.descr}
            max={2000}
            rows={3}
            placeholder="이 시스템이 게임에서 하는 일"
            onSave={(descr) => onSave({ descr })}
          />
          <div className={styles.pair}>
            <Field
              id="hdsms-owner"
              label="담당"
              value={s.owner}
              max={40}
              placeholder="아직 없음"
              onSave={(owner) => onSave({ owner })}
            />
            <div className={styles.field}>
              <label htmlFor="hdsms-zone">구역</label>
              <select id="hdsms-zone" value={s.zone} onChange={(e) => onSave({ zone: e.target.value })}>
                {ZONES.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className={styles.check}>
            <input type="checkbox" checked={s.decided} onChange={(e) => onSave({ decided: e.target.checked })} />
            기획에서 정한 시스템
          </label>
          {confirming ? (
            <p className={styles.confirm}>
              {notes.length > 0 ? `의견과 안건 ${notes.length}개도 함께 지워집니다.` : '되돌릴 수 없습니다.'}
              <button type="button" className={styles.danger} onClick={onRemove}>
                지우기
              </button>
              <button type="button" onClick={() => setConfirming(false)}>
                그만두기
              </button>
            </p>
          ) : (
            <button type="button" className={styles.quiet} onClick={() => setConfirming(true)}>
              이 시스템 지우기
            </button>
          )}
        </section>
      ) : (
        <header>
          <h2>{s.name}</h2>
          {s.descr && <p className={styles.descr}>{s.descr}</p>}
          <p className={styles.meta}>
            {s.owner ? `담당 ${s.owner}` : '담당 없음'}
            {!s.decided && ', 아직 제안'}
          </p>
        </header>
      )}

      {canEdit ? (
        <div className={styles.statusPick} role="group" aria-label="진행 상태">
          {STATUSES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={s.status === x.id}
              onClick={() => s.status !== x.id && onSave({ status: x.id })}
            >
              <i className={`${styles.dot} ${styles[`st_${x.id}`]}`} aria-hidden="true" />
              {x.label}
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.nodeMeta}>
          <i className={`${styles.dot} ${styles[`st_${s.status}`]}`} aria-hidden="true" />
          {statusLabel(s.status)}
        </p>
      )}

      {(canEdit || s.parts.length > 0) && (
        <section>
          <h3>세부 항목</h3>
          <ul className={styles.parts}>
            {s.parts.map((p, i) => (
              <li key={`${i}-${p.text}`}>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={p.done}
                    disabled={!canEdit}
                    onChange={() =>
                      onSave({ parts: s.parts.map((q, j) => (j === i ? { ...q, done: !q.done } : q)) })
                    }
                  />
                  <span className={p.done ? styles.struck : ''}>{p.text}</span>
                </label>
                {editing && (
                  <button
                    type="button"
                    className={styles.x}
                    aria-label={`${p.text} 빼기`}
                    onClick={() => onSave({ parts: s.parts.filter((_, j) => j !== i) })}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!canEdit ? null : adding === 'part' || editing ? (
            <form className={styles.inline} onSubmit={addPart}>
              <input
                id="hdsms-part"
                type="text"
                autoFocus={adding === 'part'}
                value={part}
                maxLength={80}
                placeholder="만들어야 할 것"
                aria-label="새 세부 항목"
                onChange={(e) => setPart(e.target.value)}
              />
              <button type="submit">추가</button>
            </form>
          ) : (
            <button type="button" className={styles.more} onClick={() => setAdding('part')}>
              + 항목 추가
            </button>
          )}
        </section>
      )}

      {(canEdit || notes.length > 0) && (
        <section>
          <h3>의견과 안건</h3>
          <ul className={styles.notes}>
            {[...open, ...closed].map((n) => (
              <NoteItem key={n.id} note={n}
                onClose={canEdit ? onCloseNote : undefined}
                onRemove={canEdit ? onRemoveNote : undefined}
              />
            ))}
          </ul>
          {!canEdit ? null : adding === 'note' ? (
            <form className={styles.noteForm} onSubmit={send}>
              <div className={styles.kinds} role="group" aria-label="종류">
                {NOTE_KINDS.map((k) => (
                  <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
                    {k.label}
                  </button>
                ))}
              </div>
              <textarea
                id="hdsms-note"
                rows={3}
                autoFocus
                value={body}
                maxLength={2000}
                aria-label="내용"
                placeholder={
                  kind === 'opinion'
                    ? '의견은 여기 남고, 안건으로 올라가지는 않습니다'
                    : '회의에서 다룰 안건으로 올라갑니다'
                }
                onChange={(e) => setBody(e.target.value)}
              />
              <div className={styles.inline}>
                <button type="submit" className={styles.primary} disabled={sending || !body.trim()}>
                  남기기
                </button>
                <button type="button" onClick={() => setAdding(null)}>
                  그만두기
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className={styles.more} onClick={() => setAdding('note')}>
              + 의견이나 안건 남기기
            </button>
          )}
        </section>
      )}

      <details className={styles.fold} open={editing || undefined}>
        <summary>이어진 시스템 {outgoing.length + incoming.length}</summary>
        <ul className={styles.links}>
          {outgoing.map((l) => (
            <li key={l.to}>
              <button type="button" className={styles.jump} onClick={() => onSelect(l.to)}>
                → {nameOf(l.to)}
                {l.label && <small>{l.label}</small>}
              </button>
              {editing && (
                <button
                  type="button"
                  className={styles.x}
                  aria-label={`${nameOf(l.to)} 연결 끊기`}
                  onClick={() => onSave({ links: s.links.filter((m) => m.to !== l.to) })}
                >
                  ×
                </button>
              )}
            </li>
          ))}
          {incoming.map((x) => (
            <li key={x.id}>
              <button type="button" className={styles.jump} onClick={() => onSelect(x.id)}>
                ← {x.name}
                <small>{x.links.find((l) => l.to === s.id)?.label}</small>
              </button>
            </li>
          ))}
        </ul>
        {canEdit && (
          <>
            <select
              id="hdsms-link"
              aria-label="연결할 시스템"
              value={linkTo}
              onChange={(e) => addLink(e.target.value)}
            >
              <option value="">다른 시스템으로 잇기</option>
              {linkable.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <button type="button" className={styles.more} onClick={onAddSupport}>
              + 보조 시스템 만들기
            </button>
          </>
        )}
      </details>

      {s.updated_name && s.updated_at && (
        <p className={styles.meta}>
          마지막 수정 {s.updated_name},{' '}
          {new Date(s.updated_at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}
        </p>
      )}
    </div>
  );
}
