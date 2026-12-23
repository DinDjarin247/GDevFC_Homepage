-- 0008: KILLING SANTA 플레이 통계 — 어디서 그만두는지, 몇 번 다시 하는지 (다음 게임 개발용).
-- Supabase SQL Editor에서 이 파일 내용 전체를 한 번만 실행한다 (다시 실행해도 안전하다).
--
-- 랭킹(0007)과는 완전히 따로다. 이름 · 인증 코드 · IP 는 받지 않고, 기기에서 만든 무작위 번호만 쓴다.
-- 표는 아무도 읽지 못하고 santa_track() 으로 쌓기만 한다. 운영진은 `npm run santa -- stats` 로 본다.

-- 페이지를 한 번 연 것 = 한 줄. 플레이 중에는 30초마다 마지막 상태를 덮어쓴다
create table if not exists santa_play_sessions (
  num bigint generated always as identity unique,
  id uuid primary key,
  visitor uuid not null,
  info jsonb,
  last jsonb,
  n_events integer not null default 0,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);

create table if not exists santa_play_events (
  id bigint generated always as identity primary key,
  session uuid not null references santa_play_sessions (id) on delete cascade,
  kind text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists santa_play_events_session_idx on santa_play_events (session);

alter table santa_play_sessions enable row level security;
alter table santa_play_events enable row level security;
revoke all on santa_play_sessions, santa_play_events from anon, authenticated;

create or replace function santa_track(p_session uuid, p_visitor uuid, p_info jsonb, p_last jsonb, p_events jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
  v_add integer;
begin
  if p_session is null or p_visitor is null
     or length(coalesce(p_info::text, '')) > 1000
     or length(coalesce(p_last::text, '')) > 1000
     or jsonb_typeof(p_events) is distinct from 'array'
     or jsonb_array_length(p_events) > 50
     or length(p_events::text) > 20000 then
    return;
  end if;

  select n_events into v_n from santa_play_sessions where id = p_session and visitor = p_visitor;
  if v_n is null then
    -- 누가 장난으로 채워도 DB 용량을 넘기지 않게 전체 상한을 둔다
    if coalesce((select max(num) from santa_play_sessions), 0) > 50000 then return; end if;
    insert into santa_play_sessions (id, visitor, info) values (p_session, p_visitor, p_info)
    on conflict (id) do nothing;
    if not found then return; end if;
    v_n := 0;
  end if;

  v_add := 0;
  if v_n < 500 and coalesce((select max(id) from santa_play_events), 0) < 300000 then
    insert into santa_play_events (session, kind, data)
    select p_session, e ->> 'k', e - 'k'
    from jsonb_array_elements(p_events) with ordinality as t(e, n)
    where e ->> 'k' in ('play', 'ready', 'run', 'stage', 'boss', 'stage_end', 'pause', 'submit')
    order by n;
    get diagnostics v_add = row_count;
  end if;

  update santa_play_sessions
  set last = coalesce(p_last, last), last_at = now(), n_events = n_events + v_add
  where id = p_session;
exception when others then
  return;
end;
$$;

revoke all on function santa_track(uuid, uuid, jsonb, jsonb, jsonb) from public;
grant execute on function santa_track(uuid, uuid, jsonb, jsonb, jsonb) to anon, authenticated;
