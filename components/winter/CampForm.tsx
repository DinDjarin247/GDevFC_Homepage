'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import camp from '@/data/winter-camp.json';
import join from '@/data/join.json';
import showcase from '@/data/showcase.json';
import { campNow, marketingOpen, memberOpen, planOpen } from '@/lib/campTime';
import styles from '@/app/winter-camp/winter-camp.module.css';

type CampType = 'plan' | 'member' | 'marketing';
/** 첫 단계 — 게임 개발(기획 제출 · 팀원 참여) 이냐 마케팅이냐 */
type Track = 'dev' | 'marketing';
type Status = 'idle' | 'sending' | 'success' | 'error';

const EMPTY = {
  name: '',
  phone: '',
  email: '',
  affiliation: '',
  message: '',
  consent: false,
  // 기획 제출
  title: '',
  oneLine: '',
  description: '',
  devPlan: '',
  solo: false,
  planRoles: {} as Record<string, number>,
  tools: '',
  docLink: '',
  // 팀원 참여
  /** 쇼케이스에 올라온 팀의 id ('' = 아직 못 정함) */
  team: '',
  memberRoles: [] as string[],
  experience: '',
  portfolio: '',
  hours: '',
  // 마케팅
  mkFields: [] as string[],
  mkExperience: '',
  mkChannels: '',
  mkScope: '',
  mkGames: '',
  // 스팸 방지 (사람은 보지 못하는 칸)
  gotcha: '',
};
type Values = typeof EMPTY;
type Errors = Partial<Record<string, string>>;

const ONE_LINE_MAX = 60;
const { form: F, contact } = camp;

/** 010-1234-5678 꼴로 — 하이픈 · 공백은 있어도 없어도 된다 */
function normalizePhone(raw: string) {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('82')) d = `0${d.slice(2)}`; // +82 10 ...
  if (!/^01[016789]\d{7,8}$/.test(d)) return null;
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isUrl = (s: string) => /^https?:\/\/\S+\.\S+/i.test(s);

/** 유입 경로 (?src=poster 등) — 영문 · 숫자만 20자까지 */
function sourceParam() {
  if (typeof window === 'undefined') return '';
  const s = new URLSearchParams(window.location.search).get('src') ?? '';
  return /^[a-z0-9_-]{1,20}$/i.test(s) ? s.toLowerCase() : '';
}

/** 쇼케이스의 '이 팀에 지원하기' 로 들어오면 (?team=parasite) 그 팀을 골라 둔다 */
function teamParam() {
  const id = new URLSearchParams(window.location.search).get('team');
  return showcase.projects.some((p) => p.id === id) ? id! : '';
}

/** 한 칸 — 이름표 · 필수 표시 · 도움말 · 오류 (렌더 함수 밖에 두어야 입력할 때 칸이 다시 만들어지지 않는다) */
function Field({ k, label, req, hint, error, children }: { k: string; label: string; req?: boolean; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className={styles.field} data-invalid={error ? 'true' : undefined}>
      <span className={styles.label}>
        {label}
        {req ? <em className={styles.req}> *</em> : <span className={styles.opt}> (선택)</span>}
      </span>
      {hint && <span className={styles.hint}>{hint}</span>}
      {children}
      {error && (
        <p className={styles.fieldError} id={`err-${k}`}>
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 겨울캠프 신청 폼 — 먼저 게임 개발 / 마케팅을 고르고, 개발이면 기획 제출(팀장) / 팀원 참여를 한 번 더 고른다.
 * 정적 사이트라 서버가 없으므로 지원하기 · 주간줴줴 제출과 같은 Formspree 폼으로 보내고,
 * 메일 제목 `[윈터캠프] {유형} {이름}` 으로 구분한다. email 칸이 곧 답장 주소가 된다.
 * 마감은 방문자 브라우저 시각으로 판단한다 (lib/campTime.ts).
 */
export default function CampForm() {
  const [now, setNow] = useState<Date | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [type, setType] = useState<CampType | null>(null);
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [sentType, setSentType] = useState<CampType>('plan');
  const formRef = useRef<HTMLFormElement>(null);

  // 마감 여부는 마운트 뒤에 정한다 (정적 HTML 은 빌드 시각을 모른다)
  useEffect(() => {
    const at = campNow();
    setNow(at);
    // 포스터 QR 프리셋 (?src=marketer 등, data/winter-camp.json 의 form.presets) — 고른 채로 보여 줄 뿐,
    // 신청자가 유형 · 역할을 바꿀 수 있다. 그 유형이 이미 마감이면 아무것도 고르지 않는다.
    const preset = (F.presets as Record<string, { type: CampType; memberRoles?: string[] }>)[sourceParam()];
    const open = { plan: planOpen, member: memberOpen, marketing: marketingOpen };
    if (preset && open[preset.type](at)) {
      setTrack(preset.type === 'marketing' ? 'marketing' : 'dev');
      setType(preset.type);
      if (preset.memberRoles) setValues((s) => ({ ...s, memberRoles: preset.memberRoles! }));
    }
    const team = teamParam();
    if (team) setValues((s) => ({ ...s, team }));
    // 참여 방법 카드(#apply-plan · #apply-member)를 누르면 그 유형을 골라 둔다
    const fromHash = () => {
      const h = window.location.hash;
      if (h === '#apply-plan' || h === '#apply-member') setTrack('dev');
      if (h === '#apply-plan') setType('plan');
      if (h === '#apply-member') setType('member');
      if (h === '#apply-marketing') {
        setTrack('marketing');
        setType('marketing');
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const canPlan = now ? planOpen(now) : true;
  const canMember = now ? memberOpen(now) : true;
  const canMarketing = now ? marketingOpen(now) : true;
  const canDev = canPlan || canMember;
  // 기획 마감 뒤에 기획을 골라 둔 상태면 풀어 준다
  useEffect(() => {
    if (!canPlan && type === 'plan') setType(null);
    if (!canMember && type === 'member') setType(null);
    if (!canMarketing && type === 'marketing') {
      setType(null);
      setTrack(null);
    }
  }, [canPlan, canMember, canMarketing, type]);

  const set = <K extends keyof Values>(key: K, v: Values[K]) => {
    setValues((s) => ({ ...s, [key]: v }));
    if (errors[key as string]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const text = (key: keyof Values) => (e: { target: { value: string } }) => set(key, e.target.value as never);

  function validate(): Errors {
    const e: Errors = {};
    const v = values;
    if (!track) e.type = '게임 개발과 마케팅 중 하나를 골라 주세요.';
    else if (!type) e.type = '기획 제출과 팀원 참여 중 하나를 골라 주세요.';
    if (!v.name.trim()) e.name = '이름을 적어 주세요.';
    if (!v.phone.trim()) e.phone = '연락처를 적어 주세요.';
    else if (!normalizePhone(v.phone)) e.phone = '010-0000-0000 형식으로 적어 주세요.';
    if (!v.email.trim()) e.email = '이메일을 적어 주세요.';
    else if (!isEmail(v.email.trim())) e.email = '이메일 주소 형식이 맞지 않아요.';
    if (type === 'plan') {
      if (!v.title.trim()) e.title = '게임 제목을 적어 주세요. 가제여도 괜찮아요.';
      if (!v.oneLine.trim()) e.oneLine = '한 줄 소개를 적어 주세요.';
      else if (v.oneLine.trim().length > ONE_LINE_MAX) e.oneLine = `${ONE_LINE_MAX}자 이내로 줄여 주세요.`;
      if (!v.description.trim()) e.description = '어떤 게임인지 적어 주세요.';
      if (!v.devPlan.trim()) e.devPlan = '2월 말까지 어디까지 만들지 적어 주세요.';
      if (!v.solo && Object.keys(v.planRoles).length === 0) e.planRoles = '필요한 인원을 고르거나 "없음"을 골라 주세요.';
      if (v.docLink.trim() && !isUrl(v.docLink.trim())) e.docLink = 'https:// 로 시작하는 주소를 넣어 주세요.';
    }
    if (type === 'member') {
      if (v.memberRoles.length === 0) e.memberRoles = '희망 역할을 하나 이상 골라 주세요.';
      if (!v.experience.trim()) e.experience = '경험이나 써 본 툴을 적어 주세요. "처음이에요"도 괜찮아요.';
      if (v.portfolio.trim() && !isUrl(v.portfolio.trim())) e.portfolio = 'https:// 로 시작하는 주소를 넣어 주세요.';
    }
    if (type === 'marketing') {
      if (v.mkFields.length === 0) e.mkFields = '관심 있는 일을 하나 이상 골라 주세요.';
      if (!v.mkExperience.trim()) e.mkExperience = '경험이나 써 본 툴을 적어 주세요. "처음이에요"도 괜찮아요.';
    }
    if (!v.consent) e.consent = '개인정보 수집 · 이용에 동의해야 신청할 수 있어요.';
    return e;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      // 첫 번째로 틀린 칸으로 데려간다
      const first = formRef.current?.querySelector<HTMLElement>('[data-invalid="true"]');
      first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      first?.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true });
      return;
    }
    if (!type) return;
    const v = values;
    const label = type === 'plan' ? '기획 제출' : type === 'member' ? '팀원 참여' : '마케팅';
    const p = new FormData();
    // Formspree 예약 필드 — 메일 제목, 답장 주소, 스팸 함정
    p.append('_subject', `${F.subjectPrefix} ${label} ${v.name.trim()}`);
    p.append('email', v.email.trim());
    p.append('_replyto', v.email.trim());
    p.append('_gotcha', v.gotcha);
    p.append('신청 유형', type === 'plan' ? '게임 개발 · 기획 제출 (팀장)' : type === 'member' ? '게임 개발 · 팀원 참여' : '마케팅');
    p.append('이름', v.name.trim());
    p.append('연락처', normalizePhone(v.phone) ?? v.phone.trim());
    p.append('소속', v.affiliation.trim() || '-');
    if (type === 'plan') {
      p.append('게임 제목', v.title.trim());
      p.append('한 줄 소개', v.oneLine.trim());
      p.append('게임 설명', v.description.trim());
      p.append('겨울방학 개발 계획', v.devPlan.trim());
      p.append('필요한 인원', v.solo ? '없음 (혼자 만든다)' : Object.entries(v.planRoles).map(([r, n]) => `${r} ${n}명`).join(', '));
      p.append('엔진 · 툴', v.tools.trim() || '-');
      p.append('기획서 링크', v.docLink.trim() || '-');
    } else if (type === 'marketing') {
      p.append('관심 있는 일', F.marketingFields.filter((r) => v.mkFields.includes(r)).join(', '));
      p.append('경험 · 사용 툴', v.mkExperience.trim());
      p.append('운영 채널 · 포트폴리오', v.mkChannels.trim() || '-');
      p.append('맡고 싶은 범위', v.mkScope || '-');
      p.append('좋아하는 게임 · 장르', v.mkGames.trim() || '-');
      p.append('참여 가능 시간', v.hours || '-');
    } else {
      p.append('지원할 팀', showcase.projects.find((t) => t.id === v.team)?.title ?? '아직 못 정함');
      // 누른 순서가 아니라 보기 순서대로
      p.append('희망 역할', F.memberRoles.filter((r) => v.memberRoles.includes(r)).join(', '));
      p.append('경험 · 사용 툴', v.experience.trim());
      p.append('포트폴리오', v.portfolio.trim() || '-');
      p.append('참여 가능 시간', v.hours || '-');
    }
    p.append('하고 싶은 말', v.message.trim() || '-');
    p.append('유입 경로', sourceParam() || '-');
    p.append('개인정보 수집 · 이용 동의', '동의함');

    setStatus('sending');
    try {
      const res = await fetch(join.formspreeEndpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: p });
      if (!res.ok) throw new Error(`Formspree ${res.status}`);
      setSentType(type);
      setValues(EMPTY);
      setType(null);
      setTrack(null);
      setStatus('success');
      document.getElementById('apply')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      setStatus('error');
    }
  }

  /* ---------- 화면 ---------- */

  const contactLine = (
    <p className={styles.formContact}>
      문의 <a href={`tel:${contact.phone}`}>{contact.phone}</a> (전화 · 문자)
      {contact.discord && (
        <>
          {' · '}
          <a href={contact.discord} target="_blank" rel="noopener noreferrer">
            디스코드
          </a>
        </>
      )}
    </p>
  );

  if (!canMember && !canMarketing && !canPlan) {
    return (
      <div className={styles.dialog} role="status">
        <p className={styles.closedTitle}>{F.closed}</p>
        {contactLine}
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className={styles.dialog} role="status">
        <p className={styles.doneTitle}>
          <span aria-hidden="true">▶ </span>
          {F.done[sentType]}
        </p>
        {contactLine}
        <button type="button" className={styles.ghostButton} onClick={() => setStatus('idle')}>
          다른 신청 하기
        </button>
      </div>
    );
  }

  const err = (k: string) =>
    errors[k] ? (
      <p className={styles.fieldError} id={`err-${k}`}>
        {errors[k]}
      </p>
    ) : null;
  const input = (k: keyof Values, o: { type?: string; placeholder?: string; inputMode?: 'tel' | 'email' | 'url' | 'text'; autoComplete?: string; maxLength?: number } = {}) => (
    <input
      className={styles.input}
      type={o.type ?? 'text'}
      value={values[k] as string}
      onChange={text(k)}
      placeholder={o.placeholder}
      inputMode={o.inputMode}
      autoComplete={o.autoComplete ?? 'off'}
      maxLength={o.maxLength}
      aria-invalid={errors[k] ? true : undefined}
      aria-describedby={errors[k] ? `err-${k}` : undefined}
    />
  );
  const area = (k: keyof Values, placeholder: string, rows = 4) => (
    <textarea
      className={styles.textarea}
      value={values[k] as string}
      onChange={text(k)}
      placeholder={placeholder}
      rows={rows}
      aria-invalid={errors[k] ? true : undefined}
      aria-describedby={errors[k] ? `err-${k}` : undefined}
    />
  );

  const clearTypeError = () => errors.type && setErrors((e) => ({ ...e, type: undefined }));
  const pickTrack = (t: Track) => {
    if (t === 'marketing' ? !canMarketing : !canDev) return;
    setTrack(t);
    // 마케팅은 갈래가 곧 유형이다. 개발은 기획 · 팀원 중 하나를 더 고른다
    if (t === 'marketing') setType('marketing');
    else if (type === 'marketing') setType(null);
    clearTypeError();
  };
  const choose = (t: CampType) => {
    if ((t === 'plan' && !canPlan) || (t === 'member' && !canMember)) return;
    setType(t);
    clearTypeError();
  };

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
      <span id="apply-plan" className={styles.anchor} />
      <span id="apply-member" className={styles.anchor} />

      <span id="apply-marketing" className={styles.anchor} />

      {/* 신청 유형 — 포스터의 대화창 선택지 모양. 먼저 개발/마케팅, 개발이면 기획/팀원을 한 번 더 */}
      <div className={`${styles.dialog} ${styles.choiceBox}`} data-invalid={errors.type ? 'true' : undefined}>
        <p className={styles.choiceQ}>어떻게 참여할까요?</p>
        <div role="radiogroup" aria-label="참여 분야" className={styles.choiceList}>
          {F.tracks.map((tr) => {
            const t = tr.id as Track;
            const disabled = t === 'marketing' ? !canMarketing : !canDev;
            const on = track === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                className={`${styles.choice} ${on ? styles.choiceOn : ''}`}
                onClick={() => pickTrack(t)}
              >
                <span className={styles.choiceCaret} aria-hidden="true">
                  ▶
                </span>
                <span className={styles.choiceText}>
                  {tr.label}
                  <span className={styles.choiceSub}>{disabled ? F.trackClosed : tr.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        {track === 'dev' && (
          <>
            <p className={`${styles.choiceQ} ${styles.choiceQSub}`}>게임 개발엔 어떻게?</p>
            <div role="radiogroup" aria-label="게임 개발 참여 방식" className={styles.choiceList}>
              {camp.paths
                .filter((p) => p.type !== 'marketing')
                .map((p) => {
                  const t = p.type as CampType;
                  const disabled = (t === 'plan' && !canPlan) || (t === 'member' && !canMember);
                  const on = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={disabled}
                      className={`${styles.choice} ${on ? styles.choiceOn : ''}`}
                      onClick={() => choose(t)}
                    >
                      <span className={styles.choiceCaret} aria-hidden="true">
                        ▶
                      </span>
                      <span className={styles.choiceText}>
                        {p.label}
                        <span className={styles.choiceSub}>
                          {p.role} · {p.due}
                        </span>
                      </span>
                    </button>
                  );
                })}
            </div>
            {!canPlan && <p className={styles.notice}>{F.planClosed}</p>}
          </>
        )}
        {err('type')}
      </div>

      {type && (
        <>
          <fieldset className={`${styles.group} ${styles.groupGrid}`}>
            <legend className={styles.legend}>기본 정보</legend>
            <Field k="name" error={errors.name} label="이름" req>
              {input('name', { placeholder: '홍길동', autoComplete: 'name' })}
            </Field>
            <Field k="phone" error={errors.phone} label="연락처" req>
              {input('phone', { type: 'tel', placeholder: '010-0000-0000', inputMode: 'tel', autoComplete: 'tel' })}
            </Field>
            <Field k="email" error={errors.email} label="이메일" req hint="운영진 답장이 이 주소로 가요.">
              {input('email', { type: 'email', placeholder: 'example@email.com', inputMode: 'email', autoComplete: 'email' })}
            </Field>
            <Field k="affiliation" error={errors.affiliation} label="소속" hint="예: 충북대 소프트웨어학부, G Dev. F.C. / 없으면 비워도 돼요.">
              {input('affiliation', { placeholder: '학교 · 학과 · 동아리' })}
            </Field>
          </fieldset>

          {type === 'plan' ? (
            <fieldset className={styles.group}>
              <legend className={styles.legend}>기획</legend>
              <p className={styles.groupNote}>양식은 없어요. 아는 만큼만 편하게 적어 주세요.</p>
              <Field k="title" error={errors.title} label="게임 제목 (가제)" req>
                {input('title', { placeholder: '예: 새벽의 타자기' })}
              </Field>
              <Field k="oneLine" error={errors.oneLine} label="한 줄 소개" req>
                {input('oneLine', { placeholder: '어떤 게임인지 한 문장으로', maxLength: ONE_LINE_MAX + 20 })}
                <span className={`${styles.counter} ${values.oneLine.trim().length > ONE_LINE_MAX ? styles.counterOver : ''}`}>
                  {values.oneLine.trim().length}/{ONE_LINE_MAX}
                </span>
              </Field>
              <Field k="description" error={errors.description} label="게임 설명" req hint="장르, 어떻게 노는 게임인지">
                {area('description', '예: 타자를 쳐서 몰려오는 단어 괴물을 막는 디펜스 게임. 문장을 완성하면 필살기가 나가요.')}
              </Field>
              <Field k="devPlan" error={errors.devPlan} label="겨울방학 개발 계획" req hint="2월 말까지 어디까지 만들지">
                {area('devPlan', '예: 1월까지 스테이지 3개와 보스 1개, 2월에 타이틀 화면과 사운드까지.')}
              </Field>
              <Field k="planRoles" error={errors.planRoles} label="필요한 인원" req hint="함께할 사람이 필요한 역할과 인원 수를 골라 주세요.">
                <div className={styles.roleGrid}>
                  {F.planRoles.map((r) => {
                    const n = values.planRoles[r];
                    const on = n !== undefined && !values.solo;
                    return (
                      <div key={r} className={`${styles.roleItem} ${on ? styles.roleOn : ''}`}>
                        <label className={styles.check}>
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={values.solo}
                            onChange={(e) => {
                              const next = { ...values.planRoles };
                              if (e.target.checked) next[r] = 1;
                              else delete next[r];
                              set('planRoles', next);
                            }}
                          />
                          <span>{r}</span>
                        </label>
                        {on && (
                          <span className={styles.stepper}>
                            <button type="button" aria-label={`${r} 인원 줄이기`} onClick={() => set('planRoles', { ...values.planRoles, [r]: Math.max(1, n - 1) })}>
                              −
                            </button>
                            <span aria-live="polite">{n}명</span>
                            <button type="button" aria-label={`${r} 인원 늘리기`} onClick={() => set('planRoles', { ...values.planRoles, [r]: Math.min(9, n + 1) })}>
                              +
                            </button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                  <label className={`${styles.roleItem} ${styles.check} ${values.solo ? styles.roleOn : ''}`}>
                    <input type="checkbox" checked={values.solo} onChange={(e) => set('solo', e.target.checked)} />
                    <span>없음 (혼자 만들어요)</span>
                  </label>
                </div>
              </Field>
              <Field k="tools" error={errors.tools} label="사용할 엔진 · 툴">
                {input('tools', { placeholder: 'Unity, Godot, 미정 등' })}
              </Field>
              <Field k="docLink" error={errors.docLink} label="기획서 링크" hint="따로 만든 기획서가 있으면 구글 드라이브 · 노션 링크로. 파일 첨부는 받지 않아요.">
                {input('docLink', { type: 'url', placeholder: 'https://', inputMode: 'url' })}
              </Field>
            </fieldset>
          ) : type === 'marketing' ? (
            <fieldset className={styles.group}>
              <legend className={styles.legend}>마케팅</legend>
              <p className={styles.groupNote}>잘 몰라도 괜찮아요. 해 보고 싶은 것만 골라 주세요.</p>
              <Field k="mkFields" error={errors.mkFields} label="관심 있는 일" req hint={F.marketingFieldsHint}>
                <div className={styles.roleGrid}>
                  {F.marketingFields.map((r) => {
                    const on = values.mkFields.includes(r);
                    return (
                      <label key={r} className={`${styles.roleItem} ${styles.check} ${on ? styles.roleOn : ''}`}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => set('mkFields', e.target.checked ? [...values.mkFields, r] : values.mkFields.filter((x) => x !== r))}
                        />
                        <span>{r}</span>
                      </label>
                    );
                  })}
                </div>
              </Field>
              <Field k="mkExperience" error={errors.mkExperience} label="경험 · 사용 툴" req hint={'"처음이에요"도 괜찮아요.'}>
                {input('mkExperience', { placeholder: '예: 처음이에요 / 인스타 계정 운영, 캔바 · 캡컷' })}
              </Field>
              <Field k="mkChannels" error={errors.mkChannels} label="운영 중인 채널 · 포트폴리오" hint="인스타 · 유튜브 · 블로그 계정이나 만든 콘텐츠 링크">
                {input('mkChannels', { placeholder: '예: 인스타 @계정, https://...' })}
              </Field>
              <Field k="mkScope" error={errors.mkScope} label="맡고 싶은 범위" hint="한 팀의 게임을 맡을지, 캠프 전체를 알릴지">
                <div className={styles.roleGrid}>
                  {F.marketingScopes.map((h) => (
                    <label key={h} className={`${styles.roleItem} ${styles.check} ${values.mkScope === h ? styles.roleOn : ''}`}>
                      <input type="radio" name="mkScope" checked={values.mkScope === h} onChange={() => set('mkScope', h)} />
                      <span>{h}</span>
                    </label>
                  ))}
                </div>
              </Field>
              <Field k="mkGames" error={errors.mkGames} label="좋아하는 게임 · 장르" hint="어떤 게임을 알리고 싶은지 팀을 이을 때 참고해요.">
                {input('mkGames', { placeholder: '예: 스타듀 밸리 같은 힐링 게임, 로그라이크' })}
              </Field>
              <Field k="hours" error={errors.hours} label="참여 가능 시간">
                <div className={styles.roleGrid}>
                  {F.hours.map((h) => (
                    <label key={h} className={`${styles.roleItem} ${styles.check} ${values.hours === h ? styles.roleOn : ''}`}>
                      <input type="radio" name="hours" checked={values.hours === h} onChange={() => set('hours', h)} />
                      <span>{h}</span>
                    </label>
                  ))}
                </div>
              </Field>
            </fieldset>
          ) : (
            <fieldset className={styles.group}>
              <legend className={styles.legend}>참여</legend>
              <Field k="team" label="지원할 팀">
                <select className={styles.input} aria-label="지원할 팀" value={values.team} onChange={text('team')}>
                  <option value="">아직 못 정했어요</option>
                  {showcase.projects.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <a href="/showcase/" className={styles.teamLink}>
                  팀별 기획 둘러보기
                </a>
              </Field>
              <Field k="memberRoles" error={errors.memberRoles} label="희망 역할" req hint="여러 개 골라도 돼요.">
                <div className={styles.roleGrid}>
                  {F.memberRoles.map((r) => {
                    const on = values.memberRoles.includes(r);
                    return (
                      <label key={r} className={`${styles.roleItem} ${styles.check} ${on ? styles.roleOn : ''}`}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => set('memberRoles', e.target.checked ? [...values.memberRoles, r] : values.memberRoles.filter((x) => x !== r))}
                        />
                        <span>{r}</span>
                      </label>
                    );
                  })}
                </div>
              </Field>
              <Field k="experience" error={errors.experience} label="경험 · 사용 툴" req hint={'"처음이에요"도 괜찮아요.'}>
                {input('experience', { placeholder: '예: 처음이에요 / Unity 조금, 포토샵' })}
              </Field>
              <Field k="portfolio" error={errors.portfolio} label="포트폴리오 링크">
                {input('portfolio', { type: 'url', placeholder: 'https://', inputMode: 'url' })}
              </Field>
              <Field k="hours" error={errors.hours} label="참여 가능 시간">
                <div className={styles.roleGrid}>
                  {F.hours.map((h) => (
                    <label key={h} className={`${styles.roleItem} ${styles.check} ${values.hours === h ? styles.roleOn : ''}`}>
                      <input type="radio" name="hours" checked={values.hours === h} onChange={() => set('hours', h)} />
                      <span>{h}</span>
                    </label>
                  ))}
                </div>
              </Field>
            </fieldset>
          )}

          <fieldset className={styles.group}>
            <legend className={styles.legend}>마지막으로</legend>
            <Field k="message" error={errors.message} label="하고 싶은 말">
              {area('message', '궁금한 점, 하고 싶은 장르, 같이 하고 싶은 사람 등', 3)}
            </Field>
            {/* 사람에게는 보이지 않는 칸 — 채워져 오면 Formspree 가 스팸으로 버린다 */}
            <label className={styles.gotcha} aria-hidden="true">
              이 칸은 비워 두세요
              <input tabIndex={-1} autoComplete="off" value={values.gotcha} onChange={text('gotcha')} />
            </label>
            <div className={styles.consentBox} data-invalid={errors.consent ? 'true' : undefined}>
              <p className={styles.consentText}>{F.consent}</p>
              <p className={styles.consentText}>{F.age}</p>
              <label className={styles.check}>
                <input type="checkbox" checked={values.consent} onChange={(e) => set('consent', e.target.checked)} aria-invalid={errors.consent ? true : undefined} />
                <span>
                  개인정보 수집 · 이용에 동의합니다 <em className={styles.req}>*</em>
                </span>
              </label>
              {err('consent')}
            </div>
          </fieldset>

          {Object.values(errors).some(Boolean) && <p className={styles.formError}>빠진 칸이나 형식이 맞지 않는 칸이 있어요. 빨간 안내를 확인해 주세요.</p>}
          {status === 'error' && <p className={styles.formError}>{F.sendError}</p>}

          <button type="submit" className={styles.submit} disabled={status === 'sending'}>
            <span aria-hidden="true">▶ </span>
            {status === 'sending' ? '보내는 중…' : `${type === 'plan' ? '기획' : type === 'member' ? '팀원' : '마케팅'} 신청 보내기`}
          </button>
          {contactLine}
        </>
      )}
    </form>
  );
}
