// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import Dashboard from './Dashboard.jsx';
import Sidebar from './Sidebar.jsx';

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: vi.fn().mockResolvedValue(JSON.stringify(data)),
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderDashboard({ withSidebar = false, strict = false } = {}) {
  const tree = (
    <MemoryRouter initialEntries={['/']}>
      {withSidebar && <Sidebar isOpen={false} onClose={vi.fn()} />}
      <Routes>
        <Route element={<Outlet context={{ openMobileNav: vi.fn() }} />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/blogs" element={<div>Library route</div>} />
          <Route path="/blogs/new" element={<div>New blog route</div>} />
          <Route path="/blogs/:id" element={<div>Blog editor route</div>} />
          <Route path="/thoughts" element={<div>Thoughts route</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('Dashboard', () => {
  it('renders formatted stats, singular/plural labels, recent rows, and correct link hrefs', async () => {
    const summary = {
      totalBlogs: 1,
      draftBlogs: 1,
      totalThoughts: 2,
      recentBlogs: [
        {
          id: 'b-1',
          title: '   ',
          excerpt: 'Line one\nLine two',
          status: 'DRAFT',
          wordCount: 1,
          createdAt: '2026-12-06T10:00:00Z',
          updatedAt: '2026-12-06T11:00:00Z',
        },
      ],
      recentThoughts: [
        {
          id: 't-1',
          content: 'Thought snippet here',
          category: 'Ideas',
          createdAt: 'bad-date',
          updatedAt: 'bad-date',
        },
      ],
    };
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(summary));

    renderDashboard({ withSidebar: true });

    expect(await screen.findByText('1 blog')).toBeInTheDocument();
    expect(screen.getByText('1 draft')).toBeInTheDocument();
    expect(screen.getByText('2 thoughts')).toBeInTheDocument();

    expect(screen.getByText('Untitled')).toBeInTheDocument();
    expect(screen.getByText('1 word')).toBeInTheDocument();
    expect(screen.getByText('Line one Line two')).toBeInTheDocument();
    expect(screen.getByText('Thought snippet here')).toBeInTheDocument();
    expect(screen.getByText('Ideas')).toBeInTheDocument();
    expect(screen.getByText('Unknown date')).toBeInTheDocument();

    // Links check
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('link', { name: /New blog/i })[0]).toHaveAttribute(
      'href',
      '/blogs/new'
    );
    expect(screen.getAllByRole('link', { name: /Capture thought/i })[0]).toHaveAttribute(
      'href',
      '/thoughts'
    );
    expect(screen.getByRole('link', { name: /Blogs/i })).toHaveAttribute('href', '/blogs');
    expect(screen.getByRole('link', { name: /Drafts/i })).toHaveAttribute(
      'href',
      '/blogs?status=DRAFT'
    );
    expect(screen.getByRole('link', { name: /Thoughts\s*2 thoughts/i })).toHaveAttribute(
      'href',
      '/thoughts'
    );
    expect(screen.getByRole('link', { name: /Untitled/i })).toHaveAttribute('href', '/blogs/b-1');
    expect(screen.getByRole('link', { name: /Thought snippet here/i })).toHaveAttribute(
      'href',
      '/thoughts'
    );
    expect(screen.getByRole('link', { name: /View library/i })).toHaveAttribute('href', '/blogs');
    expect(screen.getByRole('link', { name: /View all thoughts/i })).toHaveAttribute(
      'href',
      '/thoughts'
    );
  });

  it('renders both-empty welcome state with both primary action links', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        totalBlogs: 0,
        draftBlogs: 0,
        totalThoughts: 0,
        recentBlogs: [],
        recentThoughts: [],
      })
    );

    renderDashboard();

    expect(await screen.findByText('Welcome to your writing desk')).toBeInTheDocument();
    const newBlogLinks = screen.getAllByRole('link', { name: /New blog/i });
    const captureLinks = screen.getAllByRole('link', { name: /Capture thought/i });
    expect(newBlogLinks.every((el) => el.getAttribute('href') === '/blogs/new')).toBe(true);
    expect(captureLinks.every((el) => el.getAttribute('href') === '/thoughts')).toBe(true);
  });

  it('keeps stats and non-empty section visible when only one section is empty', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        totalBlogs: 2,
        draftBlogs: 1,
        totalThoughts: 0,
        recentBlogs: [
          {
            id: 'b-1',
            title: 'Only Blog',
            excerpt: 'Excerpt',
            status: 'PUBLISHED',
            wordCount: 10,
            createdAt: '2026-12-06T10:00:00Z',
            updatedAt: '2026-12-06T10:00:00Z',
          },
        ],
        recentThoughts: [],
      })
    );

    renderDashboard();

    expect(await screen.findByText('Only Blog')).toBeInTheDocument();
    expect(screen.getByText('2 blogs')).toBeInTheDocument();
    expect(screen.getByText('0 thoughts')).toBeInTheDocument();
    expect(
      screen.getByText('No thoughts yet. Capture an idea before it slips away.')
    ).toBeInTheDocument();
  });

  it('renders loading skeleton while pending and ErrorState with working Retry', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    globalThis.fetch = vi
      .fn()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(
        jsonResponse({
          totalBlogs: 1,
          draftBlogs: 0,
          totalThoughts: 0,
          recentBlogs: [
            {
              id: 'b-recovered',
              title: 'Recovered Draft',
              excerpt: 'Text',
              status: 'PUBLISHED',
              wordCount: 5,
              createdAt: '2026-12-06T10:00:00Z',
              updatedAt: '2026-12-06T10:00:00Z',
            },
          ],
          recentThoughts: [],
        })
      );

    renderDashboard();

    const loadingStatus = screen.getByRole('status', { name: 'Preparing your writing desk…' });
    expect(loadingStatus).toBeInTheDocument();
    expect(loadingStatus.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);

    pending.resolve(
      jsonResponse({ status: 500, message: 'Server error', details: {} }, 500)
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load writing desk');
    await user.click(screen.getByRole('button', { name: /Try again/i }));

    expect(await screen.findByText('Recovered Draft')).toBeInTheDocument();
  });

  it('prevents stale response from overwriting newer one and shows no error on cancelled request', async () => {
    const firstSlow = deferred();
    const secondFast = deferred();

    globalThis.fetch = vi
      .fn()
      .mockReturnValueOnce(firstSlow.promise)
      .mockReturnValueOnce(secondFast.promise);

    // StrictMode runs effect mount -> cleanup (abort) -> remount
    renderDashboard({ strict: true });

    secondFast.resolve(
      jsonResponse({
        totalBlogs: 3,
        draftBlogs: 1,
        totalThoughts: 1,
        recentBlogs: [],
        recentThoughts: [],
      })
    );

    expect(await screen.findByText('3 blogs')).toBeInTheDocument();

    // Even if the older request ignores AbortSignal and resolves later, it must not overwrite
    firstSlow.resolve(
      jsonResponse({
        totalBlogs: 99,
        draftBlogs: 99,
        totalThoughts: 99,
        recentBlogs: [],
        recentThoughts: [],
      })
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText('3 blogs')).toBeInTheDocument();
    expect(screen.queryByText('99 blogs')).not.toBeInTheDocument();

    // Cancelled unmount/AbortError shows no error
    const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);
    const { unmount } = renderDashboard();
    unmount();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('refreshes silently on window focus without flashing loading skeleton and skips overlapping focus refresh', async () => {
    const refreshDeferred = deferred();
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          totalBlogs: 1,
          draftBlogs: 1,
          totalThoughts: 0,
          recentBlogs: [
            {
              id: 'b-1',
              title: 'Initial Title',
              excerpt: 'Body',
              status: 'DRAFT',
              wordCount: 3,
              createdAt: '2026-12-06T10:00:00Z',
              updatedAt: '2026-12-06T10:00:00Z',
            },
          ],
          recentThoughts: [],
        })
      )
      .mockReturnValueOnce(refreshDeferred.promise);

    renderDashboard();
    expect(await screen.findByText('Initial Title')).toBeInTheDocument();

    fireEvent(window, new Event('focus'));
    // Second focus while silent refresh is still in flight should be skipped
    fireEvent(window, new Event('focus'));

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status', { name: 'Preparing your writing desk…' })).not.toBeInTheDocument();
    expect(screen.getByText('Initial Title')).toBeInTheDocument();

    refreshDeferred.resolve(
      jsonResponse({
        totalBlogs: 2,
        draftBlogs: 1,
        totalThoughts: 1,
        recentBlogs: [
          {
            id: 'b-2',
            title: 'Refreshed Title',
            excerpt: 'Updated',
            status: 'DRAFT',
            wordCount: 4,
            createdAt: '2026-12-06T11:00:00Z',
            updatedAt: '2026-12-06T11:00:00Z',
          },
        ],
        recentThoughts: [],
      })
    );

    expect(await screen.findByText('Refreshed Title')).toBeInTheDocument();
    expect(screen.getByText('2 blogs')).toBeInTheDocument();
  });
});
