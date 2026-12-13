import { useEffect, useState } from 'react';
import { AI_OPPONENTS } from './data/opponents';
import type { HallwayChampion } from './data/champions';
import type { AIOpponentProfile } from './types/tennis';
import { WelcomeView } from './components/WelcomeView';
import { HallwayView } from './components/HallwayView';
import { MatchView } from './components/MatchView';
import { DiscontinuedScreen } from './components/DiscontinuedScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  isAppLocked,
  isNavigatorOnline,
  verifyKillSwitch,
  type KillSwitchStatus,
} from './services/killSwitchService';

type AppScreen = 'WELCOME' | 'HALLWAY' | 'MATCH';

function getInitialKillSwitchStatus(): KillSwitchStatus {
  return isAppLocked() ? 'discontinued' : 'active';
}

export default function App() {
  const [killSwitchStatus, setKillSwitchStatus] = useState<KillSwitchStatus>(
    getInitialKillSwitchStatus
  );
  const [screen, setScreen] = useState<AppScreen>('WELCOME');
  const [selectedOpponent, setSelectedOpponent] = useState<AIOpponentProfile>(AI_OPPONENTS[0]);
  const [startWithGuide, setStartWithGuide] = useState(false);
  const [enteredFromHallway, setEnteredFromHallway] = useState(false);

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

  const handlePlayFromHallway = (champion: HallwayChampion) => {
    const matched =
      AI_OPPONENTS.find((opp) => opp.id === champion.matchedOpponentId) ?? AI_OPPONENTS[0];
    setSelectedOpponent(matched);
    setStartWithGuide(false);
    setEnteredFromHallway(true);
    setScreen('MATCH');
  };

  if (killSwitchStatus === 'discontinued') {
    return <DiscontinuedScreen />;
  }

  return (
    <>
      {screen === 'WELCOME' ? (
        <WelcomeView
          onSelectNewcomer={() => {
            setStartWithGuide(false);
            setEnteredFromHallway(false);
            setScreen('MATCH');
          }}
          onSelectTennisLover={() => {
            setScreen('HALLWAY');
          }}
          onOpenGuide={() => {
            setStartWithGuide(true);
            setEnteredFromHallway(false);
            setScreen('MATCH');
          }}
        />
      ) : screen === 'HALLWAY' ? (
        <HallwayView
          onBack={() => setScreen('WELCOME')}
          onPlayChampion={handlePlayFromHallway}
        />
      ) : (
        <MatchView
          opponent={selectedOpponent}
          opponents={AI_OPPONENTS}
          onSelectOpponent={setSelectedOpponent}
          initialGuideMode={startWithGuide}
          backLabel={enteredFromHallway ? 'Hallway' : 'Home'}
          onBack={() => setScreen(enteredFromHallway ? 'HALLWAY' : 'WELCOME')}
          onOpenHallway={() => setScreen('HALLWAY')}
        />
      )}
      <OfflineIndicator />
    </>
  );
}
