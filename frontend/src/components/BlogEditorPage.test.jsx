// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { extractPlainText } from '../autosave/AutosaveController.js';
import ErrorState from './ErrorState.jsx';

const stubStats = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
}));

vi.mock('./TiptapEditor.jsx', () => {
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

import StudioLayout from './StudioLayout.jsx';
import BlogEditorPage from './BlogEditorPage.jsx';

const originalFetch = globalThis.fetch;
const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function restoreClipboard() {
  if (originalClipboardDescriptor) {
    Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
  } else {
    delete navigator.clipboard;
  }
}

beforeEach(() => {
  stubStats.mounts = 0;
  stubStats.unmounts = 0;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
  restoreClipboard();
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

function makeDoc(text) {
  if (!text) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }
  return {
    type: 'doc',
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  };
}

function makeBlog(overrides = {}) {
  const body = overrides.body ?? 'Initial test body';
  return {
    id: 'blog-1',
    title: 'Test title',
    contentJson: makeDoc(body),
    plainText: body,
    excerpt: body,
    wordCount: 3,
    status: 'DRAFT',
    sourceIds: [],
    thoughtIds: [],
    version: 1,
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:05:00Z',
    ...overrides,
  };
}

function renderEditorApp(initialEntries = ['/blogs/blog-1']) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <StudioLayout />,
        children: [
          { index: true, element: <div>Home route</div> },
          { path: 'blogs', element: <div>Library route</div> },
          { path: 'blogs/:id', element: <BlogEditorPage /> },
          { path: 'thoughts', element: <div>Thoughts route</div> },
          { path: 'settings', element: <div>Settings route</div> },
        ],
      },
    ],
    { initialEntries }
  );

  const utils = render(<RouterProvider router={router} />);
  return { router, ...utils };
}

function dispatchBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

describe('BlogEditorPage', () => {
  it('1. initial GET 404 shows "Blog not found" and "Back to Library" navigates to /blogs with no leave-warning', async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ status: 404, message: 'Blog not found: missing-1', details: {} }, 404)
    );

    const { router } = renderEditorApp(['/blogs/missing-1']);

    expect(await screen.findByText('Blog not found')).toBeInTheDocument();
    const backBtn = screen.getByRole('button', { name: /Back to Library/i });
    expect(backBtn).toBeInTheDocument();
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);

    await user.click(backBtn);
    expect(await screen.findByText('Library route')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/blogs');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps ErrorState default label and behaviour unchanged for non-404 errors and other callers', async () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Could not load" message="Server error" onRetry={onRetry} />);
    const btn = screen.getByRole('button', { name: /Try again/i });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('2. mid-session PUT 404 shows deleted banner, deleted indicator without Retry, read-only editor/title, and disabled status', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let putCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog()));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        putCount += 1;
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Blog not found: blog-1', details: {} }, 404)
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const titleInput = await screen.findByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');
    const statusSelect = screen.getByLabelText('Blog status');

    fireEvent.change(titleInput, { target: { value: 'Updated title' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/deleted/i);
    expect(screen.getByRole('button', { name: /Copy my text/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to Library/i })).toBeInTheDocument();

    // Indicator shows deleted state without Retry button
    expect(screen.getByRole('status')).toHaveTextContent(/deleted/i);
    expect(screen.queryByRole('button', { name: /Retry/i })).not.toBeInTheDocument();

    // Editor read-only, title readOnly (not disabled), status disabled
    expect(screen.getByTestId('tiptap-editor-stub')).toHaveAttribute('data-editable', 'false');
    expect(bodyInput).toHaveAttribute('readonly');
    expect(titleInput).toHaveAttribute('readonly');
    expect(titleInput).not.toBeDisabled();
    expect(statusSelect).toBeDisabled();

    // No further PUTs even after timer advance
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(putCount).toBe(1);
  });

  it('3. preserves local text on mid-session 404, including text typed while PUT was in flight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const putDeferred = deferred();

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog({ title: 'Test title', body: 'Start body' })));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return putDeferred.promise;
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const titleInput = await screen.findByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');

    fireEvent.change(bodyInput, { target: { value: 'First edit' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    // Typed while PUT is in flight
    fireEvent.change(titleInput, { target: { value: 'In-flight title' } });
    fireEvent.change(bodyInput, { target: { value: 'Typed while PUT in flight' } });

    await act(async () => {
      putDeferred.resolve(
        jsonResponse({ status: 404, message: 'Blog not found: blog-1', details: {} }, 404)
      );
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/deleted/i);
    expect(titleInput).toHaveValue('In-flight title');
    expect(bodyInput).toHaveValue('Typed while PUT in flight');
  });

  it('4. Copy my text copies plain text from latest snapshot, announces success, and shows manual copy instructions on failure', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const putDeferred = deferred();

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog({ title: 'Server title', body: 'Server body' })));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return putDeferred.promise;
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const titleInput = await screen.findByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');

    fireEvent.change(bodyInput, { target: { value: 'First edit' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    fireEvent.change(titleInput, { target: { value: 'Test title' } });
    fireEvent.change(bodyInput, { target: { value: 'Test body\nSecond paragraph' } });

    await act(async () => {
      putDeferred.resolve(
        jsonResponse({ status: 404, message: 'Blog not found: blog-1', details: {} }, 404)
      );
    });

    const copyBtn = await screen.findByRole('button', { name: /Copy my text/i });

    // Success case
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    await act(async () => {
      fireEvent.click(copyBtn);
    });

    expect(writeText).toHaveBeenCalledWith('Test title\n\nTest body\nSecond paragraph');
    const politeRegion = document.querySelector('[aria-live="polite"]');
    expect(politeRegion).toHaveTextContent(/copied/i);

    // Failure case: rejected promise
    writeText.mockRejectedValueOnce(new Error('Permission denied'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy|Copied/i }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/copy|clipboard|manual/i);
    expect(titleInput).toHaveValue('Test title');
    expect(bodyInput).toHaveValue('Test body\nSecond paragraph');

    // Failure case: undefined clipboard
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy|Copied/i }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/manual|select/i);
    expect(extractPlainText(makeDoc('Line 1\nLine 2'))).toBe('Line 1\nLine 2');
  });

  it('5. Back to Library bypasses only that navigation; other navigations keep leave warning and beforeunload stays registered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let putCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog()));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        putCount += 1;
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Blog not found: blog-1', details: {} }, 404)
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    const { router } = renderEditorApp(['/blogs/blog-1']);
    const titleInput = await screen.findByLabelText('Blog title');
    fireEvent.change(titleInput, { target: { value: 'Unsaved local title' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/deleted/i);

    // beforeunload protection remains active
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);

    // Other navigation (Settings) still triggers leave warning
    fireEvent.click(screen.getByRole('link', { name: /^Settings$/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Leave with unsaved changes\?/i);
    fireEvent.click(screen.getByRole('button', { name: /Stay and keep editing/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Back to Library bypasses blocker cleanly
    fireEvent.click(screen.getByRole('button', { name: /Back to Library/i }));
    expect(await screen.findByText('Library route')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/blogs');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(putCount).toBe(1);
  });

  it('6. 409 -> Load latest version -> GET 404 closes dialog, shows deleted banner with both actions, and keeps local text', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let getCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return Promise.resolve(jsonResponse(makeBlog({ title: 'Test title', body: 'Base body' })));
        }
        return Promise.resolve(
          jsonResponse({ status: 404, message: 'Blog not found: blog-1', details: {} }, 404)
        );
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return Promise.resolve(
          jsonResponse(
            {
              status: 409,
              message: 'Blog has been modified elsewhere',
              details: { currentVersion: 2 },
            },
            409
          )
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const bodyInput = await screen.findByLabelText('Blog content editor');
    fireEvent.change(bodyInput, { target: { value: 'My local conflict body' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(await screen.findByText('This document changed elsewhere')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Load latest version/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Load latest saved version?');

    await act(async () => {
      fireEvent.click(
        screen.getByRole('dialog').querySelector('button:last-child')
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/deleted/i);
    const buttons = Array.from(alert.querySelectorAll('button')).map((b) => b.textContent.trim());
    expect(buttons[0]).toMatch(/Copy my text/i);
    expect(buttons[1]).toMatch(/Back to Library/i);
    expect(bodyInput).toHaveValue('My local conflict body');
  });

  it('7. new-blog first save keeps editor mounted once, sends single POST, and retains text typed during in-flight create', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const createDeferred = deferred();
    let postCount = 0;
    const putPayloads = [];

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs' && method === 'POST') {
        postCount += 1;
        return createDeferred.promise;
      }
      if (url === '/api/blogs/created-99' && method === 'PUT') {
        putPayloads.push(JSON.parse(init.body));
        return Promise.resolve(
          jsonResponse(
            makeBlog({
              id: 'created-99',
              version: 1,
              title: 'Test title',
              body: 'First part and in-flight part',
            })
          )
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    const { router } = renderEditorApp(['/blogs/new']);
    const titleInput = screen.getByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');

    expect(stubStats.mounts).toBe(1);
    bodyInput.focus();
    expect(document.activeElement).toBe(bodyInput);

    fireEvent.change(titleInput, { target: { value: 'Test title' } });
    fireEvent.change(bodyInput, { target: { value: 'First part' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(postCount).toBe(1);

    // Type while POST is in flight
    fireEvent.change(bodyInput, { target: { value: 'First part and in-flight part' } });

    await act(async () => {
      createDeferred.resolve(
        jsonResponse(
          makeBlog({ id: 'created-99', version: 0, title: 'Test title', body: 'First part' }),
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
    expect(bodyInput).toHaveValue('First part and in-flight part');
    expect(postCount).toBe(1);
    expect(putPayloads).toHaveLength(1);
    expect(putPayloads[0].expectedVersion).toBe(0);
    expect(extractPlainText(putPayloads[0].contentJson)).toBe('First part and in-flight part');
  });

  it('8. dirty /blogs/new + New Blog routes through blocked-navigation flow; clean /blogs/new resets freely', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let postAttempt = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs' && method === 'POST') {
        postAttempt += 1;
        if (postAttempt === 1) {
          return Promise.resolve(
            jsonResponse({ status: 500, message: 'Save failed temporarily', details: {} }, 500)
          );
        }
        return Promise.resolve(
          jsonResponse(
            makeBlog({ id: 'saved-new', version: 0, title: 'Test title', body: 'Saved before reset' }),
            201
          )
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/new']);

    // Clean /blogs/new + New Blog: no dialog
    fireEvent.click(screen.getByRole('link', { name: /New Blog/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Dirty /blogs/new + New Blog when flush fails -> blocked with confirmation dialog, text kept
    const titleInput = screen.getByLabelText('Blog title');
    const bodyInput = screen.getByLabelText('Blog content editor');
    fireEvent.change(titleInput, { target: { value: 'Unsaved New Title' } });
    fireEvent.change(bodyInput, { target: { value: 'Unsaved New Body' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: /New Blog/i }));
    });

    expect(await screen.findByRole('dialog')).toHaveTextContent(/Leave with unsaved changes\?/i);
    expect(titleInput).toHaveValue('Unsaved New Title');
    expect(bodyInput).toHaveValue('Unsaved New Body');

    fireEvent.click(screen.getByRole('button', { name: /Stay and keep editing/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(titleInput).toHaveValue('Unsaved New Title');
  });

  it('9. switching blog A -> B resets all state and discards late GET/PUT responses from A', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const getA = deferred();
    const getB = deferred();
    const putA = deferred();
    const urlsPutTo = [];

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-a' && method === 'GET') {
        return getA.promise;
      }
      if (url === '/api/blogs/blog-a' && method === 'PUT') {
        urlsPutTo.push(url);
        return putA.promise;
      }
      if (url === '/api/blogs/blog-b' && method === 'GET') {
        return getB.promise;
      }
      if (url === '/api/blogs/blog-b' && method === 'PUT') {
        urlsPutTo.push(url);
        return Promise.resolve(jsonResponse(makeBlog({ id: 'blog-b', version: 2 })));
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    const { router } = renderEditorApp(['/blogs/blog-a']);

    // Late GET for A resolves AFTER switching to B
    await act(async () => {
      await router.navigate('/blogs/blog-b');
    });
    await act(async () => {
      getA.resolve(
        jsonResponse(
          makeBlog({ id: 'blog-a', title: 'Late Alpha', body: 'Late Alpha Body', status: 'ARCHIVED' })
        )
      );
      getB.resolve(
        jsonResponse(
          makeBlog({ id: 'blog-b', title: 'Beta Title', body: 'Beta Body', status: 'DRAFT' })
        )
      );
    });

    const titleB = await screen.findByLabelText('Blog title');
    expect(titleB).toHaveValue('Beta Title');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Beta Body');
    expect(screen.getByLabelText('Blog status')).toHaveValue('DRAFT');

    // Now switch to blog-a again (new GET) with a conflict/dirty state, start an edit on A with pending debounce,
    // navigate back to blog-b via leave confirmation -> pending debounce / late PUT from A never hits B
    const getA2 = deferred();
    const getB2 = deferred();
    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-a' && method === 'GET') return getA2.promise;
      if (url === '/api/blogs/blog-a' && method === 'PUT') {
        urlsPutTo.push(url);
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Temporary error on A', details: {} }, 500)
        );
      }
      if (url === '/api/blogs/blog-b' && method === 'GET') return getB2.promise;
      if (url === '/api/blogs/blog-b' && method === 'PUT') {
        urlsPutTo.push(url);
        return Promise.resolve(jsonResponse(makeBlog({ id: 'blog-b', version: 3 })));
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    await act(async () => {
      await router.navigate('/blogs/blog-a');
    });
    await act(async () => {
      getA2.resolve(
        jsonResponse(
          makeBlog({ id: 'blog-a', title: 'Alpha Title', body: 'Alpha Body', status: 'PUBLISHED' })
        )
      );
    });

    const titleA = await screen.findByLabelText('Blog title');
    fireEvent.change(titleA, { target: { value: 'Alpha Unsaved' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.getByRole('status')).toHaveTextContent(/Save failed/i);

    await act(async () => {
      void router.navigate('/blogs/blog-b');
    });
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(dialog.querySelector('button:last-child'));
    });

    await act(async () => {
      getB2.resolve(
        jsonResponse(makeBlog({ id: 'blog-b', title: 'Beta Clean', body: 'Beta Clean Body', status: 'DRAFT' }))
      );
    });

    expect(await screen.findByLabelText('Blog title')).toHaveValue('Beta Clean');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Beta Clean Body');
    expect(screen.getByLabelText('Blog status')).toHaveValue('DRAFT');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();

    // Advance timers to ensure no pending debounce from A ever fires a PUT to B
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(urlsPutTo).toEqual(['/api/blogs/blog-a']);
  });

  it('10. existing 409 conflict recovery still works end-to-end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let getCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return Promise.resolve(jsonResponse(makeBlog({ title: 'Test title', body: 'Original' })));
        }
        return Promise.resolve(
          jsonResponse(
            makeBlog({ id: 'blog-1', version: 2, title: 'Remote title', body: 'Remote body', status: 'PUBLISHED' })
          )
        );
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return Promise.resolve(
          jsonResponse(
            {
              status: 409,
              message: 'Blog has been modified elsewhere',
              details: { currentVersion: 2 },
            },
            409
          )
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const bodyInput = await screen.findByLabelText('Blog content editor');
    fireEvent.change(bodyInput, { target: { value: 'Local edit' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(await screen.findByText('This document changed elsewhere')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Load latest version/i }));
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(dialog.querySelector('button:last-child'));
    });

    await waitFor(() => {
      expect(screen.queryByText('This document changed elsewhere')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('Blog title')).toHaveValue('Remote title');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Remote body');
    expect(screen.getByLabelText('Blog status')).toHaveValue('PUBLISHED');
  });

  it('11. transient initial GET 500 error retries getBlog on Try again and recovers without leaving editor', async () => {
    const user = userEvent.setup();
    let getCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return Promise.resolve(
            jsonResponse({ status: 500, message: 'Database unavailable', details: {} }, 500)
          );
        }
        return Promise.resolve(
          jsonResponse(makeBlog({ title: 'Recovered title', body: 'Recovered body' }))
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    const { router } = renderEditorApp(['/blogs/blog-1']);

    expect(await screen.findByText('Unable to load blog')).toBeInTheDocument();
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Back to Library/i })).not.toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Try again/i });
    await user.click(retryBtn);

    expect(await screen.findByLabelText('Blog title')).toHaveValue('Recovered title');
    expect(screen.getByLabelText('Blog content editor')).toHaveValue('Recovered body');
    expect(router.state.location.pathname).toBe('/blogs/blog-1');
    expect(getCount).toBe(2);
  });

  it('12. exposes visible focus styles on title input and responsive wrapping/truncation on Header and AutosaveIndicator', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const longError =
      'Unexpected extremely long upstream validation error message from gateway that would overflow mobile viewports';

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog({ title: 'Title', body: 'Body' })));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: longError, details: {} }, 500)
        );
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const titleInput = await screen.findByLabelText('Blog title');
    expect(titleInput.className).toContain('focus-visible:ring-2');
    expect(titleInput.className).toContain('focus:outline-2');
    expect(titleInput.className).toContain('focus:outline-transparent');
    expect(titleInput.className).toContain('min-w-0');

    const headerRow = document.querySelector('header > div');
    expect(headerRow.className).toContain('flex-wrap');
    expect(headerRow.className).toContain('sm:flex-nowrap');

    fireEvent.change(titleInput, { target: { value: 'Trigger long error' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    const status = await screen.findByRole('status');
    const errorLabel = status.querySelector('span[title]');
    expect(errorLabel).toHaveAttribute('title', expect.stringContaining(longError));
    expect(errorLabel.className).toContain('truncate');
    expect(errorLabel.className).toContain('max-w-[12rem]');
  });

  it('13. does not announce Saving or Saved while typing and announces ConflictBanner clipboard copy failure', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const putDeferred = deferred();

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/blogs/blog-1' && method === 'GET') {
        return Promise.resolve(jsonResponse(makeBlog({ title: 'Title', body: 'Body' })));
      }
      if (url === '/api/blogs/blog-1' && method === 'PUT') {
        return putDeferred.promise;
      }
      return Promise.reject(new Error(`Unexpected: ${method} ${url}`));
    });

    renderEditorApp(['/blogs/blog-1']);

    const bodyInput = await screen.findByLabelText('Blog content editor');
    fireEvent.change(bodyInput, { target: { value: 'Draft edit' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    // While Saving… is visible, it must NOT use role="status" to avoid interrupting typing
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // When 409 returns, Conflict status uses role="status" with aria-atomic="true" and ConflictBanner announces clipboard failures
    await act(async () => {
      putDeferred.resolve(
        jsonResponse(
          { status: 409, message: 'Version conflict', details: { currentVersion: 4 } },
          409
        )
      );
    });

    const conflictStatus = await screen.findByRole('status');
    expect(conflictStatus).toHaveAttribute('aria-atomic', 'true');
    expect(conflictStatus).toHaveTextContent('Conflict');

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy my text/i }));
    });

    const bannerLiveRegion = document.querySelector('[aria-live="polite"][aria-atomic="true"]');
    expect(bannerLiveRegion).toHaveTextContent(
      /Could not copy automatically/i
    );
  });

  it('14. exposes explicit id, name, and associated labels on blog title input and status select', async () => {
    globalThis.fetch = vi.fn();
    renderEditorApp(['/blogs/new']);

    const titleInput = await screen.findByLabelText('Blog title');
    const statusSelect = screen.getByLabelText('Blog status');

    expect(titleInput).toHaveAttribute('id', 'blog-title');
    expect(titleInput).toHaveAttribute('name', 'title');
    expect(document.querySelector('label[for="blog-title"]')).toBeInTheDocument();

    expect(statusSelect).toHaveAttribute('id', 'blog-status');
    expect(statusSelect).toHaveAttribute('name', 'status');
    expect(document.querySelector('label[for="blog-status"]')).toBeInTheDocument();
  });
});
