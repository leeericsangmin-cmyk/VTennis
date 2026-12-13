import { useEffect, useMemo, useState } from 'react';
import { AI_OPPONENTS } from './data/opponents';
import type { HallwayChampion } from './data/champions';
import {
  getHallRacquetById,
  readSavedRacquetId,
  saveSelectedRacquetId,
  type HallRacquet,
} from './data/racquets';
import type { AIOpponentProfile } from './types/tennis';
import { WelcomeView } from './components/WelcomeView';
import { HallwayView } from './components/HallwayView';
import { RacquetHallView } from './components/RacquetHallView';
import { MatchView } from './components/MatchView';
import { DiscontinuedScreen } from './components/DiscontinuedScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  isAppLocked,
  isNavigatorOnline,
  verifyKillSwitch,
  type KillSwitchStatus,
} from './services/killSwitchService';

type AppScreen = 'WELCOME' | 'HALLWAY' | 'RACQUET_HALL' | 'MATCH';
type MatchEntrySource = 'newcomer' | 'hallway' | 'racquet_hall';

function getInitialKillSwitchStatus(): KillSwitchStatus {
  return isAppLocked() ? 'discontinued' : 'active';
}

export default function App() {
  const [killSwitchStatus, setKillSwitchStatus] = useState<KillSwitchStatus>(
    getInitialKillSwitchStatus
  );
  const [screen, setScreen] = useState<AppScreen>('WELCOME');
  const [selectedOpponent, setSelectedOpponent] = useState<AIOpponentProfile>(AI_OPPONENTS[0]);
  const [selectedRacquetId, setSelectedRacquetId] = useState<string | null>(() =>
    readSavedRacquetId()
  );
  const [startWithGuide, setStartWithGuide] = useState(false);
  const [matchEntrySource, setMatchEntrySource] = useState<MatchEntrySource>('newcomer');

  const selectedRacquet = useMemo(
    () => getHallRacquetById(selectedRacquetId),
    [selectedRacquetId]
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  useEffect(() => {
    let cancelled = false;

    const runBackgroundCheck = async () => {
      if (!isNavigatorOnline()) return;
      const next = await verifyKillSwitch();
      if (!cancelled) {
        setKillSwitchStatus(next);
      }
    };

    // Perform a quiet background check on launch when online; never blocks cached offline startup
    void runBackgroundCheck();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runBackgroundCheck();
      }
    };

    const handleOnline = () => {
      void runBackgroundCheck();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleSelectRacquet = (racquet: HallRacquet) => {
    setSelectedRacquetId(racquet.id);
    saveSelectedRacquetId(racquet.id);
  };

  const handlePlayFromHallway = (champion: HallwayChampion) => {
    const matched =
      AI_OPPONENTS.find((opp) => opp.id === champion.matchedOpponentId) ?? AI_OPPONENTS[0];
    setSelectedOpponent(matched);
    setStartWithGuide(false);
    setMatchEntrySource('hallway');
    setScreen('MATCH');
  };

  const handlePlayFromRacquetHall = (racquet: HallRacquet) => {
    handleSelectRacquet(racquet);
    setStartWithGuide(false);
    setMatchEntrySource('racquet_hall');
    setScreen('MATCH');
  };

  if (killSwitchStatus === 'discontinued') {
    return <DiscontinuedScreen />;
  }

  const backLabel =
    matchEntrySource === 'hallway'
      ? 'Hallway'
      : matchEntrySource === 'racquet_hall'
        ? 'Racquets'
        : 'Home';

  const handleBackFromMatch = () => {
    if (matchEntrySource === 'hallway') {
      setScreen('HALLWAY');
    } else if (matchEntrySource === 'racquet_hall') {
      setScreen('RACQUET_HALL');
    } else {
      setScreen('WELCOME');
    }
  };

  return (
    <>
      {screen === 'WELCOME' ? (
        <WelcomeView
          onSelectNewcomer={() => {
            setStartWithGuide(false);
            setMatchEntrySource('newcomer');
            setScreen('MATCH');
          }}
          onSelectTennisLover={() => {
            setScreen('HALLWAY');
          }}
          onOpenHallOfRacquets={() => {
            setScreen('RACQUET_HALL');
          }}
          selectedRacquetName={selectedRacquet?.name ?? null}
          onOpenGuide={() => {
            setStartWithGuide(true);
            setMatchEntrySource('newcomer');
            setScreen('MATCH');
          }}
        />
      ) : screen === 'HALLWAY' ? (
        <HallwayView
          onBack={() => setScreen('WELCOME')}
          onPlayChampion={handlePlayFromHallway}
          onOpenHallOfRacquets={() => setScreen('RACQUET_HALL')}
        />
      ) : screen === 'RACQUET_HALL' ? (
        <RacquetHallView
          selectedRacquetId={selectedRacquetId}
          onSelectRacquet={handleSelectRacquet}
          onPlayWithRacquet={handlePlayFromRacquetHall}
          onOpenHallOfChampions={() => setScreen('HALLWAY')}
          onBack={() => setScreen('WELCOME')}
        />
      ) : (
        <MatchView
          opponent={selectedOpponent}
          opponents={AI_OPPONENTS}
          onSelectOpponent={setSelectedOpponent}
          selectedRacquet={selectedRacquet}
          isNewcomer={matchEntrySource === 'newcomer'}
          initialGuideMode={startWithGuide}
          backLabel={backLabel}
          onBack={handleBackFromMatch}
          onOpenHallway={() => setScreen('HALLWAY')}
          onOpenHallOfRacquets={() => setScreen('RACQUET_HALL')}
        />
      )}
      <OfflineIndicator />
    </>
  );
}
