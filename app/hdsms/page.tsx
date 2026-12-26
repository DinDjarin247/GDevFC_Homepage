import type { Metadata } from 'next';
import AuthGate from '@/components/AuthGate';
import Frame from '@/components/Frame';
import HdsmsLive from '@/components/hdsms/HdsmsLive';
import ScreenHeader from '@/components/ScreenHeader';

export const metadata: Metadata = {
  title: 'H.DSMS — 지옥 정상화',
  robots: { index: false },
};

/**
 * H.DSMS (Hell Dev Status Monitoring System) — "지옥 정상화" 팀의 게임 시스템 지도.
 * 설명과 설치 방법은 components/hdsms/README.md.
 */
export default function HdsmsPage() {
  return (
    <Frame
      badge="지옥 정상화"
      header={<ScreenHeader title="H.DSMS" backHref="/camp/hell" />}
      fullBleedBody
      slimChrome
    >
      <AuthGate>
        <HdsmsLive />
      </AuthGate>
    </Frame>
  );
}
