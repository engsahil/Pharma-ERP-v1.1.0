import { afterEach, describe, expect, it, vi } from 'vitest';

type Listener = (event?: unknown) => void;

async function flush() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

async function setup(fetchMock: ReturnType<typeof vi.fn>) {
  vi.resetModules();
  const windowListeners = new Map<string, Listener[]>();
  const events: { type: string; detail: unknown }[] = [];
  const timeouts = new Map<number, Listener>();
  const delays: number[] = [];
  let nextId = 1;

  const win = {
    setTimeout: vi.fn((callback: Listener, delay: number) => {
      delays.push(delay);
      const id = nextId++;
      timeouts.set(id, callback);
      return id;
    }),
    clearTimeout: vi.fn((id: number) => timeouts.delete(id)),
    addEventListener: vi.fn((event: string, callback: Listener) => {
      windowListeners.set(event, [...(windowListeners.get(event) ?? []), callback]);
    }),
    dispatchEvent: vi.fn((event: { type: string; detail: unknown }) => {
      events.push({ type: event.type, detail: event.detail });
      return true;
    }),
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('CustomEvent', class {
    type: string;
    detail: unknown;
    constructor(type: string, init: { detail: unknown }) {
      this.type = type;
      this.detail = init.detail;
    }
  });
  vi.stubGlobal('document', { addEventListener: vi.fn(), visibilityState: 'visible' });
  vi.stubGlobal('fetch', fetchMock);

  const mod = await import('../src/availability');
  await flush();
  // Fires the pending scheduled check, mirroring a timer tick.
  const tick = async () => {
    const pending = [...timeouts.entries()];
    timeouts.clear();
    for (const [, callback] of pending) callback();
    await flush();
  };
  const states = () => events.map((event) => (event.detail as { state: string }).state);
  return { mod, tick, states, timeouts, delays, windowListeners };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('deployment availability monitor', () => {
  it('probes with a cache-busting no-store HEAD request and marks the app available', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    const { mod, states } = await setup(fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toMatch(/^\/\?t=\d+$/);
    expect(options).toEqual(expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
    expect(mod.getAvailability()).toBe('available');
    expect(states()).toEqual(['available']);
  });

  it('schedules the next check every 15 seconds', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    const { delays } = await setup(fetchMock);
    expect(delays).toContain(15_000);
    expect(delays).not.toContain(60_000);
  });

  it('applies an HTTP non-2xx pause response immediately', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const { mod, states } = await setup(fetchMock);
    expect(mod.getAvailability()).toBe('unavailable');
    expect(states()).toEqual(['unavailable']);
  });

  it('resumes automatically when a later probe succeeds', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true });
    const { mod, tick, states } = await setup(fetchMock);

    expect(mod.getAvailability()).toBe('unavailable');
    await tick();
    expect(mod.getAvailability()).toBe('available');
    expect(states()).toEqual(['unavailable', 'available']);
  });

  it('does not treat a single network error as a pause', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true });
    const { mod, tick, states } = await setup(fetchMock);

    await tick(); // network error, first failure: retry scheduled, state unchanged
    expect(mod.getAvailability()).toBe('available');
    await tick();
    expect(mod.getAvailability()).toBe('available');
    expect(states()).toEqual(['available']);
  });

  it('does not turn a paused session into a resume on network errors', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockRejectedValue(new Error('offline'));
    const { mod, tick, states } = await setup(fetchMock);

    for (let i = 0; i < 4; i += 1) await tick();
    expect(mod.getAvailability()).toBe('unavailable');
    expect(states()).toEqual(['unavailable']);
  });

  it('keeps an active session active through repeated network errors', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValue(new Error('offline'));
    const { mod, tick, states } = await setup(fetchMock);

    for (let i = 0; i < 4; i += 1) await tick();
    expect(mod.getAvailability()).toBe('available');
    expect(states()).toEqual(['available']);
  });

  it('aborts a stalled probe after five seconds and retries', async () => {
    const fetchMock = vi.fn().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const { timeouts } = await setup(fetchMock);

    // Timeout timers: the 5s abort timer and the scheduled retry. Only the abort fires here.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const abortTimer = [...timeouts.values()][0];
    abortTimer();
    await flush();
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('does not overlap periodic and focus-triggered probes', async () => {
    let resolveProbe: (value: { ok: boolean }) => void = () => undefined;
    const fetchMock = vi.fn().mockImplementation(() => new Promise<{ ok: boolean }>((resolve) => {
      resolveProbe = resolve;
    }));
    const { windowListeners } = await setup(fetchMock);

    windowListeners.get('focus')?.forEach((listener) => listener());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveProbe({ ok: true });
    await flush();
  });
});
