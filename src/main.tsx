import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { soundEngine } from './game/sound';
import {
  isAppLocked,
  registerSWRegistrationCallback,
  registerTeardownCallback,
} from './services/killSwitchService';

let swRegistered = false;

function ensureServiceWorkerRegistered() {
  if (swRegistered || isAppLocked()) return;
  swRegistered = true;
  try {
    registerSW({ immediate: true });
  } catch {
    swRegistered = false;
  }
}

registerSWRegistrationCallback(ensureServiceWorkerRegistered);
registerTeardownCallback(() => {
  swRegistered = false;
  soundEngine.shutdown();
});

// Keep same-origin links inside the iOS standalone PWA window (moved out of index.html for strict CSP)
function installIOSStandaloneLinkHandler() {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone !== true) return;
  document.addEventListener(
    'click',
    (event) => {
      let target = event.target as HTMLElement | null;
      while (target && target.tagName !== 'A') {
        target = target.parentElement;
      }
      if (!target || !(target instanceof HTMLAnchorElement) || !target.href) return;
      const href = target.getAttribute('href');
      if (
        !href ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        target.hasAttribute('download')
      ) {
        return;
      }
      try {
        const dest = new URL(target.href, window.location.href);
        if (
          (dest.protocol === 'https:' || dest.protocol === 'http:') &&
          dest.origin === window.location.origin
        ) {
          event.preventDefault();
          window.location.href = dest.href;
        }
      } catch {
        // Ignore malformed URLs
      }
    },
    false
  );
}

installIOSStandaloneLinkHandler();
soundEngine.installUnlockListeners();

if (!isAppLocked()) {
  ensureServiceWorkerRegistered();
}

createRoot(document.getElementById('root')!).render(<App />);
