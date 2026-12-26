'use client';

import { useState } from 'react';
import type { GameSystem } from '@/lib/hdsms/model';
import { changedFields, type TidyLog } from '@/lib/hdsms/tidy';
import styles from './Hdsms.module.css';

type Props = {
  log: TidyLog | null;
  systems: GameSystem[];
  running: boolean;
  error: string | null;
  onStop: () => void;
  onOpen: (id: string) => void;
  onSend: () => void;
  onUndo: (log: TidyLog) => Promise<boolean>;
};

/** Claude 가 무엇을 고치고 어떤 안건을 뽑았는지 보여 준다 */
export default function UpdatePanel({ log, systems, running, error, onStop, onOpen, onSend, onUndo }: Props) {
  const [undoing, setUndoing] = useState(false);
  const nameOf = (id: string) => systems.find((s) => s.id === id)?.name;

  if (running) {
    return (
      <div className={styles.list} aria-live="polite">
        <p>Claude가 지도를 읽고 정리하고 있습니다. 1~2분 걸릴 수 있습니다.</p>
        <p className={styles.empty}>기다리는 동안 계속 고쳐도 됩니다. 그사이 고친 시스템은 그대로 둡니다.</p>
        <button type="button" onClick={onStop}>
          그만두기
        </button>
      </div>
    );
  }

  const changes = log?.changes.filter((c) => nameOf(c.system_id)) ?? [];
  const notes = log?.notes.filter((n) => nameOf(n.system_id)) ?? [];
  return (
    <div className={styles.list}>
      {error && <p role="alert">{error}</p>}
      {log && (
        <>
          <div>
            <p>
              {log.undone
                ? '되돌린 업데이트입니다.'
                : log.summary || (changes.length || notes.length ? '정리했습니다.' : '고칠 것이 없었습니다.')}
            </p>
            <p className={styles.meta}>
              {new Date(log.at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          {!log.undone && changes.length > 0 && (
            <section>
              <h3>정리한 시스템</h3>
              <ul>
                {changes.map((c) => (
                  <li key={c.system_id}>
                    <button type="button" onClick={() => onOpen(c.system_id)}>
                      <span>{nameOf(c.system_id)}</span>
                      <small>{changedFields(c)}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!log.undone && notes.length > 0 && (
            <section>
              <h3>새로 뽑은 안건</h3>
              <ul className={styles.notes}>
                {notes.map((n) => (
                  <li key={n.id} className={styles.note}>
                    <p className={styles.noteHead}>
                      <button type="button" className={styles.jump} onClick={() => onOpen(n.system_id)}>
                        {nameOf(n.system_id)}
                      </button>
                    </p>
                    <p className={styles.noteBody}>{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!log.undone && (
            <button type="button" className={styles.primary} onClick={onSend}>
              홈페이지로 보내기
            </button>
          )}
          {!log.undone && changes.length + notes.length > 0 && (
            <button
              type="button"
              className={styles.quiet}
              disabled={undoing}
              onClick={async () => {
                setUndoing(true);
                await onUndo(log);
                setUndoing(false);
              }}
            >
              이 업데이트 되돌리기
            </button>
          )}
        </>
      )}
    </div>
  );
}
