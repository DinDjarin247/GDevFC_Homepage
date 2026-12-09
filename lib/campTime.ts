import camp from '@/data/winter-camp.json';

/**
 * 겨울캠프 페이지의 "지금" — 정적 사이트라 마감 여부를 방문자 브라우저의 시각으로 판단한다.
 *
 * 주소에 ?now=2026-12-20 (또는 2026-12-20T10:00) 을 붙이면 그 시각인 것처럼 보여 준다.
 * 마감 화면을 미리 확인하는 용도다. 날짜만 쓰면 한국 시각 정오로 본다.
 */
export function campNow(search?: string): Date {
  const raw = new URLSearchParams(search ?? (typeof window !== 'undefined' ? window.location.search : '')).get('now');
  if (raw) {
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00+09:00` : /[+-]\d{2}:?\d{2}$|Z$/.test(raw) ? raw : `${raw}+09:00`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

/** 신청 마감 — data/winter-camp.json 의 deadlines 한 곳에서만 바꾼다 */
export const PLAN_DEADLINE = new Date(camp.deadlines.plan);
export const MEMBER_DEADLINE = new Date(camp.deadlines.member);
export const MARKETING_DEADLINE = new Date(camp.deadlines.marketing);

export const planOpen = (now: Date) => now.getTime() <= PLAN_DEADLINE.getTime();
export const memberOpen = (now: Date) => now.getTime() <= MEMBER_DEADLINE.getTime();
export const marketingOpen = (now: Date) => now.getTime() <= MARKETING_DEADLINE.getTime();

/** 일정표에서 지금 진행 중인 단계 — 아직 끝나지 않은 첫 단계 (모두 끝났으면 -1) */
export function activeStage(now: Date): number {
  return camp.schedule.findIndex((s) => now.getTime() <= new Date(`${s.end}T23:59:59+09:00`).getTime());
}
