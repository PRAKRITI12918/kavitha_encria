// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import StudioLayout from './StudioLayout.jsx';
import SettingsPage from './SettingsPage.jsx';
import BlogEditorPage from './BlogEditorPage.jsx';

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

function renderSettingsApp({ initialEntries = ['/settings'], strict = false, extraRoutes = [] } = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <StudioLayout />,
        children: [
          { index: true, element: <div>Home route</div> },
          { path: 'blogs', element: <div>Library route</div> },
          { path: 'thoughts', element: <div>Thoughts route</div> },
          { path: 'settings', element: <SettingsPage /> },
          ...extraRoutes,
        ],
      },
    ],
    { initialEntries }
  );

  const tree = <RouterProvider router={router} />;
  return {
    router,
    ...render(strict ? <StrictMode>{tree}</StrictMode> : tree),
  };
}

function getLiveMatches(text) {
  return screen
    .queryAllByText(text)
    .filter((el) => Boolean(el.closest('[aria-live], [role="status"], [role="alert"]')));
}

function dispatchBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

const CUSTOM_SERVER_PAYLOAD = {
  defaultTone: 'ANALYTICAL',
  writingStyle: 'NARRATIVE',
  customInstructions: 'Keep paragraphs brief.',
  updatedAt: null,
  toneOptions: [
    { value: 'NEUTRAL', label: 'Neutral' },
    { value: 'ANALYTICAL', label: 'Analytical (Backend Label)' },
  ],
  styleOptions: [
    { value: 'CLEAR_AND_CONCISE', label: 'Clear and concise' },
    { value: 'NARRATIVE', label: 'Narrative (Backend Label)' },
  ],
};

describe('SettingsPage', () => {
  it('shows loading skeleton then renders backend options and values, hiding Last updated when null', async () => {
    const pending = deferred();
    globalThis.fetch = vi.fn().mockReturnValue(pending.promise);

    renderSettingsApp();

    expect(screen.getByRole('status', { name: /Loading writing preferences/i })).toBeInTheDocument();

    pending.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD));

    expect(await screen.findByLabelText(/Default tone/i)).toHaveValue('ANALYTICAL');
    expect(screen.queryByLabelText(/Writing language/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Writing style/i)).toHaveValue('NARRATIVE');
    expect(screen.getByLabelText(/Custom instructions/i)).toHaveValue('Keep paragraphs brief.');
    expect(screen.getByRole('option', { name: 'Analytical (Backend Label)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Narrative (Backend Label)' })).toBeInTheDocument();
    expect(screen.queryByText(/Last updated/i)).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Save changes/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Discard changes/i })).toBeDisabled();

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/preferences',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('handles load failure + Retry, ignores stale aborted response, and does not refetch on window focus', async () => {
    const firstGet = deferred();
    const secondGet = deferred();

    globalThis.fetch = vi
      .fn()
      .mockImplementationOnce((_url, init) => {
        init?.signal?.addEventListener('abort', () => {
          firstGet.resolve(
            jsonResponse({
              ...CUSTOM_SERVER_PAYLOAD,
              customInstructions: 'StaleResponseInstructions',
            })
          );
        });
        return firstGet.promise;
      })
      .mockImplementationOnce(() => secondGet.promise)
      .mockImplementationOnce(() => Promise.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD)));

    renderSettingsApp({ strict: true });

    // Second strict-mode mount fails with 500 while first aborted fetch resolves with stale data.
    secondGet.resolve(jsonResponse({ status: 500, message: 'Server down', details: {} }, 500));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load settings/i);
    expect(screen.queryByDisplayValue('StaleResponseInstructions')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Try again/i }));

    expect(await screen.findByLabelText(/Custom instructions/i)).toHaveValue('Keep paragraphs brief.');
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);

    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it('validates limits after strip without truncating input and disables Save when unchanged after strip', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(CUSTOM_SERVER_PAYLOAD));
    renderSettingsApp();

    const instructionsInput = await screen.findByLabelText(/Custom instructions/i);
    const saveButton = screen.getByRole('button', { name: /Save changes/i });

    // Adding only leading/trailing spaces keeps normalized value equal -> Save stays disabled, Discard enabled.
    fireEvent.change(instructionsInput, { target: { value: '  Keep paragraphs brief.  ' } });
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /Discard changes/i })).toBeEnabled();

    // Over-1000 instructions keeps full text (no maxLength), highlights counter, disables Save.
    const longText = 'z'.repeat(1001);
    fireEvent.change(instructionsInput, { target: { value: longText } });
    expect(instructionsInput).not.toHaveAttribute('maxlength');
    expect(instructionsInput).toHaveValue(longText);
    const counter = screen.getByTestId('instructions-counter');
    expect(counter).toHaveTextContent('1001 / 1000');
    expect(counter.className).toContain('text-[#BD0000]');
    expect(screen.getByText(/Custom instructions must be at most 1000 characters/i)).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Exactly 1000 chars (plus outer spaces) is valid and enables Save.
    fireEvent.change(instructionsInput, { target: { value: `  ${'z'.repeat(1000)}  ` } });
    expect(counter).toHaveTextContent('1000 / 1000');
    expect(saveButton).toBeEnabled();
  });

  it('saves normalized server response, preserves edits on failure with Retry, and supports Discard', async () => {
    const savedAt = new Date().toISOString();
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CUSTOM_SERVER_PAYLOAD))
      .mockResolvedValueOnce(
        jsonResponse({ status: 500, message: 'Database write failed', details: {} }, 500)
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...CUSTOM_SERVER_PAYLOAD,
          defaultTone: 'NEUTRAL',
          writingStyle: 'CLEAR_AND_CONCISE',
          customInstructions: 'Trimmed by server.',
          updatedAt: savedAt,
        })
      );

    renderSettingsApp();
    const user = userEvent.setup();

    const toneSelect = await screen.findByLabelText(/Default tone/i);
    const styleSelect = screen.getByLabelText(/Writing style/i);
    const instructionsInput = screen.getByLabelText(/Custom instructions/i);

    await user.selectOptions(toneSelect, 'NEUTRAL');
    await user.selectOptions(styleSelect, 'CLEAR_AND_CONCISE');
    fireEvent.change(instructionsInput, { target: { value: '  Trimmed by server.  ' } });

    // Discard restores last saved baseline.
    await user.click(screen.getByRole('button', { name: /Discard changes/i }));
    expect(toneSelect).toHaveValue('ANALYTICAL');
    expect(styleSelect).toHaveValue('NARRATIVE');
    expect(instructionsInput).toHaveValue('Keep paragraphs brief.');
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeDisabled();

    // Edit again and trigger failing save.
    await user.selectOptions(toneSelect, 'NEUTRAL');
    await user.selectOptions(styleSelect, 'CLEAR_AND_CONCISE');
    fireEvent.change(instructionsInput, { target: { value: '  Trimmed by server.  ' } });
    await user.click(screen.getByRole('button', { name: /Save changes/i }));

    // Failed save keeps user edits and exposes Retry.
    expect(await screen.findByRole('alert')).toHaveTextContent(/Database write failed/i);
    expect(toneSelect).toHaveValue('NEUTRAL');
    expect(styleSelect).toHaveValue('CLEAR_AND_CONCISE');
    expect(instructionsInput).toHaveValue('  Trimmed by server.  ');

    // Retry succeeds and resets controls to normalized server response.
    await user.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(instructionsInput).toHaveValue('Trimmed by server.');
    });
    expect(screen.getByText(/Last updated/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Writing preferences saved\./i);
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeDisabled();

    const putCall = globalThis.fetch.mock.calls[2];
    expect(putCall[0]).toBe('/api/preferences');
    expect(putCall[1].method).toBe('PUT');
    expect(JSON.parse(putCall[1].body)).toEqual({
      defaultTone: 'NEUTRAL',
      writingStyle: 'CLEAR_AND_CONCISE',
      customInstructions: '  Trimmed by server.  ',
    });
  });

  it('guards dirty navigation with ConfirmationDialog and beforeunload, and highlights Settings in Sidebar', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(CUSTOM_SERVER_PAYLOAD));
    renderSettingsApp();
    const user = userEvent.setup();

    const settingsLink = await screen.findByRole('link', { name: /^Settings$/i });
    expect(settingsLink).toHaveAttribute('href', '/settings');
    expect(settingsLink.className).toContain('text-[#BD0000]');
    expect(settingsLink.className).toContain('bg-[#FEF2F2]');

    // Clean state: beforeunload does not cancel event.
    const cleanUnloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanUnloadEvent);
    expect(cleanUnloadEvent.defaultPrevented).toBe(false);

    // Dirty state: beforeunload calls preventDefault.
    const instructionsInput = screen.getByLabelText(/Custom instructions/i);
    fireEvent.change(instructionsInput, { target: { value: 'Prefer active voice.' } });

    const dirtyUnloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyUnloadEvent);
    expect(dirtyUnloadEvent.defaultPrevented).toBe(true);

    // Navigating away triggers ConfirmationDialog; Cancel stays with edits intact.
    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Leave with unsaved changes\?/i);

    await user.click(screen.getByRole('button', { name: /Stay and keep editing/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Custom instructions/i)).toHaveValue('Prefer active voice.');

    // Confirm Leave navigates to Home.
    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    await user.click(await screen.findByRole('button', { name: /Leave page/i }));
    expect(await screen.findByText('Home route')).toBeInTheDocument();
  });

  it('regression: clicking Settings from a dirty BlogEditor triggers the editor leave confirmation', async () => {
    globalThis.fetch = vi.fn((url, init = {}) => {
      if (url === '/api/blogs/b-1' && (!init.method || init.method === 'GET')) {
        return Promise.resolve(
          jsonResponse({
            id: 'b-1',
            title: 'Draft Title',
            contentJson: {
              type: 'doc',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body text' }] }],
            },
            plainText: 'Body text',
            excerpt: 'Body text',
            wordCount: 2,
            status: 'DRAFT',
            sourceIds: [],
            thoughtIds: [],
            version: 0,
            createdAt: '2026-12-06T12:00:00Z',
            updatedAt: '2026-12-06T12:00:00Z',
          })
        );
      }
      if (url === '/api/blogs/b-1' && init.method === 'PUT') {
        return Promise.resolve(
          jsonResponse({ status: 500, message: 'Cannot flush on leave', details: {} }, 500)
        );
      }
      return Promise.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD));
    });

    renderSettingsApp({
      initialEntries: ['/blogs/b-1'],
      extraRoutes: [{ path: 'blogs/:id', element: <BlogEditorPage /> }],
    });

    const user = userEvent.setup();
    const titleInput = await screen.findByLabelText(/Blog title/i);
    fireEvent.change(titleInput, { target: { value: 'Modified Title' } });

    await user.click(screen.getByRole('link', { name: /^Settings$/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Leave with unsaved changes\?/i);
  });

  it('disables fields during in-flight PUT, protects leave mid-save, closes dialog on success, and keeps edits on failure', async () => {
    const put1 = deferred();
    const put2 = deferred();
    let putCount = 0;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/preferences' && method === 'GET') {
        return Promise.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD));
      }
      if (url === '/api/preferences' && method === 'PUT') {
        putCount += 1;
        return putCount === 1 ? put1.promise : put2.promise;
      }
      return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
    });

    const { router } = renderSettingsApp();
    const user = userEvent.setup();

    const toneSelect = await screen.findByLabelText(/Default tone/i);
    const styleSelect = screen.getByLabelText(/Writing style/i);
    const instructionsInput = screen.getByLabelText(/Custom instructions/i);

    await user.selectOptions(toneSelect, 'NEUTRAL');
    await user.selectOptions(styleSelect, 'CLEAR_AND_CONCISE');
    fireEvent.change(instructionsInput, { target: { value: 'Keep examples crisp.' } });

    await user.click(screen.getByRole('button', { name: /Save changes/i }));

    // In-flight PUT disables controls and keeps beforeunload prevented.
    const savingButton = screen.getByRole('button', { name: /Saving…/i });
    expect(savingButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /Discard changes/i })).toBeDisabled();
    expect(toneSelect).toBeDisabled();
    expect(styleSelect).toBeDisabled();
    expect(instructionsInput).toBeDisabled();
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);

    // Clicking Home while saving opens dialog with saving message, enabled Cancel focused, disabled Leave.
    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      /Your preferences are still being saved\. Please wait for the save to finish before leaving this page\./i
    );
    const stayButton = screen.getByRole('button', { name: /Stay and keep editing/i });
    const leaveButton = screen.getByRole('button', { name: /Leave page/i });
    expect(stayButton).toBeEnabled();
    expect(stayButton).toHaveFocus();
    expect(leaveButton).toBeDisabled();

    await user.click(leaveButton);
    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Stay and keep editing closes dialog; re-opening and failing PUT re-enables Leave with edits intact.
    await user.click(stayButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    put1.resolve(jsonResponse({ status: 500, message: 'Temporary failure', details: {} }, 500));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Leave page/i })).toBeEnabled();
    });
    expect(screen.getByRole('dialog')).toHaveTextContent(
      /Your preference edits have not been saved yet\. If you leave now, those changes will be lost\./i
    );

    await user.click(screen.getByRole('button', { name: /Stay and keep editing/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toneSelect).toHaveValue('NEUTRAL');
    expect(styleSelect).toHaveValue('CLEAR_AND_CONCISE');
    expect(instructionsInput).toHaveValue('Keep examples crisp.');
    expect(screen.getByRole('alert')).toHaveTextContent(/Temporary failure/i);

    // Retry while dialog is open and resolve PUT -> dialog closes automatically and stays on /settings.
    await user.click(screen.getByRole('button', { name: /Retry/i }));
    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Leave page/i })).toBeDisabled();

    put2.resolve(
      jsonResponse({
        ...CUSTOM_SERVER_PAYLOAD,
        defaultTone: 'NEUTRAL',
        writingStyle: 'CLEAR_AND_CONCISE',
        customInstructions: 'Keep examples crisp.',
        updatedAt: new Date().toISOString(),
      })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('status')).toHaveTextContent('Writing preferences saved.');

    await user.click(screen.getByRole('link', { name: /^Home$/i }));
    expect(await screen.findByText('Home route')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('announces save, error, and discard once per event across repeats and updates beforeunload lifecycle', async () => {
    let saveCalls = 0;
    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/preferences' && method === 'GET') {
        return Promise.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD));
      }
      if (url === '/api/preferences' && method === 'PUT') {
        saveCalls += 1;
        if (saveCalls === 1) {
          return Promise.resolve(
            jsonResponse({ status: 500, message: 'Network save error', details: {} }, 500)
          );
        }
        const parsed = JSON.parse(init.body);
        return Promise.resolve(
          jsonResponse({
            ...CUSTOM_SERVER_PAYLOAD,
            ...parsed,
            customInstructions: parsed.customInstructions.trim(),
            updatedAt: new Date().toISOString(),
          })
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
    });

    renderSettingsApp();
    const user = userEvent.setup();

    const toneSelect = await screen.findByLabelText(/Default tone/i);
    const styleSelect = screen.getByLabelText(/Writing style/i);
    const instructionsInput = screen.getByLabelText(/Custom instructions/i);
    const statusRegion = screen.getByRole('status');

    // Discard cycle #1 -> #2 announces each time because editing clears region.
    fireEvent.change(instructionsInput, { target: { value: 'Draft edit one' } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
    await user.click(screen.getByRole('button', { name: /Discard changes/i }));
    expect(statusRegion).toHaveTextContent('Unsaved changes discarded.');
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);

    fireEvent.change(instructionsInput, { target: { value: 'Draft edit two' } });
    expect(statusRegion).toHaveTextContent('');
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
    await user.click(screen.getByRole('button', { name: /Discard changes/i }));
    expect(statusRegion).toHaveTextContent('Unsaved changes discarded.');
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);

    // Edit all fields -> Save failure announces only in alert banner (not role="status").
    await user.selectOptions(toneSelect, 'NEUTRAL');
    await user.selectOptions(styleSelect, 'CLEAR_AND_CONCISE');
    fireEvent.change(instructionsInput, { target: { value: 'Use concrete examples.' } });
    await user.click(screen.getByRole('button', { name: /Save changes/i }));

    const alertBanner = await screen.findByRole('alert');
    expect(alertBanner).toHaveTextContent('Network save error');
    expect(getLiveMatches('Network save error')).toHaveLength(1);
    expect(statusRegion).toHaveTextContent('');
    expect(toneSelect).toHaveValue('NEUTRAL');
    expect(styleSelect).toHaveValue('CLEAR_AND_CONCISE');
    expect(instructionsInput).toHaveValue('Use concrete examples.');
    expect(screen.getByRole('button', { name: /Retry/i })).toBeEnabled();

    // Save success #1 via Retry -> visible text + exactly one live element, beforeunload disarmed.
    await user.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => {
      expect(statusRegion).toHaveTextContent('Writing preferences saved.');
    });
    expect(screen.getAllByText('Writing preferences saved.')).toHaveLength(2);
    expect(getLiveMatches('Writing preferences saved.')).toHaveLength(1);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);

    // Edit again -> clears live region and re-arms beforeunload -> Save success #2 announces again.
    fireEvent.change(instructionsInput, { target: { value: 'Avoid passive voice.' } });
    expect(statusRegion).toHaveTextContent('');
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);

    await user.click(screen.getByRole('button', { name: /Save changes/i }));
    await waitFor(() => {
      expect(statusRegion).toHaveTextContent('Writing preferences saved.');
    });
    expect(screen.getAllByText('Writing preferences saved.')).toHaveLength(2);
    expect(getLiveMatches('Writing preferences saved.')).toHaveLength(1);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
  });

  it('displays AI provider status and allows testing provider connection in AI Providers & Voice tab', async () => {
    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';
      if (url === '/api/preferences' && method === 'GET') {
        return Promise.resolve(jsonResponse(CUSTOM_SERVER_PAYLOAD));
      }
      if (url === '/api/ai/providers' && method === 'GET') {
        return Promise.resolve(
          jsonResponse([
            {
              id: 'openai',
              displayName: 'OpenAI',
              kind: 'AI',
              configured: true,
              available: true,
              defaultModel: 'gpt-4.1-mini',
              statusMessage: 'Configured',
            },
            {
              id: 'tavily_search',
              displayName: 'Tavily Search',
              kind: 'SEARCH',
              configured: true,
              available: true,
              defaultModel: '',
              statusMessage: 'Configured',
            },
            {
              id: 'google_search',
              displayName: 'Google Search',
              kind: 'SEARCH',
              configured: false,
              available: false,
              defaultModel: '',
              statusMessage: 'Deprecated – API closed to new customers; retires January 1, 2027.',
            },
          ])
        );
      }
      if (url === '/api/ai/providers/openai/test' && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            providerId: 'openai',
            ok: true,
            latencyMs: 42,
            message: 'Connected to OpenAI (gpt-4.1-mini).',
          })
        );
      }
      if (url === '/api/ai/providers/tavily_search/test' && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            providerId: 'tavily_search',
            ok: true,
            latencyMs: 51,
            message: 'Connected to Tavily Search (1 sample result).',
          })
        );
      }
      if (url === '/api/ai/usage/today' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({ dateUtc: '2026-12-17', spendUsd: 0.01, dailyCapUsd: 2.0, runCount: 1 })
        );
      }
      if (url === '/api/writing-profile' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({ sampleBlogIds: [], customSampleExcerpts: [], derivedVoiceSummary: '' })
        );
      }
      if (url === '/api/blogs?status=PUBLISHED' && method === 'GET') {
        return Promise.resolve(jsonResponse([]));
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderSettingsApp();
    const user = userEvent.setup();

    await screen.findByLabelText(/Default tone/i);
    await user.click(screen.getByRole('tab', { name: /AI Providers & Voice/i }));

    expect(await screen.findByText('OpenAI')).toBeInTheDocument();
    expect(screen.getByText('Tavily Search')).toBeInTheDocument();
    expect(screen.getByText('Google Search')).toBeInTheDocument();
    expect(screen.getByText('Deprecated')).toBeInTheDocument();
    expect(screen.getByTestId('ai-usage-summary')).toHaveTextContent('$0.0100 / $2.00');

    const testButtons = screen.getAllByRole('button', { name: /Test connection/i });
    expect(testButtons).toHaveLength(3);
    expect(testButtons[0]).toBeEnabled();
    expect(testButtons[1]).toBeEnabled();
    expect(testButtons[2]).toBeDisabled();

    await user.click(testButtons[0]);
    expect(await screen.findByText(/Connected to OpenAI/i)).toBeInTheDocument();

    await user.click(testButtons[1]);
    expect(await screen.findByText(/Connected to Tavily Search/i)).toBeInTheDocument();
  });
});
