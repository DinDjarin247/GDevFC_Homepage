# H.DSMS (Hell Dev Status Monitoring System)

"지옥 정상화" 게임 시스템 전체를 지도로 보는 화면입니다. 주소는 `/hdsms/` 이고 회원 로그인이 필요합니다.

- **원본은 기획자의 바탕화면 앱**(`tools/hdsms-app`)에 있습니다. 고치기, 안건, <업데이트>는 앱에서만 합니다.
- **홈페이지는 보기 전용**입니다. 앱의 "홈페이지로 보내기"에서 복사한 지도를 관리자가 붙여 넣으면 모두에게 보입니다.
- 회의는 디스코드에서 합니다.

첫 화면은 게임을 구역 카드로만 보여 줍니다. 구역을 누르면 그 안의 시스템이, 시스템을 누르면 옆에 내용이 열립니다.

## 켜는 방법

1. Supabase SQL Editor 에서 `supabase/migrations/0009_hdsms.sql` 전체를 한 번 실행합니다.
2. 앱에서 더보기 > 홈페이지로 보내기 > 지도 복사하기를 누릅니다.
3. 관리자로 로그인해 `/hdsms/` 에 붙여 넣고 올리기를 누릅니다. 다음부터는 더보기 > 앱 지도 올리기에 있습니다.

환경 변수는 홈페이지가 이미 쓰는 것 그대로입니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `app/hdsms/page.tsx` | 주소, 로그인 문, 프레임 |
| `components/hdsms/HdsmsLive.tsx` | 회원 정보와 Supabase 를 화면에 잇기 |
| `components/hdsms/Hdsms.tsx` | 화면 전체: 구역 옮겨 다니기, 찾기, 안건. 저장소에 `edit` 가 없으면 보기 전용 |
| `components/hdsms/ZoneHome.tsx` | 첫 화면: 구역 카드 |
| `components/hdsms/SystemMap.tsx` | 지도: 밀기, 확대, 배치 옮기기, 연결선 |
| `components/hdsms/SystemDetail.tsx` · `NoteItem.tsx` | 시스템 하나의 내용, 의견과 안건 |
| `components/hdsms/SendPanel.tsx` · `lib/hdsms/transfer.ts` | 앱에서 복사하고 홈페이지에 붙여 넣기 |
| `components/hdsms/UpdatePanel.tsx` · `lib/hdsms/tidy.ts` | <업데이트>: Claude 의 정리와 되돌리기 (앱 전용) |
| `components/hdsms/Ledger.tsx` · `lib/hdsms/ledger.ts` | 지옥 장부: 악마, 형벌 조합, 죄인, 시설 재료 찾아보기 (앱 전용) |
| `lib/hdsms/model.ts` · `store.ts` | 자료 모양, 화면이 아는 저장소의 모양 |
| `lib/hdsms/supabaseStore.ts` | 홈페이지의 읽기와 올리기 |
| `data/hdsms.json` | 구역(이름, 소개, 그림)과 앱의 첫 지도 |

## 알아 둘 것

- 올리면 홈페이지의 지도를 통째로 바꿉니다. 합치지 않습니다.
- 바꾸기는 `profiles.role` 이 `admin` 인 계정만 됩니다. 화면이 아니라 데이터베이스 정책이 막습니다.
- 홈페이지의 다른 화면에서 들어오는 링크는 아직 없습니다. 팀 페이지(`/camp/hell`)에 다는 것을 권합니다.
