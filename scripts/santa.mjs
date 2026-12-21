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

  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 17).join('\n'));
}

await main();
