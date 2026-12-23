// KILLING SANTA 이벤트 운영 도구 — 기록 검증 · 마감 · 수상 확인.
//
// 준비: .env.script.local 에 SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (회원 스크립트와 같은 파일).
//       PC 에 크롬이나 엣지가 깔려 있어야 한다 (다른 경로면 CHROME=... 으로 지정).
//
//   npm run santa -- verify            검증 대기 기록을 점수 높은 순으로 다시 돌려 보고 판정한다 (기본 30개)
//   npm run santa -- verify --limit 5  위에서 5개만
//   npm run santa -- verify --recheck  '확인 필요' 기록도 다시 본다
//   npm run santa -- board             지금 랭킹 (검증 상태 · 기록 id 포함)
//   npm run santa -- claim <코드>      인증 코드가 어떤 기록의 것인지
//   npm run santa -- approve <id>      '확인 필요' 기록을 손으로 통과시킨다
//   npm run santa -- reject <id> [이유] 기록을 탈락시킨다 (랭킹에서 빠진다)
//   npm run santa -- close 2026-12-31T23:59:59+09:00   마감 시각을 정한다 (그 뒤로는 제출이 안 된다)
//   npm run santa -- open              마감을 없앤다
//   npm run santa -- stats             플레이 통계: 어디서 그만두는지 · 몇 번 다시 하는지 (0008)
//   npm run santa -- file <payload.json> [...]   DB 없이 파일만 검증 (시험용)
//
// 판정: 리플레이를 같은 게임 파일로 다시 돌린 점수가 제출 점수와 같으면 verified.
// 다르면 크롬 계열에서 낸 기록은 rejected, 사파리 · 파이어폭스는 계산 오차로 어긋날 수 있어 review 로 둔다.

import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

loadEnv({ path: '.env.script.local' });

// Node 20 이하에는 전역 WebSocket 이 없어 supabase-js 가 생성자에서 죽는다 (generate-members.mjs 와 같은 이유)
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class {};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME_HTML = path.join(ROOT, 'public', 'wgg-builds', 'killing-santa', 'index.html');
const GAME_VERSION = 'killing-santa/14';

const [cmd = 'help', ...args] = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('.env.script.local 에 SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 가 필요합니다.');
    process.exit(2);
  }
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function must({ data, error }, what) {
  if (error) {
    console.error(`${what} 실패: ${error.message}`);
    if (/santa_/.test(error.message)) console.error('supabase/migrations/0007_santa_scores.sql 을 실행했는지 확인하세요.');
    process.exit(2);
  }
  return data;
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    console.error('크롬이나 엣지를 찾지 못했습니다. CHROME=실행파일경로 로 알려 주세요.');
    process.exit(2);
  }
  return found;
}

/** 게임을 창 없이 띄워 두고 리플레이를 하나씩 다시 돌린다 */
async function openVerifier() {
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({
    headless: 'new',
    executablePath: findChrome(),
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540 });
  await page.goto(pathToFileURL(GAME_HTML).href);
  await page.waitForFunction(
    () => typeof window.KillingSantaVerify === 'function' && window.KS && window.KS.mode === 'title',
    { timeout: 120000 },
  );
  return {
    run: (replay) => page.evaluate((r) => window.KillingSantaVerify(r), replay),
    close: () => browser.close(),
  };
}

const isChromium = (ua = '') => /Chrome\/|Chromium\//.test(ua) && !/iPhone|iPad|iPod/.test(ua);

/** 다시 돌린 결과 → 판정 */
function judge(res, score, ua) {
  if (res && res.ok && res.simulatedTotal === score && res.claimedTotal === score && res.game === GAME_VERSION) {
    return { status: 'verified', note: `일치 ${score}` };
  }
  const first = (res?.stages ?? []).find((s) => !s.match);
  const where = first ? `스테이지 ${first.id}, ${first.divergedAtStep ?? '?'}번째 스텝부터` : '';
  const note = `불일치: 제출 ${score} / 리플레이 기록 ${res?.claimedTotal} / 다시 돌린 값 ${res?.simulatedTotal} ${where}`.trim();
  // 리플레이 안의 점수 자체가 다르거나 버전이 다르면 브라우저 오차가 아니다
  if (!res || res.claimedTotal !== score || res.game !== GAME_VERSION) return { status: 'rejected', note };
  return { status: isChromium(ua) ? 'rejected' : 'review', note };
}

function decodeReplay(str) {
  const data = Buffer.from(str.slice(3), 'base64');
  return JSON.parse((str.startsWith('gz:') ? zlib.gunzipSync(data) : data).toString('utf8'));
}

/** 검증된 1등의 비행 경로만 남겨 공개 표에 둔다 (입력은 빼므로 베껴서 제출할 수 없다) */
async function updateGhost(supabase) {
  const top = must(
    await supabase
      .from('santa_board')
      .select('id, name, score')
      .eq('status', 'verified')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(1),
    '1등 조회',
  )[0];
  if (!top) return;
  const current = must(await supabase.from('santa_ghost').select('name, score').eq('id', 1).maybeSingle(), '유령 조회');
  if (current && current.score === top.score && current.name === top.name) return;
  const row = must(await supabase.from('santa_replays').select('replay').eq('score_id', top.id).maybeSingle(), '리플레이 조회');
  if (!row) return;
  const full = decodeReplay(row.replay);
  const slim = {
    v: full.v,
    game: full.game,
    total: full.total,
    cleared: full.cleared,
    stages: full.stages.map((s) => ({ id: s.id, ghost: s.ghost })),
  };
  const replay = 'gz:' + zlib.gzipSync(Buffer.from(JSON.stringify(slim))).toString('base64');
  must(
    await supabase
      .from('santa_ghost')
      .upsert({ id: 1, name: top.name, score: top.score, replay, updated_at: new Date().toISOString() })
      .select('id'),
    '유령 저장',
  );
  console.log(`유령 썰매 갱신: ${top.name} ${top.score.toLocaleString()}점`);
}

const STATUS = { verified: '검증 완료', pending: '검증 대기', review: '확인 필요', rejected: '탈락' };
const kst = (iso) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });

async function printBoard(supabase, limit = 20) {
  const rows = must(
    await supabase
      .from('santa_board')
      .select('id, player, name, score, cleared, stages_cleared, status, created_at')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(limit),
    '랭킹 조회',
  );
  if (!rows.length) return console.log('아직 기록이 없습니다.');
  rows.forEach((r, i) => {
    console.log(
      `${String(i + 1).padStart(3)}  ${String(r.score).padStart(9)}  ${STATUS[r.status].padEnd(6)}  ${r.cleared ? '올클' : `${r.stages_cleared}/9 `}  ${r.name}  (${kst(r.created_at)})  id=${r.id}`,
    );
  });
  const best = rows.find((r) => r.status === 'verified');
  console.log(best ? `\n검증 완료 기준 1등: ${best.name} ${best.score.toLocaleString()}점` : '\n검증 완료 기록이 아직 없습니다.');
}

/** 표 전체를 읽는다 (한 번에 1000줄까지만 오므로 나눠서) */
async function readAll(supabase, table, columns, key) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await supabase.from(table).select(columns).order(key).range(from, from + 999), `${table} 조회`);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

/** 원자료(세션 · 이벤트)에서 보고서를 만든다 */
function buildStats(allSessions, allEvents) {
  const lines = [];
  const say = (s = '') => lines.push(s);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');
  const median = (list) => {
    const v = list.filter((x) => typeof x === 'number').sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  };
  const mmss = (sec) => (sec === null ? '-' : `${Math.floor(sec / 60)}분 ${Math.round(sec % 60)}초`);
  const count = (list, f) => {
    const m = new Map();
    for (const x of list) m.set(f(x), (m.get(f(x)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };

  const sessions = allSessions.filter((s) => !s.info?.test);
  const by = new Map(sessions.map((s) => [s.id, []]));
  for (const e of allEvents) by.get(e.session)?.push(e);
  const has = (s, k) => by.get(s.id).some((e) => e.kind === k);
  const people = (list) => new Set(list.map((s) => s.visitor)).size;

  say(`■ 방문 ${sessions.length}회 · ${people(sessions)}명 (시험용 ${allSessions.length - sessions.length}회 제외)`);
  if (!sessions.length) return lines.join('\n');

  say('\n■ 어디까지 갔나 (사람 수)');
  const all = people(sessions);
  let prev = all;
  const step = (label, list) => {
    const n = people(list);
    say(`  ${label.padEnd(16)} ${String(n).padStart(5)}명   전체의 ${pct(n, all).padStart(4)}   앞 단계의 ${pct(n, prev).padStart(4)}`);
    prev = n;
  };
  step('페이지 방문', sessions);
  step('플레이 누름', sessions.filter((s) => has(s, 'play')));
  step('게임 불러옴', sessions.filter((s) => has(s, 'ready')));
  step('도전 시작', sessions.filter((s) => has(s, 'run')));
  step('끝까지 한 판', sessions.filter((s) => has(s, 'stage_end')));
  step('점수 등록 누름', sessions.filter((s) => has(s, 'submit')));

  // 한 판 = 세션 + 판 번호
  const runs = [];
  for (const s of sessions) {
    const map = new Map();
    for (const e of by.get(s.id)) {
      const n = e.data?.run;
      if (!n || e.kind === 'submit') continue;
      if (!map.has(n)) map.set(n, { s, n, stages: new Set(), boss: new Set(), ends: [] });
      const r = map.get(n);
      if (e.kind === 'stage') r.stages.add(e.data.stage);
      if (e.kind === 'boss') r.boss.add(e.data.stage);
      if (e.kind === 'stage_end') {
        r.stages.add(e.data.stage);
        r.ends.push(e.data);
      }
    }
    runs.push(...map.values());
  }

  say('\n■ 재도전');
  const perVisitor = new Map();
  for (const r of runs) perVisitor.set(r.s.visitor, (perVisitor.get(r.s.visitor) ?? 0) + 1);
  const n = [...perVisitor.values()];
  if (n.length) {
    say(`  한 사람당 평균 ${(runs.length / n.length).toFixed(1)}판 · 중앙값 ${median(n)}판 · 최다 ${Math.max(...n)}판`);
    say(`  1판만 ${n.filter((x) => x === 1).length}명 · 2~3판 ${n.filter((x) => x > 1 && x < 4).length}명 · 4~9판 ${n.filter((x) => x > 3 && x < 10).length}명 · 10판 이상 ${n.filter((x) => x > 9).length}명`);
  }
  const days = new Map();
  for (const s of sessions) days.set(s.visitor, (days.get(s.visitor) ?? new Set()).add(kst(s.started_at).split(' ').slice(0, 3).join('')));
  say(`  다른 날 다시 온 사람 ${[...days.values()].filter((d) => d.size > 1).length}명`);

  say('\n■ 스테이지별 (판 수) — 이탈 = 끝을 못 보고 창을 닫거나 새로고침');
  say('  스테이지  도착   돌파   격추(보스전)  포기   이탈   격추까지  돌파까지');
  for (let id = 1; id <= 9; id++) {
    const here = runs.filter((r) => r.stages.has(id));
    if (!here.length) continue;
    const ends = here.map((r) => r.ends.find((e) => e.stage === id)).filter(Boolean);
    const crash = ends.filter((e) => e.end === 'crash');
    const clear = ends.filter((e) => e.end === 'clear');
    const quit = ends.filter((e) => e.end === 'quit');
    const inBoss = crash.filter((e) => e.boss && e.boss !== 'none').length;
    say(
      `  ${String(id).padStart(4)}     ${String(here.length).padStart(4)}  ${pct(clear.length, here.length).padStart(5)}  ${String(crash.length).padStart(5)} (${inBoss})     ${String(quit.length).padStart(4)}   ${String(here.length - ends.length).padStart(4)}   ${mmss(median(crash.map((e) => e.sec)))}   ${mmss(median(clear.map((e) => e.sec)))}`,
    );
  }

  say('\n■ 마지막 모습 (창을 닫을 때, 방문 수)');
  const where = { cover: '플레이 누르기 전', loading: '불러오는 중', title: '타이틀', versus: '스테이지 소개 화면', play: '비행 중', pause: '일시정지', gameover: '격추 직후', arcadeEnd: '결과 화면', result: '스테이지 돌파 화면' };
  for (const [k, c] of count(sessions, (s) => s.last?.mode ?? 'cover')) say(`  ${(where[k] ?? k).padEnd(14)} ${c}`);
  say(`  플레이한 방문의 순수 비행 시간: 중앙값 ${mmss(median(sessions.filter((s) => s.last?.play > 0).map((s) => s.last.play)))}`);

  say('\n■ 기기 (방문 수 · 도전 시작 비율 · fps 중앙값)');
  for (const f of ['os', 'browser']) {
    for (const [k, c] of count(sessions, (s) => s.info?.[f] ?? '?')) {
      const list = sessions.filter((s) => (s.info?.[f] ?? '?') === k);
      say(`  ${String(k).padEnd(10)} ${String(c).padStart(5)}   ${pct(list.filter((s) => has(s, 'run')).length, c).padStart(4)}   ${median(list.map((s) => s.last?.fps)) ?? '-'}fps`);
    }
  }
  const load = allEvents.filter((e) => e.kind === 'ready' && by.has(e.session)).map((e) => e.data?.ms);
  if (load.length) say(`  게임 불러오기 중앙값 ${(median(load) / 1000).toFixed(1)}초`);
  say('\n■ 유입 (방문 수)');
  for (const [k, c] of count(sessions, (s) => s.info?.from || s.info?.ref || '직접 · QR · 앱').slice(0, 10)) say(`  ${String(c).padStart(5)}  ${k}`);
  return lines.join('\n');
}

async function printStats(supabase) {
  const sessions = await readAll(supabase, 'santa_play_sessions', 'id, visitor, info, last, started_at, last_at', 'num');
  const events = await readAll(supabase, 'santa_play_events', 'id, session, kind, data, created_at', 'id');
  console.log(buildStats(sessions, events));
  // 원자료도 남긴다 (scripts/output 은 git 에 올라가지 않는다)
  const out = path.join(ROOT, 'scripts', 'output', 'santa-play-stats.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ sessions, events }));
  console.log(`\n원자료: ${path.relative(ROOT, out)}`);
}

async function main() {
  if (cmd === 'file') {
    const inputs = args.filter((a) => !a.startsWith('--'));
    if (!inputs.length) return console.error('usage: npm run santa -- file <payload.json> [...]');
    const verifier = await openVerifier();
    let failed = 0;
    try {
      for (const input of inputs) {
        const payload = JSON.parse(fs.readFileSync(input, 'utf8'));
        const res = await verifier.run(payload.replay);
        const verdict = judge(res, payload.score, payload.device?.ua ?? 'Chrome/');
        if (verdict.status !== 'verified') failed++;
        console.log(`${STATUS[verdict.status]}  ${String(payload.score).padStart(9)}  ${payload.name ?? path.basename(input)}  — ${verdict.note}`);
      }
    } finally {
      await verifier.close();
    }
    process.exitCode = failed ? 1 : 0;
    return;
  }

  if (cmd === 'verify') {
    const supabase = db();
    const statuses = flag('recheck') ? ['pending', 'review'] : ['pending'];
    const limit = Number(option('limit', '30')) || 30;
    const rows = must(
      await supabase
        .from('santa_scores')
        .select('id, name, score, device, status')
        .in('status', statuses)
        .order('score', { ascending: false })
        .limit(limit),
      '대기 기록 조회',
    );
    if (!rows.length) console.log('검증할 기록이 없습니다.');
    else {
      const verifier = await openVerifier();
      try {
        for (const row of rows) {
          const rep = must(await supabase.from('santa_replays').select('replay').eq('score_id', row.id).maybeSingle(), '리플레이 조회');
          let verdict;
          if (!rep) verdict = { status: 'rejected', note: '리플레이 없음' };
          else {
            try {
              verdict = judge(await verifier.run(rep.replay), row.score, row.device?.ua);
            } catch (e) {
              verdict = { status: 'review', note: `검증 중 오류: ${String(e.message ?? e).slice(0, 200)}` };
            }
          }
          must(
            await supabase
              .from('santa_scores')
              .update({ status: verdict.status, verify_note: verdict.note, verified_at: new Date().toISOString() })
              .eq('id', row.id)
              .select('id'),
            '판정 저장',
          );
          console.log(`${STATUS[verdict.status]}  ${String(row.score).padStart(9)}  ${row.name}  — ${verdict.note}`);
        }
      } finally {
        await verifier.close();
      }
    }
    await updateGhost(supabase);
    console.log('');
    await printBoard(supabase, 10);
    return;
  }

  if (cmd === 'stats') return printStats(db());

  if (cmd === 'board') return printBoard(db(), Number(option('limit', '20')) || 20);

  if (cmd === 'claim') {
    const code = args[0];
    if (!code) return console.error('usage: npm run santa -- claim <코드>');
    const res = must(await db().rpc('santa_claim_check', { p_code: code }), '코드 확인');
    if (!res.found || !res.record) return console.log('이 코드로 등록된 기록이 없습니다.');
    const r = res.record;
    return console.log(`${res.rank}위 / ${res.of}명  ${r.name}  ${r.score.toLocaleString()}점  ${STATUS[r.status]}  (${kst(r.created_at)})  id=${r.id}`);
  }

  if (cmd === 'approve' || cmd === 'reject') {
    const id = args[0];
    if (!id) return console.error(`usage: npm run santa -- ${cmd} <id>`);
    const supabase = db();
    const status = cmd === 'approve' ? 'verified' : 'rejected';
    const note = args.slice(1).join(' ') || (cmd === 'approve' ? '운영진 확인' : '운영진 탈락 처리');
    const rows = must(
      await supabase
        .from('santa_scores')
        .update({ status, verify_note: note, verified_at: new Date().toISOString() })
        .eq('id', id)
        .select('name, score'),
      '판정 저장',
    );
    if (!rows.length) return console.log('그 id 의 기록이 없습니다.');
    console.log(`${STATUS[status]}: ${rows[0].name} ${rows[0].score.toLocaleString()}점`);
    return updateGhost(supabase);
  }

  if (cmd === 'close' || cmd === 'open') {
    let closesAt = null;
    if (cmd === 'close') {
      const at = new Date(args[0] ?? '');
      if (Number.isNaN(at.getTime())) return console.error('usage: npm run santa -- close 2026-12-31T23:59:59+09:00');
      closesAt = at.toISOString();
    }
    must(await db().from('santa_settings').update({ closes_at: closesAt }).eq('id', 1).select('id'), '마감 저장');
    return console.log(closesAt ? `마감: ${kst(closesAt)} (한국 시각)` : '마감을 없앴습니다.');
  }

  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 18).join('\n'));
}

await main();
