export type AvailabilityState = 'unknown' | 'available' | 'unavailable';

const POLL_INTERVAL_MS = 15_000;
const RETRY_INTERVAL_MS = 5_000;
const FAILURE_THRESHOLD = 3;
const REQUEST_TIMEOUT_MS = 5_000;
export const AVAILABILITY_EVENT = 'pharma:availability';

let state: AvailabilityState = 'unknown';
let failures = 0;
let inFlight = false;
let timer = 0;

export function getAvailability(): AvailabilityState {
  return state;
}

function publish(next: AvailabilityState) {
  if (state === next) return;
  state = next;
  window.dispatchEvent(new CustomEvent(AVAILABILITY_EVENT, { detail: { state: next } }));
}

function schedule(delay: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { void checkAvailability(); }, delay);
}

async function checkAvailability() {
  if (inFlight) return;
  inFlight = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // The deployment root is the existing availability signal. The cache-busting
    // query keeps a stale CDN response from masking a pause or a resume.
    const response = await fetch(`/?t=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    });
    failures = 0;
    // A non-2xx response is the deployment's explicit paused signal, so it is
    // applied immediately. A network error is ambiguous and is debounced below.
    publish(response.ok ? 'available' : 'unavailable');
    schedule(POLL_INTERVAL_MS);
  } catch {
    // Network errors (offline, timeout, DNS) are not a deployment pause signal.
    // They never flip a confirmed state: an open Active session stays Active,
    // and a Paused session is never restored by a failed probe. Only a
    // successful non-2xx response changes state.
    failures += 1;
    if (failures >= FAILURE_THRESHOLD) {
      // Never determined and still unreachable: fail open to the application.
      if (state === 'unknown') publish('available');
      schedule(POLL_INTERVAL_MS);
    } else {
      schedule(RETRY_INTERVAL_MS);
    }
  } finally {
    window.clearTimeout(timeout);
    inFlight = false;
  }
}

void checkAvailability();
window.addEventListener('focus', () => { void checkAvailability(); });
window.addEventListener('online', () => { void checkAvailability(); });
window.addEventListener('pageshow', () => { void checkAvailability(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void checkAvailability();
});
