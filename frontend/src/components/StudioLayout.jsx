import { useCallback, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import Sidebar, { SIDEBAR_DRAWER_ID } from './Sidebar.jsx';

export default function StudioLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mobileMenuTriggerRef = useRef(null);

  const openMobileNav = useCallback((event) => {
    mobileMenuTriggerRef.current = event?.currentTarget || document.activeElement;
    setSidebarOpen(true);
  }, []);

  const closeMobileNav = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-[#0A0A0A]">
      <Sidebar
        id={SIDEBAR_DRAWER_ID}
        isOpen={sidebarOpen}
        onClose={closeMobileNav}
        returnFocusRef={mobileMenuTriggerRef}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col">
          <Outlet
            context={{
              openMobileNav,
              isMobileNavOpen: sidebarOpen,
              mobileNavDrawerId: SIDEBAR_DRAWER_ID,
            }}
          />
        </div>
        <footer className="border-t border-[#E5E5E5] bg-[#FFFFFF] px-5 py-3 sm:px-8">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-xs text-[#4A4A4F]">
            <div className="flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#BD0000]" aria-hidden="true" />
              <span className="font-medium text-[#0A0A0A]">கவிதா · Kavitha</span>
            </div>
            <span className="text-[#71717A]">
              கனவு · கவிதை · கதை — Think deeply. Research wisely. Write naturally.
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
