'use client';

import { useState } from 'react';
import type { BoardData } from '@/lib/hdsms/model';
import { boardText, readBoard } from '@/lib/hdsms/transfer';
import styles from './Hdsms.module.css';

const SITE = 'https://g-dev-fc-homepage.vercel.app/hdsms/';

/** 앱: 지도를 복사해 홈페이지로 가져간다 */
export function SendPanel({ data }: { data: BoardData }) {
  const [state, setState] = useState<'copied' | 'blocked' | null>(null);
  const text = boardText(data);
  return (
    <div className={styles.list}>
      <p>지금 지도를 홈페이지에 올려 팀원에게 보여 줍니다.</p>
      <button
        type="button"
        className={styles.primary}
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => setState('copied'),
            () => setState('blocked')
          )
        }
      >
        지도 복사하기
      </button>
      {state === 'copied' && <p role="status">복사했습니다. 이제 홈페이지에 붙여 넣으세요.</p>}
      {state === 'blocked' && (
        <>
          <p role="alert">자동으로 복사하지 못했습니다. 아래 글을 모두 골라 복사하세요.</p>
          <textarea readOnly rows={4} aria-label="지도 내용" value={text} onFocus={(e) => e.target.select()} />
        </>
      )}
      <p>
        <a href={SITE} target="_blank" rel="noreferrer">
          홈페이지 H.DSMS 열기
        </a>
      </p>
      <p className={styles.empty}>관리자로 로그인하고 더보기의 “앱 지도 올리기”에 붙여 넣으면 끝입니다.</p>
    </div>
  );
}

/** 홈페이지: 앱에서 복사한 지도를 붙여 넣어 올린다 */
export function ReceivePanel({ onReceive }: { onReceive: (board: BoardData) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<'sending' | 'done' | null>(null);
  const board = text.trim() ? readBoard(text) : null;
  return (
    <div className={styles.list}>
      <p>앱의 “홈페이지로 보내기”에서 복사한 지도를 붙여 넣으세요.</p>
      <textarea
        id="hdsms-paste"
        rows={4}
        aria-label="앱에서 복사한 지도"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setState(null);
        }}
      />
      {text.trim() && !board && <p role="alert">지도 내용이 아닙니다. 앱에서 다시 복사해 주세요.</p>}
      {board && (
        <>
          <p>
            시스템 {board.systems.length}개, 의견과 안건 {board.notes.length}개입니다. 올리면 지금 보이는 지도를
            대신합니다.
          </p>
          <button
            type="button"
            className={styles.primary}
            disabled={state === 'sending'}
            onClick={async () => {
              setState('sending');
              const ok = await onReceive(board);
              if (ok) setText('');
              setState(ok ? 'done' : null);
            }}
          >
            올리기
          </button>
        </>
      )}
      {state === 'done' && <p role="status">올렸습니다. 팀원 화면에도 바로 보입니다.</p>}
    </div>
  );
}
