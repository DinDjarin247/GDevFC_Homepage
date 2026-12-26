'use client';

import { useMemo } from 'react';
import { useAuth } from '@/lib/useAuth';
import { createSupabaseStore } from '@/lib/hdsms/supabaseStore';
import Hdsms from './Hdsms';

/** 회원 로그인과 Supabase 를 H.DSMS 화면에 잇는다. 회원은 보고, 관리자는 앱의 지도를 붙여 넣는다 */
export default function HdsmsLive() {
  const { profile } = useAuth();
  const id = profile?.id;
  const admin = profile?.role === 'admin';
  const store = useMemo(() => (id ? createSupabaseStore(id, admin) : null), [id, admin]);
  return store && <Hdsms store={store} />;
}
