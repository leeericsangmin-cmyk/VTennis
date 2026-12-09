import { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Automatically hide when already running in standalone/installed mode
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop native install flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#1E4D3B] bg-white hover:bg-[#F0F2EE] border border-neutral-300/90 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="sm:hidden">Install</span>
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  // iOS Safari guided Add to Home Screen flow
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#1E4D3B] bg-white hover:bg-[#F0F2EE] border border-neutral-300/90 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="sm:hidden">Install</span>
          <span className="hidden sm:inline">Install App</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-lg bg-[#F6F6F3] border border-neutral-300 p-4 sm:p-5 text-[#141816] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="ios-install-title"
                    className="text-base font-semibold tracking-tight text-[#141816]"
                  >
                    Install VTennis on iOS
                  </h2>
                  <p className="mt-0.5 text-xs text-[#636B67]">
                    Add to your Home Screen for full-screen offline play.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-2 -m-1 text-[#636B67] hover:text-[#141816] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="mt-4 space-y-3 text-sm text-[#3A423E]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">
                    01
                  </span>
                  <span className="leading-snug">
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#141816]">
                      <Share className="w-3.5 h-3.5 text-[#1E4D3B]" />
                      Share
                    </span>{' '}
                    button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">
                    02
                  </span>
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
                  <span className="font-mono text-xs font-semibold text-[#1E4D3B] mt-0.5">
                    03
                  </span>
                  <span className="leading-snug">
                    Tap <strong className="font-semibold text-[#141816]">Add</strong> in the top
                    corner to launch VTennis as an app.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] py-2.5 text-sm font-medium text-white bg-[#1E4D3B] hover:bg-[#173D2E] rounded-md transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
