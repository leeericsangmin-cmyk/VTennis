import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+3.25rem)] right-2.5 sm:top-auto sm:right-auto sm:bottom-3 sm:left-3 z-40 inline-flex items-center gap-1.5 rounded-md bg-[#141816]/92 border border-white/15 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[10px] sm:text-[11px] font-mono text-[#F6F6F3] shadow-sm pointer-events-none"
    >
      <WifiOff className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#DCF218]" />
      <span>Offline</span>
    </div>
  );
}
