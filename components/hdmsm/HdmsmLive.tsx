'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/useAuth';
import { createLocalStore } from '@/lib/hdmsm/store';
import { NotInstalledError, supabaseStore } from '@/lib/hdmsm/supabaseStore';
import Hdmsm from './Hdmsm';

/** 회원 로그인과 Supabase 를 H.DMSM 화면에 잇는다. 표가 아직 없으면 연습용으로 연다 */
export default function HdmsmLive() {
  const { profile } = useAuth();
  const [installed, setInstalled] = useState<boolean | null>(null);
  const practice = useMemo(() => createLocalStore(), []);

  useEffect(() => {
    supabaseStore.load().then(
      () => setInstalled(true),
      (e) => setInstalled(!(e instanceof NotInstalledError))
    );
  }, []);

  const me = useMemo(
    () => profile && { id: profile.id, name: profile.codename, admin: profile.role === 'admin' },
    [profile]
  );

  if (!me || installed === null) return null;
  if (installed) return <Hdmsm store={supabaseStore} me={me} />;
  return (
    <Hdmsm
      store={practice}
      me={me}
      notice="공동 저장소가 아직 켜지지 않아, 지금 고친 내용은 이 브라우저에만 남습니다. 운영자가 0009_hdmsm.sql 을 실행하면 모두에게 보입니다."
    />
  );
}
