'use client';

import { useEffect, useState } from 'react';
import camp from '@/data/winter-camp.json';
import { activeStage, campNow } from '@/lib/campTime';
import styles from '@/app/winter-camp/winter-camp.module.css';

/** 일정 6단계 — 지금 진행 중인 단계를 날짜로 계산해 강조한다 (마운트 뒤에 정한다) */
export default function CampSchedule() {
  const [active, setActive] = useState(-2);
  useEffect(() => setActive(activeStage(campNow())), []);

  return (
    <ol className={styles.schedule}>
      {camp.schedule.map((s, i) => {
        const now = i === active;
        const past = active === -1 || (active >= 0 && i < active);
        return (
          <li key={s.no} className={`${styles.stage} ${now ? styles.stageNow : ''} ${past ? styles.stagePast : ''}`} aria-current={now ? 'step' : undefined}>
            <span className={styles.stageNo}>{s.no}</span>
            <span className={styles.stageBody}>
              <span className={styles.stageTitle}>
                {s.title}
                {now && <span className={styles.nowTag}>NOW</span>}
              </span>
              {'note' in s && s.note && <span className={styles.stageNote}>{s.note}</span>}
            </span>
            <span className={styles.stageDate}>{s.date}</span>
          </li>
        );
      })}
    </ol>
  );
}
