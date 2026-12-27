import santa from '@/data/killing-santa.json';
import result from '@/data/killing-santa-result.json';
import styles from '@/app/killing-santa/killing-santa.module.css';

const num = (n: number) => n.toLocaleString('ko-KR');
const progress = (r: { cleared: boolean; stages: number }) => (r.cleared ? santa.labels.allClear : `${r.stages} / 9`);

/**
 * 이벤트가 끝난 뒤의 머리 — 최종 우승자와 TOP 3.
 * 마감 순위를 data/killing-santa-result.json 에 적어 두므로 DB 가 바뀌거나 꺼져도 그대로 남는다.
 */
export default function SantaFinal({ onPlay }: { onPlay: () => void }) {
  const [winner, ...runnersUp] = result.top;
  return (
    <header className={`${styles.hero} ${styles.finalHero}`}>
      <div className={styles.finalText}>
        <p className={styles.kicker}>
          <span aria-hidden="true">★</span> {result.kicker}
        </p>
        <h2 className={styles.title}>{result.title}</h2>
        <p className={styles.lead}>{result.lead}</p>
        <dl className={styles.finalFacts}>
          {result.facts.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>{f.v}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.finalOpen}>{result.open}</p>
        <button type="button" className={`${styles.playButton} ${styles.finalPlay}`} onClick={onPlay}>
          <span aria-hidden="true">▶</span> {result.playCta}
        </button>
      </div>

      <section className={styles.finalBoard} aria-label={result.podiumTitle}>
        <div className={styles.finalWinner}>
          <span className={styles.finalCrown} aria-hidden="true">
            ♛
          </span>
          <span className={styles.championLabel}>{result.championLabel}</span>
          <strong className={styles.finalName}>{winner.name}</strong>
          <span className={styles.finalScore}>{num(winner.score)}점</span>
          <span className={styles.finalMeta}>
            {progress(winner)} · {result.registered} {winner.at}
          </span>
          <span className={styles.finalPrize}>
            {santa.event.prize.name} {santa.event.prize.amount}
          </span>
        </div>
        <ol className={styles.finalRunners} start={2}>
          {runnersUp.map((r, i) => (
            <li key={r.name}>
              <b className={i === 0 ? styles.finalSilver : styles.finalBronze}>{i + 2}</b>
              <span className={styles.finalRunnerName}>
                {r.name}
                <small>{progress(r)}</small>
              </span>
              <span className={styles.finalRunnerScore}>{num(r.score)}</span>
            </li>
          ))}
        </ol>
      </section>
      <p className={styles.finalNotice}>
        {result.notice} <a href={`mailto:${santa.event.contact.email}`}>{santa.event.contact.email}</a>
      </p>
    </header>
  );
}
