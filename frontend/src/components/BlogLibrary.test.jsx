// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router';
import BlogLibrary from './BlogLibrary.jsx';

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

function noContentResponse() {
  return {
    ok: true,
    status: 204,
    headers: new Headers(),
    text: vi.fn().mockResolvedValue(''),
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

function renderLibrary(initialEntry = '/blogs') {
  const locationRef = { current: { pathname: '', search: '' } };

  function LocationTracker() {
    const location = useLocation();
    locationRef.current = { pathname: location.pathname, search: location.search };
    return null;
  }

  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationTracker />
      <Routes>
        <Route element={<Outlet context={{ openMobileNav: vi.fn() }} />}>
          <Route path="/blogs" element={<BlogLibrary />} />
          <Route path="/blogs/new" element={<div>New blog route</div>} />
          <Route path="/blogs/:id" element={<div>Blog detail route</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

  return { locationRef };
}

function makeBlog(overrides = {}) {
  return {
    id: 'blog-1',
    title: 'Sample Essay',
    excerpt: 'First paragraph excerpt.',
    status: 'DRAFT',
    wordCount: 42,
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:05:00Z',
    ...overrides,
  };
}

describe('BlogLibrary', () => {
  it('1. renders empty library message and link to /blogs/new when GET /api/blogs returns []', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse([]));

    renderLibrary('/blogs');

    expect(await screen.findByText('Your writing journey starts here')).toBeInTheDocument();
    expect(screen.getByText("You haven't written any blogs yet")).toBeInTheDocument();
    const firstBlogLink = screen.getByRole('link', { name: /Write your first blog/i });
    expect(firstBlogLink).toHaveAttribute('href', '/blogs/new');
  });

  it('2. renders empty filter state for /blogs?status=ARCHIVED and Show all blogs clears status param', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse([]));

    const { locationRef } = renderLibrary('/blogs?status=ARCHIVED');

    expect(await screen.findByText('No archived blogs.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archived' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(document.querySelectorAll('article')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Show all blogs' }));

    await waitFor(() => {
      expect(locationRef.current.pathname).toBe('/blogs');
      expect(locationRef.current.search).toBe('');
    });
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      '/api/blogs',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('3. shows ErrorState on 500 failure and reloads list when Retry is clicked', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ status: 500, message: 'Database unreachable', details: {} }, 500)
      )
      .mockResolvedValueOnce(
        jsonResponse([makeBlog({ id: 'b-retry', title: 'Recovered Essay' })])
      );

    renderLibrary('/blogs');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load library');
    expect(screen.getByText('Database unreachable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Try again/i }));

    expect(await screen.findByText('Recovered Essay')).toBeInTheDocument();
  });

  it('4. displays skeleton cards while request is pending', async () => {
    const pending = deferred();
    globalThis.fetch = vi.fn().mockReturnValue(pending.promise);

    renderLibrary('/blogs');

    const statusEl = screen.getByRole('status', { name: 'Loading your writing library…' });
    expect(statusEl).toBeInTheDocument();
    expect(statusEl.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);

    pending.resolve(jsonResponse([]));
    expect(await screen.findByText('Your writing journey starts here')).toBeInTheDocument();
  });

  it('5. handles delete cancel, 204 removal with announcement, 404 already deleted, and 500 keeping card', async () => {
    const user = userEvent.setup();
    const blogA = makeBlog({ id: 'a', title: 'Alpha Essay' });
    const blogB = makeBlog({ id: 'b', title: 'Beta Essay' });
    const blogC = makeBlog({ id: 'c', title: 'Gamma Essay' });

    globalThis.fetch = vi.fn((url, init) => {
      if (!init || init.method === 'GET') {
        return Promise.resolve(jsonResponse([blogA, blogB, blogC]));
      }
      if (init.method === 'DELETE' && url === '/api/blogs/a') {
        return Promise.resolve(noContentResponse());
      }
      if (init.method === 'DELETE' && url === '/api/blogs/b') {
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Blog not found', details: {} }, 404)
        );
      }
      if (init.method === 'DELETE' && url === '/api/blogs/c') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Server delete failure', details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderLibrary('/blogs');
    expect(await screen.findByText('Alpha Essay')).toBeInTheDocument();

    // Cancel keeps card and does not call DELETE
    await user.click(screen.getByRole('button', { name: 'Delete Alpha Essay' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Delete "Alpha Essay"?');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Alpha Essay')).toBeInTheDocument();

    // 204 removes card and announces deletion
    globalThis.fetch.mockImplementation((url, init) => {
      if (!init || init.method === 'GET') {
        return Promise.resolve(jsonResponse([blogB, blogC]));
      }
      if (init.method === 'DELETE' && url === '/api/blogs/a') {
        return Promise.resolve(noContentResponse());
      }
      if (init.method === 'DELETE' && url === '/api/blogs/b') {
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Blog not found', details: {} }, 404)
        );
      }
      if (init.method === 'DELETE' && url === '/api/blogs/c') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Server delete failure', details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    await user.click(screen.getByRole('button', { name: 'Delete Alpha Essay' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Alpha Essay')).not.toBeInTheDocument();
    });
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion).toHaveAttribute('aria-atomic', 'true');
    expect(liveRegion).toHaveTextContent('Deleted "Alpha Essay".');

    // 404 removes card and shows visible status notice once without duplicate sr-only announcement
    await user.click(screen.getByRole('button', { name: 'Delete Beta Essay' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Beta Essay')).not.toBeInTheDocument();
    });
    const duplicateCheck = screen.getAllByText('"Beta Essay" was already deleted.');
    expect(duplicateCheck).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('"Beta Essay" was already deleted.');
    expect(liveRegion).toHaveTextContent('');

    // 500 keeps card and shows error
    await user.click(screen.getByRole('button', { name: 'Delete Gamma Essay' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Server delete failure');
    expect(screen.getByText('Gamma Essay')).toBeInTheDocument();
  });

  it('6. strips invalid ?status=banana, sets All active, and calls API without status', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse([]));

    const { locationRef } = renderLibrary('/blogs?status=banana');

    expect(await screen.findByText('Your writing journey starts here')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(locationRef.current.search).toBe('');
    });
    const requestedUrls = globalThis.fetch.mock.calls.map(([url]) => url);
    expect(requestedUrls.every((url) => url === '/api/blogs')).toBe(true);
  });

  it('7. keeps later filter results when an earlier slow filter response resolves afterwards', async () => {
    const user = userEvent.setup();
    const slowDraft = deferred();
    const fastPublished = deferred();

    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/blogs') {
        return Promise.resolve(jsonResponse([makeBlog({ id: '1', title: 'Initial All Blog' })]));
      }
      if (url === '/api/blogs?status=DRAFT') {
        return slowDraft.promise;
      }
      if (url === '/api/blogs?status=PUBLISHED') {
        return fastPublished.promise;
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderLibrary('/blogs');
    expect(await screen.findByText('Initial All Blog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Draft' }));
    await user.click(screen.getByRole('button', { name: 'Published' }));

    fastPublished.resolve(
      jsonResponse([makeBlog({ id: '2', title: 'Published Winner', status: 'PUBLISHED' })])
    );
    expect(await screen.findByText('Published Winner')).toBeInTheDocument();

    // Resolve earlier slow Draft response AFTER Published has rendered
    slowDraft.resolve(
      jsonResponse([makeBlog({ id: '3', title: 'Stale Draft Loser', status: 'DRAFT' })])
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText('Published Winner')).toBeInTheDocument();
    expect(screen.queryByText('Stale Draft Loser')).not.toBeInTheDocument();
  });
});
