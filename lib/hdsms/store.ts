import type { LedgerStore } from './ledger';
import type { BoardData, GameSystem, NoteKind } from './model';
import type { TidyLog } from './tidy';

/**
 * 화면은 이 모양만 안다.
 * 원본은 바탕화면 앱(tools/hdsms-app)에 있고, 홈페이지는 앱이 보낸 지도를 보여 주기만 한다.
 */
export type Store = {
  load: () => Promise<BoardData>;
  watch: (onChange: () => void) => () => void;
  /** 고칠 수 있는 곳에만 있다 (앱) */
  edit?: {
    seed: () => Promise<void>;
    addSystem: (s: GameSystem) => Promise<void>;
    saveSystem: (id: string, patch: Partial<GameSystem>) => Promise<void>;
    removeSystem: (id: string) => Promise<void>;
    addNote: (note: { system_id: string; kind: NoteKind; body: string }) => Promise<void>;
    closeNote: (id: string, conclusion: string | null, closed: boolean) => Promise<void>;
    removeNote: (id: string) => Promise<void>;
  };
  /** <업데이트>: Claude 가 지도를 정리하고 안건을 뽑는다. Claude 를 부를 수 있는 곳에만 있다 */
  tidy?: {
    run: (signal: AbortSignal) => Promise<void>;
    undo: (log: TidyLog) => Promise<void>;
  };
  /** 지옥 장부: 악마, 형벌 조합, 죄인. 앱에만 있다 */
  ledger?: LedgerStore;
  /** 앱에서 보낸 지도로 통째로 바꾼다. 홈페이지의 관리자에게만 있다 */
  receive?: (board: BoardData) => Promise<void>;
};
