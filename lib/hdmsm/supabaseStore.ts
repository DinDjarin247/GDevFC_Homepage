import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabaseClient';
import { SEED_NOTES, SEED_SYSTEMS, type GameSystem, type Note } from './model';
import type { Lead, Store } from './store';

/** 표가 아직 없을 때 (0009_hdmsm.sql 을 실행하기 전) load 가 던지는 오류 */
export class NotInstalledError extends Error {}

type Named = { codename: string } | null;
type SystemRow = Omit<GameSystem, 'updated_name'> & { editor: Named };
type NoteRow = Omit<Note, 'author_name'> & { author: Named };

const SYSTEM_COLS =
  'id, zone, name, status, decided, owner, descr, parts, links, x, y, updated_at, editor:profiles!hdmsm_systems_updated_by_fkey(codename)';
const NOTE_COLS =
  'id, system_id, kind, body, author_id, created_at, closed_at, conclusion, author:profiles!hdmsm_notes_author_id_fkey(codename)';

function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === 'PGRST205' || error.code === '42P01') throw new NotInstalledError(error.message);
  throw new Error(error.message);
}

/** 정책에 막힌 수정 · 삭제는 오류 없이 0줄이 된다 — 저장된 줄 알고 넘어가지 않게 확인한다 */
function checkOne(res: { data: unknown[] | null; error: { code?: string; message: string } | null }) {
  check(res.error);
  if (!res.data?.length) throw new Error('바뀐 줄이 없습니다');
}

const toRow = ({ id, zone, name, status, decided, owner, descr, parts, links, x, y }: GameSystem) => ({
  id, zone, name, status, decided, owner, descr, parts, links, x, y,
});

/**
 * 채널은 이름으로 재사용되어, 나가는 중인 채널에 다시 붙이면 오류가 난다.
 * 앞의 채널이 다 닫힌 뒤에 새로 연다 (화면을 나갔다 바로 돌아올 때, 개발 서버의 이중 실행).
 */
const leaving = new Map<string, Promise<unknown>>();
function join(topic: string, open: () => RealtimeChannel): () => void {
  let channel: RealtimeChannel | null = null;
  let stopped = false;
  void (leaving.get(topic) ?? Promise.resolve()).then(() => {
    if (!stopped) channel = open();
  });
  return () => {
    stopped = true;
    if (channel) leaving.set(topic, supabase.removeChannel(channel).catch(() => {}));
  };
}

export const supabaseStore: Store = {
  local: false,

  async load() {
    const [systems, notes] = await Promise.all([
      supabase.from('hdmsm_systems').select(SYSTEM_COLS).order('created_at').order('id'),
      supabase.from('hdmsm_notes').select(NOTE_COLS).order('created_at'),
    ]);
    check(systems.error);
    check(notes.error);
    return {
      systems: (systems.data as unknown as SystemRow[]).map(({ editor, ...s }) => ({
        ...s,
        updated_name: editor?.codename ?? null,
      })),
      notes: (notes.data as unknown as NoteRow[]).map(({ author, ...n }) => ({
        ...n,
        author_name: author?.codename ?? '탈퇴한 회원',
      })),
    };
  },

  watch(onChange, onState) {
    return join('hdmsm-data', () =>
      supabase
        .channel('hdmsm-data')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hdmsm_systems' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hdmsm_notes' }, onChange)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            onState('live');
            onChange(); // 끊긴 사이에 바뀐 것을 따라잡는다
          } else onState('offline');
        })
    );
  },

  meet(me, { onPeople, onLead }) {
    let mine: Lead | null = null;
    let room: RealtimeChannel | null = null;
    const send = () => {
      if (mine) void room?.send({ type: 'broadcast', event: 'lead', payload: mine });
    };
    const stop = join('hdmsm-meet', () => {
      const channel = supabase.channel('hdmsm-meet', {
        config: { private: true, presence: { key: me.id } },
      });
      room = channel;
      return channel
        .on('presence', { event: 'sync' }, () => {
          const names = Object.values(channel.presenceState<{ name: string }>()).map((p) => p[0].name);
          onPeople(names.sort());
        })
        // 늦게 들어온 사람도 진행자가 보는 곳을 알 수 있게 다시 알린다
        .on('presence', { event: 'join' }, () => mine?.name && send())
        .on('broadcast', { event: 'lead' }, ({ payload }) => {
          const next = payload as Lead;
          if (next.name) mine = null; // 다른 사람이 진행을 넘겨받았다
          onLead(next);
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') void channel.track({ name: me.name });
        });
    });
    return {
      lead(l) {
        mine = l;
        send();
      },
      stop,
    };
  },

  async seed(me) {
    // 두 사람이 동시에 눌러도 한 벌만 남는다. 새로 깐 사람만 첫 안건을 넣는다
    const { data, error } = await supabase
      .from('hdmsm_systems')
      .upsert(SEED_SYSTEMS.map((s) => ({ ...toRow(s), updated_by: me.id })), {
        onConflict: 'id',
        ignoreDuplicates: true,
      })
      .select('id');
    check(error);
    if (data?.length !== SEED_SYSTEMS.length) return;
    check((await supabase.from('hdmsm_notes').insert(SEED_NOTES.map((n) => ({ ...n, author_id: me.id })))).error);
  },

  async addSystem(s, me) {
    check((await supabase.from('hdmsm_systems').insert({ ...toRow(s), updated_by: me.id })).error);
  },
  async saveSystem(id, patch, me) {
    checkOne(
      await supabase
        .from('hdmsm_systems')
        .update({ ...patch, updated_by: me.id, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id')
    );
  },
  async removeSystem(id) {
    checkOne(await supabase.from('hdmsm_systems').delete().eq('id', id).select('id'));
  },
  async addNote(note, me) {
    check((await supabase.from('hdmsm_notes').insert({ ...note, author_id: me.id })).error);
  },
  async closeNote(id, conclusion, closed) {
    checkOne(
      await supabase
        .from('hdmsm_notes')
        .update({ conclusion, closed_at: closed ? new Date().toISOString() : null })
        .eq('id', id)
        .select('id')
    );
  },
  async removeNote(id) {
    checkOne(await supabase.from('hdmsm_notes').delete().eq('id', id).select('id'));
  },
};
