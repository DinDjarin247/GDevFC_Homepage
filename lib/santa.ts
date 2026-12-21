import { supabase } from './supabaseClient';

/**
 * KILLING SANTA 이벤트 랭킹 — 브라우저 쪽 도우미.
 *
 * 가입이 없으므로 "누가 이 기록의 주인인가"는 인증 코드로 정한다. 코드는 이 기기에서
 * 만들어 localStorage 에만 두고, 서버에는 해시만 보낸다 (supabase/migrations/0007).
 * 1등이 코드를 보여 주면 운영진이 santa_claim_check 로 맞는지 확인한다.
 */

export type SantaStatus = 'pending' | 'verified' | 'review' | 'rejected';

export type SantaRow = {
  id: string;
  player: string;
  name: string;
  score: number;
  cleared: boolean;
  stages_cleared: number;
  reached: number;
  play_time: number;
  status: SantaStatus;
  created_at: string;
};

export type SantaBoard = {
  rows: SantaRow[];
  total: number;
  closesAt: string | null;
};

export type SantaGhost = { name: string; score: number; replay: string };

export type SantaSubmitResult =
  | { ok: true; id: string | null; stored: boolean; player: string; best: number; rank: number; of: number }
  | { ok: false; error: string };

export type SantaClaim = {
  found: boolean;
  player?: string;
  rank?: number;
  of?: number;
  record?: Pick<SantaRow, 'id' | 'name' | 'score' | 'cleared' | 'stages_cleared' | 'status' | 'created_at'> | null;
};

const CLAIM_KEY = 'gdevfc_santa_claim';
const PLAYER_KEY = 'gdevfc_santa_player';
const NAME_KEY = 'gdevfc_santa_name';
// 헷갈리는 글자(0/O, 1/I/L, U)를 뺀 30자
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const CODE_LEN = 12;

export const BOARD_LIMIT = 100;

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 입력한 코드에서 글자만 남긴다 ("abcd-efgh-jkmn" → "ABCDEFGHJKMN") */
export function normalizeCode(raw: string) {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function formatCode(code: string) {
  return normalizeCode(code).replace(/(.{4})(?=.)/g, '$1-');
}

export function isCode(raw: string) {
  return normalizeCode(raw).length === CODE_LEN;
}

function newCode() {
  const out: string[] = [];
  const buf = new Uint8Array(32);
  while (out.length < CODE_LEN) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      // 30의 배수(240) 미만만 써서 글자마다 확률을 같게 한다
      if (b < 240 && out.length < CODE_LEN) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join('');
}

/** 이 기기의 인증 코드 — 없으면 만든다 */
export function getClaimCode() {
  const s = store();
  const saved = s?.getItem(CLAIM_KEY);
  if (saved && isCode(saved)) return normalizeCode(saved);
  const code = newCode();
  s?.setItem(CLAIM_KEY, code);
  return code;
}

/** 다른 기기에서 쓰던 코드로 바꾼다 */
export function setClaimCode(raw: string) {
  const s = store();
  s?.setItem(CLAIM_KEY, normalizeCode(raw));
  s?.removeItem(PLAYER_KEY);
}

export function getPlayerTag() {
  return store()?.getItem(PLAYER_KEY) ?? null;
}

export function setPlayerTag(tag: string) {
  store()?.setItem(PLAYER_KEY, tag);
}

export function getSavedName() {
  return store()?.getItem(NAME_KEY) ?? '';
}

export function saveName(name: string) {
  store()?.setItem(NAME_KEY, name);
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 서버에 보내는 값. 코드 자체는 기기를 떠나지 않는다 */
export function claimHash(code: string) {
  return sha256Hex(`santa:${normalizeCode(code)}`);
}

export async function fetchBoard(): Promise<SantaBoard | null> {
  const [board, settings] = await Promise.all([
    supabase
      .from('santa_board')
      .select('id, player, name, score, cleared, stages_cleared, reached, play_time, status, created_at', {
        count: 'exact',
      })
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(BOARD_LIMIT),
    supabase.from('santa_settings').select('closes_at').eq('id', 1).maybeSingle(),
  ]);
  if (board.error || !board.data) return null;
  return {
    rows: board.data as SantaRow[],
    total: board.count ?? board.data.length,
    closesAt: (settings.data?.closes_at as string | null | undefined) ?? null,
  };
}

export async function fetchGhost(): Promise<SantaGhost | null> {
  const { data, error } = await supabase
    .from('santa_ghost')
    .select('name, score, replay')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data) return null;
  return data as SantaGhost;
}

/** 게임이 보낸 점수 묶음을 그대로 올린다 */
export async function submitScore(payload: Record<string, unknown>): Promise<SantaSubmitResult> {
  // 선물을 잘못 배달하면 -100점이라 합계가 0 이하가 될 수 있다. 서버는 이런 기록을 받지 않으므로 보내지 않는다
  if (typeof payload.score === 'number' && payload.score <= 0) return { ok: false, error: 'zero' };
  try {
    const hash = await claimHash(getClaimCode());
    const { data, error } = await supabase.rpc('santa_submit', { p: payload, p_claim: hash });
    if (error || !data) return { ok: false, error: 'network' };
    return data as SantaSubmitResult;
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function checkClaim(code: string): Promise<SantaClaim | null> {
  const { data, error } = await supabase.rpc('santa_claim_check', { p_code: normalizeCode(code) });
  if (error || !data) return null;
  return data as SantaClaim;
}

/** 리플레이가 서버 검증과 똑같이 재현되는 브라우저인지 (크롬 계열 엔진) */
export function isChromiumLike() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return false; // iOS 는 어떤 브라우저든 사파리 엔진
  return /Chrome\/|Chromium\//.test(ua);
}
