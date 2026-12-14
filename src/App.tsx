import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AI_OPPONENTS } from './data/opponents';
import type { HallwayChampion } from './data/champions';
import {
  getHallRacquetById,
  readRacquetCustomizations,
  readSavedRacquetId,
  saveRacquetCustomizations,
  saveSelectedRacquetId,
  type HallRacquet,
  type RacquetCustomization,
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

interface AppHistoryState {
  vtennisNav: true;
  depth: number;
  screen: AppScreen;
  matchEntrySource: MatchEntrySource;
  racquetHallNewcomerFlow: boolean;
  startWithGuide: boolean;
  autoStartMatch: boolean;
  selectedOpponentId: string;
}

function getInitialKillSwitchStatus(): KillSwitchStatus {
  return isAppLocked() ? 'discontinued' : 'active';
}

function createBaseHistoryState(opponentId: string): AppHistoryState {
  return {
    vtennisNav: true,
    depth: 0,
    screen: 'WELCOME',
    matchEntrySource: 'newcomer',
    racquetHallNewcomerFlow: false,
    startWithGuide: false,
    autoStartMatch: false,
    selectedOpponentId: opponentId,
  };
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
  const [racquetCustomizations, setRacquetCustomizations] = useState<
    Record<string, RacquetCustomization>
  >(() => readRacquetCustomizations());
  const [startWithGuide, setStartWithGuide] = useState(false);
  const [matchEntrySource, setMatchEntrySource] = useState<MatchEntrySource>('newcomer');
  const [racquetHallNewcomerFlow, setRacquetHallNewcomerFlow] = useState(false);
  const [autoStartMatch, setAutoStartMatch] = useState(false);

  const historySupportedRef = useRef(false);
  const historyDepthRef = useRef(0);
  const navStackRef = useRef<AppHistoryState[]>([createBaseHistoryState(AI_OPPONENTS[0].id)]);
  const currentNavRef = useRef<AppHistoryState>(createBaseHistoryState(AI_OPPONENTS[0].id));

  const selectedRacquet = useMemo(
    () => getHallRacquetById(selectedRacquetId, racquetCustomizations),
    [selectedRacquetId, racquetCustomizations]
  );

  const applyNavSnapshot = useCallback((snapshot: AppHistoryState) => {
    currentNavRef.current = snapshot;
    historyDepthRef.current = snapshot.depth;
    setScreen(snapshot.screen);
    setMatchEntrySource(snapshot.matchEntrySource);
    setRacquetHallNewcomerFlow(snapshot.racquetHallNewcomerFlow);
    setStartWithGuide(snapshot.startWithGuide);
    setAutoStartMatch(snapshot.autoStartMatch);
    const matchedOpponent = AI_OPPONENTS.find((opp) => opp.id === snapshot.selectedOpponentId);
    if (matchedOpponent) {
      setSelectedOpponent(matchedOpponent);
    }
  }, []);

  // Sync mobile hardware/browser Back button with in-app page stack (WELCOME stays at depth 0 so Back exits from there)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history) return;

    const baseState = createBaseHistoryState(currentNavRef.current.selectedOpponentId);
    navStackRef.current = [baseState];
    currentNavRef.current = baseState;
    historyDepthRef.current = 0;

    try {
      window.history.replaceState(baseState, '');
      historySupportedRef.current = true;
    } catch {
      historySupportedRef.current = false;
    }

    const handlePopState = (event: PopStateEvent) => {
      const raw = event.state as Partial<AppHistoryState> | null;
      if (raw && raw.vtennisNav && raw.screen) {
        const safeDepth = typeof raw.depth === 'number' && raw.depth >= 0 ? raw.depth : 0;
        const restored: AppHistoryState = {
          vtennisNav: true,
          depth: safeDepth,
          screen: raw.screen,
          matchEntrySource: raw.matchEntrySource ?? 'newcomer',
          racquetHallNewcomerFlow: Boolean(raw.racquetHallNewcomerFlow),
          startWithGuide: Boolean(raw.startWithGuide),
          autoStartMatch: Boolean(raw.autoStartMatch),
          selectedOpponentId: raw.selectedOpponentId ?? AI_OPPONENTS[0].id,
        };
        applyNavSnapshot(restored);
        return;
      }

      // Fallback to starting page at depth 0 if an entry has no custom state
      const fallback = createBaseHistoryState(currentNavRef.current.selectedOpponentId);
      applyNavSnapshot(fallback);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyNavSnapshot]);

  const navigateTo = useCallback(
    (
      next: Partial<Omit<AppHistoryState, 'vtennisNav' | 'depth'>> & {
        screen: AppScreen;
      }
    ) => {
      const cur = currentNavRef.current;
      const nextDepth = historyDepthRef.current + 1;
      const nextState: AppHistoryState = {
        vtennisNav: true,
        depth: nextDepth,
        screen: next.screen,
        matchEntrySource: next.matchEntrySource ?? cur.matchEntrySource,
        racquetHallNewcomerFlow: next.racquetHallNewcomerFlow ?? cur.racquetHallNewcomerFlow,
        startWithGuide: next.startWithGuide ?? cur.startWithGuide,
        autoStartMatch: next.autoStartMatch ?? cur.autoStartMatch,
        selectedOpponentId: next.selectedOpponentId ?? cur.selectedOpponentId,
      };

      navStackRef.current = [...navStackRef.current.slice(0, nextDepth), nextState];
      applyNavSnapshot(nextState);

      if (historySupportedRef.current) {
        try {
          window.history.pushState(nextState, '');
        } catch {
          historySupportedRef.current = false;
        }
      }
    },
    [applyNavSnapshot]
  );

  const navigateBackToWelcome = useCallback(() => {
    if (historySupportedRef.current && historyDepthRef.current > 0) {
      window.history.go(-historyDepthRef.current);
      return;
    }
    const base = createBaseHistoryState(currentNavRef.current.selectedOpponentId);
    navStackRef.current = [base];
    applyNavSnapshot(base);
  }, [applyNavSnapshot]);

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

  const handleSelectOpponent = useCallback((opp: AIOpponentProfile) => {
    setSelectedOpponent(opp);
    const updated: AppHistoryState = {
      ...currentNavRef.current,
      selectedOpponentId: opp.id,
    };
    currentNavRef.current = updated;
    if (navStackRef.current[updated.depth]) {
      navStackRef.current[updated.depth] = updated;
    }
    if (historySupportedRef.current) {
      try {
        window.history.replaceState(updated, '');
      } catch {
        // Ignore history update failure
      }
    }
  }, []);

  const handleSelectRacquet = (racquet: HallRacquet) => {
    setSelectedRacquetId(racquet.id);
    saveSelectedRacquetId(racquet.id);
  };

  const handleUpdateRacquetCustomization = (
    racquetId: string,
    next: RacquetCustomization | null
  ) => {
    setRacquetCustomizations((prev) => {
      const updated = { ...prev };
      if (next && Object.keys(next).length > 0) {
        updated[racquetId] = next;
      } else {
        delete updated[racquetId];
      }
      saveRacquetCustomizations(updated);
      return updated;
    });
  };

  const handlePlayFromHallway = (champion: HallwayChampion) => {
    const matched =
      AI_OPPONENTS.find((opp) => opp.id === champion.matchedOpponentId) ?? AI_OPPONENTS[0];
    navigateTo({
      screen: 'MATCH',
      selectedOpponentId: matched.id,
      startWithGuide: false,
      racquetHallNewcomerFlow: false,
      autoStartMatch: false,
      matchEntrySource: 'hallway',
    });
  };

  const handlePlayFromRacquetHall = (racquet: HallRacquet) => {
    handleSelectRacquet(racquet);
    navigateTo({
      screen: 'MATCH',
      startWithGuide: false,
      autoStartMatch: false,
      matchEntrySource: racquetHallNewcomerFlow ? 'newcomer' : 'racquet_hall',
      racquetHallNewcomerFlow: false,
    });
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
    const targetScreen: AppScreen =
      matchEntrySource === 'hallway'
        ? 'HALLWAY'
        : matchEntrySource === 'racquet_hall'
          ? 'RACQUET_HALL'
          : 'WELCOME';

    if (targetScreen === 'WELCOME') {
      navigateBackToWelcome();
      return;
    }

    if (historySupportedRef.current && historyDepthRef.current > 0) {
      const prevEntry = navStackRef.current[historyDepthRef.current - 1];
      if (prevEntry && prevEntry.screen === targetScreen) {
        window.history.back();
        return;
      }
    }

    navigateTo({ screen: targetScreen });
  };

  return (
    <>
      {screen === 'WELCOME' ? (
        <WelcomeView
          onSelectNewcomer={() => {
            navigateTo({
              screen: 'MATCH',
              startWithGuide: false,
              matchEntrySource: 'newcomer',
              racquetHallNewcomerFlow: false,
              autoStartMatch: true,
            });
          }}
          onSelectTennisLover={() => {
            navigateTo({
              screen: 'HALLWAY',
              racquetHallNewcomerFlow: false,
              autoStartMatch: false,
            });
          }}
          onOpenHallOfChampions={() => {
            navigateTo({
              screen: 'HALLWAY',
              racquetHallNewcomerFlow: false,
              autoStartMatch: false,
            });
          }}
          onOpenHallOfRacquets={() => {
            navigateTo({
              screen: 'RACQUET_HALL',
              racquetHallNewcomerFlow: false,
              autoStartMatch: false,
            });
          }}
          selectedRacquetName={selectedRacquet?.name ?? null}
          onOpenGuide={() => {
            navigateTo({
              screen: 'MATCH',
              startWithGuide: true,
              racquetHallNewcomerFlow: false,
              autoStartMatch: false,
              matchEntrySource: 'newcomer',
            });
          }}
        />
      ) : screen === 'HALLWAY' ? (
        <HallwayView
          onBack={navigateBackToWelcome}
          onPlayChampion={handlePlayFromHallway}
          onOpenHallOfRacquets={() => {
            navigateTo({
              screen: 'RACQUET_HALL',
              racquetHallNewcomerFlow: false,
            });
          }}
        />
      ) : screen === 'RACQUET_HALL' ? (
        <RacquetHallView
          selectedRacquetId={selectedRacquetId}
          customizations={racquetCustomizations}
          isNewcomerOnboarding={racquetHallNewcomerFlow}
          onSelectRacquet={handleSelectRacquet}
          onUpdateCustomization={handleUpdateRacquetCustomization}
          onPlayWithRacquet={handlePlayFromRacquetHall}
          onOpenHallOfChampions={() => {
            navigateTo({
              screen: 'HALLWAY',
              racquetHallNewcomerFlow: false,
            });
          }}
          onBack={navigateBackToWelcome}
        />
      ) : (
        <MatchView
          opponent={selectedOpponent}
          opponents={AI_OPPONENTS}
          onSelectOpponent={handleSelectOpponent}
          selectedRacquet={selectedRacquet}
          isNewcomer={matchEntrySource === 'newcomer'}
          autoStart={autoStartMatch}
          initialGuideMode={startWithGuide}
          backLabel={backLabel}
          onBack={handleBackFromMatch}
          onOpenHallway={() => {
            navigateTo({ screen: 'HALLWAY' });
          }}
          onOpenHallOfRacquets={() => {
            navigateTo({
              screen: 'RACQUET_HALL',
              racquetHallNewcomerFlow: false,
            });
          }}
        />
      )}
      <OfflineIndicator />
    </>
  );
}
