/** data/*.json 의 스키마 정의 */

export type Mode = {
  id: string;
  no: string;
  label: string;
  /** locked 슬롯은 href 가 없다 */
  href: string | null;
  /** public/ 기준 경로. null 이면 내장 픽셀 스프라이트로 대체된다. */
  image: string | null;
  sprite: string;
  alt: string;
  /** true 면 실루엣 + "COMING SOON" 만 보여주고 진입은 막는다 */
  locked?: boolean;
};

export type ShowcaseSlot = {
  id: string;
  /** null 이면 NO DATA 슬롯으로 렌더링된다. */
  title: string | null;
  summary: string | null;
  genre: string | null;
  period: string | null;
  image: string | null;
};

export type JoinField = {
  name: string;
  label: string;
  type: string;
  placeholder: string;
  required: boolean;
  options?: string[];
};

/** 주간줴줴 — 게임을 어떻게 내보일지 */
export type WeeklyPlay =
  | {
      type: 'web';
      /** public/ 기준 빌드 폴더 — 끝을 "/" 로 맺는다 (index.html 을 적으면 Vercel 에서 404) */
      src: string;
      /** CSS aspect-ratio 값 (예: "16 / 9") */
      aspect: string;
      /** false 면 터치 기기에서 "PC 전용" 안내를 띄운다 */
      mobile: boolean;
      /** 페이지형 게임(메뉴가 세로로 긴 경우)은 iframe 스크롤을 허용한다 */
      scroll?: boolean;
    }
  | { type: 'download'; file: string; size: string; run: string }
  /** 홈페이지에 직접 만든 게임 — iframe 이 아니라 그 페이지로 바로 보낸다 (리더보드 등 자체 화면이 있다) */
  | { type: 'page'; href: string; /** 목록의 꼬리표를 "미니게임" 대신 다른 말로 (예: "이벤트 · 랭킹전") */ label?: string }
  | { type: 'soon'; note: string };

export type WeeklyGame = {
  id: string;
  title: string;
  creator: string;
  stage: 'proto' | 'alpha' | 'beta';
  engine: string;
  genre: string;
  tagline: string;
  description: string;
  controls: { key: string; action: string }[];
  /** 한 문단으로 모자란 게임을 위한 단계별 "플레이 방법" (없어도 된다) */
  guide?: {
    steps: { title: string; text: string; points?: string[] }[];
    /** 단계 아래에 덧붙이는 한 줄 (패배 조건 등) */
    note?: string;
  };
  thumbnail: string | null;
  play: WeeklyPlay;
};
