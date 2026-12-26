import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Hdsms from '@/components/hdsms/Hdsms';
import type { Store } from '@/lib/hdsms/store';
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
  if (open && !desktop.install.open) return <>설치한 H.DSMS 앱에서도 같은 지도가 열립니다.</>;
  return (
    <button type="button" onClick={() => void act()}>
      {open ? '설치한 앱으로 열기' : '바탕화면 앱으로 설치'}
    </button>
  );
}

type Opened = { store: Store | null; desktop: Desktop | null };

async function open(): Promise<Opened> {
  const claude = window.claude;
  if (!claude) return { store: null, desktop: null };
  const [db, sample, desktop] = await Promise.all([
    claude.use('db'),
    claude.use('sample'),
    claude.use('desktop'),
  ]);
  return { store: db && createDbStore(db, sample), desktop };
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

  if (!opened) return <p className="opening">지도를 펼치는 중입니다.</p>;
  if (!opened.store) {
    return <p className="opening">저장소에 연결하지 못했습니다. Claude 에 로그인하고 다시 열어 주세요.</p>;
  }
  const { store, desktop } = opened;
  return <Hdsms store={store} notice={desktop && !desktop.app ? <Install desktop={desktop} /> : null} />;
}

createRoot(document.getElementById('app')!).render(<App />);
