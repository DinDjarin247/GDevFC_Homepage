-- 0009: H.DSMS (/hdsms) — "지옥 정상화" 게임 시스템 지도
-- Supabase SQL Editor에서 이 파일 내용 전체를 한 번만 실행한다.
-- 원본은 기획자의 바탕화면 앱에 있고, 여기에는 앱이 보낸 지도 한 장만 둔다.
-- 로그인한 회원은 보기만 하고, 바꾸는 것은 관리자만 한다.

create table if not exists hdsms_board (
  id smallint primary key default 1 check (id = 1),
  board jsonb not null check (jsonb_typeof(board) = 'object'),
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table hdsms_board enable row level security;

create policy "hdsms board readable by members"
  on hdsms_board for select to authenticated using (true);
create policy "admin can put the hdsms board"
  on hdsms_board for insert to authenticated
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));
create policy "admin can replace the hdsms board"
  on hdsms_board for update to authenticated
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'));

-- 새 지도를 올리면 보고 있던 화면도 바로 바뀐다
alter publication supabase_realtime add table hdsms_board;
