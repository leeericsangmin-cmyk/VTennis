import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  LayoutGrid,
  MoreVertical,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface WelcomeViewProps {
  onSelectNewcomer: () => void;
  onSelectTennisLover: () => void;
  onOpenHallOfChampions: () => void;
  onOpenHallOfRacquets: () => void;
  selectedRacquetName?: string | null;
  onOpenGuide: () => void;
}

type GuidePlatform = 'ios' | 'android' | 'desktop';
type LegalTab = 'privacy' | 'terms';

function detectDefaultPlatform(isIOS: boolean): GuidePlatform {
  if (isIOS) return 'ios';
  if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)) {
    return 'android';
  }
  return 'desktop';
}

export function WelcomeView({
  onSelectNewcomer,
  onSelectTennisLover,
  onOpenHallOfChampions,
  onOpenHallOfRacquets,
  selectedRacquetName = null,
  onOpenGuide,
}: WelcomeViewProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('privacy');
  const [platform, setPlatform] = useState<GuidePlatform>(() => detectDefaultPlatform(isIOS));

  useEffect(() => {
    if (!showInstallGuide && !showLegalModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowInstallGuide(false);
        setShowLegalModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showInstallGuide, showLegalModal]);

  const handleDirectInstall = async () => {
    const accepted = await install();
    if (accepted) {
      setShowInstallGuide(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F6F6F3] text-[#141816] flex flex-col items-center justify-center px-5 py-8 pt-safe pb-safe">
      <main className="w-full max-w-[400px] flex flex-col items-center text-center gap-7 sm:gap-9">
        {/* Centered App Name */}
        <div className="flex flex-col items-center gap-2.5">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#141816]">
            VTennis
          </h1>
          <div className="w-10 h-[2px] bg-[#1E4D3B]" aria-hidden="true" />
          <p className="text-xs sm:text-[13px] text-[#56605B]">
            First-person tiebreaker tennis · Offline ready
          </p>
        </div>

        {/* Newcomer & Tennis Lover Section */}
        <section aria-label="Choose your entry" className="w-full flex flex-col gap-3 text-left">
          <div className="text-xs font-medium text-[#5A645F] text-center">
            Choose how you want to step onto the court
          </div>

          {/* Newcomer -> Straight into Gameplay */}
          <button
            type="button"
            onClick={onSelectNewcomer}
            className="w-full min-h-[68px] px-4 py-3.5 rounded-xl bg-[#1E4D3B] hover:bg-[#173D2E] active:bg-[#133226] text-white transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm sm:text-[15px] font-semibold tracking-tight text-white">
                Newcomer
              </div>
              <div className="mt-0.5 text-xs text-white/75 leading-snug">
                Jump straight into the game
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#DCF218] shrink-0" />
          </button>

          {/* Tennis Lover / Returning Player -> First-Person Hallway of Champions */}
          <button
            type="button"
            onClick={onSelectTennisLover}
            className="w-full min-h-[68px] px-4 py-3.5 rounded-xl bg-[#141B18] hover:bg-[#1B2521] active:bg-[#0F1512] text-white border border-[#2B3A33] transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm sm:text-[15px] font-semibold tracking-tight text-white leading-snug">
                Tennis Lover · I have played VTennis before
              </div>
              <div className="mt-0.5 text-xs text-[#D8C284] leading-snug">
                Walk the Hall of Champions, portraits, gear &amp; selfies
              </div>
            </div>
            <Compass className="w-4 h-4 text-[#DCF218] shrink-0" />
          </button>

          {/* Hall of Champions -> 200 Tennis Legends Portraits, Gear & Selfies */}
          <button
            type="button"
            onClick={onOpenHallOfChampions}
            className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-white hover:bg-[#EFF2EC] active:bg-[#E7EBE3] text-[#141816] border border-neutral-300/90 transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-[#141816]">
                Hall of Champions
              </div>
              <div className="mt-0.5 text-xs text-[#56605B] leading-snug truncate">
                Explore 200 legendary players, gear &amp; photo studio
              </div>
            </div>
            <Compass className="w-4 h-4 text-[#1E4D3B] shrink-0" />
          </button>

          {/* Hall of Racquets -> Iconic Creative Frames Selectable for Gameplay */}
          <button
            type="button"
            onClick={onOpenHallOfRacquets}
            className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-white hover:bg-[#EFF2EC] active:bg-[#E7EBE3] text-[#141816] border border-neutral-300/90 transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-[#141816]">
                Hall of Racquets
              </div>
              <div className="mt-0.5 text-xs text-[#56605B] leading-snug truncate">
                {selectedRacquetName
                  ? `Equipped: ${selectedRacquetName} · Browse iconic frames`
                  : 'Explore iconic frames & choose one to play with'}
              </div>
            </div>
            <LayoutGrid className="w-4 h-4 text-[#1E4D3B] shrink-0" />
          </button>
        </section>

        {/* Clean Secondary Utilities */}
        <div className="w-full pt-4 border-t border-neutral-300/70 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[44px] px-3 py-2.5 rounded-lg bg-white hover:bg-[#F0F2EE] active:bg-[#E7EBE4] text-[#141816] border border-neutral-300/90 text-xs sm:text-[13px] font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#1E4D3B] shrink-0" />
            <span>App Guide</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInstallGuide(true)}
            className="min-h-[44px] px-3 py-2.5 rounded-lg bg-transparent hover:bg-[#ECEEE9] active:bg-[#E4E7E0] text-[#3A423E] border border-neutral-300/80 text-xs sm:text-[13px] font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#1E4D3B] shrink-0" />
            <span>Install PWA</span>
          </button>
        </div>

        {/* Minimal Legal & Privacy Footer Link */}
        <footer className="pt-2">
          <button
            type="button"
            onClick={() => {
              setLegalTab('privacy');
              setShowLegalModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#636B67] hover:text-[#1E4D3B] transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Legal &amp; Privacy</span>
          </button>
        </footer>
      </main>

      {/* PWA Install Guide Modal */}
      {showInstallGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-lg bg-[#F6F6F3] border border-neutral-300 p-4 sm:p-5 text-left text-[#141816] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="pwa-guide-title"
                  className="text-base font-semibold tracking-tight text-[#141816]"
                >
                  Install VTennis as an App
                </h2>
                <p className="mt-0.5 text-xs text-[#636B67]">
                  Add to your Home Screen for full-screen &amp; offline play.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close install guide"
                className="p-2 -m-1 text-[#636B67] hover:text-[#141816] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstalled && (
              <div className="mt-3.5 px-3 py-2.5 rounded-md bg-[#1E4D3B]/10 border border-[#1E4D3B]/25 text-xs font-medium text-[#1E4D3B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>VTennis is already installed on this device.</span>
              </div>
            )}

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={handleDirectInstall}
                className="mt-3.5 w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#1E4D3B] hover:bg-[#173D2E] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#DCF218]" />
                <span>Install Now</span>
              </button>
            )}

            {/* Platform Switcher */}
            <div className="mt-4 grid grid-cols-3 gap-1 p-1 rounded-md bg-neutral-200/80">
              {(
                [
                  { id: 'ios', label: 'iPhone / iPad' },
                  { id: 'android', label: 'Android' },
                  { id: 'desktop', label: 'Desktop' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPlatform(tab.id)}
                  className={`py-1.5 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    platform === tab.id
                      ? 'bg-white text-[#141816] font-semibold shadow-xs'
                      : 'text-[#4A524E] hover:text-[#141816]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Platform-Specific Steps */}
            {platform === 'ios' && (
              <ol className="mt-4 space-y-3 text-sm text-[#3A423E]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">01</span>
                  <span className="leading-snug">
                    Open this page in <strong className="font-semibold text-[#141816]">Safari</strong>{' '}
                    and tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#141816]">
                      <Share className="w-3.5 h-3.5 text-[#1E4D3B]" />
                      Share
                    </span>{' '}
                    button.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">02</span>
                  <span className="leading-snug">
                    Scroll down and tap{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#141816]">
                      <PlusSquare className="w-3.5 h-3.5 text-[#1E4D3B]" />
                      Add to Home Screen
                    </span>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">03</span>
                  <span className="leading-snug">
                    Tap <strong className="font-semibold text-[#141816]">Add</strong> in the top
                    corner to launch VTennis from your Home Screen.
                  </span>
                </li>
              </ol>
            )}

            {platform === 'android' && (
              <ol className="mt-4 space-y-3 text-sm text-[#3A423E]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">01</span>
                  <span className="leading-snug">
                    Open this page in <strong className="font-semibold text-[#141816]">Chrome</strong>{' '}
                    and tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#141816]">
                      <MoreVertical className="w-3.5 h-3.5 text-[#1E4D3B]" />
                      Menu
                    </span>{' '}
                    button in the top corner.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">02</span>
                  <span className="leading-snug">
                    Tap <strong className="font-semibold text-[#141816]">Install app</strong> or{' '}
                    <strong className="font-semibold text-[#141816]">Add to Home screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">03</span>
                  <span className="leading-snug">
                    Confirm <strong className="font-semibold text-[#141816]">Install</strong> to
                    add VTennis to your apps.
                  </span>
                </li>
              </ol>
            )}

            {platform === 'desktop' && (
              <ol className="mt-4 space-y-3 text-sm text-[#3A423E]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">01</span>
                  <span className="leading-snug">
                    In Chrome or Edge, look for the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#141816]">
                      <Download className="w-3.5 h-3.5 text-[#1E4D3B]" />
                      Install
                    </span>{' '}
                    icon on the right side of the address bar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">02</span>
                  <span className="leading-snug">
                    Click <strong className="font-semibold text-[#141816]">Install</strong> to open
                    VTennis in its own standalone window.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="mt-5 w-full min-h-[44px] py-2.5 text-sm font-medium text-white bg-[#1E4D3B] hover:bg-[#173D2E] rounded-md transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Legal & Privacy Modal */}
      {showLegalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowLegalModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-lg bg-[#F6F6F3] border border-neutral-300 p-4 sm:p-5 text-left text-[#141816] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="legal-modal-title"
                  className="text-base font-semibold tracking-tight text-[#141816]"
                >
                  Legal &amp; Privacy
                </h2>
                <p className="mt-0.5 text-xs text-[#636B67]">
                  VTennis — Offline Tactical Tennis
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                aria-label="Close legal and privacy notice"
                className="p-2 -m-1 text-[#636B67] hover:text-[#141816] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section Switcher */}
            <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-md bg-neutral-200/80">
              <button
                type="button"
                onClick={() => setLegalTab('privacy')}
                className={`py-1.5 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  legalTab === 'privacy'
                    ? 'bg-white text-[#141816] font-semibold shadow-xs'
                    : 'text-[#4A524E] hover:text-[#141816]'
                }`}
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setLegalTab('terms')}
                className={`py-1.5 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  legalTab === 'terms'
                    ? 'bg-white text-[#141816] font-semibold shadow-xs'
                    : 'text-[#4A524E] hover:text-[#141816]'
                }`}
              >
                Terms &amp; Disclaimers
              </button>
            </div>

            {legalTab === 'privacy' ? (
              <div className="mt-4 space-y-3 text-xs sm:text-sm text-[#3A423E] leading-relaxed">
                <p>
                  <strong className="font-semibold text-[#141816]">No Personal Data Collected:</strong>{' '}
                  VTennis does not collect, store, sell, or share any personal information. There are no user accounts, ads, analytics trackers, or third-party tracking cookies.
                </p>
                <p>
                  <strong className="font-semibold text-[#141816]">Local Device Storage &amp; Offline Cache:</strong>{' '}
                  VTennis stores only non-personal app preferences (such as your one-hand button alignment) and offline game files locally on your device so you can play without an internet connection. You can clear this data anytime through your browser or device settings.
                </p>
                <p>
                  <strong className="font-semibold text-[#141816]">Anonymous Availability Check:</strong>{' '}
                  When your device is online, the app makes a minimal, anonymous request to its own host only to check app availability and updates. No personal identifiers are sent.
                </p>
                <p>
                  <strong className="font-semibold text-[#141816]">Contact:</strong>{' '}
                  For privacy or support questions, email{' '}
                  <a
                    href="mailto:augustusangmin99@gmail.com"
                    className="font-medium text-[#1E4D3B] underline underline-offset-2 hover:text-[#143528]"
                  >
                    augustusangmin99@gmail.com
                  </a>
                  .
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs sm:text-sm text-[#3A423E] leading-relaxed">
                <p>
                  <strong className="font-semibold text-[#141816]">Provided &ldquo;As Is&rdquo;:</strong>{' '}
                  VTennis is provided &ldquo;as is&rdquo; for entertainment purposes only, without warranties of any kind, express or implied. The author is not liable for any damages arising from use of the app and may update, modify, or discontinue the app at any time without prior notice.
                </p>
                <p>
                  <strong className="font-semibold text-[#141816]">Fictional Opponents &amp; Non-Affiliation:</strong>{' '}
                  All opponent names, profiles, and match statistics are entirely fictional. VTennis is an independent tennis game and is not affiliated with, sponsored by, or endorsed by the ATP, WTA, ITF, USTA, or any real tennis player or tournament.
                </p>
                <p>
                  <strong className="font-semibold text-[#141816]">Comfort &amp; Play Breaks:</strong>{' '}
                  Please take regular breaks during extended play sessions and adjust your device&rsquo;s volume and screen brightness to a comfortable level.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowLegalModal(false)}
              className="mt-5 w-full min-h-[44px] py-2.5 text-sm font-medium text-white bg-[#1E4D3B] hover:bg-[#173D2E] rounded-md transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
