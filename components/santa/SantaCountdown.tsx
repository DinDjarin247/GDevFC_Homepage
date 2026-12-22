'use client';

import { useEffect, useState } from 'react';
import santa from '@/data/killing-santa.json';
import styles from '@/app/killing-santa/killing-santa.module.css';

const text = santa.event;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * 이벤트 마감 카운트다운. 정적 사이트라 서버 시간을 알 수 없으므로 기기 시계 기준이다
 * (실제 마감은 DB 의 santa_settings.closes_at 이 막는다).
 * big = 히어로용 칸 네 개, compact = 랭킹 머리용 한 줄.
 */
export default function SantaCountdown({ endsAt, variant }: { endsAt: string; variant: 'big' | 'compact' }) {
  // 서버에서 만든 HTML 과 첫 렌더가 같도록, 시계는 브라우저에서 붙은 뒤에 읽는다
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const end = new Date(endsAt).getTime();
  const left = now === null ? null : Math.max(0, end - now);
  const over = left === 0;
  const s = left === null ? 0 : Math.floor(left / 1000);
  const parts = [
    { v: Math.floor(s / 86400), u: text.units[0] },
    { v: Math.floor(s / 3600) % 24, u: text.units[1] },
    { v: Math.floor(s / 60) % 60, u: text.units[2] },
    { v: s % 60, u: text.units[3] },
  ];

  if (variant === 'compact') {
    return (
      <p className={`${styles.countCompact} ${over ? styles.countOver : ''}`} aria-live="off">
        {over ? (
          text.ended
        ) : (
          <>
            <span>{text.countdown}</span>{' '}
            <b>
              {left === null
                ? '-- : -- : --'
                : `${parts[0].v > 0 ? `${parts[0].v}${parts[0].u} ` : ''}${pad(parts[1].v)}:${pad(parts[2].v)}:${pad(parts[3].v)}`}
            </b>
          </>
        )}
      </p>
    );
  }

  return (
    <div className={`${styles.countBig} ${over ? styles.countOver : ''}`}>
      <p className={styles.countLabel}>
        {over ? text.ended : text.countdown} <span>· {text.endsLabel}</span>
      </p>
      {!over && (
        <div className={styles.countCells} role="timer" aria-label={`${text.countdown} ${text.endsLabel}`}>
          {parts.map((p) => (
            <span key={p.u} className={styles.countCell}>
              <b>{left === null ? '--' : pad(p.v)}</b>
              <small>{p.u}</small>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
