# H.DMSM 앱

`/hdmsm/` 과 같은 화면을 Claude 아티팩트 한 장으로 묶은 것입니다. PC 의 Claude 앱에서 바탕화면 앱으로 설치할 수 있습니다.
홈페이지 빌드에는 들어가지 않습니다.

- 주소: https://claude.ai/artifact/48EJf9Q4MT9xqR95ZHBHeu
- 자료: 아티팩트의 공동 저장소(db). **홈페이지의 Supabase 와는 따로입니다.** 한쪽에서 고친 것이 다른 쪽에 나타나지 않습니다.
- 권한 선언: `{"db":{},"user":{"scopes":["profile"]},"room":{},"sample":{},"desktop":{}}`

## 묶기

```
npm install --no-save esbuild
node tools/hdmsm-app/build.mjs /tmp/hdmsm.html
```

## <업데이트>

`lib/hdmsm/tidy.ts` 가 지도 전체를 Claude 에게 보내고 답을 변경으로 바꿉니다.

- 이름, 설명, 세부 항목, 연결만 고칩니다. 상태, 담당, 자리는 건드리지 않고 아무것도 지우지 않습니다.
- 새로 필요한 가지는 지도에 넣지 않고 안건으로 올립니다. 한 번에 최대 6개입니다.
- 그사이 사람이 고친 시스템은 건너뜁니다. 마지막 한 번은 되돌릴 수 있습니다.
- 누른 사람의 Claude 사용량을 씁니다.
