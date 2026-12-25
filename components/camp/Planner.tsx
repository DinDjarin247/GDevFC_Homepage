import camp from '@/data/camp.json';
import styles from '@/app/camp/camp.module.css';

const { labels } = camp;

/** 기획자 이름 — 관심 있는 사람이 단톡방에서 찾아 연락할 수 있게 제목 바로 아래 크게 둔다 */
export default function Planner({ name }: { name: string | null }) {
  return (
    <p className={styles.planner}>
      <span>{labels.planner}</span>
      {name ? <strong>{name}</strong> : <em>{labels.plannerPending}</em>}
    </p>
  );
}
