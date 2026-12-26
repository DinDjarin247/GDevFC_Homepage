# H.DMSM (Hell Dev Status Monitoring System)

"지옥 정상화" 팀이 게임 시스템 전체를 지도로 보며 회의하는 화면입니다. 주소는 `/hdmsm/` 이고 회원 로그인이 필요합니다.
첫 화면은 게임을 구역 카드로만 보여 줍니다. 구역을 누르면 그 안의 시스템이, 시스템을 누르면 옆에 내용이 열립니다.
입력칸은 **고치기** 를 켜야 나오고, 시스템 추가, 전체 연결도, 배치 옮기기, 회의 진행은 **더보기** 에 있습니다.

화면은 Supabase 를 직접 모르고 `lib/hdmsm/store.ts` 의 `Store` 만 씁니다. 그래서 다른 저장소로 바꿔도 화면은 그대로입니다.

## 켜는 방법

1. Supabase SQL Editor 에서 `supabase/migrations/0009_hdmsm.sql` 전체를 한 번 실행합니다.
2. 로그인하고 `/hdmsm/` 에서 **첫 지도 깔기** 를 누릅니다. `data/hdmsm.json` 의 시스템과 안건이 들어갑니다.

환경 변수는 홈페이지가 이미 쓰는 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` 그대로입니다.
SQL 을 실행하기 전에는 그 브라우저에만 저장되는 연습용으로 열립니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/hdmsm/page.tsx` | 주소, 로그인 문, 프레임 |
| `components/hdmsm/HdmsmLive.tsx` | 회원 정보와 Supabase 를 화면에 잇기 |
| `components/hdmsm/Hdmsm.tsx` | 화면 전체: 구역 옮겨 다니기, 찾기, 안건, 함께 보기 |
| `components/hdmsm/ZoneHome.tsx` | 첫 화면: 구역 카드 |
| `components/hdmsm/SystemMap.tsx` | 지도: 밀기, 확대, 배치 옮기기, 연결선 |
| `components/hdmsm/SystemDetail.tsx` · `NoteItem.tsx` | 시스템 하나의 내용, 의견과 안건 |
| `components/hdmsm/UpdatePanel.tsx` · `lib/hdmsm/tidy.ts` | <업데이트>: Claude 의 정리와 되돌리기. 바탕화면 앱(`tools/hdmsm-app`)에서만 켜집니다 |
| `lib/hdmsm/model.ts` | 자료 모양, 상태와 의견 종류, "디테일 부족" 기준 |
| `lib/hdmsm/supabaseStore.ts` | 읽기, 쓰기, 실시간 |
| `data/hdmsm.json` | 구역(이름, 소개, 그림)과 첫 지도. 지도를 깐 뒤에는 구역만 여기서 읽습니다 |

## 권한

- 로그인한 회원은 누구나 시스템을 더하고 고치고 지웁니다. 로그인하지 않으면 아무것도 보이지 않습니다.
- 안건은 누구나 결론을 적어 닫을 수 있습니다. 남이 쓴 글은 고칠 수 없고, 삭제는 작성자와 관리자만 합니다.
- 접속자 표시와 회의 진행은 회원 전용 실시간 채널 `hdmsm-meet` 를 씁니다.

## 알아 둘 것

- 세부 항목과 연결은 시스템마다 한 덩어리로 저장합니다. 두 사람이 같은 시스템의 세부 항목을 같은 순간에 고치면 나중 것이 남습니다.
- 홈페이지의 다른 화면에서 들어오는 링크는 아직 없습니다. 팀 페이지(`/camp/hell`)에 다는 것을 권합니다.
