import { supabase } from '@/lib/supabaseClient';
import type { BoardData } from './model';
import type { Store } from './store';

/** 홈페이지: 앱이 보낸 지도 한 장(hdsms_board)을 읽는다. 바꾸는 것은 관리자만 한다 (0009_hdsms.sql) */
export const createSupabaseStore = (myId: string, admin: boolean): Store => ({
  async load() {
    const { data, error } = await supabase.from('hdsms_board').select('board').maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.board as BoardData | undefined) ?? { systems: [], notes: [] };
  },

  watch(onChange) {
    // 이름이 같은 채널은 나가는 중에 다시 쓸 수 없어, 열 때마다 새 이름을 쓴다
    const channel = supabase
      .channel(`hdsms-board-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hdsms_board' }, onChange)
      .subscribe((status) => status === 'SUBSCRIBED' && onChange());
    return () => void supabase.removeChannel(channel);
  },

  receive: admin
    ? async (board) => {
        const { error } = await supabase
          .from('hdsms_board')
          .upsert({ id: 1, board, updated_by: myId, updated_at: new Date().toISOString() });
        if (error) throw new Error(error.message);
      }
    : undefined,
});
