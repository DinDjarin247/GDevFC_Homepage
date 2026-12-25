'use client';

import { useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useArcadeKeys } from '@/lib/useArcadeKeys';
import styles from '@/app/showcase/showcase.module.css';

type Item = { id: string; title: string };
type Props = { items: Item[]; index: number; cover: string; coverAlt: string };

/** 쇼케이스 슬롯 — ◀ ▶ 버튼, 방향키, 스와이프로 옆 팀으로 넘어간다 */
export default function ProjectViewer({ items, index, cover, coverAlt }: Props) {
  const router = useRouter();
  const startX = useRef<number | null>(null);
  const prev = items[(index - 1 + items.length) % items.length];
  const next = items[(index + 1) % items.length];

  const goPrev = useCallback(() => router.push(`/showcase/${prev.id}`), [router, prev.id]);
  const goNext = useCallback(() => router.push(`/showcase/${next.id}`), [router, next.id]);
  useArcadeKeys({ onPrev: goPrev, onNext: goNext });

  return (
    <div className={styles.viewer}>
      <Link href={`/showcase/${prev.id}`} className={styles.arrow} aria-label={`이전 팀: ${prev.title}`}>
        ◀
      </Link>
      <div
        className={styles.slot}
        onTouchStart={(e) => {
          startX.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (startX.current === null) return;
          const d = e.changedTouches[0].clientX - startX.current;
          startX.current = null;
          if (Math.abs(d) > 45) (d < 0 ? goNext : goPrev)();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt={coverAlt} />
      </div>
      <Link href={`/showcase/${next.id}`} className={styles.arrow} aria-label={`다음 팀: ${next.title}`}>
        ▶
      </Link>
    </div>
  );
}
