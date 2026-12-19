export class ApiError extends Error {
  constructor({ status = 0, message = 'Request failed', details = {}, isNetworkError = false }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }

  get isValidation() {
    return this.status === 400;
  }

  get isNotFound() {
    return this.status === 404;
  }

  get isConflict() {
    return this.status === 409;
  }

  get isServerError() {
    return this.status >= 500;
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, headers = {}, signal, keepalive, cache } = options;

  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
    ...(keepalive ? { keepalive: true } : {}),
    ...(cache ? { cache } : {}),
  };

  let response;
  try {
    response = await fetch(path, init);
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError({
      status: 0,
      message: 'Unable to reach Kavitha server. Check that the backend is running.',
      details: {},
      isNetworkError: true,
    });
  }

  if (response.status === 204 || response.status === 205) {
    return null;
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const rawText = await response.text();
    if (rawText && rawText.trim().length > 0) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = null;
      }
    }
  }

  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      message: payload?.message || `Request failed with status ${response.status}`,
      details: payload?.details || {},
      isNetworkError: false,
    });
  }

  return payload;
}

export const apiClient = {
  getHealth() {
    return request('/api/health', { cache: 'no-store' });
  },

  listBlogs(status, signal) {
    const query = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/api/blogs${query}`, { signal, cache: 'no-store' });
  },

  getBlog(id, signal) {
    return request(`/api/blogs/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  },

  createBlog(data) {
    return request('/api/blogs', { method: 'POST', body: data });
  },

  updateBlog(id, data, options = {}) {
    return request(`/api/blogs/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: data,
      keepalive: options.keepalive,
    });
  },

  deleteBlog(id) {
    return request(`/api/blogs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  listThoughts(category, signal) {
    const query =
      category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
    return request(`/api/thoughts${query}`, { signal, cache: 'no-store' });
  },

  listThoughtCategories(signal) {
    return request('/api/thoughts/categories', { signal, cache: 'no-store' });
  },

  createThought(data) {
    return request('/api/thoughts', { method: 'POST', body: data });
  },

  updateThought(id, data) {
    return request(`/api/thoughts/${encodeURIComponent(id)}`, { method: 'PUT', body: data });
  },

  deleteThought(id) {
    return request(`/api/thoughts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  getDashboardSummary(signal) {
    return request('/api/dashboard/summary', { signal, cache: 'no-store' });
  },

  getPreferences(signal) {
    return request('/api/preferences', { signal, cache: 'no-store' });
  },

  updatePreferences(data) {
    return request('/api/preferences', { method: 'PUT', body: data });
  },

  listProviders(signal) {
    return request('/api/ai/providers', { signal, cache: 'no-store' });
  },

  testProviderConnection(id) {
    return request(`/api/ai/providers/${encodeURIComponent(id)}/test`, { method: 'POST' });
  },

  getTodayAiUsage(signal) {
    return request('/api/ai/usage/today', { signal, cache: 'no-store' });
  },

  getWritingProfile(signal) {
    return request('/api/writing-profile', { signal, cache: 'no-store' });
  },

  updateWritingProfile(data) {
    return request('/api/writing-profile', { method: 'PUT', body: data });
  },

  listResearchProjects(signal) {
    return request('/api/research/projects', { signal, cache: 'no-store' });
  },

  createResearchProject(data) {
    return request('/api/research/projects', { method: 'POST', body: data });
  },

  getResearchProject(id, signal) {
    return request(`/api/research/projects/${encodeURIComponent(id)}`, {
      signal,
      cache: 'no-store',
    });
  },

  deleteResearchProject(id) {
    return request(`/api/research/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  startResearchDiscovery(projectId) {
    return request(`/api/research/projects/${encodeURIComponent(projectId)}/discover`, {
      method: 'POST',
    });
  },

  addResearchSource(projectId, url) {
    return request(`/api/research/projects/${encodeURIComponent(projectId)}/sources`, {
      method: 'POST',
      body: { url },
    });
  },

  updateResearchBrief(projectId, data) {
    return request(`/api/research/projects/${encodeURIComponent(projectId)}/brief`, {
      method: 'PUT',
      body: data,
    });
  },

  generateResearchBlog(projectId, data = {}) {
    return request(`/api/research/projects/${encodeURIComponent(projectId)}/generate-blog`, {
      method: 'POST',
      body: data,
    });
  },

  getResearchRun(runId, signal) {
    return request(`/api/research/runs/${encodeURIComponent(runId)}`, {
      signal,
      cache: 'no-store',
    });
  },

  cancelResearchRun(runId) {
    return request(`/api/research/runs/${encodeURIComponent(runId)}/cancel`, {
      method: 'POST',
    });
  },
};
