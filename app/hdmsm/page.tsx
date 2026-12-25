import type { Metadata } from 'next';
import AuthGate from '@/components/AuthGate';
import Frame from '@/components/Frame';
import HdmsmLive from '@/components/hdmsm/HdmsmLive';
import ScreenHeader from '@/components/ScreenHeader';

export const metadata: Metadata = {
  title: 'H.DMSM — 지옥 정상화',
  robots: { index: false },
};

/**
 * H.DMSM (Hell Dev Status Monitoring System) — "지옥 정상화" 팀의 게임 시스템 지도.
 * 설명과 설치 방법은 components/hdmsm/README.md.
 */
export default function HdmsmPage() {
  return (
    <Frame
      badge="지옥 정상화"
      header={<ScreenHeader title="H.DMSM" backHref="/camp/hell" />}
      fullBleedBody
      slimChrome
    >
      <AuthGate>
        <HdmsmLive />
      </AuthGate>
    </Frame>
  );
}
