import { useCallback, useEffect, useRef, useState } from 'react';
import logo1LettersSrc from '../assets/splash/logo-1-letters.png';
import logo1ExtractedSrc from '../assets/splash/logo-1-extracted.png';
import logo1FallbackSrc from '../assets/splash/logo-1.png';
import logo2Src from '../assets/splash/logo-2.png';
import startupSoundSrc from '../assets/splash/startup-sound.wav';

export const SPLASH_TIMINGS = {
  preloadTimeoutMs: 600,
  logo1RevealMs: 1100,
  logo1HoldMs: 1950,
  dotDetachMs: 3850,
  streakRevealMs: 4350,
  logo2HoldMs: 5600,
  exitMs: 7600,
  completeMs: 8200,
};

export const REDUCED_SPLASH_TIMINGS = {
  preloadTimeoutMs: 400,
  logo1RevealMs: 250,
  logo1HoldMs: 550,
  logo2HoldMs: 1550,
  exitMs: 2800,
  completeMs: 3200,
};

function preloadImage(src) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve();
      return;
    }
    const img = new Image();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    img.onerror = done;
    img.src = src;
    if (img.complete) {
      done();
    }
  });
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function SplashScreen({ onComplete }) {
  const [reducedMotion] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState('black-dot');
  const [logo1Variant, setLogo1Variant] = useState('letters');
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const audioRef = useRef(null);
  const timelineStartRef = useRef(null);
  const playPendingRef = useRef(false);
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finishSplash = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    playPendingRef.current = false;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    onCompleteRef.current?.();
  }, []);

  const attemptAudioPlay = useCallback((syncOffset = true) => {
    const audio = audioRef.current;
    if (!audio || finishedRef.current || !audio.paused || playPendingRef.current) {
      return;
    }

    audio.muted = false;
    audio.volume = 1;

    if (syncOffset && timelineStartRef.current !== null) {
      const elapsedSec = Math.max(0, (performance.now() - timelineStartRef.current) / 1000);
      if (!Number.isNaN(audio.duration) && audio.duration > 0 && elapsedSec >= audio.duration) {
        return;
      }
      try {
        if (Number.isFinite(elapsedSec)) {
          audio.currentTime = elapsedSec;
        }
      } catch {
        // Ignore seek errors before audio metadata is ready.
      }
    }

    try {
      const playResult = audio.play();
      if (playResult && typeof playResult.then === 'function') {
        playPendingRef.current = true;
        playResult
          .then(() => {
            playPendingRef.current = false;
            setAutoplayBlocked(false);
          })
          .catch(() => {
            playPendingRef.current = false;
            if (!finishedRef.current) {
              setAutoplayBlocked(true);
            }
          });
      } else {
        playPendingRef.current = false;
        setAutoplayBlocked(false);
      }
    } catch {
      playPendingRef.current = false;
      if (!finishedRef.current) {
        setAutoplayBlocked(true);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timers = [];

    const audio = typeof Audio !== 'undefined' ? new Audio(startupSoundSrc) : null;
    if (audio) {
      audio.preload = 'auto';
      audio.muted = false;
      audio.volume = 1;
      audio.load?.();
      audioRef.current = audio;
    }

    const schedule = (fn, delayMs) => {
      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, delayMs);
      timers.push(id);
    };

    const preloadPromise = Promise.all([
      preloadImage(logo1LettersSrc),
      preloadImage(logo1ExtractedSrc),
      preloadImage(logo2Src),
    ]);

    const timeoutGuard = new Promise((resolve) => {
      const limit = reducedMotion
        ? REDUCED_SPLASH_TIMINGS.preloadTimeoutMs
        : SPLASH_TIMINGS.preloadTimeoutMs;
      schedule(resolve, limit);
    });

    Promise.race([preloadPromise, timeoutGuard]).then(() => {
      if (cancelled) return;

      timelineStartRef.current = performance.now();
      setPhase('black-dot');
      attemptAudioPlay(false);

      if (reducedMotion) {
        schedule(() => setPhase('logo1-reveal'), REDUCED_SPLASH_TIMINGS.logo1RevealMs);
        schedule(() => setPhase('logo1-hold'), REDUCED_SPLASH_TIMINGS.logo1HoldMs);
        schedule(() => setPhase('logo2-hold'), REDUCED_SPLASH_TIMINGS.logo2HoldMs);
        schedule(() => setPhase('exit'), REDUCED_SPLASH_TIMINGS.exitMs);
        schedule(finishSplash, REDUCED_SPLASH_TIMINGS.completeMs);
      } else {
        schedule(() => setPhase('logo1-reveal'), SPLASH_TIMINGS.logo1RevealMs);
        schedule(() => setPhase('logo1-hold'), SPLASH_TIMINGS.logo1HoldMs);
        schedule(() => setPhase('dot-detach'), SPLASH_TIMINGS.dotDetachMs);
        schedule(() => setPhase('streak-reveal'), SPLASH_TIMINGS.streakRevealMs);
        schedule(() => setPhase('logo2-hold'), SPLASH_TIMINGS.logo2HoldMs);
        schedule(() => setPhase('exit'), SPLASH_TIMINGS.exitMs);
        schedule(finishSplash, SPLASH_TIMINGS.completeMs);
      }
    });

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      if (audio) {
        audio.pause();
        audio.src = '';
      }
      audioRef.current = null;
    };
  }, [attemptAudioPlay, finishSplash, reducedMotion]);

  // Minimum first-user-interaction fallback when the browser blocks unmuted autoplay.
  useEffect(() => {
    if (!autoplayBlocked) {
      return;
    }
    const handleUnlock = () => {
      attemptAudioPlay(true);
    };
    window.addEventListener('pointerdown', handleUnlock, { capture: true });
    window.addEventListener('touchstart', handleUnlock, { capture: true });
    window.addEventListener('keydown', handleUnlock, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock, { capture: true });
      window.removeEventListener('touchstart', handleUnlock, { capture: true });
      window.removeEventListener('keydown', handleUnlock, { capture: true });
    };
  }, [attemptAudioPlay, autoplayBlocked]);

  const handleLogo1Error = () => {
    setLogo1Variant((prev) =>
      prev === 'letters' ? 'extracted' : prev === 'extracted' ? 'original' : prev
    );
  };

  const activeLogo1Src =
    logo1Variant === 'letters'
      ? logo1LettersSrc
      : logo1Variant === 'extracted'
      ? logo1ExtractedSrc
      : logo1FallbackSrc;

  const isOriginalFallback = logo1Variant === 'original';
  const usesIndependentDot = logo1Variant === 'letters';

  const isBlackStage = phase === 'black-dot';
  const isExitStage = phase === 'exit';

  const showLogo1Stage =
    phase === 'black-dot' ||
    phase === 'logo1-reveal' ||
    phase === 'logo1-hold' ||
    phase === 'dot-detach';

  const showLogo1Image =
    phase === 'logo1-reveal' || phase === 'logo1-hold' || phase === 'dot-detach';

  const showRedDot =
    phase === 'black-dot' ||
    (phase === 'logo1-reveal' && usesIndependentDot) ||
    (phase === 'logo1-hold' && usesIndependentDot) ||
    phase === 'dot-detach';

  const showStreak = phase === 'streak-reveal';
  const showLogo2Reveal = phase === 'streak-reveal';
  const showLogo2Settled = phase === 'logo2-hold' || phase === 'exit';

  const dotClass =
    phase === 'black-dot'
      ? 'kavitha-dot-emerge'
      : phase === 'logo1-reveal'
      ? 'kavitha-dot-lock'
      : phase === 'logo1-hold'
      ? 'kavitha-dot-locked'
      : phase === 'dot-detach'
      ? 'kavitha-dot-detach'
      : '';

  const logo1ImgClass =
    phase === 'logo1-reveal'
      ? 'kavitha-logo1-reveal'
      : phase === 'dot-detach'
      ? 'kavitha-logo1-vanish'
      : '';

  const logo1StageStyle = isOriginalFallback
    ? {
        width: 'min(82vw, 440px, calc(42vh * 570 / 402))',
        aspectRatio: '570 / 402',
      }
    : {
        width: 'min(74vw, 340px, calc(24vh * 344 / 122))',
        aspectRatio: '344 / 122',
      };

  const controlNoticeTone = isBlackStage
    ? 'border-white/20 bg-white/10 text-white/85'
    : 'border-[#E5E5E5] bg-white/95 text-[#4A4A4F]';

  return (
    <div
      role="region"
      aria-label="Kavitha startup splash screen"
      data-testid="splash-screen"
      data-phase={phase}
      data-reduced-motion={String(reducedMotion)}
      data-autoplay-blocked={String(autoplayBlocked)}
      className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden select-none transition-all duration-700 ease-out ${
        isBlackStage ? 'bg-black' : isExitStage ? 'bg-[#FAFAFA]' : 'bg-white'
      } ${isExitStage ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      {/* Minimal non-interactive notice only when browser autoplay policy requires a first interaction */}
      {autoplayBlocked && (
        <div
          role="status"
          aria-live="polite"
          data-testid="splash-autoplay-notice"
          className={`pointer-events-none fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs font-medium backdrop-blur-sm ${controlNoticeTone}`}
        >
          Tap anywhere for sound
        </div>
      )}

      {/* Stage 1-3: Black screen red dot -> Extracted transparent wordmark -> Red dot detachment */}
      {showLogo1Stage && (
        <div
          className="relative flex items-center justify-center"
          style={logo1StageStyle}
        >
          <div
            className={`relative h-full w-full ${
              phase === 'logo1-hold' ? 'kavitha-logo1-hold' : ''
            }`}
          >
            {showLogo1Image && (
              <img
                src={activeLogo1Src}
                alt="கவிதா — Kavitha"
                data-testid="splash-logo-1"
                data-logo-variant={logo1Variant}
                draggable={false}
                onError={handleLogo1Error}
                className={`block h-full w-full select-none ${logo1ImgClass}`}
              />
            )}

            {showRedDot && (
              <span
                aria-hidden="true"
                data-testid="splash-red-dot"
                className={`pointer-events-none absolute rounded-full bg-[#BD0000] ${dotClass}`}
                style={{
                  width: isOriginalFallback ? '4.1%' : '6.63%',
                  aspectRatio: '1 / 1',
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Stage 4-6: Horizontal red light streak reveal -> Second Tamil logo (red character then black text) */}
      {(showLogo2Reveal || showLogo2Settled) && (
        <div
          className="relative flex items-center justify-center"
          style={{
            width: 'min(84vw, 450px, calc(42vh * 575 / 367))',
            aspectRatio: '575 / 367',
          }}
        >
          {showLogo2Reveal && (
            <>
              <img
                src={logo2Src}
                alt=""
                aria-hidden="true"
                data-testid="splash-logo-2-red"
                draggable={false}
                className="kavitha-logo2-red-wipe pointer-events-none absolute inset-0 block h-full w-full select-none"
              />
              <img
                src={logo2Src}
                alt="கனவு கவிதை கதை"
                data-testid="splash-logo-2-text"
                draggable={false}
                className="kavitha-logo2-text-wipe pointer-events-none absolute inset-0 block h-full w-full select-none"
              />
            </>
          )}

          {showLogo2Settled && (
            <img
              src={logo2Src}
              alt="கனவு கவிதை கதை"
              data-testid="splash-logo-2"
              draggable={false}
              className="kavitha-logo2-settle block h-full w-full select-none"
            />
          )}
        </div>
      )}

      {/* Stage 4 horizontal red light streak sweeping across viewport */}
      {showStreak && (
        <div
          aria-hidden="true"
          data-testid="splash-red-streak"
          className="kavitha-streak-sweep pointer-events-none fixed left-0 top-1/2 z-10 flex items-center"
          style={{ width: '42vw', maxWidth: '380px', minWidth: '180px' }}
        >
          <div
            className="h-[4px] w-full rounded-full blur-[1.5px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(189,0,0,0) 0%, rgba(189,0,0,0.22) 35%, rgba(189,0,0,0.85) 85%, #BD0000 100%)',
            }}
          />
          <span className="-ml-1.5 h-3 w-3 shrink-0 rounded-full bg-[#BD0000] shadow-[0_0_20px_6px_rgba(189,0,0,0.75)]" />
        </div>
      )}
    </div>
  );
}
