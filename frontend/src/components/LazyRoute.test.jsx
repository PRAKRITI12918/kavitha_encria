// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { Component, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, Link, createMemoryRouter, RouterProvider } from 'react-router';
import LazyRoute from './LazyRoute.jsx';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class ParentErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <div data-testid="parent-error">{this.state.error.message}</div>;
    }
    return this.props.children;
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LazyRoute', () => {
  it('shows LoadingState while chunk import is pending, then renders the loaded page', async () => {
    const pending = deferred();
    const load = vi.fn().mockReturnValue(pending.promise);

    render(
      <MemoryRouter initialEntries={['/lazy']}>
        <Routes>
          <Route path="/lazy" element={<LazyRoute load={load} />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');

    pending.resolve({
      default: function LoadedPage() {
        return <div>Loaded content</div>;
      },
    });

    expect(await screen.findByText('Loaded content')).toBeInTheDocument();
  });

  it('retries once in place on first Try again, and calls reload if the second attempt also fails', async () => {
    const reload = vi.fn();
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockRejectedValueOnce(new Error('Still offline'));

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/lazy']}>
        <Routes>
          <Route path="/lazy" element={<LazyRoute load={load} reload={reload} />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load page');
    expect(load).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();

    // First Try again re-imports in place with a fresh lazy instance.
    await user.click(screen.getByRole('button', { name: /Try again/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load page');
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();

    // Second failure triggers reload() on next Try again without calling load() again.
    await user.click(screen.getByRole('button', { name: /Try again/i }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(2);

    consoleErrorSpy.mockRestore();
  });

  it('recovers on first Try again when re-import succeeds', async () => {
    const reload = vi.fn();
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('Transient failure'))
      .mockResolvedValueOnce({
        default: function RecoveredPage() {
          return <div>Recovered page</div>;
        },
      });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/lazy']}>
        <Routes>
          <Route path="/lazy" element={<LazyRoute load={load} reload={reload} />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load page');

    await user.click(screen.getByRole('button', { name: /Try again/i }));
    expect(await screen.findByText('Recovered page')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it('rethrows non-chunk render errors unchanged instead of showing chunk-load ErrorState', async () => {
    const load = vi.fn().mockResolvedValue({
      default: function BrokenPage() {
        throw new Error('Unexpected render crash');
      },
    });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/broken']}>
        <ParentErrorBoundary>
          <Routes>
            <Route path="/broken" element={<LazyRoute load={load} />} />
          </Routes>
        </ParentErrorBoundary>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('parent-error')).toHaveTextContent('Unexpected render crash');
    expect(screen.queryByText('Could not load page')).not.toBeInTheDocument();

    consoleErrorSpy.mockRestore();
  });

  it('clears chunk-load error when navigating to another route', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('Chunk missing'));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/lazy']}>
        <Link to="/other">Go other</Link>
        <Routes>
          <Route path="/lazy" element={<LazyRoute load={load} />} />
          <Route path="/other" element={<div>Other route</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load page');
    await user.click(screen.getByRole('link', { name: 'Go other' }));
    expect(await screen.findByText('Other route')).toBeInTheDocument();

    consoleErrorSpy.mockRestore();
  });

  it('unmounts previous page, shows LoadingState, and renders target page when switching between keyed LazyRoutes', async () => {
    const firstPending = deferred();
    const secondPending = deferred();
    const loadA = vi.fn(() => firstPending.promise);
    const loadB = vi.fn(() => secondPending.promise);
    const events = [];

    function PageA() {
      useEffect(() => {
        events.push('mount:A');
        return () => events.push('unmount:A');
      }, []);
      return <h1>Page A</h1>;
    }

    function PageB() {
      useEffect(() => {
        events.push('mount:B');
        return () => events.push('unmount:B');
      }, []);
      return <h1>Page B</h1>;
    }

    const router = createMemoryRouter(
      [
        {
          path: '/a',
          element: (
            <div>
              <Link to="/b">Go B</Link>
              <LazyRoute key="route-a" load={loadA} />
            </div>
          ),
        },
        {
          path: '/b',
          element: (
            <div>
              <Link to="/a">Go A</Link>
              <LazyRoute key="route-b" load={loadB} />
            </div>
          ),
        },
      ],
      { initialEntries: ['/a'] }
    );

    const user = userEvent.setup();
    render(<RouterProvider router={router} />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    firstPending.resolve({ default: PageA });
    expect(await screen.findByRole('heading', { name: 'Page A' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Go B' }));

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('heading', { name: 'Page A' })).not.toBeInTheDocument();
    expect(loadB).toHaveBeenCalledTimes(1);

    secondPending.resolve({ default: PageB });
    expect(await screen.findByRole('heading', { name: 'Page B' })).toBeInTheDocument();
    expect(events).toEqual(['mount:A', 'unmount:A', 'mount:B']);
  });

  it('clears chunk-load error across keyed LazyRoutes and recovers when returning to retryable route', async () => {
    const loadA = vi
      .fn()
      .mockRejectedValueOnce(new Error('Initial A failure'))
      .mockResolvedValueOnce({
        default: function RecoveredPageA() {
          return <h1>Recovered A</h1>;
        },
      });
    const loadB = vi.fn().mockResolvedValue({
      default: function PageB() {
        return <h1>Page B</h1>;
      },
    });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const router = createMemoryRouter(
      [
        {
          path: '/a',
          element: (
            <div>
              <Link to="/b">Go B</Link>
              <LazyRoute key="route-a" load={loadA} />
            </div>
          ),
        },
        {
          path: '/b',
          element: (
            <div>
              <Link to="/a">Back A</Link>
              <LazyRoute key="route-b" load={loadB} />
            </div>
          ),
        },
      ],
      { initialEntries: ['/a'] }
    );

    const user = userEvent.setup();
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load page');

    await user.click(screen.getByRole('link', { name: 'Go B' }));
    expect(await screen.findByRole('heading', { name: 'Page B' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Back A' }));
    expect(await screen.findByRole('heading', { name: 'Recovered A' })).toBeInTheDocument();
    expect(loadA).toHaveBeenCalledTimes(2);

    consoleErrorSpy.mockRestore();
  });

  it('preserves child mount when staying on the same keyed LazyRoute across route params', async () => {
    let mounts = 0;
    let unmounts = 0;

    function ParamPage() {
      useEffect(() => {
        mounts += 1;
        return () => {
          unmounts += 1;
        };
      }, []);
      return (
        <div>
          <h1>Shared Editor</h1>
          <Link to="/items/123">Update ID</Link>
        </div>
      );
    }

    const loadShared = vi.fn().mockResolvedValue({ default: ParamPage });
    const router = createMemoryRouter(
      [{ path: '/items/:id', element: <LazyRoute key="shared-item" load={loadShared} /> }],
      { initialEntries: ['/items/new'] }
    );

    const user = userEvent.setup();
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { name: 'Shared Editor' })).toBeInTheDocument();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);

    await user.click(screen.getByRole('link', { name: 'Update ID' }));
    expect(router.state.location.pathname).toBe('/items/123');
    expect(screen.getByRole('heading', { name: 'Shared Editor' })).toBeInTheDocument();
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
  });
});
