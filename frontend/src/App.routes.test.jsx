// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';

const stubStats = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
}));

vi.mock('./components/TiptapEditor.jsx', () => {
  const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] };

  function toDoc(text) {
    if (!text) {
      return EMPTY_DOC;
    }
    return {
      type: 'doc',
      content: text.split('\n').map((line) => ({
        type: 'paragraph',
        content: line ? [{ type: 'text', text: line }] : [],
      })),
    };
  }

  function docToText(doc) {
    if (!doc || !Array.isArray(doc.content)) return '';
    return doc.content
      .map((node) =>
        Array.isArray(node.content)
          ? node.content.map((child) => child.text || '').join('')
          : ''
      )
      .join('\n');
  }

  const StubTiptapEditor = forwardRef(function StubTiptapEditor(
    { initialContent, onUserChange, editable = true },
    ref
  ) {
    const [doc, setDoc] = useState(() => initialContent || EMPTY_DOC);
    const textareaRef = useRef(null);

    useEffect(() => {
      stubStats.mounts += 1;
      return () => {
        stubStats.unmounts += 1;
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        setContentSilently(nextContent) {
          setDoc(nextContent || EMPTY_DOC);
        },
        markSavedBaseline() {},
        getJSON() {
          return doc;
        },
        getText() {
          return docToText(doc);
        },
        focus() {
          textareaRef.current?.focus();
        },
      }),
      [doc]
    );

    const text = docToText(doc);

    return (
      <div data-testid="tiptap-editor-stub" data-editable={String(editable)}>
        <textarea
          ref={textareaRef}
          aria-label="Blog content editor"
          readOnly={!editable}
          value={text}
          onChange={(e) => {
            if (!editable) return;
            const nextText = e.target.value;
            const nextDoc = toDoc(nextText);
            setDoc(nextDoc);
            onUserChange?.(nextDoc, nextText);
          }}
        />
      </div>
    );
  });

  return {
    default: StubTiptapEditor,
    EMPTY_TIPTAP_DOC: EMPTY_DOC,
  };
});

import { appRoutes } from './App.jsx';

const originalFetch = globalThis.fetch;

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

function makeDoc(text) {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

function installDefaultFetchMock() {
  globalThis.fetch = vi.fn((url, init = {}) => {
    const method = init.method || 'GET';
    if (url === '/api/dashboard/summary' && method === 'GET') {
      return Promise.resolve(
        jsonResponse({
          totalBlogs: 1,
          draftBlogs: 1,
          totalThoughts: 1,
          recentBlogs: [],
          recentThoughts: [],
        })
      );
    }
    if (url === '/api/research/projects' && method === 'GET') {
      return Promise.resolve(jsonResponse([]));
    }
    if (url === '/api/ai/providers' && method === 'GET') {
      return Promise.resolve(jsonResponse([]));
    }
    if (url === '/api/blogs' && method === 'GET') {
      return Promise.resolve(jsonResponse([]));
    }
    if (url === '/api/blogs/blog-1' && method === 'GET') {
      return Promise.resolve(
        jsonResponse({
          id: 'blog-1',
          title: 'Test title',
          contentJson: makeDoc('Test body'),
          plainText: 'Test body',
          excerpt: 'Test body',
          wordCount: 2,
          status: 'DRAFT',
          sourceIds: [],
          thoughtIds: [],
          version: 1,
          createdAt: '2026-12-06T10:00:00Z',
          updatedAt: '2026-12-06T10:05:00Z',
        })
      );
    }
    if (url === '/api/thoughts' && method === 'GET') {
      return Promise.resolve(jsonResponse([]));
    }
    if (url === '/api/thoughts/categories' && method === 'GET') {
      return Promise.resolve(jsonResponse([]));
    }
    if (url === '/api/preferences' && method === 'GET') {
      return Promise.resolve(
        jsonResponse({
          defaultTone: 'NEUTRAL',
          writingStyle: 'CLEAR_AND_CONCISE',
          customInstructions: '',
          updatedAt: null,
          toneOptions: [{ value: 'NEUTRAL', label: 'Neutral' }],
          styleOptions: [{ value: 'CLEAR_AND_CONCISE', label: 'Clear and concise' }],
        })
      );
    }
    return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
  });
}

function renderAt(initialEntry) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [initialEntry] });
  const utils = render(<RouterProvider router={router} />);
  return { router, ...utils };
}

beforeEach(() => {
  stubStats.mounts = 0;
  stubStats.unmounts = 0;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('App routes characterization', () => {
  it('renders Dashboard on /', async () => {
    installDefaultFetchMock();
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Writing Desk' })).toBeInTheDocument();
    expect(await screen.findByText('1 blog')).toBeInTheDocument();
  });

  it('renders BlogLibrary on /blogs', async () => {
    installDefaultFetchMock();
    renderAt('/blogs');
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(await screen.findByText('Your writing journey starts here')).toBeInTheDocument();
  });

  it('renders ThoughtPage on /thoughts', async () => {
    installDefaultFetchMock();
    renderAt('/thoughts');
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();
    expect(await screen.findByText('Your thoughts start here.')).toBeInTheDocument();
  });

  it('renders SettingsPage on /settings', async () => {
    installDefaultFetchMock();
    renderAt('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(await screen.findByLabelText(/Default tone/i)).toHaveValue('NEUTRAL');
  });

  it('renders existing blog in BlogEditorPage on /blogs/blog-1', async () => {
    installDefaultFetchMock();
    renderAt('/blogs/blog-1');
    expect(await screen.findByLabelText('Blog title')).toHaveValue('Test title');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Test body');
  });

  it('keeps a single editor mount across /blogs/new -> /blogs/{id} first save through the real route table', async () => {
    const createDeferred = deferred();
    let postCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs' && method === 'POST') {
        postCount += 1;
        return createDeferred.promise;
      }
      if (url === '/api/blogs/created-99' && method === 'PUT') {
        return Promise.resolve(
          jsonResponse({
            id: 'created-99',
            version: 1,
            title: 'Test title',
            contentJson: makeDoc('Test body plus in-flight'),
            status: 'DRAFT',
          })
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
    });

    const { router } = renderAt('/blogs/new');
    const titleInput = await screen.findByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');

    await waitFor(() => {
      expect(stubStats.mounts).toBe(1);
    });
    expect(stubStats.unmounts).toBe(0);

    vi.useFakeTimers({ shouldAdvanceTime: true });
    bodyInput.focus();
    expect(document.activeElement).toBe(bodyInput);

    fireEvent.change(titleInput, { target: { value: 'Test title' } });
    fireEvent.change(bodyInput, { target: { value: 'Test body' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(postCount).toBe(1);

    fireEvent.change(bodyInput, { target: { value: 'Test body plus in-flight' } });

    await act(async () => {
      createDeferred.resolve(
        jsonResponse(
          {
            id: 'created-99',
            version: 0,
            title: 'Test title',
            contentJson: makeDoc('Test body'),
            status: 'DRAFT',
          },
          201
        )
      );
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/blogs/created-99');
    });

    expect(stubStats.mounts).toBe(1);
    expect(stubStats.unmounts).toBe(0);
    expect(document.activeElement).toBe(bodyInput);
    expect(bodyInput).toHaveValue('Test body plus in-flight');
    expect(postCount).toBe(1);
  });

  it('navigates between eager Dashboard and lazy routes through the real route table', async () => {
    installDefaultFetchMock();
    const user = userEvent.setup();
    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Writing Desk' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Writing Library/i }));
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^Settings$/i }));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  it('renders BlogEditorPage on direct /blogs/new load', async () => {
    installDefaultFetchMock();
    renderAt('/blogs/new');
    expect(await screen.findByRole('heading', { name: 'New Blog' })).toBeInTheDocument();
    expect(screen.getByLabelText('Blog title')).toHaveValue('');
    expect(screen.getByLabelText('Blog content editor')).toBeInTheDocument();
  });

  it('navigates directly between lazy routes across Blogs, Thoughts, Settings, and Blog Editor', async () => {
    const blogItem = {
      id: 'blog-1',
      title: 'Test title',
      excerpt: 'Test body',
      status: 'DRAFT',
      wordCount: 2,
      updatedAt: '2026-12-06T10:05:00Z',
    };

    const requestedUrls = [];
    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      requestedUrls.push(`${method} ${url}`);
      if (url === '/api/blogs' && method === 'GET') {
        return Promise.resolve(jsonResponse([blogItem]));
      }
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            ...blogItem,
            contentJson: makeDoc('Test body'),
            plainText: 'Test body',
            sourceIds: [],
            thoughtIds: [],
            version: 1,
            createdAt: '2026-12-06T10:00:00Z',
          })
        );
      }
      if (url === '/api/thoughts' && method === 'GET') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/thoughts/categories' && method === 'GET') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url === '/api/preferences' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            defaultTone: 'NEUTRAL',
            writingStyle: 'CLEAR_AND_CONCISE',
            customInstructions: '',
            updatedAt: null,
            toneOptions: [{ value: 'NEUTRAL', label: 'Neutral' }],
            styleOptions: [{ value: 'CLEAR_AND_CONCISE', label: 'Clear and concise' }],
          })
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
    });

    const user = userEvent.setup();
    const { router } = renderAt('/blogs');

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Test title/i })).toBeInTheDocument();

    // /blogs -> /thoughts
    await user.click(screen.getByRole('link', { name: /^Thoughts$/i }));
    expect(router.state.location.pathname).toBe('/thoughts');
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();
    expect(requestedUrls).toContain('GET /api/thoughts');

    // /thoughts -> /settings
    await user.click(screen.getByRole('link', { name: /^Settings$/i }));
    expect(router.state.location.pathname).toBe('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(await screen.findByLabelText(/Default tone/i)).toHaveValue('NEUTRAL');
    expect(requestedUrls).toContain('GET /api/preferences');

    // /settings -> /blogs/new
    await user.click(screen.getByRole('link', { name: 'New Blog' }));
    expect(router.state.location.pathname).toBe('/blogs/new');
    expect(await screen.findByRole('heading', { name: 'New Blog' })).toBeInTheDocument();
    expect(screen.getByLabelText('Blog title')).toHaveValue('');

    // /blogs/new -> /blogs
    await user.click(screen.getByRole('link', { name: /Writing Library/i }));
    expect(router.state.location.pathname).toBe('/blogs');
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();

    // /blogs -> /blogs/blog-1
    await user.click(await screen.findByRole('link', { name: /Test title/i }));
    expect(router.state.location.pathname).toBe('/blogs/blog-1');
    expect(await screen.findByLabelText('Blog title')).toHaveValue('Test title');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Test body');
    expect(requestedUrls).toContain('GET /api/blogs/blog-1');
  });

  it('updates rendered lazy pages on browser Back and Forward history navigation', async () => {
    installDefaultFetchMock();
    const user = userEvent.setup();
    const { router } = renderAt('/blogs');

    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^Thoughts$/i }));
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^Settings$/i }));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'New Blog' }));
    expect(await screen.findByRole('heading', { name: 'New Blog' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/thoughts');
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/blogs');
    expect(await screen.findByRole('heading', { name: 'Library' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(1);
    });
    expect(router.state.location.pathname).toBe('/thoughts');
    expect(await screen.findByRole('heading', { name: 'Thought Collection' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(1);
    });
    expect(router.state.location.pathname).toBe('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^Research$/i }));
    expect(router.state.location.pathname).toBe('/research');
    expect(await screen.findByRole('heading', { name: 'Research Studio' })).toBeInTheDocument();
  });
});
