// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('react-router/dom', async () => {
  const rr = await vi.importActual('react-router');
  return { RouterProvider: rr.RouterProvider };
});

import SplashScreen, { REDUCED_SPLASH_TIMINGS, SPLASH_TIMINGS } from './SplashScreen.jsx';
import App from '../App.jsx';

const originalAudio = globalThis.Audio;
const originalImage = globalThis.Image;
const originalMatchMedia = window.matchMedia;
const originalFetch = globalThis.fetch;

function installMediaStubs({ playRejects = false, reducedMotion = false } = {}) {
  const audioInstances = [];
  const imageSources = [];

  class StubAudio {
    constructor(src) {
      this.src = src;
      this.preload = '';
      this.muted = false;
      this.paused = true;
      this.currentTime = 0;
      this.duration = 8.0;
      this.load = vi.fn();
      this.pause = vi.fn(() => {
        this.paused = true;
      });
      this.play = vi.fn(() => {
        if (playRejects) {
          return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
        }
        this.paused = false;
        return Promise.resolve();
      });
      audioInstances.push(this);
    }
  }

  class StubImage {
    constructor() {
      this.complete = false;
      this.onload = null;
      this.onerror = null;
      this._src = '';
    }
    set src(val) {
      this._src = val;
      imageSources.push(val);
      this.complete = true;
      Promise.resolve().then(() => this.onload?.());
    }
    get src() {
      return this._src;
    }
    decode() {
      return Promise.resolve();
    }
  }

  globalThis.Audio = StubAudio;
  globalThis.Image = StubImage;
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches:
      query === '(prefers-reduced-motion: reduce)'
        ? reducedMotion
        : query === '(min-width: 1024px)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

  return { audioInstances, imageSources };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  globalThis.Audio = originalAudio;
  globalThis.Image = originalImage;
  window.matchMedia = originalMatchMedia;
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('SplashScreen (Red Dot Transformation)', () => {
  it('preloads assets and runs black-dot -> logo1-reveal/hold -> dot-detach -> streak-reveal -> logo2-hold -> exit', async () => {
    const { audioInstances, imageSources } = installMediaStubs();
    const onComplete = vi.fn();

    render(<SplashScreen onComplete={onComplete} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(imageSources).toHaveLength(3);
    expect(imageSources.some((src) => src.includes('logo-1-letters'))).toBe(true);
    expect(imageSources.some((src) => src.includes('logo-1-extracted'))).toBe(true);
    expect(imageSources.some((src) => src.includes('logo-2'))).toBe(true);
    expect(audioInstances).toHaveLength(1);
    expect(audioInstances[0].preload).toBe('auto');
    expect(audioInstances[0].load).toHaveBeenCalledTimes(1);
    expect(audioInstances[0].play).toHaveBeenCalledTimes(1);

    const splash = screen.getByTestId('splash-screen');
    expect(splash).toHaveAttribute('data-phase', 'black-dot');
    expect(screen.getByTestId('splash-red-dot')).toBeInTheDocument();
    expect(screen.queryByTestId('splash-logo-1')).not.toBeInTheDocument();

    // First logo reveal (background transitions black -> white + dot locks onto logo 1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.logo1RevealMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'logo1-reveal');
    expect(screen.getByTestId('splash-logo-1')).toHaveAttribute('data-logo-variant', 'letters');
    expect(screen.getByTestId('splash-red-dot')).toBeInTheDocument();

    // Logo 1 hold (~2s) — independent red dot stays locked above the extracted letters
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.logo1HoldMs - SPLASH_TIMINGS.logo1RevealMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'logo1-hold');
    expect(screen.getByTestId('splash-logo-1')).toHaveAttribute('data-logo-variant', 'letters');
    expect(screen.getByTestId('splash-red-dot')).toBeInTheDocument();
    expect(screen.getByTestId('splash-red-dot')).toHaveClass('kavitha-dot-locked');

    // Red dot detachment
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.dotDetachMs - SPLASH_TIMINGS.logo1HoldMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'dot-detach');
    expect(screen.getByTestId('splash-red-dot')).toBeInTheDocument();

    // Horizontal red light streak + two-stage Logo 2 reveal (red character then black text)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.streakRevealMs - SPLASH_TIMINGS.dotDetachMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'streak-reveal');
    expect(screen.queryByTestId('splash-logo-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('splash-red-streak')).toBeInTheDocument();
    expect(screen.getByTestId('splash-logo-2-red')).toBeInTheDocument();
    expect(screen.getByTestId('splash-logo-2-text')).toBeInTheDocument();

    // Second logo settled final brand moment (~2s)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.logo2HoldMs - SPLASH_TIMINGS.streakRevealMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'logo2-hold');
    expect(screen.queryByTestId('splash-red-streak')).not.toBeInTheDocument();
    expect(screen.getByTestId('splash-logo-2')).toBeInTheDocument();

    // Seamless transition to main app
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.exitMs - SPLASH_TIMINGS.logo2HoldMs);
    });
    expect(splash).toHaveAttribute('data-phase', 'exit');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.completeMs - SPLASH_TIMINGS.exitMs);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('has no mute button, no skip button, keeps audio unmuted, and cannot be interrupted by clicks', async () => {
    const { audioInstances } = installMediaStubs();
    const onComplete = vi.fn();

    render(<SplashScreen onComplete={onComplete} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(audioInstances[0].muted).toBe(false);
    expect(audioInstances[0].volume).toBe(1);
    expect(screen.queryByRole('button', { name: /mute|unmute|sound|skip|continue|enter|start/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    fireEvent.pointerDown(screen.getByTestId('splash-screen'));
    fireEvent.click(screen.getByTestId('splash-screen'));
    expect(onComplete).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.completeMs);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('handles browser autoplay blocking with minimum first-interaction fallback and avoids duplicate play calls', async () => {
    const { audioInstances } = installMediaStubs({ playRejects: true });
    const onComplete = vi.fn();

    render(<SplashScreen onComplete={onComplete} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const splash = screen.getByTestId('splash-screen');
    expect(splash).toHaveAttribute('data-autoplay-blocked', 'true');
    expect(screen.getByTestId('splash-autoplay-notice')).toHaveTextContent('Tap anywhere for sound');
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    let resolveDeferredPlay;
    audioInstances[0].play = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveDeferredPlay = () => {
            audioInstances[0].paused = false;
            resolve();
          };
        })
    );

    // Consecutive touch/pointer/key events while play is pending must not trigger duplicate play calls.
    fireEvent.touchStart(window);
    fireEvent.pointerDown(window);
    fireEvent.keyDown(window, { key: 'Enter' });

    expect(audioInstances[0].play).toHaveBeenCalledTimes(1);
    expect(audioInstances[0].muted).toBe(false);
    expect(audioInstances[0].currentTime).toBeGreaterThanOrEqual(1.4);

    await act(async () => {
      resolveDeferredPlay();
      await Promise.resolve();
    });

    expect(splash).toHaveAttribute('data-autoplay-blocked', 'false');
    expect(screen.queryByTestId('splash-autoplay-notice')).not.toBeInTheDocument();

    // Subsequent interactions while audio is already playing must not restart or overlap audio.
    fireEvent.pointerDown(window);
    expect(audioInstances[0].play).toHaveBeenCalledTimes(1);
  });

  it('respects prefers-reduced-motion: reduce', async () => {
    installMediaStubs({ reducedMotion: true });
    const onComplete = vi.fn();

    render(<SplashScreen onComplete={onComplete} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const splash = screen.getByTestId('splash-screen');
    expect(splash).toHaveAttribute('data-reduced-motion', 'true');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REDUCED_SPLASH_TIMINGS.completeMs);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('falls back to extracted and then original logo asset if primary extracted letters fail to load', async () => {
    installMediaStubs();
    render(<SplashScreen onComplete={vi.fn()} />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.logo1RevealMs);
    });

    const logo1 = screen.getByTestId('splash-logo-1');
    expect(logo1).toHaveAttribute('data-logo-variant', 'letters');

    fireEvent.error(logo1);
    expect(screen.getByTestId('splash-logo-1')).toHaveAttribute('data-logo-variant', 'extracted');

    fireEvent.error(screen.getByTestId('splash-logo-1'));
    expect(screen.getByTestId('splash-logo-1')).toHaveAttribute('data-logo-variant', 'original');
  });

  it('runs once on App launch, transitions to home screen, and does not reappear during navigation', async () => {
    installMediaStubs();
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/dashboard/summary') {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          text: vi.fn().mockResolvedValue(
            JSON.stringify({
              totalBlogs: 0,
              draftBlogs: 0,
              totalThoughts: 0,
              recentBlogs: [],
              recentThoughts: [],
            })
          ),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: vi.fn().mockResolvedValue('[]'),
      });
    });

    window.history.pushState({}, '', '/');
    render(<App />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('splash-screen')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SPLASH_TIMINGS.completeMs);
    });

    expect(screen.queryByTestId('splash-screen')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Writing Desk' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Writing Library/i }));
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(screen.queryByTestId('splash-screen')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Thoughts/i }));
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();
    expect(screen.queryByTestId('splash-screen')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Settings/i }));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByTestId('splash-screen')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /^Home$/i }));
    expect(await screen.findByRole('heading', { name: 'Writing Desk' })).toBeInTheDocument();
    expect(screen.queryByTestId('splash-screen')).not.toBeInTheDocument();

    // Fresh launch / session remount replays the intro once consistently.
    cleanup();
    render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId('splash-screen')).toBeInTheDocument();
  });
});
