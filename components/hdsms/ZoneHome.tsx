'use client';

import { Fragment } from 'react';
import { STATUSES, ZONES, isAgenda, type GameSystem, type Note, type Zone } from '@/lib/hdsms/model';
import styles from './Hdsms.module.css';

type Props = {
  systems: GameSystem[];
  notes: Note[];
  /** 지옥 장부가 있는 곳(앱)에서만 켠다 */
  ledger?: boolean;
  onOpen: (view: string) => void;
};

const LOOP = ZONES.filter((z) => z.image);
const REST = ZONES.filter((z) => !z.image);

/** 첫 화면 — 게임을 큰 묶음으로만 보여 준다. 순환하는 구역은 시계 방향으로 돈다 */
export default function ZoneHome({ systems, notes, ledger, onOpen }: Props) {
  const facts = (z: Zone) => {
    const own = systems.filter((s) => s.zone === z.id);
    const ids = new Set(own.map((s) => s.id));
    const count = (id: string) => own.filter((s) => s.status === id).length;
    const agenda = notes.filter((n) => isAgenda(n) && ids.has(n.system_id)).length;
    const summary = [
      `완성 ${count('done')}/${own.length}`,
      ...(agenda ? [`안건 ${agenda}`] : []),
    ].join(', ');
    return (
      <>
        <span className={styles.zoneBar} aria-hidden="true">
          {[...STATUSES].reverse().filter((s) => count(s.id)).map((s) => (
            <i key={s.id} className={styles[`st_${s.id}`]} style={{ flexGrow: count(s.id) }} />
          ))}
        </span>
        <small>{summary}</small>
      </>
    );
  };

  return (
    <div className={styles.home}>
      <div className={styles.loop}>
        {LOOP.map((z, i) => (
          <Fragment key={z.id}>
            <button type="button" className={styles.zoneCard} data-zone={z.id} data-at={i} onClick={() => onOpen(z.id)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={z.image!} alt="" />
              <span className={styles.zoneText}>
                <strong>{z.name}</strong>
                <span>{z.lead}</span>
                {facts(z)}
              </span>
            </button>
            <p className={styles.flow} data-at={i}>
              <span>{z.next}</span>
              <i aria-hidden="true" />
              {/* 좁은 화면은 한 줄로 서서, 마지막 화살표가 맨 위로 돌아간다는 것을 글로 알린다 */}
              {i === LOOP.length - 1 && <span className={styles.back}>{LOOP[0].name}</span>}
            </p>
          </Fragment>
        ))}
      </div>
      {REST.map((z) => (
        <button key={z.id} type="button" className={styles.restCard} data-zone={z.id} onClick={() => onOpen(z.id)}>
          <span>
            <strong>{z.name}</strong>
            <span>{z.lead}</span>
          </span>
          <span className={styles.restFacts}>{facts(z)}</span>
        </button>
      ))}
      {ledger && (
        <button type="button" className={styles.restCard} onClick={() => onOpen('ledger')}>
          <span>
            <strong>지옥 장부</strong>
            <span>악마, 형벌 조합, 죄인, 시설 재료를 찾아보는 곳</span>
          </span>
        </button>
      )}
    </div>
  );
}
