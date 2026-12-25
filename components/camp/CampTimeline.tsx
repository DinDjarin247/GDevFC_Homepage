'use client';

import { useEffect, useState } from 'react';
import camp from '@/data/camp.json';
import signup from '@/data/winter-camp.json';
import { activeStage, campNow } from '@/lib/campTime';
import styles from '@/app/camp/camp.module.css';

/** 캠프 6단계. 일정은 신청 페이지와 같은 data/winter-camp.json 을 쓰고, 지금 단계는 방문한 날짜로 정한다 */
export default function CampTimeline() {
  const [active, setActive] = useState(-2);
  useEffect(() => setActive(activeStage(campNow())), []);

  return (
    <ol className={styles.stages}>
      {signup.schedule.map((s, i) => (
        <li
          key={s.no}
          data-past={active === -1 || i < active || undefined}
          aria-current={i === active ? 'step' : undefined}
        >
          <span className={styles.stageDate}>{s.date}</span>
          <strong>{s.title}</strong>
          {i === active && <span className={styles.stageNow}>{camp.labels.now}</span>}
        </li>
      ))}
    </ol>
  );
}
