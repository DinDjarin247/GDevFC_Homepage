import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import CampForm from '@/components/winter/CampForm';
import CampSchedule from '@/components/winter/CampSchedule';
import SnowCanvas from '@/components/winter/SnowCanvas';
import showcase from '@/data/showcase.json';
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
 *
 * 화면 전체가 눈 내리는 밤의 광장이다: 크리스마스 광장 그림(public/winter-camp/bg-night.png, `npm run art` 가
 * 굽는다)을 화면에 꽉 채워 깔고, 그 위로 픽셀 눈이 내린다. 콘텐츠는 넓은 화면에서 두 칸으로 펼치고
 * 휴대폰에서는 한 줄로 쌓는다 (포스터 QR 로 들어오는 사람이 대부분이라 휴대폰이 먼저다).
 * 문구 · 일정 · 마감 · 연락처는 모두 data/winter-camp.json 에 있다.
 */
/** 마감 시각을 한국 날짜 "12.25" 꼴로 — 히어로의 마감 표시가 deadlines 와 어긋나지 않게 */
function dueLabel(iso: string) {
  const d = new Date(iso);
  const part = (type: 'month' | 'day') =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', [type]: '2-digit' }).format(d);
  return `${part('month')}.${part('day')}`;
}

export default function WinterCampPage() {
  const { hero, contact } = camp;
  return (
    <div className={styles.page}>
      {/* 본문 폰트 Pretendard */}
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard-dynamic-subset.css" precedence="default" />
      <div className={styles.bg} aria-hidden="true" />
      <div className={styles.shade} aria-hidden="true" />
      <SnowCanvas className={styles.snow} />

      <header className={styles.topbar}>
        <Link href="/" className={styles.home}>
          <span aria-hidden="true">‹ </span>G DEV. F.C.
        </Link>
        <span className={styles.topHost}>{hero.kicker}</span>
      </header>

      <main className={styles.main}>
        {/* ---------- 히어로: 눈 내리는 광장 위의 게임 대화창 ---------- */}
        <section className={styles.hero} aria-labelledby="camp-title">
          <div className={styles.heroInner}>
            <p className={styles.heroTag}>{hero.tag}</p>
            <h1 id="camp-title" className={styles.heroTitle}>
              {hero.title}
            </h1>
            <p className={styles.heroGoal}>{hero.goal}</p>
            <div className={`${styles.dialog} ${styles.heroDialog}`}>
              <p className={styles.heroCopy}>{hero.copy}</p>
              <ul className={styles.heroChoices}>
                <li>
                  <a href="#apply" className={styles.heroPick}>
                    <span className={styles.choiceCaret} aria-hidden="true">
                      ▶
                    </span>
                    {hero.choices[0]}
                  </a>
                </li>
                <li className={styles.heroSkip} aria-hidden="true">
                  <s>{hero.choices[1]}</s>
                </li>
              </ul>
            </div>
            <div className={styles.heroActions}>
              <a href="#apply" className={styles.cta}>
                <span aria-hidden="true">▶ </span>
                {hero.cta}
              </a>
              <span className={styles.heroDue}>
                기획 ~{dueLabel(camp.deadlines.plan)} ·{' '}
                {camp.deadlines.member === camp.deadlines.marketing
                  ? `팀원·마케팅 ~${dueLabel(camp.deadlines.member)}`
                  : `팀원 ~${dueLabel(camp.deadlines.member)} · 마케팅 ~${dueLabel(camp.deadlines.marketing)}`}
              </span>
            </div>
            <Link href="/showcase" className={styles.teamLink}>
              팀원을 찾는 게임 {showcase.projects.length}개 둘러보기
            </Link>
          </div>
          <a href="#schedule" className={styles.scrollHint} aria-label="일정 보기">
            ▼
          </a>
        </section>

        {/* ---------- 일정: 화면 폭 전체에 가로로 ---------- */}
        <section id="schedule" className={`${styles.panel} ${styles.schedulePanel}`} aria-labelledby="camp-schedule">
          <h2 id="camp-schedule" className={styles.sectionTitle}>
            일정
          </h2>
          <CampSchedule />
        </section>

        {/* ---------- 소개 · 참여 방법 | 신청 폼 ---------- */}
        <div className={styles.columns}>
          <aside className={styles.side}>
            <section className={styles.panel} aria-labelledby="camp-intro">
              <h2 id="camp-intro" className={styles.sectionTitle}>
                캠프 소개
              </h2>
              {camp.intro.map((l) => (
                <p key={l} className={styles.introLine}>
                  {l}
                </p>
              ))}
            </section>
            <section className={styles.panel} aria-labelledby="camp-paths">
              <h2 id="camp-paths" className={styles.sectionTitle}>
                참여 방법
              </h2>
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
          </aside>

          <section id="apply" className={`${styles.panel} ${styles.applyPanel}`} aria-labelledby="camp-apply">
            <h2 id="camp-apply" className={styles.sectionTitle}>
              신청하기
            </h2>
            <CampForm />
          </section>
        </div>

        {/* ---------- 자주 묻는 질문 | 문의 ---------- */}
        <div className={styles.columns}>
          <section className={`${styles.panel} ${styles.faqPanel}`} aria-labelledby="camp-faq">
            <h2 id="camp-faq" className={styles.sectionTitle}>
              자주 묻는 질문
            </h2>
            <div className={styles.faq}>
              {camp.faq.map((f) => (
                <details key={f.q} className={styles.faqItem}>
                  <summary className={styles.faqQ}>{f.q}</summary>
                  <p className={styles.faqA}>{f.a}</p>
                </details>
              ))}
            </div>
          </section>
          <section className={`${styles.panel} ${styles.contactPanel}`} aria-labelledby="camp-contact">
            <h2 id="camp-contact" className={styles.sectionTitle}>
              문의
            </h2>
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
      </main>
    </div>
  );
}
