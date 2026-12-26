import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Hdmsm from '@/components/hdmsm/Hdmsm';
import type { Me } from '@/lib/hdmsm/model';
import { createLocalStore, type Store } from '@/lib/hdmsm/store';
import type { Desktop } from './claude';
import { createDbStore } from './dbStore';

const ICON = '/camp/hell/snort.webp';

/** 바탕화면 아이콘: 솥 그림의 가운데를 정사각형으로 자른다 */
async function drawIcon() {
  const img = new Image();
  img.src = ICON;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const side = Math.min(img.width, img.height);
  canvas
    .getContext('2d')!
    .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/png');
}

/** 앱으로 설치하는 단추. 설치한 앱 안에서는 아무것도 보이지 않는다 */
function Install({ desktop }: { desktop: Desktop | null }) {
  const [state, setState] = useState<string | null>(null);
  useEffect(() => {
    desktop?.install.state().then(setState, () => setState('unavailable'));
  }, [desktop]);

  if (!desktop || desktop.app || !state) return null;
  if (state === 'unavailable') {
    return <>PC 의 Claude 앱에서 이 페이지를 열면 바탕화면 앱으로 설치할 수 있습니다.</>;
  }
  const open = state === 'installed';
  const act = async () => {
    const next = await (open ? desktop.install.open?.() : desktop.install.request())?.catch(() => 'failed');
    if (next === 'installed') setState(next);
  };
  if (open && !desktop.install.open) return <>설치한 H.DMSM 앱에서도 같은 지도가 열립니다.</>;
  return (
    <button type="button" onClick={() => void act()}>
      {open ? '설치한 앱으로 열기' : '바탕화면 앱으로 설치'}
    </button>
  );
}

type Opened = { store: Store; me: Me; desktop: Desktop | null; warning: string | null };

async function open(): Promise<Opened> {
  const claude = window.claude;
  const alone = (desktop: Desktop | null): Opened => ({
    store: createLocalStore(),
    me: { id: 'me', name: '나', admin: true },
    desktop,
    warning: '공동 저장소에 연결되지 않아, 지금 고친 내용은 이 기기에만 남습니다.',
  });
  if (!claude) return alone(null);
  const [db, user, room, sample, desktop] = await Promise.all([
    claude.use('db'),
    claude.use('user'),
    claude.use('room'),
    claude.use('sample'),
    claude.use('desktop'),
  ]);
  if (!db) return alone(desktop);
  const viewer = await user?.me();
  const readOnly = (await user?.can('data.write')) === false;
  return {
    store: createDbStore(db, user, room, readOnly ? null : sample),
    me: { id: viewer?.id ?? 'me', name: viewer?.name || '나', admin: viewer?.canEdit ?? false },
    desktop,
    warning: readOnly ? '보기 권한만 있어 고친 내용이 저장되지 않습니다.' : null,
  };
}

function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  useEffect(() => {
    void open().then(setOpened);
  }, []);
  useEffect(() => {
    const dock = opened?.desktop?.app?.dock;
    if (dock) void drawIcon().then((png) => dock.setIcon(png)).catch(console.error);
  }, [opened]);
  const notice = useMemo(() => {
    if (!opened) return null;
    if (opened.warning) return opened.warning;
    return opened.desktop && !opened.desktop.app ? <Install desktop={opened.desktop} /> : null;
  }, [opened]);

  if (!opened) return <p className="opening">지도를 펼치는 중입니다.</p>;
  return <Hdmsm store={opened.store} me={opened.me} notice={notice} />;
}

createRoot(document.getElementById('app')!).render(<App />);
