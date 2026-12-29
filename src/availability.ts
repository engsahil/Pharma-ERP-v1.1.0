const POLL_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 5_000;

const root = document.getElementById('root');
let unavailable = false;
let inFlight = false;

function setUnavailable(value: boolean) {
  if (!root || unavailable === value) return;
  unavailable = value;
  // Native inert prevents pointer and keyboard operation without changing the UI.
  root.inert = value;
}

async function checkAvailability() {
  if (!root || inFlight) return;
  inFlight = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // Use the existing deployment URL; this does not add an API or backend.
    const response = await fetch('/', {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    });
    setUnavailable(!response.ok);
  } catch {
    setUnavailable(true);
  } finally {
    window.clearTimeout(timeout);
    inFlight = false;
  }
}

if (root) {
  window.setInterval(() => void checkAvailability(), POLL_INTERVAL_MS);
  window.addEventListener('focus', () => void checkAvailability());
  window.addEventListener('online', () => void checkAvailability());
  window.addEventListener('pageshow', () => void checkAvailability());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkAvailability();
  });
  void checkAvailability();
}
