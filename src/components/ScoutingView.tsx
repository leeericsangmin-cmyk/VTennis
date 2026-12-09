import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, RotateCcw } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { AIOpponentProfile } from '../types/tennis';

interface ScoutingViewProps {
  opponents: AIOpponentProfile[];
  selectedOpponent: AIOpponentProfile;
  onSelectOpponent: (opponent: AIOpponentProfile) => void;
  onBeginMatch: () => void;
  onBackToWelcome: () => void;
  onOpenTutorial?: () => void;
}

function getInitials(name: string): string {
  return name
    .replace(/\./g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function ScoutingView({
  opponents,
  selectedOpponent,
  onSelectOpponent,
  onBeginMatch,
  onBackToWelcome,
  onOpenTutorial,
}: ScoutingViewProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointer);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  const selectedIndex = Math.max(
    0,
    opponents.findIndex((opp) => opp.id === selectedOpponent.id)
  );

  return (
    <div className="min-h-dvh bg-[#F6F6F3] text-[#141816] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="w-full border-b border-neutral-200/90 bg-[#F6F6F3] shrink-0 pt-safe">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3 sm:gap-8">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="text-base sm:text-lg font-bold tracking-tight text-[#141816] hover:text-[#1E4D3B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            VTennis
          </button>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onBeginMatch}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 min-h-[38px] sm:min-h-[40px] text-xs sm:text-sm font-medium text-white bg-[#1E4D3B] hover:bg-[#173D2E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Begin Match
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-8 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-8 flex flex-col gap-5 sm:gap-7">
        {/* Page Heading */}
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-[#141816]">
            Select Opponents
          </h1>

          {onOpenTutorial && (
            <button
              type="button"
              onClick={onOpenTutorial}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#636B67] hover:text-[#1E4D3B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Learn to Play
            </button>
          )}
        </div>

        {/* Scroll-Down Player Selector */}
        <section aria-label="Select Opponent" className="relative" ref={dropdownRef}>
          <label
            htmlFor="opponent-scroll-select"
            className="block text-xs font-medium text-[#636B67] mb-2"
          >
            Select Opponent ({selectedIndex + 1} of {opponents.length})
          </label>

          <button
            id="opponent-scroll-select"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
            onClick={() => setDropdownOpen((open) => !open)}
            className={`w-full min-h-[58px] px-3.5 sm:px-4 py-3 rounded-lg border bg-white text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
              dropdownOpen
                ? 'border-[#1E4D3B] ring-2 ring-[#1E4D3B]/15'
                : 'border-neutral-200/90 hover:border-neutral-400'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-md bg-[#1E4D3B] text-[#DCF218] flex items-center justify-center font-mono text-xs font-semibold shrink-0 tabular-nums">
                {getInitials(selectedOpponent.name)}
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-semibold text-[#141816] truncate">
                  {selectedOpponent.name}
                </div>
                <div className="text-xs text-[#636B67] truncate">
                  {selectedOpponent.archetype} · {selectedOpponent.handedness}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="font-mono text-xs text-[#636B67] tabular-nums hidden sm:inline">
                {selectedOpponent.avgFirstServeMph} mph
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#636B67] transition-transform duration-150 ${
                  dropdownOpen ? 'rotate-180 text-[#1E4D3B]' : ''
                }`}
              />
            </div>
          </button>

          {dropdownOpen && (
            <div
              role="listbox"
              aria-label="Opponents"
              className="mt-2 rounded-lg border border-neutral-200/90 bg-white shadow-lg overflow-hidden"
            >
              <div className="max-h-[260px] overflow-y-auto overscroll-contain divide-y divide-neutral-100">
                {opponents.map((opp, idx) => {
                  const active = opp.id === selectedOpponent.id;
                  return (
                    <button
                      key={opp.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onSelectOpponent(opp);
                        setDropdownOpen(false);
                      }}
                      className={`w-full min-h-[58px] px-3.5 sm:px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1E4D3B] text-white'
                          : 'bg-white text-[#141816] hover:bg-[#F3F5F2]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-md flex items-center justify-center font-mono text-xs font-semibold shrink-0 tabular-nums ${
                            active
                              ? 'bg-white/15 text-[#DCF218]'
                              : 'bg-[#F0F2EE] text-[#1E4D3B]'
                          }`}
                        >
                          {getInitials(opp.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">
                            <span
                              className={`font-mono text-[11px] mr-1.5 tabular-nums ${
                                active ? 'text-white/70' : 'text-[#636B67]'
                              }`}
                            >
                              0{idx + 1}
                            </span>
                            {opp.name}
                          </div>
                          <div
                            className={`text-xs truncate ${
                              active ? 'text-white/80' : 'text-[#636B67]'
                            }`}
                          >
                            {opp.archetype} · {opp.handedness}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            active ? 'text-[#DCF218]' : 'text-[#636B67]'
                          }`}
                        >
                          {opp.avgFirstServeMph} mph
                        </span>
                        {active && <Check className="w-4 h-4 text-[#DCF218]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Selected Player Identity (Name + Type of Player) */}
        <section className="p-5 sm:p-7 rounded-lg bg-white border border-neutral-200/90 flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6">
          <div>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#141816]">
              {selectedOpponent.name}
            </h2>
            <div className="mt-1 text-sm sm:text-lg font-medium text-[#1E4D3B]">
              {selectedOpponent.archetype}
            </div>
          </div>

          <div className="flex items-baseline gap-6 sm:gap-8 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-neutral-200/80">
            <div>
              <div className="text-[11px] sm:text-xs text-[#636B67]">Hand</div>
              <div className="mt-0.5 sm:mt-1 text-sm sm:text-lg font-medium text-[#141816]">
                {selectedOpponent.handedness}
              </div>
            </div>
            <div>
              <div className="text-[11px] sm:text-xs text-[#636B67]">1st Serve</div>
              <div className="mt-0.5 sm:mt-1 text-lg sm:text-2xl font-mono font-semibold text-[#141816] tabular-nums">
                {selectedOpponent.avgFirstServeMph}{' '}
                <span className="text-[11px] sm:text-xs font-normal text-[#636B67]">mph</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
