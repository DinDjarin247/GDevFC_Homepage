'use client';

import { useState } from 'react';
import { kindLabel, type Me, type Note } from '@/lib/hdmsm/model';
import styles from './Hdmsm.module.css';

type Props = {
  note: Note;
  me: Me;
  /** 안건 목록에서는 어느 시스템 이야기인지 함께 보여 준다 */
  systemName?: string;
  onOpen?: () => void;
  onClose: (id: string, conclusion: string | null, closed: boolean) => void;
  onRemove: (id: string) => void;
};

const day = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

export default function NoteItem({ note: n, me, systemName, onOpen, onClose, onRemove }: Props) {
  const [closing, setClosing] = useState(false);
  const [text, setText] = useState('');
  const agenda = n.kind !== 'opinion';
  const mine = me.admin || n.author_id === me.id;

  return (
    <li className={`${styles.note} ${n.closed_at ? styles.noteClosed : ''}`}>
      <p className={styles.noteHead}>
        <span className={agenda ? styles.kindAgenda : styles.kindOpinion}>{kindLabel(n.kind)}</span>
        {systemName && (
          <button type="button" className={styles.jump} onClick={onOpen}>
            {systemName}
          </button>
        )}
      </p>
      <p className={styles.noteBody}>{n.body}</p>
      {n.closed_at && (
        <p className={styles.conclusion}>
          <strong>결론</strong> {n.conclusion || '적지 않음'}
        </p>
      )}
      {closing ? (
        <form
          className={styles.inline}
          onSubmit={(e) => {
            e.preventDefault();
            onClose(n.id, text.trim() || null, true);
            setClosing(false);
            setText('');
          }}
        >
          <input
            id={`hdmsm-close-${n.id}`}
            type="text"
            autoFocus
            value={text}
            maxLength={2000}
            aria-label="결론"
            placeholder="정한 내용을 한 줄로"
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit">닫기</button>
        </form>
      ) : (
        <p className={styles.noteFoot}>
          <span>
            {n.author_name}, {day(n.created_at)}
          </span>
          {agenda && !n.closed_at && (
            <button type="button" onClick={() => setClosing(true)}>
              결론 적고 닫기
            </button>
          )}
          {n.closed_at && (
            <button type="button" onClick={() => onClose(n.id, n.conclusion, false)}>
              다시 열기
            </button>
          )}
          {mine && (
            <button type="button" onClick={() => onRemove(n.id)}>
              삭제
            </button>
          )}
        </p>
      )}
    </li>
  );
}
