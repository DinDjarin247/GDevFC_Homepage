import Frame from '@/components/Frame';
import ScreenHeader from '@/components/ScreenHeader';
import SantaArcade from '@/components/santa/SantaArcade';
import santa from '@/data/killing-santa.json';

export const metadata = {
  title: `${santa.title} — G DEV. F.C.`,
  description: `${santa.lead} ${santa.prize}`,
};

/**
 * KILLING SANTA 이벤트 — 게임과 점수 랭킹.
 * 문구는 data/killing-santa.json, 랭킹 저장소는 supabase/migrations/0007_santa_scores.sql,
 * 운영(검증 · 마감 · 수상 확인)은 `npm run santa`.
 */
export default function KillingSantaPage() {
  return (
    <Frame
      badge={santa.badge}
      header={<ScreenHeader title={santa.heading} tone="magenta" backHref="/weekly-gg" aside="RANKING" />}
    >
      <SantaArcade />
    </Frame>
  );
}
