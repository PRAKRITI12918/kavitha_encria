import { useOutletContext } from 'react-router';
import { Menu } from 'lucide-react';

export default function Header({
  title,
  subtitle,
  actions,
  onMenuClick,
  menuExpanded,
  menuControls,
}) {
  const outlet = useOutletContext() || {};
  const isMenuExpanded = Boolean(menuExpanded ?? outlet.isMobileNavOpen ?? false);
  const drawerControlsId = menuControls ?? outlet.mobileNavDrawerId ?? 'studio-primary-sidebar';

  return (
    <header className="sticky top-0 z-20 border-b border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-5 py-4 sm:flex-nowrap sm:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onMenuClick}
            className="kavitha-btn-secondary shrink-0 rounded-lg p-2 lg:hidden"
            aria-label="Open navigation menu"
            aria-expanded={isMenuExpanded}
            aria-controls={drawerControlsId}
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#BD0000]"
                aria-hidden="true"
              />
              <h1 className="truncate font-serif text-xl font-semibold tracking-tight text-[#0A0A0A] sm:text-2xl">
                {title}
              </h1>
            </div>
            {subtitle && (
              <p className="mt-0.5 truncate pl-3.5 text-xs text-[#4A4A4F] sm:text-sm">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex max-w-full min-w-0 shrink-0 flex-wrap items-center gap-2.5">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
