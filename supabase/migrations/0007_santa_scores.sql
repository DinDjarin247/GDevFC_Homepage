-- 0007: KILLING SANTA 이벤트 랭킹 — 가입 없이 누구나 기록을 남기고, 1등은 인증 코드로 본인을 증명한다.
-- Supabase SQL Editor에서 이 파일 내용 전체를 한 번만 실행한다 (다시 실행해도 안전하다).
--
-- 달려라 · 뛰어라 우왕이(0003 · 0005)와 달리 상품이 걸려 있어서, 표에 직접 쓰게 두지 않는다.
--   - 기록은 santa_submit() 으로만 들어간다. 이 함수가 형식 · 합계 · 리플레이 해시 · 마감 · 도배를 검사한다.
--   - 리플레이(입력 기록)는 아무도 읽지 못한다. 운영진이 `npm run santa -- verify` 로 다시 돌려 보고
--     status 를 verified / rejected 로 바꾼다. 상품은 verified 기록 기준이다.
--   - 플레이어는 기기에서 만든 인증 코드의 해시(claim)만 보낸다. 코드를 아는 사람이 그 기록의 주인이다.
--     한 플레이어(코드)의 기록은 가장 높은 것 하나만 랭킹에 나온다.

-- ---------------------------------------------------------------- 표

create table if not exists santa_scores (
  id uuid primary key default gen_random_uuid(),
  -- 공개 플레이어 꼬리표 (인증 코드 해시에서 만든 10자). 같은 기기 = 같은 꼬리표
  player text not null,
  name text not null check (char_length(name) between 1 and 20),
  score integer not null check (score >= 0),
  cleared boolean not null default false,
  stages_cleared smallint not null default 0,
  reached smallint not null default 1,
  play_time real not null default 0,
  version text not null,
  -- 스테이지별 결과 (게임이 보낸 그대로) · 기기 정보
  stages jsonb not null,
  device jsonb,
  replay_hash text not null unique,
  -- pending: 검증 대기 / verified: 리플레이 일치 / review: 운영진 확인 필요 / rejected: 불일치 (랭킹에서 빠짐)
  status text not null default 'pending' check (status in ('pending', 'verified', 'review', 'rejected')),
  verify_note text,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists santa_scores_score_idx on santa_scores (score desc, created_at);
create index if not exists santa_scores_player_idx on santa_scores (player);

-- 리플레이 원문. 공개하면 남의 1등 기록을 베껴 낼 수 있어서 읽기 정책을 두지 않는다
create table if not exists santa_replays (
  score_id uuid primary key references santa_scores (id) on delete cascade,
  replay text not null
);

-- 꼬리표 ↔ 인증 코드 해시. 읽기 정책 없음
create table if not exists santa_owners (
  player text primary key,
  claim_hash text not null unique,
  created_at timestamptz not null default now()
);

-- 도배 방지용 제출 기록 (IP 는 해시로만)
create table if not exists santa_submit_log (
  id bigint generated always as identity primary key,
  ip_hash text,
  player text,
  created_at timestamptz not null default now()
);
create index if not exists santa_submit_log_idx on santa_submit_log (created_at);

-- 이벤트 설정 한 줄. closes_at 이 지나면 제출을 받지 않는다 (null = 마감 없음)
create table if not exists santa_settings (
  id integer primary key check (id = 1),
  closes_at timestamptz
);
insert into santa_settings (id) values (1) on conflict do nothing;

-- 검증된 1등의 비행 경로 (입력은 뺀 것). 게임 안에서 유령 썰매로 보인다
create table if not exists santa_ghost (
  id integer primary key check (id = 1),
  name text not null,
  score integer not null,
  replay text not null,
  updated_at timestamptz not null default now()
);

alter table santa_scores enable row level security;
alter table santa_replays enable row level security;
alter table santa_owners enable row level security;
alter table santa_submit_log enable row level security;
alter table santa_settings enable row level security;
alter table santa_ghost enable row level security;

drop policy if exists "anyone can read santa scores" on santa_scores;
create policy "anyone can read santa scores" on santa_scores for select using (true);
drop policy if exists "anyone can read santa settings" on santa_settings;
create policy "anyone can read santa settings" on santa_settings for select using (true);
drop policy if exists "anyone can read the santa ghost" on santa_ghost;
create policy "anyone can read the santa ghost" on santa_ghost for select using (true);

-- 랭킹: 플레이어마다 가장 높은 기록 하나 (rejected 제외)
create or replace view santa_board with (security_invoker = true) as
select id, player, name, score, cleared, stages_cleared, reached, play_time, status, created_at
from (
  select distinct on (player) *
  from santa_scores
  where status <> 'rejected'
  order by player, score desc, created_at
) best;

-- 권한을 기본값에 맡기지 않고 적어 둔다: 읽기는 랭킹 · 설정 · 유령만, 쓰기는 전부 함수로만
revoke all on santa_scores, santa_replays, santa_owners, santa_submit_log, santa_settings, santa_ghost
  from anon, authenticated;
grant select on santa_scores, santa_settings, santa_ghost, santa_board to anon, authenticated;

-- ---------------------------------------------------------------- 기록 제출

create or replace function santa_submit(p jsonb, p_claim text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closes timestamptz;
  v_name text;
  v_score integer;
  v_sum bigint;
  v_replay text;
  v_hash text;
  v_player text;
  v_owner text;
  v_ip text;
  v_iph text;
  v_best integer;
  v_id uuid;
  v_stored boolean := false;
  v_eff integer;
  v_rank integer;
  v_of integer;
begin
  select closes_at into v_closes from santa_settings where id = 1;
  if v_closes is not null and now() > v_closes then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  if p is null or p_claim is null or p_claim !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'bad');
  end if;
  if coalesce(p ->> 'version', '') <> 'killing-santa/14' then
    return jsonb_build_object('ok', false, 'error', 'version');
  end if;

  -- 이름: 게임의 cleanName 과 같은 규칙으로 다시 정리한다
  v_name := left(btrim(regexp_replace(
    regexp_replace(normalize(coalesce(p ->> 'name', ''), NFC), '[[:cntrl:]<>]', '', 'g'),
    '\s+', ' ', 'g')), 20);
  if v_name = '' then
    return jsonb_build_object('ok', false, 'error', 'name');
  end if;

  -- 점수 = 스테이지 점수의 합
  if coalesce(p ->> 'score', '') !~ '^[0-9]{1,9}$'
     or jsonb_typeof(p -> 'stages') is distinct from 'array'
     or jsonb_array_length(p -> 'stages') not between 1 and 9 then
    return jsonb_build_object('ok', false, 'error', 'bad');
  end if;
  if exists (
    select 1 from jsonb_array_elements(p -> 'stages') s
    where coalesce(s ->> 'score', '') !~ '^[0-9]{1,9}$'
  ) then
    return jsonb_build_object('ok', false, 'error', 'bad');
  end if;
  v_score := (p ->> 'score')::integer;
  select sum((s ->> 'score')::bigint) into v_sum from jsonb_array_elements(p -> 'stages') s;
  if v_sum is distinct from v_score::bigint then
    return jsonb_build_object('ok', false, 'error', 'sum');
  end if;
  if v_score = 0 then
    return jsonb_build_object('ok', false, 'error', 'zero');
  end if;

  -- 리플레이: 9개국 전체가 300~450KB
  v_replay := p ->> 'replay';
  if v_replay is null or length(v_replay) not between 40 and 1500000
     or left(v_replay, 3) not in ('gz:', 'js:') then
    return jsonb_build_object('ok', false, 'error', 'replay');
  end if;
  v_hash := encode(sha256(convert_to(v_replay, 'UTF8')), 'hex');
  if coalesce(p ->> 'replayHash', '') not in ('', v_hash) then
    return jsonb_build_object('ok', false, 'error', 'hash');
  end if;

  v_player := left(encode(sha256(convert_to('santa-tag:' || p_claim, 'UTF8')), 'hex'), 10);

  -- 도배 방지. 학교 와이파이는 여러 명이 한 IP 를 같이 쓰므로 IP 기준은 넉넉하게 둔다
  begin
    v_ip := btrim(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1));
  exception when others then
    v_ip := null;
  end;
  v_iph := case when coalesce(v_ip, '') = '' then null
                else encode(sha256(convert_to('santa-ip:' || v_ip, 'UTF8')), 'hex') end;
  if (select count(*) from santa_submit_log
      where player = v_player and created_at > now() - interval '10 minutes') >= 8
     or (v_iph is not null and (select count(*) from santa_submit_log
      where ip_hash = v_iph and created_at > now() - interval '10 minutes') >= 60)
     or (select count(*) from santa_scores) >= 5000 then
    return jsonb_build_object('ok', false, 'error', 'rate');
  end if;
  insert into santa_submit_log (ip_hash, player) values (v_iph, v_player);
  delete from santa_submit_log where created_at < now() - interval '2 days';

  -- 꼬리표가 다른 코드와 겹치는 일은 사실상 없지만, 겹치면 남의 기록에 얹히지 않게 막는다
  select claim_hash into v_owner from santa_owners where player = v_player;
  if v_owner is null then
    insert into santa_owners (player, claim_hash) values (v_player, p_claim);
  elsif v_owner <> p_claim then
    return jsonb_build_object('ok', false, 'error', 'bad');
  end if;

  select max(score) into v_best from santa_scores where player = v_player and status <> 'rejected';

  if exists (select 1 from santa_scores where replay_hash = v_hash and player <> v_player) then
    -- 남의 기록과 똑같은 리플레이
    return jsonb_build_object('ok', false, 'error', 'bad');
  elsif exists (select 1 from santa_scores where replay_hash = v_hash) then
    -- 같은 기록을 두 번 보낸 경우 (새로고침 · 두 번 누름)
    v_stored := false;
  elsif v_best is null or v_score > v_best then
    insert into santa_scores (player, name, score, cleared, stages_cleared, reached, play_time,
                              version, stages, device, replay_hash)
    values (
      v_player, v_name, v_score,
      coalesce((p ->> 'cleared')::boolean, false),
      least(greatest(coalesce((p ->> 'stagesCleared')::numeric, 0), 0), 9)::smallint,
      least(greatest(coalesce((p ->> 'reached')::numeric, 1), 1), 9)::smallint,
      least(greatest(coalesce((p ->> 'playTime')::numeric, 0), 0), 100000)::real,
      p ->> 'version', p -> 'stages', p -> 'device', v_hash
    )
    returning id into v_id;
    insert into santa_replays (score_id, replay) values (v_id, v_replay);
    -- 더 낮은 미검증 기록은 지운다 (검증된 기록은 새 기록이 탈락할 때를 위해 남긴다)
    delete from santa_scores
    where player = v_player and id <> v_id and status in ('pending', 'review');
    v_stored := true;
  end if;

  -- 순위는 이 플레이어의 최고 기록 기준 (이번 점수가 더 낮으면 기존 기록의 순위)
  v_eff := greatest(v_score, coalesce(v_best, 0));
  -- 점수가 같으면 먼저 등록한 사람이 앞선다 (랭킹 화면의 정렬과 같은 기준)
  select count(*) + 1 into v_rank
  from santa_board b, (select score, created_at from santa_board where player = v_player) me
  where b.score > me.score or (b.score = me.score and b.created_at < me.created_at);
  select count(*) into v_of from santa_board;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'stored', v_stored, 'player', v_player,
    'best', v_eff, 'rank', v_rank, 'of', v_of
  );
exception when others then
  return jsonb_build_object('ok', false, 'error', 'bad');
end;
$$;

revoke all on function santa_submit(jsonb, text) from public;
grant execute on function santa_submit(jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------- 인증 코드 확인

-- 인증 코드를 넣으면 그 코드가 가진 기록과 순위를 돌려준다.
-- 수상자가 코드를 보여 주면 운영진이 홈페이지에서 바로 확인한다.
create or replace function santa_claim_check(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm text;
  v_hash text;
  v_player text;
  v_row record;
  v_rank integer;
  v_of integer;
begin
  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_norm) <> 12 then
    return jsonb_build_object('found', false);
  end if;
  v_hash := encode(sha256(convert_to('santa:' || v_norm, 'UTF8')), 'hex');
  select player into v_player from santa_owners where claim_hash = v_hash;
  if v_player is null then
    return jsonb_build_object('found', false);
  end if;
  select * into v_row from santa_board where player = v_player;
  if v_row.id is null then
    return jsonb_build_object('found', true, 'player', v_player, 'record', null);
  end if;
  select count(*) + 1 into v_rank from santa_board
  where score > v_row.score or (score = v_row.score and created_at < v_row.created_at);
  select count(*) into v_of from santa_board;
  return jsonb_build_object(
    'found', true, 'player', v_player, 'rank', v_rank, 'of', v_of,
    'record', jsonb_build_object(
      'id', v_row.id, 'name', v_row.name, 'score', v_row.score, 'cleared', v_row.cleared,
      'stages_cleared', v_row.stages_cleared, 'status', v_row.status, 'created_at', v_row.created_at
    )
  );
end;
$$;

revoke all on function santa_claim_check(text) from public;
grant execute on function santa_claim_check(text) to anon, authenticated;
