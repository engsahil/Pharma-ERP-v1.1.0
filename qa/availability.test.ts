import { afterEach, describe, expect, it, vi } from 'vitest';

type Listener = () => void;

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

async function setup(fetchMock: ReturnType<typeof vi.fn>) {
  vi.resetModules();
  const root = { inert: false };
  const listeners = new Map<string, Listener>();
  const intervals: { callback: Listener; delay: number }[] = [];
  const timeouts = new Map<number, Listener>();
  let nextId = 1;

  vi.stubGlobal('window', {
    setInterval: vi.fn((callback: Listener, delay: number) => {
      intervals.push({ callback, delay });
      return nextId++;
    }),
    setTimeout: vi.fn((callback: Listener) => {
      const id = nextId++;
      timeouts.set(id, callback);
      return id;
    }),
    clearTimeout: vi.fn((id: number) => timeouts.delete(id)),
    addEventListener: vi.fn((event: string, callback: Listener) => listeners.set(event, callback)),
  });
  vi.stubGlobal('document', {
    getElementById: vi.fn(() => root),
    addEventListener: vi.fn(),
    visibilityState: 'visible',
  });
  vi.stubGlobal('fetch', fetchMock);

  await import('../src/availability');
  await flush();
  return { root, listeners, intervals, timeouts };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('deployment availability monitor', () => {
  it('uses a no-store HEAD probe and polls once per minute', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    const { root, intervals } = await setup(fetchMock);

    expect(fetchMock).toHaveBeenCalledWith('/', expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
    expect(intervals).toHaveLength(1);
    expect(intervals[0].delay).toBe(60_000);
    expect(root.inert).toBe(false);
  });

  it('locks after a failed probe and automatically recovers on the next poll', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('deployment paused'))
      .mockResolvedValueOnce({ ok: true });
    const { root, intervals } = await setup(fetchMock);

    expect(root.inert).toBe(true);
    intervals[0].callback();
    await flush();
    expect(root.inert).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('treats an HTTP pause response as unavailable', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const { root } = await setup(fetchMock);
    expect(root.inert).toBe(true);
  });

  it('aborts a stalled probe after five seconds', async () => {
    const fetchMock = vi.fn().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const { root, timeouts } = await setup(fetchMock);

    expect(root.inert).toBe(false);
    [...timeouts.values()][0]();
    await flush();
    expect(root.inert).toBe(true);
  });

  it('does not overlap periodic and focus-triggered probes', async () => {
    let resolveProbe: (value: { ok: boolean }) => void = () => undefined;
    const fetchMock = vi.fn().mockImplementation(() => new Promise<{ ok: boolean }>((resolve) => {
      resolveProbe = resolve;
    }));
    const { listeners, intervals } = await setup(fetchMock);

    listeners.get('focus')?.();
    intervals[0].callback();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveProbe({ ok: true });
    await flush();
  });
});
