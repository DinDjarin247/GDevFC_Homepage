/** 지옥 장부: 악마(고통), 형벌 조합, 죄인, 시설 재료. 원고와 배정 규칙은 Hell-s-Boss 저장소의 ledger/ 에 있다 */
export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C';
export const GRADES: Grade[] = ['SS', 'S', 'A', 'B', 'C'];

export type Demon = {
  n: number;
  name: string;
  /** 이 악마가 뜻하는 고통 */
  pain: string;
  kind: string;
  /** AXES 차례의 1~10 점 */
  axes: number[];
  score: number;
  grade: Grade;
  look: string;
  temper: string;
  what: string;
  why: string;
  job: string;
  home: string;
  key: string;
  basis: string;
  url: string;
};
export type Combo = {
  n: number;
  team: number[];
  rule: string;
  name: string;
  scene: string;
  sins: number[];
  score: number;
  grade: Grade;
};
export type Sinner = {
  n: number;
  name: string;
  sex: string;
  born: number;
  died: number;
  job: string;
  place: string;
  death: string;
  crime: string;
  story: string;
  excuse: string;
  sin: number;
  weak: number;
  dull: number;
  combo: number;
};

/** 시설을 기획할 때 골라 쓰는 재료. 완성된 시설이 아니다 */
export type Material = {
  n: number;
  /** 어떤 기능이 필요할 때 고르는지. MaterialUse 의 id */
  use: string;
  name: string;
  type: string;
  does: string;
  how: string;
  choice: string;
  trouble: string;
  spot: string;
  near: number[];
  twist: string;
  lore: string;
  culture: string;
  basis: string;
  url: string;
  /** 처음에는 비어 있고 쓰는 사람이 채운다 */
  memo: string;
};
export type MaterialUse = { id: string; name: string; when: string };
export const MATERIAL_TYPES = ['시설', '특징', '일꾼'];

export type LedgerItems = { demons: Demon; combos: Combo; sinners: Sinner; materials: Material };
export type LedgerKind = keyof LedgerItems;
/** 사람이 고친 칸. 처음 글은 그대로 두고 따로 저장한다 */
export type LedgerPatch = Record<string, string>;
export type LedgerData = {
  demons: Demon[];
  combos: Combo[];
  sinners: Sinner[];
  materials: Material[];
  uses: MaterialUse[];
  /** 조합 원리의 이름 */
  principles: Record<string, string>;
  /** 죄목 갈래의 이름. 1번부터 */
  sins: string[];
  edits: Record<LedgerKind, Record<number, LedgerPatch>>;
};
export type LedgerStore = {
  /** 아직 아무것도 넣지 않았으면 null */
  load: () => Promise<LedgerData | null>;
  /** 빈 patch 는 처음 글로 되돌린다 */
  save: (kind: LedgerKind, n: number, patch: LedgerPatch) => Promise<void>;
};

export const KINDS: { id: LedgerKind; label: string }[] = [
  { id: 'demons', label: '악마' },
  { id: 'combos', label: '형벌 조합' },
  { id: 'sinners', label: '죄인' },
  { id: 'materials', label: '시설 재료' },
];
export const AXES = ['세기', '지속', '출구 없음', '번짐', '무너짐'];

/** 고칠 수 있는 칸. 등급과 배정은 점수에서 나오므로 여기서 고치지 않는다 */
export const FIELDS: Record<LedgerKind, { key: string; label: string; long?: boolean }[]> = {
  demons: [
    { key: 'name', label: '이름' },
    { key: 'pain', label: '고통' },
    { key: 'what', label: '어떤 고통인가', long: true },
    { key: 'why', label: '왜 아픈가', long: true },
    { key: 'job', label: '형벌에서 하는 일', long: true },
    { key: 'look', label: '겉모습', long: true },
    { key: 'temper', label: '성격', long: true },
    { key: 'home', label: '숨은 곳과 사연', long: true },
    { key: 'key', label: '설득 열쇠', long: true },
  ],
  combos: [
    { key: 'name', label: '이름' },
    { key: 'scene', label: '장면', long: true },
  ],
  sinners: [
    { key: 'name', label: '이름' },
    { key: 'job', label: '하던 일' },
    { key: 'place', label: '살던 곳' },
    { key: 'death', label: '죽은 까닭' },
    { key: 'crime', label: '죄명' },
    { key: 'story', label: '사연', long: true },
    { key: 'excuse', label: '변명', long: true },
  ],
  materials: [
    { key: 'memo', label: '내 메모', long: true },
    { key: 'name', label: '이름' },
    { key: 'does', label: '하는 일', long: true },
    { key: 'how', label: '돌아가는 법', long: true },
    { key: 'choice', label: '플레이어가 고민할 것', long: true },
    { key: 'trouble', label: '생길 수 있는 말썽', long: true },
    { key: 'spot', label: '놓을 자리' },
    { key: 'twist', label: '비틀어 보기', long: true },
    { key: 'lore', label: '배경지식', long: true },
  ],
};

/** 고친 칸을 처음 글 위에 덮는다 */
export function withEdits(data: LedgerData): LedgerData {
  const put = <T extends { n: number }>(kind: LedgerKind, items: T[]) =>
    items.map((x) => (data.edits[kind][x.n] ? { ...x, ...data.edits[kind][x.n] } : x));
  return {
    ...data,
    demons: put('demons', data.demons),
    combos: put('combos', data.combos),
    sinners: put('sinners', data.sinners),
    materials: put('materials', data.materials),
  };
}

/** 처음 글과 달라진 칸만 남긴다. 비운 칸은 처음 글로 돌아간다 */
export function changed(kind: LedgerKind, original: LedgerItems[LedgerKind], draft: LedgerPatch): LedgerPatch {
  const was = original as unknown as Record<string, unknown>;
  return Object.fromEntries(
    FIELDS[kind]
      .map(({ key }) => [key, (draft[key] ?? '').trim()] as const)
      .filter(([key, text]) => text && text !== was[key])
  );
}
