import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { LayoutDashboard, BookOpen, Lightbulb, PenLine, Search, Settings, Sparkles, X } from 'lucide-react';
import logoExtractedSrc from '../assets/splash/logo-1-extracted.png';

export const SIDEBAR_DRAWER_ID = 'studio-primary-sidebar';

const navItems = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/research', label: 'Research', icon: Search },
  { to: '/blogs', label: 'Writing Library', icon: BookOpen },
  { to: '/thoughts', label: 'Thoughts', icon: Lightbulb },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function normalizePathname(pathname) {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function isNavItemActive(itemTo, pathname) {
  const currentPath = normalizePathname(pathname);
  if (itemTo === '/') {
    return currentPath === '/';
  }
  if (itemTo === '/blogs') {
    return (
      currentPath === '/blogs' ||
      (currentPath.startsWith('/blogs/') && currentPath !== '/blogs/new')
    );
  }
  return currentPath === itemTo || currentPath.startsWith(`${itemTo}/`);
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true'
  );
}

function getIsDesktop() {
  if (typeof window === 'undefined') return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(min-width: 1024px)').matches;
  }
  return window.innerWidth >= 1024;
}

export default function Sidebar({
  id = SIDEBAR_DRAWER_ID,
  isOpen,
  onClose,
  returnFocusRef,
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [isDesktop, setIsDesktop] = useState(getIsDesktop);

  const asideRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);
  const wasMobileOpenRef = useRef(false);
  const skipRestoreOnCloseRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const onCloseRef = useRef(onClose);
  const returnFocusRefValue = useRef(returnFocusRef);

  isOpenRef.current = isOpen;
  onCloseRef.current = onClose;
  returnFocusRefValue.current = returnFocusRef;

  const blurFocusInsideDrawer = useCallback(() => {
    const active = document.activeElement;
    if (
      asideRef.current &&
      active &&
      asideRef.current.contains(active) &&
      typeof active.blur === 'function'
    ) {
      active.blur();
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setIsDesktop(getIsDesktop());
      return;
    }

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const syncViewport = () => {
      if (!mediaQuery.matches && !isOpenRef.current) {
        // Clear any focused desktop sidebar link before React applies aria-hidden/inert.
        blurFocusInsideDrawer();
      }
      setIsDesktop(mediaQuery.matches);
    };
    syncViewport();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncViewport);
      return () => mediaQuery.removeEventListener('change', syncViewport);
    }

    mediaQuery.addListener?.(syncViewport);
    return () => mediaQuery.removeListener?.(syncViewport);
  }, [blurFocusInsideDrawer]);

  const isMobileOpen = !isDesktop && Boolean(isOpen);
  const isMobileDrawerClosed = !isDesktop && !isOpen;
  const hiddenTabIndex = isMobileDrawerClosed ? -1 : undefined;

  const restoreOrBlurDrawerFocus = useCallback(
    (shouldRestore) => {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (
        shouldRestore &&
        target &&
        target.isConnected &&
        typeof target.focus === 'function'
      ) {
        target.focus();
      } else {
        blurFocusInsideDrawer();
      }
    },
    [blurFocusInsideDrawer]
  );

  useEffect(() => {
    if (isMobileOpen) {
      if (!wasMobileOpenRef.current) {
        wasMobileOpenRef.current = true;
        skipRestoreOnCloseRef.current = false;
        previousFocusRef.current =
          returnFocusRefValue.current?.current || document.activeElement;
      }

      const initialTarget =
        (closeButtonRef.current && !closeButtonRef.current.disabled && closeButtonRef.current) ||
        getFocusableElements(asideRef.current)[0] ||
        asideRef.current;
      initialTarget?.focus();

      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
            return;
          }
          e.preventDefault();
          skipRestoreOnCloseRef.current = false;
          wasMobileOpenRef.current = false;
          restoreOrBlurDrawerFocus(true);
          onCloseRef.current?.();
          return;
        }

        if (e.key === 'Tab') {
          const container = asideRef.current;
          const focusables = getFocusableElements(container);
          if (focusables.length === 0) {
            e.preventDefault();
            container?.focus();
            return;
          }

          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement;

          if (!container?.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
            return;
          }

          if (e.shiftKey) {
            if (active === first || active === container) {
              e.preventDefault();
              last.focus();
            }
          } else if (active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };

      window.addEventListener('keydown', handleKeyDown, true);
      return () => window.removeEventListener('keydown', handleKeyDown, true);
    }

    if (wasMobileOpenRef.current) {
      wasMobileOpenRef.current = false;
      const shouldRestore = !skipRestoreOnCloseRef.current;
      skipRestoreOnCloseRef.current = false;
      restoreOrBlurDrawerFocus(shouldRestore);
    }
  }, [isMobileOpen, restoreOrBlurDrawerFocus]);

  const handleDismiss = () => {
    skipRestoreOnCloseRef.current = false;
    wasMobileOpenRef.current = false;
    restoreOrBlurDrawerFocus(true);
    onClose?.();
  };

  const handleNavigate = (event) => {
    skipRestoreOnCloseRef.current = true;
    wasMobileOpenRef.current = false;
    if (!isDesktop) {
      // Remove focus from the clicked link before React applies aria-hidden/inert to <aside>.
      if (typeof event?.currentTarget?.blur === 'function') {
        event.currentTarget.blur();
      }
      blurFocusInsideDrawer();
    }
    onClose?.();
  };

  const handleCaptureThought = (event) => {
    skipRestoreOnCloseRef.current = true;
    wasMobileOpenRef.current = false;
    if (!isDesktop) {
      if (typeof event?.currentTarget?.blur === 'function') {
        event.currentTarget.blur();
      }
      blurFocusInsideDrawer();
    }
    onClose?.();
    navigate('/thoughts', {
      state: { focusCaptureToken: `${Date.now()}-${Math.random()}` },
    });
  };

  const isNewBlogRoute = normalizePathname(pathname) === '/blogs/new';

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0A0A0A]/40 backdrop-blur-[1px] lg:hidden"
          onClick={handleDismiss}
          aria-hidden="true"
        />
      )}

      <aside
        ref={asideRef}
        id={id}
        inert={isMobileDrawerClosed ? true : undefined}
        aria-hidden={isMobileDrawerClosed ? 'true' : undefined}
        tabIndex={isMobileOpen ? -1 : undefined}
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#E5E5E5] bg-[#FFFFFF] transition-transform duration-200 ease-out focus:outline-none lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary navigation"
      >
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-5 py-4">
          <Link
            to="/"
            onClick={handleNavigate}
            tabIndex={hiddenTabIndex}
            aria-label="Kavitha Personal Writing Studio Home"
            className="group flex min-w-0 flex-col gap-1"
          >
            <img
              src={logoExtractedSrc}
              alt="Kavitha"
              className="h-7 w-auto self-start object-contain transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <span className="block text-[11px] font-medium tracking-wide text-[#4A4A4F]">
              Personal Writing Studio
            </span>
          </Link>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={handleDismiss}
            tabIndex={hiddenTabIndex}
            className="rounded-md p-1.5 text-[#4A4A4F] transition-colors hover:bg-[#FAFAFA] hover:text-[#0A0A0A] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 px-4 pt-5">
          <Link
            to="/blogs/new"
            onClick={handleNavigate}
            tabIndex={hiddenTabIndex}
            aria-current={isNewBlogRoute ? 'page' : undefined}
            className={`kavitha-btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium ${
              isNewBlogRoute ? 'ring-2 ring-[#BD0000]/30 ring-offset-2' : ''
            }`}
          >
            <PenLine className="h-4 w-4" />
            <span>New Blog</span>
          </Link>

          <button
            type="button"
            onClick={handleCaptureThought}
            tabIndex={hiddenTabIndex}
            className="kavitha-btn-secondary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
          >
            <Sparkles className="h-4 w-4 text-[#BD0000]" />
            <span>Capture thought</span>
          </button>
        </div>

        <nav className="mt-6 flex-1 space-y-1 px-3">
          {navItems.map(({ to, label, icon: Icon }) => {
            const isActive = isNavItemActive(to, pathname);
            return (
              <Link
                key={to}
                to={to}
                onClick={handleNavigate}
                tabIndex={hiddenTabIndex}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm transition-all duration-150 ${
                  isActive
                    ? 'bg-[#FEF2F2] font-semibold text-[#BD0000]'
                    : 'font-medium text-[#0A0A0A] hover:translate-x-0.5 hover:bg-[#FAFAFA]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? 'text-[#BD0000]' : 'text-[#4A4A4F] group-hover:text-[#0A0A0A]'
                  }`}
                  strokeWidth={1.85}
                />
                <span>{label}</span>
                {isActive && (
                  <span
                    className="ml-auto h-1.5 w-1.5 rounded-full bg-[#BD0000]"
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E5E5E5] bg-[#FAFAFA] px-5 py-4">
          <p className="text-[11px] font-semibold tracking-wide text-[#0A0A0A]">
            கனவு · கவிதை · கதை
          </p>
          <p className="mt-1 font-serif text-xs italic leading-relaxed text-[#4A4A4F]">
            Think deeply. Research wisely. Write naturally.
          </p>
        </div>
      </aside>
    </>
  );
}
