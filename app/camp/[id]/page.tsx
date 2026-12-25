import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Frame from '@/components/Frame';
import ScreenHeader from '@/components/ScreenHeader';
import LookAway from '@/components/camp/LookAway';
import Planner from '@/components/camp/Planner';
import ProjectViewer from '@/components/camp/ProjectViewer';
import camp from '@/data/camp.json';
import signup from '@/data/winter-camp.json';
import type { CampCheck, CampProject, CampSection } from '@/lib/types';
import styles from '../camp.module.css';

const projects = camp.projects as CampProject[];
const { labels } = camp;
const checks = camp.checks as CampCheck[];

/** 정적 export — 등록된 팀만 페이지로 굽는다 */
export const dynamicParams = false;

export function generateStaticParams() {
  return projects.map(({ id }) => ({ id }));
}

type Params = { params: Promise<{ id: string }> };

/** 팀장이 자기 팀 주소만 따로 공유할 수 있게 링크 미리보기를 팀마다 만든다 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const p = projects.find((x) => x.id === id);
  if (!p) return {};
  const title = `${p.title} — 윈터캠프`;
  return {
    metadataBase: new URL(signup.meta.siteUrl),
    title,
    description: p.hook,
    openGraph: {
      type: 'website',
      url: `/camp/${id}/`,
      title,
      description: p.hook,
      siteName: 'G DEV. F.C.',
      locale: 'ko_KR',
      images: [{ url: `/camp/${id}/og.jpg`, width: 1200, height: 630 }],
    },
  };
}

function Section({ section }: { section: CampSection }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{section.title}</h3>
      {'lead' in section && section.lead && <p className={styles.lead}>{section.lead}</p>}
      {section.kind === 'cards' && (
        <ul className={styles.shots}>
          {section.items.map((it) => (
            <li key={it.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.image} alt="" loading="lazy" />
              <strong>{it.title}</strong>
              <p>{it.text}</p>
            </li>
          ))}
        </ul>
      )}
      {section.kind === 'look' && <LookAway section={section} />}
      {section.kind === 'progress' && (
        <div className={styles.progress}>
          <ul aria-label={labels.done}>
            {section.done.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p>
            <span>{labels.next}</span> {section.next}
          </p>
        </div>
      )}
      {section.kind === 'list' && (
        <ul className={styles.list}>
          {section.items.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function CampProjectPage({ params }: Params) {
  const { id } = await params;
  const index = projects.findIndex((x) => x.id === id);
  if (index < 0) notFound();
  const p = projects[index];
  const log = checks.flatMap((c) =>
    c.records.filter((r) => r.team === id).map((r) => ({ ...r, no: c.no }))
  );
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <Frame
      badge={camp.badge}
      header={
        <ScreenHeader
          title={camp.heading}
          backHref="/camp"
          aside={`${pad(index + 1)}/${pad(projects.length)}`}
        />
      }
    >
      <article className={styles.detail} style={{ ['--accent' as string]: p.accent }}>
        <ProjectViewer
          items={projects.map(({ id: pid, title }) => ({ id: pid, title }))}
          index={index}
          cover={p.cover}
          coverAlt={p.coverAlt}
        />

        <header className={styles.detailHead}>
          <h2 className={styles.detailTitle}>
            {p.title}
            {p.titleNote && <small>{p.titleNote}</small>}
          </h2>
          <Planner name={p.planner} />
          <p className={styles.detailHook}>{p.hook}</p>
          <dl className={styles.facts}>
            {p.facts.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
          {p.plan && (
            <a className={styles.planLink} href={p.plan.file} target="_blank" rel="noopener">
              {labels.plan} <span>{p.plan.pages}쪽</span>
            </a>
          )}
        </header>

        <div className={styles.columns}>
          <div className={styles.main}>
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>{labels.about}</h3>
              {p.about.map((t) => (
                <p key={t} className={styles.about}>
                  {t}
                </p>
              ))}
            </section>
            {p.sections.map((s) => (
              <Section key={s.title} section={s} />
            ))}
            {log.length > 0 && (
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>{labels.teamLog}</h3>
                <ul className={styles.list}>
                  {log.map((r) => (
                    <li key={r.no}>
                      <strong>{r.no}회 점검</strong> {r.text}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {r.image && <img className={styles.recordShot} src={r.image} alt="" loading="lazy" />}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className={styles.side}>
            <h3 className={styles.sectionTitle}>{labels.wanted}</h3>
            <ul className={styles.wanted}>
              {p.wanted.map((w) => (
                <li key={w.name}>
                  <strong>{w.name}</strong>
                  <p>{w.text}</p>
                </li>
              ))}
            </ul>
            <p className={styles.wantedNote}>{p.wantedNote}</p>
            <p className={styles.sideContact}>{labels.contact}</p>
          </aside>
        </div>

        <Link href="/camp" className={styles.backLink}>
          <span aria-hidden="true">‹</span> {labels.back}
        </Link>
      </article>
    </Frame>
  );
}
