# H.DSMS 앱

H.DSMS 의 원본을 고치는 앱입니다. `/hdsms/` 과 같은 화면에 고치기와 <업데이트>를 켜서 Claude 아티팩트 한 장으로 묶었습니다. PC 의 Claude 앱에서 바탕화면 앱으로 설치할 수 있습니다.
홈페이지 빌드에는 들어가지 않습니다.

- 주소: https://claude.ai/artifact/48EJf9Q4MT9xqR95ZHBHeu
- 자료: 아티팩트의 저장소(db). **지도의 원본입니다.** 홈페이지에는 더보기 > 홈페이지로 보내기로 옮깁니다.
- 권한 선언: `{"db":{"rules":[{"path":"","write":"owner"}]},"sample":{},"desktop":{}}`. 주인만 고칠 수 있습니다.

## 묶기

```
npm install --no-save esbuild
node tools/hdsms-app/build.mjs /tmp/hdsms.html
```

## <업데이트>

`lib/hdsms/tidy.ts` 가 지도 전체를 Claude 에게 보내고 답을 변경으로 바꿉니다.

- 이름, 설명, 세부 항목, 연결만 고칩니다. 상태, 담당, 자리는 건드리지 않고 아무것도 지우지 않습니다.
- 새로 필요한 가지는 지도에 넣지 않고 안건으로 올립니다. 한 번에 최대 6개입니다.
- 그사이 사람이 고친 시스템은 건너뜁니다. 마지막 한 번은 되돌릴 수 있습니다.
- 누른 사람의 Claude 사용량을 씁니다.

## 지옥 장부

첫 화면 맨 아래의 "지옥 장부"에서 악마, 형벌 조합, 죄인, 시설 재료를 찾아봅니다. 홈페이지에는 나오지 않습니다.

- 처음 글: 저장소의 `ledger/index` 와 `ledger/<종류>-<번호>`. 원고와 검사, 배정 규칙은 Hell-s-Boss 저장소의 `ledger/` 에 있고, `ledger/build.py` 가 만든 JSON 을 그대로 넣습니다.
- 시설 재료: `ledger/materials-index` 와 `ledger/materials-<번호>`. `ledger/build_materials.py` 가 `ledger/out-materials/` 에 만듭니다. 목차가 따로 있어 다른 장부와 따로 올릴 수 있습니다.
- 고친 칸: `ledger_demons`, `ledger_combos`, `ledger_sinners`, `ledger_materials` 의 `n<번호>`. 처음 글을 새로 넣어도 남습니다. 그래서 원고의 번호 차례를 바꾸면 안 됩니다.
