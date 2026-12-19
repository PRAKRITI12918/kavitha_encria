// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import StudioLayout from './StudioLayout.jsx';
import ResearchWorkspacePage from './ResearchWorkspacePage.jsx';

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

function renderResearch(initialEntries = ['/research']) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <StudioLayout />,
        children: [
          { path: 'research', element: <ResearchWorkspacePage /> },
          { path: 'research/:id', element: <ResearchWorkspacePage /> },
          { path: 'blogs/:id', element: <div>Blog Editor Destination</div> },
          { path: 'settings', element: <div>Settings Route</div> },
        ],
      },
    ],
    { initialEntries }
  );
  return { router, ...render(<RouterProvider router={router} />) };
}

describe('ResearchWorkspacePage', () => {
  it('shows unconfigured provider banner, creates a project, polls discovery, and opens generated draft in Blog Editor', async () => {
    let briefCreated = false;
    let projectCreated = false;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const method = init.method || 'GET';

      if (url === '/api/research/projects' && method === 'GET') {
        return Promise.resolve(
          jsonResponse(
            projectCreated
              ? [
                  {
                    id: 'proj-1',
                    topic: 'Java Collections Framework',
                    status: briefCreated ? 'BRIEF_READY' : 'CREATED',
                    sourceCount: briefCreated ? 1 : 0,
                    hasBrief: briefCreated,
                    generatedBlogCount: 0,
                    activeRunId: null,
                    lastError: null,
                    updatedAt: '2026-12-17T12:00:00Z',
                  },
                ]
              : []
          )
        );
      }

      if (url === '/api/thoughts' && method === 'GET') {
        return Promise.resolve(jsonResponse([]));
      }

      if (url === '/api/ai/providers' && method === 'GET') {
        return Promise.resolve(
          jsonResponse([
            {
              id: 'openai',
              displayName: 'OpenAI',
              kind: 'AI',
              configured: false,
              available: true,
              defaultModel: 'gpt-4.1-mini',
              statusMessage: 'Not configured',
            },
          ])
        );
      }

      if (url === '/api/research/projects' && method === 'POST') {
        projectCreated = true;
        return Promise.resolve(
          jsonResponse(
            {
              id: 'proj-1',
              topic: 'Java Collections Framework',
              userBackground: 'Used arrays',
              roughNotes: 'Compare List and Set',
              seedUrls: [],
              seedThoughtIds: [],
              preferredDomains: [],
              generatedBlogIds: [],
              status: 'CREATED',
              activeRunId: null,
              lastError: null,
              sources: [],
              latestBrief: null,
              runs: [],
              createdAt: '2026-12-17T12:00:00Z',
              updatedAt: '2026-12-17T12:00:00Z',
            },
            201
          )
        );
      }

      if (url === '/api/research/projects/proj-1' && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            id: 'proj-1',
            topic: 'Java Collections Framework',
            userBackground: 'Used arrays',
            roughNotes: 'Compare List and Set',
            seedUrls: [],
            seedThoughtIds: [],
            preferredDomains: [],
            generatedBlogIds: [],
            status: briefCreated ? 'BRIEF_READY' : 'CREATED',
            activeRunId: null,
            lastError: null,
            sources: briefCreated
              ? [
                  {
                    id: 'src-1',
                    projectId: 'proj-1',
                    canonicalUrl: 'https://docs.oracle.com/en/java/collections',
                    domain: 'docs.oracle.com',
                    title: 'Collections Overview',
                    sourceType: 'OFFICIAL_DOCS',
                    trustScore: 90,
                    excerpt: 'Collection root interface docs.',
                    wordCount: 300,
                    fetchStatus: 'FETCHED',
                  },
                ]
              : [],
            latestBrief: briefCreated
              ? {
                  id: 'brief-1',
                  projectId: 'proj-1',
                  recommendedTitle: 'Java Collections Guide',
                  executiveSummary: 'Clear foundation for Java collections.',
                  keyFindings: [
                    {
                      id: 'f1',
                      statement: 'List preserves insertion order.',
                      sourceIds: ['src-1'],
                      quoteOrContext: 'Ordered sequence',
                    },
                  ],
                  outlineSections: [
                    {
                      heading: 'Core Interfaces',
                      goal: 'Compare List, Set, Map',
                      keyPoints: ['List order', 'Set uniqueness'],
                      sourceIds: ['src-1'],
                    },
                  ],
                  gapsAndOpenQuestions: [],
                }
              : null,
            runs: [],
          })
        );
      }

      if (url === '/api/research/projects/proj-1/discover' && method === 'POST') {
        briefCreated = true;
        return Promise.resolve(
          jsonResponse(
            {
              id: 'run-1',
              projectId: 'proj-1',
              stage: 'ANALYZE_BRIEF',
              status: 'COMPLETED',
              progressStep: 'Research brief ready',
              progressPercent: 100,
              resultBriefId: 'brief-1',
            },
            202
          )
        );
      }

      if (url === '/api/research/projects/proj-1/generate-blog' && method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            {
              id: 'run-2',
              projectId: 'proj-1',
              stage: 'GENERATE_BLOG',
              status: 'COMPLETED',
              progressStep: 'Draft saved',
              progressPercent: 100,
              resultBlogId: 'blog-generated-1',
            },
            202
          )
        );
      }

      return Promise.resolve(jsonResponse({}));
    });

    const user = userEvent.setup();
    const { router } = renderResearch(['/research']);

    expect(await screen.findByText(/OpenAI API key is not configured yet/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Topic/i), 'Java Collections Framework');
    await user.type(screen.getByLabelText(/Rough notes/i), 'Compare List and Set');
    await user.click(screen.getByRole('button', { name: /Create Research Project/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/research/proj-1');
    });

    await user.click(await screen.findByRole('button', { name: /Run Research Discovery/i }));

    expect(await screen.findByText(/List preserves insertion order\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Collections Overview/i })).toHaveAttribute(
      'href',
      'https://docs.oracle.com/en/java/collections'
    );

    await user.click(screen.getByRole('button', { name: /Generate Blog Draft/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/blogs/blog-generated-1');
    });
    expect(await screen.findByText('Blog Editor Destination')).toBeInTheDocument();
  }, 15000);
});
