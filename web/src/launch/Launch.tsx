import { useEffect } from 'react';
import type { CityCounts } from '../city/engine.ts';
import type { AppId } from '../desktop/routes.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import { Boot } from './boot/Boot.tsx';
import { Tour } from './tour/Tour.tsx';
import { Welcome } from './Welcome.tsx';

/**
 * What lies over the desktop. A local launch goes from the boot screen straight to the map.
 * In the public demo it leads to the welcome, and that to the tour.
 */
export type Stage = 'boot' | 'welcome' | 'tour';

interface Props {
  stage: Stage;
  onStage(stage: Stage | null): void;
  /** The numbers for the welcome. */
  counts?: CityCounts | null;
  /** The window in front, or null for the City Map. */
  front: AppId | null;
  go(app: AppId | null, address: string): void;
}

export function Launch({ stage, onStage, counts, front, go }: Props) {
  // The welcome belongs to the map. Opening a window means leaving it behind.
  const passed = stage === 'welcome' && front !== null;
  useEffect(() => {
    if (passed) onStage(null);
  }, [passed, onStage]);

  switch (stage) {
    case 'boot':
      return (
        <Boot
          onDone={() => onStage(PUBLIC_DEMO ? 'welcome' : null)}
          subtitle={PUBLIC_DEMO ? 'Public demo · fictional agents' : undefined}
        />
      );
    case 'welcome':
      return passed ? null : (
        <Welcome
          counts={counts}
          onTour={() => onStage('tour')}
          onClose={() => onStage(null)}
        />
      );
    case 'tour':
      return <Tour front={front} go={go} onExit={() => onStage(null)} />;
  }
}
