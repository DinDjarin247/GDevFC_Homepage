'use client';

import { useEffect, useState } from 'react';
import showcase from '@/data/showcase.json';
import camp from '@/data/winter-camp.json';
import { campNow, MEMBER_DEADLINE, memberOpen } from '@/lib/campTime';
import styles from '@/app/showcase/showcase.module.css';

const { labels } = showcase;

/** 마감 시각을 "12월 25일까지" 로 */
const due = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
}).format(MEMBER_DEADLINE);

type Props = {
  label: string;
  /** 신청 폼에서 미리 골라 둘 팀 */
  team?: string;
  quiet?: boolean;
};

/**
 * 윈터캠프 신청 폼으로 가는 버튼. 마감(data/winter-camp.json 의 deadlines.member)이 지나면 문의 안내로 바뀐다.
 * 폼이 주소의 ?team 을 읽으므로 next/link 대신 일반 링크로 새로 연다.
 */
export default function ApplyLink({ label, team, quiet = false }: Props) {
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(memberOpen(campNow())), []);

  if (!open) {
    return (
      <p className={styles.closed}>
        {labels.closed} 문의 <a href={`tel:${camp.contact.phone}`}>{camp.contact.phone}</a>
      </p>
    );
  }
  const query = team ? `?src=showcase&team=${team}` : '?src=showcase';
  return (
    <span className={styles.applyBox}>
      <a
        href={`/winter-camp/${query}#apply-member`}
        className={`${styles.apply} ${quiet ? styles.applyQuiet : ''}`}
      >
        {label}
      </a>
      <span className={styles.due}>
        {labels.due} {due}까지
      </span>
    </span>
  );
}
