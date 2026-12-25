'use client';

import { useEffect, useRef, useState } from 'react';
import type { ShowcaseSection } from '@/lib/types';
import styles from '@/app/showcase/showcase.module.css';

type Props = { section: Extract<ShowcaseSection, { kind: 'look' }> };

/** 눈을 감는 데 걸리는 시간 (ms) — CSS 의 .lid 전환 시간과 같다 */
const BLINK = 170;

/** 눈을 뗄 때마다 다음 그림으로 바뀌는 장면. 눈꺼풀이 닫힌 사이에 그림을 바꾼다 */
export default function LookAway({ section }: Props) {
  const [scene, setScene] = useState(0);
  const [frame, setFrame] = useState(0);
  const [shut, setShut] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const { frames } = section.scenes[scene];
  const last = frame === frames.length - 1;

  const lookAway = () => {
    if (shut) return;
    setShut(true);
    timer.current = window.setTimeout(() => {
      setFrame(last ? 0 : frame + 1);
      setShut(false);
    }, BLINK + 90);
  };
  const pick = (i: number) => {
    window.clearTimeout(timer.current);
    setShut(false);
    setScene(i);
    setFrame(0);
  };

  return (
    <div className={styles.look}>
      <div className={styles.lookTabs} role="group" aria-label="장면 고르기">
        {section.scenes.map((s, i) => (
          <button
            key={s.name}
            type="button"
            className={styles.chip}
            aria-pressed={i === scene}
            onClick={() => pick(i)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className={styles.lookStage} data-shut={shut || undefined}>
        {/* 다음 그림을 미리 받아 두려고 장면의 그림을 모두 겹쳐 놓는다 */}
        {frames.map((f, i) => (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img key={f.image} src={f.image} alt={i === frame ? f.text : ''} hidden={i !== frame} />
        ))}
        <span className={styles.lid} aria-hidden="true" />
        <span className={styles.lid} aria-hidden="true" />
      </div>
      <div className={styles.lookBar}>
        <p aria-live="polite">{frames[frame].text}</p>
        <button type="button" className={styles.lookButton} onClick={lookAway}>
          {last ? section.restart : section.button}
          <span className={styles.lookCount}>
            {frame + 1}/{frames.length}
          </span>
        </button>
      </div>
    </div>
  );
}
