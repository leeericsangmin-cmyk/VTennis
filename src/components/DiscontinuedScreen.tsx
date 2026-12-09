import { useEffect } from 'react';

export function DiscontinuedScreen() {
  useEffect(() => {
    // Trap back/forward navigation so previous routes cannot be re-entered
    try {
      window.history.pushState(null, '', window.location.href);
    } catch {
      // Ignore history API restrictions
    }

    const handlePopState = () => {
      try {
        window.history.pushState(null, '', window.location.href);
      } catch {
        // Ignore
      }
    };

    // Trap capture-phase keyboard events so shortcuts & menus cannot be triggered
    const handleKeyDownCapture = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDownCapture, true);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDownCapture, true);
    };
  }, []);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-0 z-[9999] flex min-h-dvh w-full items-center justify-center bg-[#F6F6F3] px-6 text-[#141816] select-none"
    >
      <div className="max-w-md text-center space-y-3">
        <p className="text-base sm:text-lg font-medium tracking-tight text-[#141816]">
          This application has been discontinued by the author.
        </p>
      </div>
    </div>
  );
}
