'use client';

import { useState } from 'react';
import Link from 'next/link';
import camp from '@/data/camp.json';
import type { CampProject } from '@/lib/types';
import styles from '@/app/camp/camp.module.css';
import Planner from './Planner';

const projects = camp.projects as CampProject[];
const { labels, roles, anyRole } = camp;

/** 역할을 가리지 않는 팀(anyRole)은 어떤 역할을 골라도 걸린다 */
const wants = (w: { role: string }, role: string) => w.role === role || w.role === anyRole;

/** 역할 고르기 + 팀 카드. 고른 역할을 찾지 않는 팀은 지우지 않고 흐리게만 둔다 (자리가 튀지 않게) */
export default function CampTeams() {
  const [role, setRole] = useState<string | null>(null);
  const teamsFor = (r: string) => projects.filter((p) => p.wanted.some((w) => wants(w, r))).length;

  return (
    <>
      <div className={styles.filter} role="group" aria-label={labels.filter}>
        <span className={styles.filterLabel}>{labels.filter}</span>
        <button
          type="button"
          className={styles.chip}
          aria-pressed={role === null}
          onClick={() => setRole(null)}
        >
          {labels.all}
        </button>
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            className={styles.chip}
            aria-pressed={role === r}
            onClick={() => setRole(role === r ? null : r)}
          >
            {r} <span className={styles.chipCount}>{teamsFor(r)}팀</span>
          </button>
        ))}
      </div>

      <ul className={styles.grid}>
        {projects.map((p, i) => {
          const hits = role ? p.wanted.filter((w) => wants(w, role)) : [];
          const off = role !== null && hits.length === 0;
          return (
            <li key={p.id}>
              <Link
                href={`/camp/${p.id}`}
                className={`${styles.card} ${off ? styles.cardOff : ''}`}
                style={{ ['--accent' as string]: p.accent }}
              >
                <div className={styles.cover}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.cover} alt={p.coverAlt} />
                  <span className={styles.slotNo}>TEAM {String(i + 1).padStart(2, '0')}</span>
                </div>
                <div className={styles.cardBody}>
                  <h3 className={styles.cardTitle}>
                    {p.title}
                    {p.titleNote && <small>{p.titleNote}</small>}
                  </h3>
                  <Planner name={p.planner} />
                  <p className={styles.cardHook}>{p.hook}</p>
                  <dl className={styles.cardFacts}>
                    {p.facts
                      .filter((f) => f.label === '장르' || f.label === '진행')
                      .map((f) => (
                        <div key={f.label}>
                          <dt>{f.label}</dt>
                          <dd>{f.value}</dd>
                        </div>
                      ))}
                  </dl>
                  <div className={styles.cardWanted}>
                    <span className={styles.wantedLabel}>{labels.wanted}</span>
                    <ul>
                      {p.wanted.map((w) => (
                        <li key={w.name} data-hit={(role !== null && wants(w, role)) || undefined}>
                          {w.name}
                        </li>
                      ))}
                    </ul>
                    {hits.length > 0 && (
                      <p className={styles.hitText}>{hits.map((w) => w.text).join(' / ')}</p>
                    )}
                  </div>
                  <span className={styles.cardMore}>
                    {labels.view} <span aria-hidden="true">▶</span>
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className={styles.contact}>{labels.contact}</p>
    </>
  );
}
