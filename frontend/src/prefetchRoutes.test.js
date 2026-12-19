// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadBlogEditorPage,
  loadBlogLibrary,
  loadSettingsPage,
  loadThoughtPage,
  nonEditorRouteLoaders,
} from './App.jsx';
import { prefetchRoutes, scheduleIdlePrefetch } from './prefetchRoutes.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('prefetchRoutes', () => {
  it('exports only the non-editor route loaders for prefetching', () => {
    expect(nonEditorRouteLoaders).toEqual([
      loadBlogLibrary,
      loadThoughtPage,
      loadSettingsPage,
    ]);
    expect(nonEditorRouteLoaders).not.toContain(loadBlogEditorPage);
  });

  it('calls each non-editor loader once via requestIdleCallback and never calls the editor loader', async () => {
    const libraryLoader = vi.fn().mockResolvedValue({});
    const thoughtsLoader = vi.fn().mockResolvedValue({});
    const settingsLoader = vi.fn().mockResolvedValue({});
    const editorLoader = vi.fn().mockResolvedValue({});

    let idleCallback;
    const requestIdleCallbackFn = vi.fn((cb) => {
      idleCallback = cb;
    });

    scheduleIdlePrefetch([libraryLoader, thoughtsLoader, settingsLoader], {
      requestIdleCallbackFn,
    });

    expect(requestIdleCallbackFn).toHaveBeenCalledTimes(1);
    expect(libraryLoader).not.toHaveBeenCalled();

    idleCallback();
    await Promise.resolve();
    await Promise.resolve();

    expect(libraryLoader).toHaveBeenCalledTimes(1);
    expect(thoughtsLoader).toHaveBeenCalledTimes(1);
    expect(settingsLoader).toHaveBeenCalledTimes(1);
    expect(editorLoader).not.toHaveBeenCalled();
  });

  it('uses setTimeout fallback when requestIdleCallback is unavailable', async () => {
    vi.useFakeTimers();
    const loaderA = vi.fn().mockResolvedValue({});
    const loaderB = vi.fn().mockResolvedValue({});

    scheduleIdlePrefetch([loaderA, loaderB], {
      requestIdleCallbackFn: undefined,
      setTimeoutFn: globalThis.setTimeout,
    });

    expect(loaderA).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();

    expect(loaderA).toHaveBeenCalledTimes(1);
    expect(loaderB).toHaveBeenCalledTimes(1);
  });

  it('silently ignores rejected and synchronous loader failures', async () => {
    const unhandled = vi.fn();
    window.addEventListener('unhandledrejection', unhandled);

    const rejectedLoader = vi.fn().mockRejectedValue(new Error('Offline'));
    const throwingLoader = vi.fn(() => {
      throw new Error('Sync failure');
    });
    const okLoader = vi.fn().mockResolvedValue({});

    prefetchRoutes([rejectedLoader, throwingLoader, okLoader]);
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));

    expect(rejectedLoader).toHaveBeenCalledTimes(1);
    expect(throwingLoader).toHaveBeenCalledTimes(1);
    expect(okLoader).toHaveBeenCalledTimes(1);
    expect(unhandled).not.toHaveBeenCalled();

    window.removeEventListener('unhandledrejection', unhandled);
  });
});
