import type { Metadata } from 'next';
import CampChecks from '@/components/camp/CampChecks';
import CampTeams from '@/components/camp/CampTeams';
import CampTimeline from '@/components/camp/CampTimeline';
import Frame from '@/components/Frame';
import ScreenHeader from '@/components/ScreenHeader';
import camp from '@/data/camp.json';
import signup from '@/data/winter-camp.json';
import styles from './camp.module.css';

export const metadata: Metadata = {
  metadataBase: new URL(signup.meta.siteUrl),
  title: camp.meta.title,
  description: camp.meta.description,
  openGraph: {
    type: 'website',
    url: '/camp/',
    title: camp.meta.title,
    description: camp.meta.description,
    siteName: 'G DEV. F.C.',
    locale: 'ko_KR',
    images: [{ url: '/winter-camp/og.png', width: 1200, height: 630 }],
  },
};

/**
 * 윈터캠프 — 캠프 동안의 팀 · 일정 · 점검 기록을 모아 보여 주는 화면 (신청 페이지는 /winter-camp).
 * 팀과 기록은 data/camp.json, 6단계 일정은 data/winter-camp.json 에 있다.
 */
export default function CampPage() {
  const { labels } = camp;
  return (
    <Frame
      badge={camp.badge}
      header={
        <ScreenHeader
          title={camp.heading}
          aside={`${String(camp.projects.length).padStart(2, '0')} TEAMS`}
        />
      }
    >
      <div className={styles.hub}>
        <header>
          <h2 className={styles.hubTitle}>{camp.title}</h2>
          <p className={styles.hubIntro}>{camp.intro}</p>
        </header>

        <section aria-label={labels.schedule}>
          <CampTimeline />
        </section>

        <section className={styles.teams} aria-labelledby="camp-teams">
          <h3 id="camp-teams" className={styles.sectionTitle}>
            {labels.teams}
          </h3>
          <CampTeams />
        </section>

        <section aria-labelledby="camp-checks">
          <h3 id="camp-checks" className={styles.sectionTitle}>
            {labels.checks}
          </h3>
          <p className={styles.lead}>{labels.checksLead}</p>
          <CampChecks />
        </section>
      </div>
    </Frame>
  );
}
