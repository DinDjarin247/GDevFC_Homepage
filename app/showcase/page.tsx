import type { Metadata } from 'next';
import Frame from '@/components/Frame';
import ScreenHeader from '@/components/ScreenHeader';
import ShowcaseCatalog from '@/components/showcase/ShowcaseCatalog';
import showcase from '@/data/showcase.json';
import camp from '@/data/winter-camp.json';
import styles from './showcase.module.css';

export const metadata: Metadata = {
  metadataBase: new URL(camp.meta.siteUrl),
  title: showcase.meta.title,
  description: showcase.meta.description,
  openGraph: {
    type: 'website',
    url: '/showcase/',
    title: showcase.meta.title,
    description: showcase.meta.description,
    siteName: 'G DEV. F.C.',
    locale: 'ko_KR',
    images: [{ url: '/showcase/strange-town/og.jpg', width: 1200, height: 630 }],
  },
};

/**
 * 쇼케이스 — 윈터캠프 팀원 모집 카탈로그.
 * 팀 하나가 슬롯 하나다. 팀을 더하려면 data/showcase.json 의 projects 에 한 항목,
 * public/showcase/<id>/ 에 그림(cover.webp, og.jpg 1200x630)을 넣는다.
 */
export default function ShowcasePage() {
  const count = String(showcase.projects.length).padStart(2, '0');
  return (
    <Frame
      badge={showcase.badge}
      header={<ScreenHeader title={showcase.heading} aside={`${count} TEAMS`} />}
    >
      <div className={styles.catalog}>
        <header className={styles.catalogHead}>
          <h2 className={styles.catalogTitle}>{showcase.title}</h2>
          <p className={styles.catalogIntro}>{showcase.intro}</p>
        </header>
        <ShowcaseCatalog />
      </div>
    </Frame>
  );
}
