/**
 * KILLING SANTA 플레이 통계 — 어디서 그만두는지, 몇 번 다시 하는지 (supabase/migrations/0008).
 *
 * 게임 파일은 고치지 않는다 (고치면 리플레이 검증이 어긋난다). 같은 도메인의 iframe 이라
 * 게임이 내보내는 메시지와 window.KS 상태를 1초에 한 번 읽기만 한다.
 * 이름 · 인증 코드는 보내지 않는다. 실패해도 조용히 넘어가고 게임 · 랭킹에는 영향이 없다.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const VISITOR_KEY = 'gdevfc_santa_visitor';
const BEAT_SEC = 30;
const MAX_FAILS = 5;

type KsState = {
  stage?: number;
  hp?: number;
  pos?: number[];
  delivered?: number;
  kills?: number;
  score?: number;
  bossPhase?: string;
  bossHp?: number;
  quality?: string;
};
type GameWindow = Window & { KS?: { mode?: string; state?: KsState | null } };
type TrackEvent = { k: string } & Record<string, unknown>;

function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function visitorId() {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved) return { id: saved, back: true };
    const id = uuid();
    localStorage.setItem(VISITOR_KEY, id);
    return { id, back: false };
  } catch {
    return { id: uuid(), back: false };
  }
}

function describe(back: boolean) {
  const ua = navigator.userAgent;
  const q = new URLSearchParams(location.search);
  let ref = '';
  try {
    ref = document.referrer ? new URL(document.referrer).host : '';
  } catch {
    /* 알 수 없는 유입 경로 */
  }
  return {
    touch: matchMedia('(hover: none) and (pointer: coarse)').matches,
    os: /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Mac/.test(ua) ? 'mac' : 'other',
    browser: /KAKAOTALK/i.test(ua) ? 'kakao' : /Instagram/.test(ua) ? 'instagram' : /Whale\//.test(ua) ? 'whale' : /SamsungBrowser/.test(ua) ? 'samsung' : /Edg\//.test(ua) ? 'edge' : /Firefox|FxiOS/.test(ua) ? 'firefox' : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other',
    ref: ref.slice(0, 60),
    from: (q.get('from') ?? '').slice(0, 20),
    back,
    // 자동 시험 · ?test=1 은 통계에서 뺀다
    test: navigator.webdriver === true || q.has('test'),
  };
}

/** 이벤트 페이지가 열려 있는 동안 관찰한다. 돌려주는 함수를 부르면 멈춘다 */
export function startSantaTracking(getFrame: () => HTMLIFrameElement | null): () => void {
  if (!URL_BASE || !KEY) return () => {};
  const session = uuid();
  const visitor = visitorId();
  const info = describe(visitor.back);
  const t0 = performance.now();
  const sec = () => Math.round((performance.now() - t0) / 1000);

  let queue: TrackEvent[] = [];
  let fails = 0;
  let sinceSend = 0;
  let dirty = true; // 열자마자 한 번 보내 방문을 센다
  let frame: HTMLIFrameElement | null = null;
  let mode = '';
  let runs = 0;
  let stage = 0;
  let boss = 'none';
  let stageSec = 0;
  let playSec = 0;
  let frames = 0;
  let fpsSum = 0;
  let fpsN = 0;
  let state: KsState | null = null;

  const add = (k: string, data: Record<string, unknown> = {}) => {
    if (queue.length < 50) queue.push({ k, t: sec(), ...data });
    dirty = true;
  };

  const snapshot = () => ({
    t: sec(),
    mode: frame ? mode || 'loading' : 'cover',
    runs,
    play: playSec,
    fps: fpsN ? Math.round(fpsSum / fpsN) : null,
    ...(state && runs
      ? { stage, sec: stageSec, hp: state.hp, delivered: state.delivered, score: state.score, boss, quality: state.quality }
      : {}),
  });

  const send = () => {
    if (fails >= MAX_FAILS) return;
    const events = queue;
    queue = [];
    dirty = false;
    sinceSend = 0;
    const failed = () => {
      fails++;
      queue = [...events, ...queue].slice(0, 50);
    };
    try {
      fetch(`${URL_BASE}/rest/v1/rpc/santa_track`, {
        method: 'POST',
        keepalive: true, // 창을 닫는 순간에도 나가게
        headers: { 'Content-Type': 'application/json', apikey: KEY },
        body: JSON.stringify({ p_session: session, p_visitor: visitor.id, p_info: info, p_last: snapshot(), p_events: events }),
      }).then((r) => {
        if (r.ok) fails = 0;
        else failed();
      }, failed);
    } catch {
      failed();
    }
  };

  const readGame = () => {
    try {
      const ks = (frame?.contentWindow as GameWindow | null)?.KS;
      return ks ? { mode: ks.mode ?? '', state: ks.state ?? null } : null;
    } catch {
      return null;
    }
  };

  // 게임 창이 새로 열렸는지 (플레이 · 다시 불러오기)
  const syncFrame = () => {
    const el = getFrame();
    if (el === frame) return;
    frame = el;
    mode = '';
    state = null;
    stage = 0;
    if (el) add('play');
  };

  const tick = () => {
    syncFrame();
    const got = frame && readGame();
    if (got) {
      if (got.mode === 'pause' && mode === 'play') add('pause', { stage });
      mode = got.mode;
      if (got.state) state = got.state;
      if (mode === 'play' && got.state) {
        const s = got.state;
        if (runs && s.stage && s.stage !== stage) {
          stage = s.stage;
          stageSec = 0;
          boss = 'none';
          add('stage', { run: runs, stage });
        }
        if (s.bossPhase === 'fight' && boss !== 'fight') add('boss', { run: runs, stage, sec: stageSec, hp: s.hp });
        boss = s.bossPhase ?? 'none';
        if (document.visibilityState === 'visible') {
          stageSec++;
          playSec++;
          fpsSum += frames;
          fpsN++;
        }
      }
    }
    frames = 0;
    sinceSend++;
    // 무언가 일어났으면 5초 안에, 플레이 중이면 30초마다 마지막 상태를 남긴다
    if (document.visibilityState === 'visible' && ((dirty && sinceSend >= 5) || (mode === 'play' && sinceSend >= BEAT_SEC))) send();
  };

  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || !e.source || e.source !== getFrame()?.contentWindow) return;
    syncFrame(); // 1초 점검보다 메시지가 먼저 올 수 있다
    const m = e.data as { type?: string } & Record<string, unknown>;
    if (m?.type === 'killing-santa:ready') {
      // 게임 창 자신의 시계 = 그 창을 열기 시작한 뒤 흐른 시간
      add('ready', { ms: Math.round((e.source as Window).performance.now()) });
    } else if (m?.type === 'killing-santa:runStart') {
      runs++;
      stage = 0;
      boss = 'none';
      add('run', { run: runs });
    } else if (m?.type === 'killing-santa:stageEnd') {
      const s = readGame()?.state ?? state;
      add('stage_end', {
        run: runs,
        stage: m.stage,
        end: m.cleared ? 'clear' : (s?.hp ?? 1) <= 0 ? 'crash' : 'quit',
        sec: stageSec,
        score: m.score,
        total: m.total,
        hp: s?.hp,
        kills: s?.kills,
        delivered: s?.delivered,
        boss: s?.bossPhase,
        bossHp: s?.bossHp,
        pos: s?.pos,
      });
    } else if (m?.type === 'killing-santa:score') {
      add('submit', { run: runs, score: m.score });
    }
  };

  const guard = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
    try {
      f(...a);
    } catch {
      /* 통계 때문에 게임이 멈추면 안 된다 */
    }
  };
  const safeTick = guard(tick);
  const safeMessage = guard(onMessage);
  const leave = guard(() => {
    if (document.visibilityState === 'hidden') send();
  });
  const bye = guard(send);

  let raf = 0;
  const count = () => {
    frames++;
    raf = requestAnimationFrame(count);
  };
  raf = requestAnimationFrame(count);
  const timer = window.setInterval(safeTick, 1000);
  window.addEventListener('message', safeMessage);
  document.addEventListener('visibilitychange', leave);
  window.addEventListener('pagehide', bye);

  return () => {
    cancelAnimationFrame(raf);
    window.clearInterval(timer);
    window.removeEventListener('message', safeMessage);
    document.removeEventListener('visibilitychange', leave);
    window.removeEventListener('pagehide', bye);
    if (sec() >= 1) bye();
  };
}
