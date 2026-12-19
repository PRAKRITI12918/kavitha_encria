// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useOutletContext } from 'react-router';
import StudioLayout from './StudioLayout.jsx';
import Header from './Header.jsx';

const originalMatchMedia = window.matchMedia;

function installViewportMatchMedia(initialDesktop) {
  let matchesDesktop = initialDesktop;
  const listeners = new Set();

  window.matchMedia = vi.fn().mockImplementation((query) => ({
    get matches() {
      return query === '(min-width: 1024px)' ? matchesDesktop : false;
    },
    media: query,
    addEventListener: (_type, cb) => listeners.add(cb),
    removeEventListener: (_type, cb) => listeners.delete(cb),
  }));

  return {
    setDesktop(nextDesktop) {
      matchesDesktop = nextDesktop;
      listeners.forEach((cb) => cb({ matches: nextDesktop }));
    },
  };
}

function DummyPage({ title = 'Page' }) {
  const { openMobileNav } = useOutletContext();
  return (
    <div>
      <Header title={title} onMenuClick={openMobileNav} />
      <main className="p-4">
        <button type="button">Page Action Button</button>
      </main>
    </div>
  );
}

function renderLayout(initialEntries = ['/']) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <StudioLayout />,
        children: [
          { index: true, element: <DummyPage title="Writing Desk" /> },
          { path: 'blogs', element: <DummyPage title="Library" /> },
          { path: 'blogs/new', element: <DummyPage title="New Blog" /> },
          { path: 'blogs/:id', element: <DummyPage title="Edit Blog" /> },
          { path: 'thoughts', element: <DummyPage title="Thought Collection" /> },
          { path: 'settings', element: <DummyPage title="Settings" /> },
        ],
      },
    ],
    { initialEntries }
  );
  return render(<RouterProvider router={router} />);
}

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe('Mobile Sidebar drawer accessibility & focus management', () => {
  it('marks the closed mobile drawer inert/inaccessible and sets aria-expanded/aria-controls on trigger', async () => {
    installViewportMatchMedia(false);
    const user = userEvent.setup();
    renderLayout();

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    const aside = document.getElementById('studio-primary-sidebar');

    expect(aside).toBeInTheDocument();
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton).toHaveAttribute('aria-controls', 'studio-primary-sidebar');
    expect(aside).toHaveAttribute('inert');
    expect(aside).toHaveAttribute('aria-hidden', 'true');

    // Keyboard Tab goes directly to Page Action Button, skipping closed mobile drawer links
    menuButton.focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Page Action Button' })).toHaveFocus();
  });

  it('moves focus into mobile drawer on open, traps Tab, closes on Escape, and restores focus to trigger', async () => {
    installViewportMatchMedia(false);
    const user = userEvent.setup();
    renderLayout();

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    const pageActionBtn = screen.getByRole('button', { name: 'Page Action Button' });
    menuButton.focus();
    await user.click(menuButton);

    const aside = document.getElementById('studio-primary-sidebar');
    const closeButton = screen.getByRole('button', { name: 'Close navigation menu' });

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(aside).not.toHaveAttribute('inert');
    expect(aside).not.toHaveAttribute('aria-hidden');
    expect(closeButton).toHaveFocus();

    // Shift+Tab from Close moves to brand Home link (first focusable item in drawer)
    await user.tab({ shift: true });
    expect(
      screen.getByRole('link', { name: 'Kavitha Personal Writing Studio Home' })
    ).toHaveFocus();

    // Shift+Tab from first item wraps to last link (Settings) inside drawer, never reaching Page Action Button
    await user.tab({ shift: true });
    expect(screen.getByRole('link', { name: /^Settings$/i })).toHaveFocus();
    expect(pageActionBtn).not.toHaveFocus();

    // Tab forward from Settings wraps back to first item inside drawer
    await user.tab();
    expect(
      screen.getByRole('link', { name: 'Kavitha Personal Writing Studio Home' })
    ).toHaveFocus();

    // Escape closes the drawer, marks it inert again, and returns focus to menu trigger
    await user.keyboard('{Escape}');
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(aside).toHaveAttribute('inert');
    expect(aside).toHaveAttribute('aria-hidden', 'true');
    expect(menuButton).toHaveFocus();
  });

  it('closes drawer and restores focus when Close navigation menu button is clicked', async () => {
    installViewportMatchMedia(false);
    const user = userEvent.setup();
    renderLayout();

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(menuButton);

    const closeButton = screen.getByRole('button', { name: 'Close navigation menu' });
    expect(closeButton).toHaveFocus();

    await user.click(closeButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton).toHaveFocus();
  });

  it('navigates cleanly, clears focus before setting aria-hidden, and closes drawer when clicking a drawer link on mobile', async () => {
    installViewportMatchMedia(false);
    const user = userEvent.setup();
    renderLayout();

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(menuButton);

    const aside = document.getElementById('studio-primary-sidebar');
    let focusInsideWhenAriaHiddenSet = false;
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (
          mutation.attributeName === 'aria-hidden' &&
          aside.getAttribute('aria-hidden') === 'true'
        ) {
          focusInsideWhenAriaHiddenSet = aside.contains(document.activeElement);
        }
      }
    });
    observer.observe(aside, { attributes: true, attributeFilter: ['aria-hidden', 'inert'] });

    await user.click(screen.getByRole('link', { name: /Writing Library/i }));
    observer.disconnect();

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(aside).toHaveAttribute('aria-hidden', 'true');
    expect(aside).toHaveAttribute('inert');
    expect(aside.contains(document.activeElement)).toBe(false);
    expect(focusInsideWhenAriaHiddenSet).toBe(false);
  });

  it('highlights only the matching navigation item across /blogs, /blogs?status=DRAFT, /blogs/new, and /blogs/{id}', () => {
    installViewportMatchMedia(true);

    // /blogs -> Writing Library active, New Blog inactive
    renderLayout(['/blogs']);
    const libraryOnBlogs = screen.getByRole('link', { name: /Writing Library/i });
    const newBlogOnBlogs = screen.getByRole('link', { name: 'New Blog' });
    expect(libraryOnBlogs).toHaveAttribute('aria-current', 'page');
    expect(libraryOnBlogs.className).toContain('bg-[#FEF2F2]');
    expect(libraryOnBlogs.className).toContain('text-[#BD0000]');
    expect(newBlogOnBlogs).not.toHaveAttribute('aria-current');
    cleanup();

    // /blogs?status=DRAFT -> Writing Library stays active
    renderLayout(['/blogs?status=DRAFT']);
    const libraryFiltered = screen.getByRole('link', { name: /Writing Library/i });
    const newBlogFiltered = screen.getByRole('link', { name: 'New Blog' });
    expect(libraryFiltered).toHaveAttribute('aria-current', 'page');
    expect(libraryFiltered.className).toContain('bg-[#FEF2F2]');
    expect(newBlogFiltered).not.toHaveAttribute('aria-current');
    cleanup();

    // /blogs/new -> New Blog active, Writing Library inactive
    renderLayout(['/blogs/new']);
    const libraryOnNew = screen.getByRole('link', { name: /Writing Library/i });
    const newBlogOnNew = screen.getByRole('link', { name: 'New Blog' });
    expect(newBlogOnNew).toHaveAttribute('aria-current', 'page');
    expect(libraryOnNew).not.toHaveAttribute('aria-current');
    expect(libraryOnNew.className).not.toContain('bg-[#FEF2F2]');
    expect(libraryOnNew.className).not.toContain('text-[#BD0000]');
    cleanup();

    // /blogs/{existingId} -> Writing Library active, New Blog inactive
    renderLayout(['/blogs/blog-123']);
    const libraryOnEdit = screen.getByRole('link', { name: /Writing Library/i });
    const newBlogOnEdit = screen.getByRole('link', { name: 'New Blog' });
    expect(libraryOnEdit).toHaveAttribute('aria-current', 'page');
    expect(libraryOnEdit.className).toContain('bg-[#FEF2F2]');
    expect(libraryOnEdit.className).toContain('text-[#BD0000]');
    expect(newBlogOnEdit).not.toHaveAttribute('aria-current');
  });

  it('keeps sidebar accessible on desktop (>= 1024px) and reacts to viewport changes', () => {
    const viewport = installViewportMatchMedia(true);
    renderLayout();

    const aside = document.getElementById('studio-primary-sidebar');
    expect(aside).not.toHaveAttribute('inert');
    expect(aside).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('link', { name: /^Settings$/i })).toBeVisible();

    const homeLink = screen.getByRole('link', { name: /^Home$/i });
    homeLink.focus();
    expect(homeLink).toHaveFocus();

    let focusInsideWhenAriaHiddenSet = false;
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (
          mutation.attributeName === 'aria-hidden' &&
          aside.getAttribute('aria-hidden') === 'true'
        ) {
          focusInsideWhenAriaHiddenSet = aside.contains(document.activeElement);
        }
      }
    });
    observer.observe(aside, { attributes: true, attributeFilter: ['aria-hidden', 'inert'] });

    act(() => {
      viewport.setDesktop(false);
    });
    observer.disconnect();
    expect(aside).toHaveAttribute('inert');
    expect(aside).toHaveAttribute('aria-hidden', 'true');
    expect(aside.contains(document.activeElement)).toBe(false);
    expect(focusInsideWhenAriaHiddenSet).toBe(false);

    act(() => {
      viewport.setDesktop(true);
    });
    expect(aside).not.toHaveAttribute('inert');
    expect(aside).not.toHaveAttribute('aria-hidden');
  });
});
