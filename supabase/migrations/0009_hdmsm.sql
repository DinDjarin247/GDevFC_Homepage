-- 0009: H.DMSM (/hdmsm) — "지옥 정상화" 게임 시스템 지도와 회의 안건
-- Supabase SQL Editor에서 이 파일 내용 전체를 한 번만 실행한다.
-- 로그인한 회원만 읽고 쓴다. 첫 지도는 실행 뒤 /hdmsm 화면의 버튼으로 깐다 (data/hdmsm.json).

-- ---------- 게임 시스템 ----------

create table if not exists hdmsm_systems (
  id text primary key check (char_length(id) between 1 and 40),
  zone text not null check (char_length(zone) <= 40),
  name text not null check (char_length(name) between 1 and 40),
  status text not null default 'idea' check (status in ('idea', 'plan', 'dev', 'done')),
  decided boolean not null default false,
  owner text not null default '' check (char_length(owner) <= 40),
  descr text not null default '' check (char_length(descr) <= 2000),
  parts jsonb not null default '[]'::jsonb check (jsonb_typeof(parts) = 'array'),
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),
  x integer not null default 0,
  y integer not null default 0,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table hdmsm_systems enable row level security;

create policy "hdmsm systems readable by members"
  on hdmsm_systems for select to authenticated using (true);
create policy "members can add hdmsm systems"
  on hdmsm_systems for insert to authenticated with check (updated_by = auth.uid());
create policy "members can edit hdmsm systems"
  on hdmsm_systems for update to authenticated using (true) with check (updated_by = auth.uid());
create policy "members can delete hdmsm systems"
  on hdmsm_systems for delete to authenticated using (true);

-- ---------- 의견 · 안건 ----------

create table if not exists hdmsm_notes (
  id uuid primary key default gen_random_uuid(),
  system_id text not null references hdmsm_systems(id) on delete cascade,
  kind text not null check (kind in ('opinion', 'support', 'detail', 'question')),
  body text not null check (char_length(body) between 1 and 2000),
  author_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  conclusion text check (char_length(conclusion) <= 2000)
);

create index if not exists hdmsm_notes_system_idx on hdmsm_notes (system_id);

alter table hdmsm_notes enable row level security;

create policy "hdmsm notes readable by members"
  on hdmsm_notes for select to authenticated using (true);
create policy "members can write their own hdmsm notes"
  on hdmsm_notes for insert to authenticated with check (author_id = auth.uid());
create policy "members can close hdmsm notes"
  on hdmsm_notes for update to authenticated using (true) with check (true);
create policy "authors and admin can delete hdmsm notes"
  on hdmsm_notes for delete to authenticated
  using (
    author_id = auth.uid()
    or exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );

-- 안건은 누구나 닫을 수 있지만, 남이 쓴 글과 작성자는 고칠 수 없다
revoke update on hdmsm_notes from anon, authenticated;
grant update (closed_at, conclusion) on hdmsm_notes to authenticated;

-- ---------- 실시간 ----------
-- 한 사람이 고치면 다른 사람 화면도 바로 바뀐다

alter publication supabase_realtime add table hdmsm_systems, hdmsm_notes;

-- 접속자 표시와 "회의 진행"(같은 시스템을 함께 보기)은 회원만 들어오는 채널을 쓴다
create policy "members can listen to hdmsm meeting"
  on realtime.messages for select to authenticated
  using (realtime.topic() = 'hdmsm-meet');
create policy "members can speak in hdmsm meeting"
  on realtime.messages for insert to authenticated
  with check (realtime.topic() = 'hdmsm-meet');
