import { useEffect, useState } from 'react';
import { AI_OPPONENTS } from './data/opponents';
import type { AIOpponentProfile } from './types/tennis';
import { WelcomeView } from './components/WelcomeView';
import { LearnToPlayView } from './components/LearnToPlayView';
import { ScoutingView } from './components/ScoutingView';
import { MatchView } from './components/MatchView';
import { DiscontinuedScreen } from './components/DiscontinuedScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  isAppLocked,
  isNavigatorOnline,
  verifyKillSwitch,
  type KillSwitchStatus,
} from './services/killSwitchService';

type AppScreen = 'WELCOME' | 'TUTORIAL' | 'QUICK_GUIDE' | 'MATCH';

function getInitialKillSwitchStatus(): KillSwitchStatus {
  return isAppLocked() ? 'discontinued' : 'active';
}

export default function App() {
  const [killSwitchStatus, setKillSwitchStatus] = useState<KillSwitchStatus>(
    getInitialKillSwitchStatus
  );
  const [screen, setScreen] = useState<AppScreen>('WELCOME');
  const [selectedOpponent, setSelectedOpponent] = useState<AIOpponentProfile>(AI_OPPONENTS[0]);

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

  if (killSwitchStatus === 'discontinued') {
    return <DiscontinuedScreen />;
  }

  let content = (
    <ScoutingView
      opponents={AI_OPPONENTS}
      selectedOpponent={selectedOpponent}
      onSelectOpponent={setSelectedOpponent}
      onBeginMatch={() => setScreen('MATCH')}
      onBackToWelcome={() => setScreen('WELCOME')}
      onOpenTutorial={() => setScreen('TUTORIAL')}
    />
  );

  if (screen === 'WELCOME') {
    content = (
      <WelcomeView
        onSelectNewcomer={() => setScreen('TUTORIAL')}
        onSelectTennisLover={() => setScreen('QUICK_GUIDE')}
      />
    );
  } else if (screen === 'TUTORIAL') {
    content = (
      <LearnToPlayView
        onBackToWelcome={() => setScreen('WELCOME')}
        onFinish={() => setScreen('QUICK_GUIDE')}
      />
    );
  } else if (screen === 'MATCH') {
    content = (
      <MatchView
        opponent={selectedOpponent}
        backLabel="Select Opponents"
        onBack={() => setScreen('QUICK_GUIDE')}
      />
    );
  }

  return (
    <>
      {content}
      <OfflineIndicator />
    </>
  );
}
