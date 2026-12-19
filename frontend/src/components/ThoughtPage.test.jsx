// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router';
import ThoughtPage from './ThoughtPage.jsx';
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

function makeThought(overrides = {}) {
  return {
    id: 't-1',
    content: 'Default thought content',
    category: 'General',
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z',
    ...overrides,
  };
}

function renderThoughts(initialEntry = '/thoughts', { withSidebar = false } = {}) {
  const locationRef = { current: { pathname: '', search: '' } };

  function LocationTracker() {
    const location = useLocation();
    locationRef.current = { pathname: location.pathname, search: location.search };
    return null;
  }

  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocationTracker />
      {withSidebar && <Sidebar isOpen={false} onClose={vi.fn()} />}
      <Routes>
        <Route element={<Outlet context={{ openMobileNav: vi.fn() }} />}>
          <Route path="/thoughts" element={<ThoughtPage />} />
          <Route path="/" element={<div>Studio route</div>} />
          <Route path="/blogs" element={<div>Library route</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

  return { locationRef };
}

describe('ThoughtPage', () => {
  it('renders empty library state and focuses capture textarea when action is clicked', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/thoughts') return Promise.resolve(jsonResponse([]));
      if (url === '/api/thoughts/categories') return Promise.resolve(jsonResponse([]));
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderThoughts('/thoughts');

    expect(await screen.findByText('Your thoughts start here.')).toBeInTheDocument();
    expect(
      screen.getByText('Capture an idea, observation or something you want to explore later.')
    ).toBeInTheDocument();

    const textarea = screen.getByLabelText('Capture a thought');
    const categoryInput = screen.getByLabelText('Category');
    expect(textarea).toBeInTheDocument();
    expect(categoryInput).toBeInTheDocument();

    categoryInput.focus();
    await user.click(screen.getByRole('button', { name: 'Write a thought' }));
    expect(document.activeElement).toBe(textarea);
  });

  it('renders empty filter and unknown category state with Show all thoughts', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url) => {
      if (url.startsWith('/api/thoughts?')) return Promise.resolve(jsonResponse([]));
      if (url === '/api/thoughts') return Promise.resolve(jsonResponse([makeThought()]));
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: 'General', count: 1 }]));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { locationRef } = renderThoughts('/thoughts?category=UnknownCat');

    expect(await screen.findByText('No thoughts in UnknownCat yet.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show all thoughts' }));

    await waitFor(() => {
      expect(locationRef.current.search).toBe('');
    });
    expect(await screen.findByText('Default thought content')).toBeInTheDocument();
  });

  it('creates thought with trimmed body/category, clears textarea, keeps focus, and supports Ctrl+Enter', async () => {
    const user = userEvent.setup();
    const created = makeThought({ id: 't-new', content: 'Fresh spark', category: 'Ideas' });

    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts' && init?.method === 'POST') {
        return Promise.resolve(jsonResponse(created, 201));
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Your thoughts start here.');

    const textarea = screen.getByLabelText('Capture a thought');
    const categoryInput = screen.getByLabelText('Category');

    await user.type(textarea, '  Fresh spark  ');
    await user.clear(categoryInput);
    await user.type(categoryInput, '  Ideas  ');
    await user.keyboard('{Control>}{Enter}{/Control}');

    expect(await screen.findByText('Fresh spark')).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/thoughts',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ content: 'Fresh spark', category: 'Ideas' }),
      })
    );
    expect(textarea).toHaveValue('');
    expect(document.activeElement).toBe(textarea);
  });

  it('keeps draft text and category when create fails', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'MongoDB write failed', details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Your thoughts start here.');

    const textarea = screen.getByLabelText('Capture a thought');
    const categoryInput = screen.getByLabelText('Category');

    await user.type(textarea, 'Keep this safe');
    await user.clear(categoryInput);
    await user.type(categoryInput, 'Research');
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('MongoDB write failed');
    expect(textarea).toHaveValue('Keep this safe');
    expect(categoryInput).toHaveValue('Research');
  });

  it('deduplicates category suggestions case-insensitively and blocks saving over 10,000 chars without truncating', async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/thoughts') return Promise.resolve(jsonResponse([]));
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(
          jsonResponse([
            { category: 'technology', count: 3 },
            { category: 'Custom Space', count: 1 },
          ])
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Your thoughts start here.');

    const options = Array.from(document.querySelectorAll('#thought-category-suggestions option')).map(
      (o) => o.getAttribute('value')
    );
    const techMatches = options.filter((v) => v.toLowerCase() === 'technology');
    expect(techMatches).toHaveLength(1);
    expect(options).toContain('Custom Space');

    const textarea = screen.getByLabelText('Capture a thought');
    const overLimit = 'a'.repeat(10_001);
    fireEvent.change(textarea, { target: { value: overLimit } });

    expect(textarea.value).toHaveLength(10_001);
    expect(screen.getByText('10,001 / 10,000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save thought/i })).toBeDisabled();
  });

  it('round-trips special category filters in URL and handles saving to another category while filtered', async () => {
    const user = userEvent.setup();
    const specialCat = 'M5-TEST-R&D #1 é';

    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([makeThought({ id: 't-1', category: specialCat, content: 'Special note' })]));
      }
      if (url === `/api/thoughts?category=${encodeURIComponent(specialCat)}`) {
        return Promise.resolve(jsonResponse([makeThought({ id: 't-1', category: specialCat, content: 'Special note' })]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: specialCat, count: 1 }]));
      }
      if (url === '/api/thoughts' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse(makeThought({ id: 't-other', content: 'Other cat', category: 'Ideas' }), 201)
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { locationRef } = renderThoughts('/thoughts');
    await screen.findByText('Special note');

    await user.click(screen.getByRole('button', { name: `${specialCat} (1)` }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        `/api/thoughts?category=${encodeURIComponent(specialCat)}`,
        expect.objectContaining({ method: 'GET', cache: 'no-store' })
      );
    });
    expect(new URLSearchParams(locationRef.current.search).get('category')).toBe(specialCat);

    // Save into a different category while filtered -> not inserted into list, shows "Saved to Ideas"
    await user.type(screen.getByLabelText('Capture a thought'), 'Other cat');
    const categoryInput = screen.getByLabelText('Category');
    await user.clear(categoryInput);
    await user.type(categoryInput, 'Ideas');
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved to Ideas');
    expect(screen.queryByText('Other cat')).not.toBeInTheDocument();
  });

  it('prevents stale earlier filter responses from overwriting newer filter results', async () => {
    const user = userEvent.setup();
    const slowAlpha = deferred();
    const fastBeta = deferred();

    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/thoughts') {
        return Promise.resolve(jsonResponse([makeThought({ id: '0', content: 'Initial item' })]));
      }
      if (url === '/api/thoughts?category=Alpha') return slowAlpha.promise;
      if (url === '/api/thoughts?category=Beta') return fastBeta.promise;
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(
          jsonResponse([
            { category: 'Alpha', count: 1 },
            { category: 'Beta', count: 1 },
          ])
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Initial item');

    await user.click(screen.getByRole('button', { name: 'Alpha (1)' }));
    await user.click(screen.getByRole('button', { name: 'Beta (1)' }));

    fastBeta.resolve(jsonResponse([makeThought({ id: 'b', content: 'Beta Winner', category: 'Beta' })]));
    expect(await screen.findByText('Beta Winner')).toBeInTheDocument();

    slowAlpha.resolve(jsonResponse([makeThought({ id: 'a', content: 'Stale Alpha', category: 'Alpha' })]));
    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByText('Beta Winner')).toBeInTheDocument();
    expect(screen.queryByText('Stale Alpha')).not.toBeInTheDocument();
  });

  it('supports inline edit save, Cancel, Escape, moving out of filter, 404 handling, and preserves drafts on focus refresh', async () => {
    const user = userEvent.setup();
    const thought1 = makeThought({
      id: 't-1',
      content: 'Original note',
      category: 'Ideas',
      createdAt: '2026-12-06T10:00:00Z',
      updatedAt: '2026-12-06T10:05:00Z',
    });

    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts?category=Ideas' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([thought1]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: 'Ideas', count: 1 }]));
      }
      if (url === '/api/thoughts/t-1' && init?.method === 'PUT') {
        const parsed = JSON.parse(init.body);
        if (parsed.content === 'Trigger 404') {
          return Promise.resolve(
            jsonResponse({ status: 404, message: 'Not found', details: {} }, 404)
          );
        }
        return Promise.resolve(
          jsonResponse({
            ...thought1,
            content: parsed.content,
            category: parsed.category,
            updatedAt: '2026-12-06T10:10:00Z',
          })
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts?category=Ideas');
    expect(await screen.findByText('Original note')).toBeInTheDocument();
    expect(screen.getByText('Edited')).toBeInTheDocument();

    // Draft in capture box + active inline edit survive background window focus refresh
    const captureArea = screen.getByLabelText('Capture a thought');
    await user.type(captureArea, 'Unsaved capture draft');

    await user.click(screen.getByRole('button', { name: /Edit thought/i }));
    const editArea = screen.getByLabelText('Edit thought');
    await user.clear(editArea);
    await user.type(editArea, 'Unsaved inline edit');

    fireEvent(window, new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();

    expect(captureArea).toHaveValue('Unsaved capture draft');
    expect(editArea).toHaveValue('Unsaved inline edit');

    // Escape cancels inline edit
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Edit thought')).not.toBeInTheDocument();
    expect(screen.getByText('Original note')).toBeInTheDocument();

    // Cancel button cancels inline edit
    await user.click(screen.getByRole('button', { name: /Edit thought/i }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Edit thought')).not.toBeInTheDocument();

    // Edit saving within same category updates card
    await user.click(screen.getByRole('button', { name: /Edit thought/i }));
    const editArea2 = screen.getByLabelText('Edit thought');
    await user.clear(editArea2);
    await user.type(editArea2, 'Updated note');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Updated note')).toBeInTheDocument();

    // Edit moving card out of active filter removes card and announces Moved to
    await user.click(screen.getByRole('button', { name: /Edit thought/i }));
    const editCat = screen.getByLabelText('Category', { selector: '#edit-thought-category-t-1' });
    await user.clear(editCat);
    await user.type(editCat, 'Technology');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Moved to Technology');
    expect(screen.queryByText('Updated note')).not.toBeInTheDocument();
  });

  it('handles edit 404 by removing card and showing deleted elsewhere message', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([makeThought({ id: 't-gone', content: 'Vanished' })]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: 'General', count: 1 }]));
      }
      if (url === '/api/thoughts/t-gone' && init?.method === 'PUT') {
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Thought not found', details: {} }, 404)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Vanished');

    await user.click(screen.getByRole('button', { name: /Edit thought/i }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'This thought was deleted elsewhere'
    );
    expect(screen.queryByText('Vanished')).not.toBeInTheDocument();
  });

  it('handles delete Cancel, 204, 404, 500, and load error + Retry', async () => {
    const user = userEvent.setup();
    const t1 = makeThought({ id: 't1', content: 'Delete A' });
    const t2 = makeThought({ id: 't2', content: 'Delete B' });
    const t3 = makeThought({ id: 't3', content: 'Delete C' });

    let items = [t1, t2, t3];
    let loadAttempt = 0;
    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        loadAttempt += 1;
        if (loadAttempt === 1) {
          return Promise.resolve(
            jsonResponse({ status: 500, message: 'Backend down', details: {} }, 500)
          );
        }
        return Promise.resolve(jsonResponse(items));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: 'General', count: items.length }]));
      }
      if (url === '/api/thoughts/t1' && init?.method === 'DELETE') {
        items = items.filter((t) => t.id !== 't1');
        return Promise.resolve(noContentResponse());
      }
      if (url === '/api/thoughts/t2' && init?.method === 'DELETE') {
        items = items.filter((t) => t.id !== 't2');
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Thought not found', details: {} }, 404)
        );
      }
      if (url === '/api/thoughts/t3' && init?.method === 'DELETE') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Delete error 500', details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts');
    expect(await screen.findByRole('alert')).toHaveTextContent('Backend down');

    await user.click(screen.getByRole('button', { name: /Try again/i }));
    expect(await screen.findByText('Delete A')).toBeInTheDocument();

    // Cancel keeps card
    await user.click(screen.getByRole('button', { name: /Delete thought "Delete A"/i }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Delete A')).toBeInTheDocument();

    // 204 removes card
    await user.click(screen.getByRole('button', { name: /Delete thought "Delete A"/i }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByText('Delete A')).not.toBeInTheDocument();
    });

    // 404 removes card with already deleted message
    await user.click(screen.getByRole('button', { name: /Delete thought "Delete B"/i }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByText('Delete B')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText(/already deleted/i).length).toBeGreaterThanOrEqual(1);

    // 500 keeps card and shows error
    await user.click(screen.getByRole('button', { name: /Delete thought "Delete C"/i }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete error 500');
    expect(screen.getByText('Delete C')).toBeInTheDocument();
  });

  it('Sidebar Capture thought navigates to /thoughts and focuses capture textarea', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/thoughts') return Promise.resolve(jsonResponse([]));
      if (url === '/api/thoughts/categories') return Promise.resolve(jsonResponse([]));
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderThoughts('/blogs', { withSidebar: true });
    await user.click(screen.getByRole('button', { name: 'Capture thought' }));

    const textarea = await screen.findByLabelText('Capture a thought');
    await waitFor(() => {
      expect(document.activeElement).toBe(textarea);
    });
  });

  it('prevents long unbroken category names from overflowing in ThoughtFilters and ThoughtCard', async () => {
    const longCategory = 'A'.repeat(60);
    const longThought = makeThought({
      id: 't-long-cat',
      content: 'Overflow check note',
      category: longCategory,
    });

    globalThis.fetch = vi.fn((url) => {
      if (url === '/api/thoughts') return Promise.resolve(jsonResponse([longThought]));
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: longCategory, count: 1 }]));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    renderThoughts('/thoughts');

    const filterBtn = await screen.findByRole('button', { name: `${longCategory} (1)` });
    expect(filterBtn.className).toContain('max-w-full');
    expect(filterBtn.className).toContain('min-w-0');
    expect(filterBtn.querySelector('span').className).toContain('truncate');

    const cardCategory = screen.getByText(longCategory);
    expect(cardCategory.className).toContain('max-w-full');
    expect(cardCategory.className).toContain('[overflow-wrap:anywhere]');
  });

  it('wires aria-required, aria-invalid, and aria-describedby across ThoughtCapture validation and save errors', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Could not save right now', details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts');

    const contentInput = await screen.findByLabelText('Capture a thought');
    const categoryInput = screen.getByLabelText('Category');

    expect(contentInput).toHaveAttribute('aria-required', 'true');
    expect(contentInput).toHaveAttribute('aria-invalid', 'false');
    expect(contentInput).toHaveAttribute('aria-describedby', 'thought-capture-content-help');
    expect(categoryInput).toHaveAttribute('aria-invalid', 'false');
    expect(categoryInput).not.toHaveAttribute('aria-describedby');

    // Over-limit content links error alert
    fireEvent.change(contentInput, { target: { value: 'x'.repeat(10001) } });
    expect(contentInput).toHaveAttribute('aria-invalid', 'true');
    expect(contentInput).toHaveAttribute(
      'aria-describedby',
      'thought-capture-content-help thought-capture-content-error'
    );
    expect(document.getElementById('thought-capture-content-error')).toHaveAttribute('role', 'alert');

    // Over-limit category links category error alert
    fireEvent.change(categoryInput, { target: { value: 'C'.repeat(61) } });
    expect(categoryInput).toHaveAttribute('aria-invalid', 'true');
    expect(categoryInput).toHaveAttribute('aria-describedby', 'thought-capture-category-error');
    expect(document.getElementById('thought-capture-category-error')).toHaveAttribute('role', 'alert');

    // Valid values triggering POST failure link submit error alert
    fireEvent.change(contentInput, { target: { value: 'Valid thought text' } });
    fireEvent.change(categoryInput, { target: { value: 'General' } });
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    const submitErr = await screen.findByText('Could not save right now');
    expect(submitErr).toHaveAttribute('id', 'thought-capture-submit-error');
    expect(submitErr).toHaveAttribute('role', 'alert');
    expect(contentInput).toHaveAttribute('aria-invalid', 'true');
    expect(contentInput).toHaveAttribute(
      'aria-describedby',
      'thought-capture-content-help thought-capture-submit-error'
    );
  });

  it('wires inline edit ARIA attributes, passes suggestions datalist, and restores focus to Edit thought after saving', async () => {
    const user = userEvent.setup();
    const initial = makeThought({ id: 't-edit', content: 'Initial note', category: 'Ideas' });
    let failNextPut = true;

    globalThis.fetch = vi.fn((url, init) => {
      if (url === '/api/thoughts' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([initial]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([{ category: 'Ideas', count: 1 }]));
      }
      if (url === '/api/thoughts/t-edit' && init?.method === 'PUT') {
        if (failNextPut) {
          failNextPut = false;
          return Promise.resolve(
            jsonResponse({ status: 500, message: 'Update failed temporarily', details: {} }, 500)
          );
        }
        const parsed = JSON.parse(init.body);
        return Promise.resolve(
          jsonResponse({
            ...initial,
            content: parsed.content,
            category: parsed.category,
            updatedAt: '2026-12-06T10:15:00Z',
          })
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts');
    await screen.findByText('Initial note');

    await user.click(screen.getByRole('button', { name: /Edit thought/i }));

    const editContent = screen.getByLabelText('Edit thought');
    const editCategory = screen.getByLabelText('Category', { selector: '#edit-thought-category-t-edit' });

    expect(editContent).toHaveAttribute('aria-required', 'true');
    expect(editContent).toHaveAttribute('aria-invalid', 'false');
    expect(editContent).toHaveAttribute('aria-describedby', 'edit-thought-content-help-t-edit');
    expect(editCategory).toHaveAttribute('list', 'edit-thought-category-suggestions-t-edit');
    expect(document.getElementById('edit-thought-category-suggestions-t-edit')).toBeInTheDocument();

    // Validation limits wire aria-invalid + aria-describedby
    fireEvent.change(editContent, { target: { value: 'z'.repeat(10001) } });
    expect(editContent).toHaveAttribute('aria-invalid', 'true');
    expect(editContent).toHaveAttribute(
      'aria-describedby',
      'edit-thought-content-help-t-edit edit-thought-content-error-t-edit'
    );
    expect(document.getElementById('edit-thought-content-error-t-edit')).toHaveAttribute(
      'role',
      'alert'
    );

    fireEvent.change(editCategory, { target: { value: 'K'.repeat(61) } });
    expect(editCategory).toHaveAttribute('aria-invalid', 'true');
    expect(editCategory).toHaveAttribute('aria-describedby', 'edit-thought-category-error-t-edit');

    // Submit error links submit alert
    fireEvent.change(editContent, { target: { value: 'Updated valid note' } });
    fireEvent.change(editCategory, { target: { value: 'Ideas' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const editErr = await screen.findByText('Update failed temporarily');
    expect(editErr).toHaveAttribute('id', 'edit-thought-submit-error-t-edit');
    expect(editContent).toHaveAttribute('aria-invalid', 'true');
    expect(contentDescribedByIncludes(editContent, 'edit-thought-submit-error-t-edit')).toBe(true);

    // Retry succeeds -> card returns to read view and focus moves back to Edit thought button
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Updated valid note')).toBeInTheDocument();

    const restoredEditBtn = screen.getByRole('button', { name: /Edit thought/i });
    await waitFor(() => {
      expect(restoredEditBtn).toHaveFocus();
    });
  });

  it('eliminates duplicate announcements for visible notices and re-announces consecutive identical saves', async () => {
    const user = userEvent.setup();
    let seq = 0;

    globalThis.fetch = vi.fn((url, init) => {
      if (url.startsWith('/api/thoughts') && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts/categories') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts' && init?.method === 'POST') {
        seq += 1;
        const parsed = JSON.parse(init.body);
        return Promise.resolve(
          jsonResponse(
            makeThought({
              id: `t-${seq}`,
              content: parsed.content,
              category: parsed.category,
            }),
            201
          )
        );
      }
      return Promise.reject(new Error(`Unexpected call: ${init?.method} ${url}`));
    });

    renderThoughts('/thoughts?category=Ideas');

    const contentInput = await screen.findByLabelText('Capture a thought');
    const categoryInput = screen.getByLabelText('Category');
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion).toHaveAttribute('aria-atomic', 'true');

    // Consecutive identical saves within matching category ("Ideas") re-mount the inner span for SR re-announcement
    await user.type(contentInput, 'First idea');
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    await waitFor(() => {
      expect(liveRegion).toHaveTextContent('Thought saved in Ideas.');
    });
    const firstSpan = liveRegion.querySelector('span');
    expect(firstSpan).not.toBeNull();

    await user.type(contentInput, 'Second idea');
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    await waitFor(() => {
      expect(liveRegion.querySelector('span')).not.toBe(firstSpan);
    });
    expect(liveRegion).toHaveTextContent('Thought saved in Ideas.');

    // Mismatched category shows visible status notice once and clears duplicate sr-only live region
    fireEvent.change(categoryInput, { target: { value: 'Notes' } });
    await user.type(contentInput, 'Cross category note');
    await user.click(screen.getByRole('button', { name: /Save thought/i }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved to Notes');
    expect(screen.getAllByText('Saved to Notes')).toHaveLength(1);
    expect(liveRegion).toHaveTextContent('');
  });
});

function contentDescribedByIncludes(el, token) {
  return (el.getAttribute('aria-describedby') || '').split(/\s+/).includes(token);
}
