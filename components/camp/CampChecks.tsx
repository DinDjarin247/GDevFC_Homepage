import Link from 'next/link';
import camp from '@/data/camp.json';
import type { CampCheck, CampProject } from '@/lib/types';
import styles from '@/app/camp/camp.module.css';

const checks = camp.checks as CampCheck[];
const projects = camp.projects as CampProject[];

/** "2027-01-03" 을 "1월 3일" 로 */
const day = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
};

/** 2주 점검 목록. 점검이 끝난 뒤 data/camp.json 의 records 를 채우면 그 회차 아래에 팀별 기록이 붙는다 */
export default function CampChecks() {
  return (
    <ol className={styles.checks}>
      {checks.map((c) => (
        <li key={c.no}>
          <div className={styles.checkHead}>
            <strong>{day(c.date)}</strong>
            <span>{c.focus}</span>
          </div>
          {c.records.length > 0 && (
            <ul className={styles.records}>
              {c.records.map((r) => {
                const team = projects.find((p) => p.id === r.team);
                if (!team) return null;
                return (
                  <li key={r.team} style={{ ['--accent' as string]: team.accent }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {r.image && <img src={r.image} alt="" loading="lazy" />}
                    <Link href={`/camp/${team.id}`}>{team.title}</Link>
                    <p>{r.text}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
