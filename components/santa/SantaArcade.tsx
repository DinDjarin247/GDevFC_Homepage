'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import santa from '@/data/killing-santa.json';
import result from '@/data/killing-santa-result.json';
import {
  checkClaim,
  fetchBoard,
  fetchGhost,
  formatCode,
  getClaimCode,
  getPlayerTag,
  getSavedName,
  isChromiumLike,
  isCode,
  saveName,
  setClaimCode,
  setPlayerTag,
  submitScore,
  type SantaBoard,
  type SantaClaim,
  type SantaGhost,
  type SantaRow,
} from '@/lib/santa';
import { startSantaTracking } from '@/lib/santaTrack';
import SantaCard, { detectGpu, type Gpu } from './SantaCard';
import SantaCountdown from './SantaCountdown';
import SantaFinal from './SantaFinal';
import styles from '@/app/killing-santa/killing-santa.module.css';

const { labels, status: statusLabels, claim: claimText, check: checkText, messages, event: ev } = santa;

type Phase = 'idle' | 'loading' | 'ready';
type Flash = { rank: number; of: number; stored: boolean; score: number } | null;

const REFRESH_MS = 20000;
const SHORT_LIST = 20;

const num = (n: number) => n.toLocaleString('ko-KR');

function when(iso: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function progress(row: Pick<SantaRow, 'cleared' | 'stages_cleared'>) {
  return row.cleared ? labels.allClear : `${row.stages_cleared} / 9`;
}

function StatusTag({ status }: { status: SantaRow['status'] }) {
  return (
    <span className={`${styles.status} ${styles[`st_${status}`]}`}>
      {status === 'verified' && <span aria-hidden="true">✔ </span>}
      {statusLabels[status]}
    </span>
  );
}

/**
 * KILLING SANTA 이벤트 화면 — 게임(iframe) + 랭킹 + 인증 코드.
 *
 * 게임은 점수를 직접 올리지 않고 부모 창에 메시지로 넘긴다 (패키지의 HANDOFF_RANKING.md).
 * 여기서 그 메시지를 받아 Supabase 에 올리고, 순위와 랭킹을 게임에 돌려준다.
 */
export default function SantaArcade() {
  const [board, setBoard] = useState<SantaBoard | null>(null);
  const [boardState, setBoardState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [phase, setPhase] = useState<Phase>('idle');
  const [run, setRun] = useState(0);
  const [fill, setFill] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const [touchOnly, setTouchOnly] = useState(false);
  const [otherEngine, setOtherEngine] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [gpu, setGpu] = useState<Gpu>('unknown');

  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<SantaBoard | null>(null);
  const ghostRef = useRef<SantaGhost | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchBoard();
    if (next) {
      boardRef.current = next;
      setBoard(next);
      setBoardState('ok');
    } else {
      setBoardState((s) => (s === 'ok' ? 'ok' : 'error'));
    }
    setNow(Date.now());
    return next;
  }, []);

  useEffect(() => {
    setCode(getClaimCode());
    setMe(getPlayerTag());
    setTouchOnly(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    setOtherEngine(!isChromiumLike());
    // 주소 뒤 ?gpu=software 로 느린 브라우저용 카드를 미리 볼 수 있다
    const forced = new URLSearchParams(window.location.search).get('gpu');
    setGpu(forced === 'software' || forced === 'none' || forced === 'hardware' ? forced : detectGpu());
    void refresh();
    void fetchGhost().then((g) => {
      ghostRef.current = g;
    });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // 플레이 통계 (이름 없이) — 게임 · 점수 등록과는 따로 돈다
  useEffect(() => startSantaTracking(() => frameRef.current), []);

  const post = useCallback((message: Record<string, unknown>) => {
    frameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, []);

  const topForGame = useCallback(
    () => (boardRef.current?.rows ?? []).slice(0, 20).map((r) => ({ name: r.name, score: r.score, cleared: r.cleared })),
    [],
  );

  // 랭킹이 바뀌면 게임 안의 "랭킹 보기" · HI SCORE 도 맞춘다
  useEffect(() => {
    if (phase === 'ready' && board) post({ type: 'killing-santa:config', config: { leaderboard: topForGame() } });
  }, [board, phase, post, topForGame]);

  useEffect(() => {
    if (phase === 'idle') return;
    async function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      if (e.source !== frameRef.current?.contentWindow) return;
      const m = e.data as { type?: string } & Record<string, unknown>;
      if (!m || typeof m.type !== 'string') return;

      if (m.type === 'killing-santa:ready') {
        setPhase('ready');
        const ghost = ghostRef.current;
        post({
          type: 'killing-santa:config',
          config: {
            name: getSavedName(),
            arcadeOnly: true,
            targetOrigin: window.location.origin,
            leaderboard: topForGame(),
            ...(ghost ? { ghostReplay: ghost.replay, ghostName: ghost.name } : {}),
          },
        });
      }

      if (m.type === 'killing-santa:score') {
        const { type: _type, ...payload } = m;
        if (typeof payload.name === 'string') saveName(payload.name);
        const res = await submitScore(payload);
        const fresh = await refresh();
        const leaderboard = (fresh?.rows ?? []).slice(0, 20).map((r) => ({ name: r.name, score: r.score, cleared: r.cleared }));
        if (res.ok) {
          setPlayerTag(res.player);
          setMe(res.player);
          setFlash({ rank: res.rank, of: res.of, stored: res.stored, score: res.best });
          post(
            res.stored
              ? { type: 'killing-santa:rank', rank: res.rank, of: res.of, leaderboard }
              : { type: 'killing-santa:rank', message: messages.kept, leaderboard },
          );
        } else {
          const text = (messages as Record<string, string>)[res.error] ?? messages.bad;
          post({ type: 'killing-santa:rank', message: text, leaderboard });
        }
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [phase, post, refresh, topForGame]);

  // 화면 채우기 — iOS 처럼 전체화면 API 가 없는 곳에서도 되도록 CSS 로 덮는다
  useEffect(() => {
    if (!fill) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [fill]);

  const start = useCallback(() => {
    setPhase('loading');
    setRun((n) => n + 1);
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) setFill(true);
  }, []);

  /** 결과 머리의 '계속 플레이하기' — 게임 자리로 내려가 바로 시작한다 */
  const playFromTop = useCallback(() => {
    stageRef.current?.scrollIntoView({ block: 'center' });
    if (phase === 'idle') start();
  }, [phase, start]);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(formatCode(code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* 복사가 막힌 브라우저 — 코드는 화면에 보이므로 그대로 둔다 */
    }
  }, [code]);

  const slowGpu = gpu === 'software' || gpu === 'none';
  const rows = board?.rows ?? [];
  const closesAt = board?.closesAt ?? null;
  // 마감 시각은 DB 설정이 우선, 아직 못 불러왔으면 문구 파일의 예정 시각
  const endsAt = closesAt ?? ev.endsAt;
  const closed = closesAt !== null && now > new Date(closesAt).getTime();
  const myIndex = me ? rows.findIndex((r) => r.player === me) : -1;
  const mine = myIndex >= 0 ? rows[myIndex] : null;
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3, expanded ? rows.length : SHORT_LIST);
  // 개발 서버는 public 폴더의 index.html 을 폴더 주소로 내주지 않는다 (GamePlayer 와 같은 이유)
  const src = `${santa.game.src}${process.env.NODE_ENV === 'development' ? 'index.html' : ''}?mode=arcade`;

  return (
    <div className={styles.wrap}>
      {result.ready ? (
        <SantaFinal onPlay={playFromTop} />
      ) : (
        <>
          <header className={styles.hero}>
            <div className={styles.heroText}>
              <p className={styles.kicker}>
                <span aria-hidden="true">★</span> G DEV. F.C. CHRISTMAS EVENT
              </p>
              <h2 className={styles.title}>{santa.title}</h2>
              <p className={styles.lead}>{santa.lead}</p>
              <div className={styles.prizeTicket}>
                <span className={styles.prizeLabel}>♛ {ev.prize.label}</span>
                <strong className={styles.prizeName}>{ev.prize.name}</strong>
                <strong className={styles.prizeAmount}>{ev.prize.amount}</strong>
                <span className={styles.prizeNote}>{ev.prize.note}</span>
              </div>
              <SantaCountdown endsAt={endsAt} variant="big" />
            </div>
            <div className={styles.champion} aria-live="polite">
              <span className={styles.championLabel}>{labels.nowFirst}</span>
              {rows[0] ? (
                <>
                  <strong className={styles.championName}>{rows[0].name}</strong>
                  <span className={styles.championScore}>{num(rows[0].score)}</span>
                  <StatusTag status={rows[0].status} />
                </>
              ) : (
                <strong className={styles.championEmpty}>{boardState === 'loading' ? '...' : '— — —'}</strong>
              )}
            </div>
          </header>

          <section className={styles.about} aria-label={ev.about.title}>
            <h3 className={styles.aboutTitle}>{ev.about.title}</h3>
            <dl className={styles.aboutList}>
              {ev.about.items.map((item) => (
                <div key={item.k}>
                  <dt>{item.k}</dt>
                  <dd>{item.v}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.contact}>
              {ev.contact.lead} <a href={`mailto:${ev.contact.email}`}>{ev.contact.email}</a>
            </p>
          </section>

          {closed && <p className={styles.closed}>{labels.closed}</p>}
        </>
      )}

      <div className={styles.columns}>
        <section className={styles.gameCol}>
          {slowGpu && <SantaCard gpu={gpu} finished={!!flash} />}

          <div ref={stageRef} className={`${styles.stage} ${fill ? styles.stageFill : ''}`}>
            {phase === 'idle' ? (
              <div className={styles.cover}>
                <span className={styles.coverTitle}>KILLING SANTA</span>
                <button type="button" className={styles.playButton} onClick={start}>
                  <span aria-hidden="true">▶</span> {labels.play}
                </button>
                <span className={styles.coverNote}>
                  {santa.game.size} · {result.ready ? result.coverNote : santa.noSignup}
                </span>
              </div>
            ) : (
              <>
                <iframe
                  key={run}
                  ref={frameRef}
                  className={styles.frame}
                  src={src}
                  title="KILLING SANTA"
                  scrolling="no"
                  allow="fullscreen; autoplay; gamepad"
                  allowFullScreen
                  onLoad={() => frameRef.current?.focus()}
                />
                {phase === 'loading' && (
                  <div className={styles.loading} role="status">
                    <span>{labels.loading}</span>
                    <span className={styles.bar}>
                      <span className={styles.barIdle} />
                    </span>
                  </div>
                )}
                {fill && (
                  <button type="button" className={styles.exitFill} onClick={() => setFill(false)}>
                    ✕ {labels.exitFill}
                  </button>
                )}
              </>
            )}
          </div>

          <div className={styles.toolbar}>
            <button type="button" className={styles.tool} onClick={() => setFill(true)} disabled={phase === 'idle'}>
              ⛶ {labels.fill}
            </button>
            <button type="button" className={styles.tool} onClick={start} disabled={phase === 'idle'}>
              ↻ {labels.reload}
            </button>
            <span className={styles.toolNote}>{santa.controlsNote}</span>
          </div>

          {!slowGpu && <SantaCard gpu={gpu} finished={!!flash} />}

          {otherEngine && <p className={styles.browserNote}>{santa.browserNote}</p>}
          {touchOnly && phase === 'idle' && <p className={styles.browserNote}>폰은 가로로 돌리면 화면이 넓어집니다.</p>}

          {flash && (
            <p className={styles.flash} role="status">
              <strong>
                {flash.stored ? '등록 완료!' : messages.kept} — {labels.myRank} {flash.rank}위 / {flash.of}명 ·{' '}
                {num(flash.score)}점
              </strong>
              <span>아래 인증 코드를 캡처해 두세요. 1등이면 이 코드로 상품을 받습니다.</span>
            </p>
          )}

          <ClaimPanel
            code={code}
            copied={copied}
            onCopy={copy}
            mine={mine}
            myRank={myIndex >= 0 ? myIndex + 1 : null}
            total={board?.total ?? 0}
            highlight={!!flash}
            onRestore={(next, player) => {
              setClaimCode(next);
              setPlayerTag(player);
              setCode(getClaimCode());
              setMe(player);
              setFlash(null);
            }}
          />

          <section className={styles.rules}>
            <h3 className={styles.sectionTitle}>
              <span aria-hidden="true">▸</span> {santa.rules.title}
            </h3>
            <ol>
              {santa.rules.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
            <p className={styles.toolNote}>{santa.statsNote}</p>
          </section>

          <ClaimCheck />
        </section>

        <aside className={styles.boardCol} aria-label={labels.ranking}>
          <div className={styles.boardHead}>
            <h3 className={styles.boardTitle}>{labels.ranking}</h3>
            <span className={styles.boardCount}>
              {board ? `${num(board.total)}${labels.players}` : ''}
            </span>
          </div>
          <div className={styles.boardEvent}>
            {result.ready ? <span>{result.boardClosed}</span> : <SantaCountdown endsAt={endsAt} variant="compact" />}
            <span className={styles.boardPrize}>
              ♛ 1위 · {ev.prize.name} {ev.prize.amount}
            </span>
          </div>

          {mine && (
            <p className={styles.myRank}>
              <span className={styles.meTag}>{labels.me}</span>
              {labels.myRank} <b>{myIndex + 1}위</b> · {num(mine.score)}점 <StatusTag status={mine.status} />
            </p>
          )}

          {boardState === 'error' && <p className={styles.boardEmpty}>{labels.offline}</p>}
          {boardState === 'ok' && rows.length === 0 && <p className={styles.boardEmpty}>{labels.empty}</p>}

          {podium.length > 0 && (
            <ol className={styles.podium}>
              {podium.map((row, i) => (
                <li
                  key={row.id}
                  className={`${styles.podiumRow} ${styles[`place${i + 1}`]} ${row.player === me ? styles.isMe : ''}`}
                >
                  <span className={styles.place}>
                    {i === 0 && (
                      <span className={styles.crown} aria-hidden="true">
                        ♛
                      </span>
                    )}
                    {i + 1}
                  </span>
                  <span className={styles.who}>
                    <strong>{row.name}</strong>
                    <small>
                      {progress(row)} · <StatusTag status={row.status} />
                      {row.player === me && <span className={styles.meTag}>{labels.me}</span>}
                    </small>
                  </span>
                  <span className={styles.score}>{num(row.score)}</span>
                </li>
              ))}
            </ol>
          )}

          {rest.length > 0 && (
            <ol className={styles.list} start={4}>
              {rest.map((row, i) => (
                <li key={row.id} className={`${styles.row} ${row.player === me ? styles.isMe : ''}`}>
                  <span className={styles.rowRank}>{i + 4}</span>
                  <span className={styles.rowName}>
                    {row.name}
                    {row.player === me && <span className={styles.meTag}>{labels.me}</span>}
                  </span>
                  <span className={styles.rowMeta}>
                    <span className={styles.rowProgress}>{progress(row)}</span>
                    <StatusTag status={row.status} />
                  </span>
                  <span className={styles.rowScore}>{num(row.score)}</span>
                </li>
              ))}
            </ol>
          )}

          {rows.length > SHORT_LIST && (
            <button type="button" className={styles.more} onClick={() => setExpanded((v) => !v)}>
              {expanded ? `${labels.less} ▴` : `${labels.more} (${rows.length}) ▾`}
            </button>
          )}

          <p className={styles.legend}>
            {result.ready ? (
              <>
                <StatusTag status="verified" /> {result.legend}
              </>
            ) : (
              <>
                <StatusTag status="verified" /> 운영진이 리플레이를 다시 돌려 점수가 맞는 것을 확인한 기록 ·{' '}
                <StatusTag status="pending" /> 아직 확인 전 · 상품은 <b>검증 완료</b> 기록 기준
              </>
            )}
          </p>
        </aside>
      </div>
    </div>
  );
}

type ClaimPanelProps = {
  code: string;
  copied: boolean;
  onCopy: () => void;
  mine: SantaRow | null;
  myRank: number | null;
  total: number;
  highlight: boolean;
  onRestore: (code: string, player: string) => void;
};

/** 내 인증 코드 — 1등이 본인임을 증명하는 유일한 수단 */
function ClaimPanel({ code, copied, onCopy, mine, myRank, total, highlight, onRestore }: ClaimPanelProps) {
  const [input, setInput] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function restore(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isCode(input)) {
      setNote(claimText.restoreBad);
      return;
    }
    setBusy(true);
    const res = await checkClaim(input);
    setBusy(false);
    if (!res || !res.found || !res.player) {
      setNote(res ? claimText.restoreMissing : checkText.failed);
      return;
    }
    onRestore(input, res.player);
    setInput('');
    setNote(claimText.restoreDone);
  }

  return (
    <section className={`${styles.claim} ${highlight ? styles.claimHot : ''}`}>
      <h3 className={styles.sectionTitle}>
        <span aria-hidden="true">▸</span> {claimText.title}
      </h3>
      <p className={styles.claimLead}>{claimText.lead}</p>
      <div className={styles.codeRow}>
        <code className={styles.code}>{code ? formatCode(code) : '····-····-····'}</code>
        <button type="button" className={styles.tool} onClick={onCopy} disabled={!code}>
          {copied ? claimText.copied : claimText.copy}
        </button>
      </div>
      <p className={styles.claimMine}>
        {mine && myRank ? (
          <>
            이 코드의 기록: <b>{mine.name}</b> · {num(mine.score)}점 · {myRank}위 / {total}명 ·{' '}
            <StatusTag status={mine.status} />
          </>
        ) : (
          claimText.noRecord
        )}
      </p>
      <p className={styles.claimWarn}>{claimText.warn}</p>

      <details className={styles.details}>
        <summary>{claimText.restoreTitle}</summary>
        <p>{claimText.restoreLead}</p>
        <form className={styles.inline} onSubmit={restore}>
          <input
            className={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={claimText.restorePlaceholder}
            aria-label={claimText.restoreTitle}
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
          />
          <button type="submit" className={styles.tool} disabled={busy}>
            {busy ? '...' : claimText.restoreButton}
          </button>
        </form>
        {note && <p className={styles.note}>{note}</p>}
      </details>
    </section>
  );
}

/** 운영진용 — 수상자가 보여 준 코드가 어떤 기록의 것인지 확인한다 */
function ClaimCheck() {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SantaClaim | null>(null);
  const [note, setNote] = useState('');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setResult(null);
    if (!isCode(input)) {
      setNote(claimText.restoreBad);
      return;
    }
    setBusy(true);
    const res = await checkClaim(input);
    setBusy(false);
    if (!res) setNote(checkText.failed);
    else if (!res.found || !res.record) setNote(checkText.missing);
    else {
      setNote('');
      setResult(res);
    }
  }

  return (
    <details className={`${styles.details} ${styles.check}`}>
      <summary>{checkText.title}</summary>
      <p>{checkText.lead}</p>
      <form className={styles.inline} onSubmit={onSubmit}>
        <input
          className={styles.input}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={claimText.restorePlaceholder}
          aria-label={checkText.title}
          autoComplete="off"
          spellCheck={false}
          maxLength={20}
        />
        <button type="submit" className={styles.tool} disabled={busy}>
          {busy ? '...' : checkText.button}
        </button>
      </form>
      {note && <p className={styles.note}>{note}</p>}
      {result?.record && (
        <p className={styles.checkResult}>
          <b>
            {result.rank}위 / {result.of}명
          </b>{' '}
          · {result.record.name} · {num(result.record.score)}점 · {progress(result.record)} ·{' '}
          <StatusTag status={result.record.status} /> · 등록 {when(result.record.created_at)}
        </p>
      )}
    </details>
  );
}
