export type KillSwitchStatus = 'active' | 'discontinued';

const LOCK_KEY = 'app_discontinued';
const FETCH_TIMEOUT_MS = 8_000; // Background check timeout; never blocks UI startup

type TeardownCallback = () => void;
type SWRegisterCallback = () => void;

const teardownCallbacks = new Set<TeardownCallback>();
let swRegisterCallback: SWRegisterCallback | null = null;
let inFlightCheck: Promise<KillSwitchStatus> | null = null;

interface VersionPayload {
  active?: unknown;
  killSwitch?: unknown;
  discontinued?: unknown;
}

export function registerTeardownCallback(cb: TeardownCallback): () => void {
  teardownCallbacks.add(cb);
  return () => {
    teardownCallbacks.delete(cb);
  };
}

export function registerSWRegistrationCallback(cb: SWRegisterCallback): void {
  swRegisterCallback = cb;
}

export function isAppLocked(): boolean {
  try {
    return window.localStorage.getItem(LOCK_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

function isSameOriginResponse(response: Response): boolean {
  if (!response.url) return true;
  try {
    const finalOrigin = new URL(response.url, window.location.href).origin;
    return finalOrigin === window.location.origin;
  } catch {
    return false;
  }
}

function isExplicitlyDiscontinuedPayload(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const data = value as VersionPayload;
  return (
    data.active === false ||
    data.killSwitch === true ||
    data.discontinued === true
  );
}

function isExplicitlyActivePayload(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const data = value as VersionPayload;
  return (
    data.active === true &&
    data.killSwitch === false &&
    data.discontinued === false
  );
}

type SingleFetchResult = 'valid' | 'explicit_kill' | 'unreachable';

/**
 * Checks `./version.json` over the network.
 * - Returns `'explicit_kill'` ONLY on a real same-origin HTTP response that explicitly
 *   confirms discontinuation (HTTP 404/410, `x-kill-switch: true`, or JSON with
 *   `active: false` / `killSwitch: true` / `discontinued: true`).
 * - Returns `'unreachable'` for offline states, network errors, timeouts, 5xx errors,
 *   captive-portal redirects, or HTML proxy pages so users are NEVER locked out when
 *   internet cuts off, mobile data runs out, or Airplane Mode is active.
 */
async function performSingleHeartbeatFetch(): Promise<SingleFetchResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `./version.json?hb=${Date.now()}`;
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });

    // Cross-origin redirects (e.g., captive-portal Wi-Fi login / airplane Wi-Fi splash)
    // must be treated as unreachable rather than a kill signal.
    if (!isSameOriginResponse(response)) {
      return 'unreachable';
    }

    // Explicit same-origin unpublished/removed responses
    if (response.status === 404 || response.status === 410) {
      return 'explicit_kill';
    }

    // Explicit same-origin kill-switch response header
    const killHeader = response.headers.get('x-kill-switch');
    if (killHeader && killHeader.trim().toLowerCase() === 'true') {
      return 'explicit_kill';
    }

    // Any other non-200 status (5xx, 401/403 proxy, 429, etc.) is treated as unreachable
    if (response.status !== 200) {
      return 'unreachable';
    }

    // Parse JSON strictly; HTML captive portals or malformed responses are treated as unreachable
    let parsed: unknown;
    try {
      const text = await response.text();
      parsed = JSON.parse(text);
    } catch {
      return 'unreachable';
    }

    if (isExplicitlyDiscontinuedPayload(parsed)) {
      return 'explicit_kill';
    }

    if (isExplicitlyActivePayload(parsed)) {
      return 'valid';
    }

    return 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function deleteAllIndexedDBDatabases(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const idbWithList = indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string }>>;
  };
  if (typeof idbWithList.databases !== 'function') return;

  try {
    const dbs = await idbWithList.databases();
    await Promise.all(
      dbs.map(
        (db) =>
          new Promise<void>((resolve) => {
            if (!db.name) {
              resolve();
              return;
            }
            try {
              const req = indexedDB.deleteDatabase(db.name);
              req.onsuccess = () => resolve();
              req.onerror = () => resolve();
              req.onblocked = () => resolve();
            } catch {
              resolve();
            }
          })
      )
    );
  } catch {
    // Ignore unsupported environments
  }
}

async function unregisterAllServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations.map((reg) => reg.unregister().catch(() => false))
    );
  } catch {
    // Ignore unsupported environments
  }
}

async function deleteAllCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
  } catch {
    // Ignore unsupported environments
  }
}

const VTENNIS_STORAGE_KEYS = [
  'vtennis_thumb_align',
  'courtline_thumb_align',
  'last_verified_online_at',
  LOCK_KEY,
];

function clearVTennisLocalStorage(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith('vtennis_') ||
          key.startsWith('courtline_') ||
          VTENNIS_STORAGE_KEYS.includes(key))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => {
      window.localStorage.removeItem(key);
    });
    window.localStorage.setItem(LOCK_KEY, 'true');
  } catch {
    // Storage may be disabled
  }
}

/**
 * Full Wipe & Permanent Lockout (invoked ONLY on confirmed explicit server discontinuation):
 * 1. Runs all registered runtime teardown callbacks (stops audio, timers, loops).
 * 2. Removes only VTennis's own localStorage keys, then writes ONLY the single lock key.
 * 3. Deletes all IndexedDB databases, unregisters all SWs, and deletes all Cache Storage entries.
 */
export async function triggerKillSwitchAndWipe(): Promise<void> {
  teardownCallbacks.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore individual teardown errors
    }
  });

  clearVTennisLocalStorage();

  await Promise.allSettled([
    deleteAllIndexedDBDatabases(),
    unregisterAllServiceWorkers(),
    deleteAllCaches(),
  ]);
}

async function runVerification(): Promise<KillSwitchStatus> {
  // Unlimited offline play: never lock or wipe while offline
  if (!isNavigatorOnline()) {
    return isAppLocked() ? 'discontinued' : 'active';
  }

  const result = await performSingleHeartbeatFetch();

  if (result === 'explicit_kill') {
    await triggerKillSwitchAndWipe();
    return 'discontinued';
  }

  if (result === 'valid') {
    try {
      window.localStorage.removeItem(LOCK_KEY);
    } catch {
      // Ignore storage write failure
    }
    if (swRegisterCallback) {
      try {
        swRegisterCallback();
      } catch {
        // Ignore SW registration failure
      }
    }
    return 'active';
  }

  // Network unreachable / timeout / captive portal / 5xx: keep cached offline play active
  return isAppLocked() ? 'discontinued' : 'active';
}

/**
 * Performs a non-blocking background verification check (deduplicating overlapping calls).
 */
export function verifyKillSwitch(): Promise<KillSwitchStatus> {
  if (inFlightCheck) {
    return inFlightCheck;
  }
  const promise = runVerification().finally(() => {
    inFlightCheck = null;
  });
  inFlightCheck = promise;
  return promise;
}
