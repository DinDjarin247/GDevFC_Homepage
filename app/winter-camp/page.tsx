import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Frame from '@/components/Frame';
import ScreenHeader from '@/components/ScreenHeader';
import CampForm from '@/components/winter/CampForm';
import CampSchedule from '@/components/winter/CampSchedule';
import camp from '@/data/winter-camp.json';
import styles from './winter-camp.module.css';

/**
 * 링크 미리보기 이미지 — public/winter-camp/og.png (1200x630, 포스터 메인을 잘라서) 를 넣으면
 * 카카오톡 · 메신저 미리보기에 뜬다. 파일이 없으면 제목 · 설명만 나간다 (정적 export 라 빌드 때 확인).
 */
const OG_FILE = path.join(process.cwd(), 'public', 'winter-camp', 'og.png');
const hasOg = fs.existsSync(OG_FILE);

export const metadata: Metadata = {
  metadataBase: new URL(camp.meta.siteUrl),
  title: camp.meta.title,
  description: camp.meta.description,
  alternates: { canonical: '/winter-camp/' },
  openGraph: {
    type: 'website',
    url: '/winter-camp/',
    title: camp.meta.title,
    description: camp.meta.description,
    siteName: 'G DEV. F.C.',
    locale: 'ko_KR',
    ...(hasOg ? { images: [{ url: '/winter-camp/og.png', width: 1200, height: 630, alt: camp.meta.title }] } : {}),
  },
  twitter: { card: hasOg ? 'summary_large_image' : 'summary', title: camp.meta.title, description: camp.meta.description },
};

/**
 * 겨울방학 게임개발 캠프 — 소개 + 신청 폼.
 * 포스터의 QR 로 휴대폰에서 들어오는 사람이 대부분이라 좁은 화면 기준으로 짰다.
 * 문구 · 일정 · 마감 · 연락처는 모두 data/winter-camp.json 에 있다.
 */
export default function WinterCampPage() {
  const { hero, contact } = camp;
  return (
    <Frame badge={camp.badge} header={<ScreenHeader title={camp.heading} backHref="/" />}>
      {/* 본문 폰트 Pretendard (사이트 기본 본문 폰트 이름과 같은 'Pretendard' 로 들어온다) */}
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard-dynamic-subset.css" precedence="default" />
      <div className={styles.camp}>
        {/* ---------- 히어로: 게임 대화창 ---------- */}
        <section className={styles.hero} aria-labelledby="camp-title">
          <p className={styles.kicker}>{hero.kicker}</p>
          <div className={`${styles.dialog} ${styles.heroDialog}`}>
            <p className={styles.heroCopy}>{hero.copy}</p>
            <ul className={styles.heroChoices} aria-hidden="true">
              <li className={styles.heroPick}>
                <span className={styles.choiceCaret}>▶</span>
                {hero.choices[0]}
              </li>
              <li className={styles.heroSkip}>
                <s>{hero.choices[1]}</s>
              </li>
            </ul>
          </div>
          <h2 id="camp-title" className={styles.heroTitle}>
            {hero.title}
          </h2>
          <p className={styles.heroGoal}>{hero.goal}</p>
          <p className={styles.heroTag}>{hero.tag}</p>
          <a href="#apply" className={styles.cta}>
            <span aria-hidden="true">▶ </span>
            {hero.cta}
          </a>
        </section>

        {/* ---------- 소개 ---------- */}
        <section className={styles.section} aria-labelledby="camp-intro">
          <h3 id="camp-intro" className={styles.sectionTitle}>
            캠프 소개
          </h3>
          {camp.intro.map((l) => (
            <p key={l} className={styles.introLine}>
              {l}
            </p>
          ))}
        </section>

        {/* ---------- 일정 ---------- */}
        <section className={styles.section} aria-labelledby="camp-schedule">
          <h3 id="camp-schedule" className={styles.sectionTitle}>
            일정
          </h3>
          <CampSchedule />
        </section>

        {/* ---------- 참여 방법 ---------- */}
        <section className={styles.section} aria-labelledby="camp-paths">
          <h3 id="camp-paths" className={styles.sectionTitle}>
            참여 방법
          </h3>
          <div className={styles.paths}>
            {camp.paths.map((p) => (
              <a key={p.type} href={`#apply-${p.type}`} className={styles.pathCard}>
                <span className={styles.pathLead}>{p.lead}</span>
                <span className={styles.pathLabel}>
                  <span aria-hidden="true">▶ </span>
                  {p.label}
                </span>
                <span className={styles.pathRole}>
                  {p.role} · {p.due}
                </span>
                <span className={styles.pathBody}>{p.body}</span>
              </a>
            ))}
          </div>
        </section>

        {/* ---------- 신청 폼 ---------- */}
        <section id="apply" className={styles.section} aria-labelledby="camp-apply">
          <h3 id="camp-apply" className={styles.sectionTitle}>
            신청하기
          </h3>
          <CampForm />
        </section>

        {/* ---------- FAQ ---------- */}
        <section className={styles.section} aria-labelledby="camp-faq">
          <h3 id="camp-faq" className={styles.sectionTitle}>
            자주 묻는 질문
          </h3>
          <div className={styles.faq}>
            {camp.faq.map((f) => (
              <details key={f.q} className={styles.faqItem}>
                <summary className={styles.faqQ}>{f.q}</summary>
                <p className={styles.faqA}>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ---------- 문의 ---------- */}
        <section className={styles.section} aria-labelledby="camp-contact">
          <h3 id="camp-contact" className={styles.sectionTitle}>
            문의
          </h3>
          <ul className={styles.contactList}>
            <li>
              <span className={styles.contactLabel}>전화 · 문자</span>
              <a href={`tel:${contact.phone}`}>{contact.phone}</a>
            </li>
            <li>
              <span className={styles.contactLabel}>메일</span>
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </li>
          </ul>
          <p className={styles.host}>주최 {hero.kicker}</p>
        </section>
      </div>
    </Frame>
  );
}
