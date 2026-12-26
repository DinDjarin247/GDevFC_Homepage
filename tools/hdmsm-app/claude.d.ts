/** Claude 아티팩트 런타임 가운데 이 앱이 쓰는 부분 */
type Unsubscribe = () => void;
type Fail = (e: { code: string; message: string }) => void;

export type Snap = { id: string; exists: boolean; data(): Record<string, unknown> | undefined };
export type Snaps = { docs: Snap[]; metadata: { fromCache: boolean } };
export type Db = {
  doc(path: string): {
    get(): Promise<Snap>;
    set(data: object): Promise<void>;
    update(data: object): Promise<void>;
    delete(): Promise<void>;
  };
  collection(path: string): {
    limit(n: number): { get(): Promise<Snaps>; onSnapshot(next: (s: Snaps) => void, error?: Fail): Unsubscribe };
  };
};
export type User = {
  me(): Promise<{ id: string | null; name: string; canEdit: boolean }>;
  can(name: string): Promise<boolean | null>;
  profiles(ids: string[]): Promise<Record<string, { name: string }>>;
};
export type Peer = { peer: string; by: string | null; sameTab: boolean; isMe: boolean; kind: string; presence: Record<string, unknown> };
export type Room = {
  presence(patch: Record<string, unknown>): Promise<void>;
  onPeers(next: (c: { peers: readonly Peer[] }) => void, error?: Fail): Unsubscribe;
};
export type Sample = { json(input: string, options: { signal: AbortSignal; cache: false }): Promise<unknown> };
export type Desktop = {
  install: {
    state(): Promise<string>;
    request(): Promise<string>;
    open?(): Promise<string>;
  };
  /** 설치한 앱의 창에서만 있다 */
  app?: { dock: { setIcon(png: string): Promise<unknown> } };
};

type Names = { db: Db; user: User; room: Room; sample: Sample; desktop: Desktop };
declare global {
  interface Window {
    claude?: { use<K extends keyof Names>(name: K): Promise<Names[K] | null> };
  }
}
