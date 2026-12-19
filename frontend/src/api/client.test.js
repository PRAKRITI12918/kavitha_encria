import { describe, expect, it, vi, afterEach } from 'vitest';
import { apiClient, ApiError } from './client.js';

describe('apiClient', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns null on 204 No Content without calling response.json()', async () => {
    const jsonSpy = vi.fn().mockRejectedValue(new Error('Should not parse JSON on 204'));
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: jsonSpy,
      text: vi.fn().mockResolvedValue(''),
    });

    const result = await apiClient.deleteBlog('blog-123');
    expect(result).toBeNull();
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it('passes cache no-store on listBlogs and omits status when ALL', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: vi.fn().mockResolvedValue('[]'),
    });

    await apiClient.listBlogs('ALL');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/blogs',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );

    await apiClient.listBlogs('PUBLISHED');
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      '/api/blogs?status=PUBLISHED',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('throws ApiError with status, message, and details on error responses', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: vi
        .fn()
        .mockResolvedValue(JSON.stringify({ status: 404, message: 'Blog not found', details: {} })),
    });

    await expect(apiClient.deleteBlog('missing-id')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Blog not found',
      isNotFound: true,
    });
    expect(new ApiError({ status: 404, message: 'x' }).isNotFound).toBe(true);
  });
});
