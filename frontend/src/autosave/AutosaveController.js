const BLOCK_CONTAINER_TYPES = new Set([
  'doc',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
]);

export function extractPlainText(node) {
  if (!node || typeof node !== 'object') {
    return '';
  }
  if (node.type === 'text' && typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }
  if (!Array.isArray(node.content)) {
    return '';
  }
  if (BLOCK_CONTAINER_TYPES.has(node.type)) {
    return node.content.map(extractPlainText).join('\n');
  }
  return node.content.map(extractPlainText).join('');
}

export function hasNonEmptyContent(contentJson) {
  if (!contentJson || typeof contentJson !== 'object') {
    return false;
  }
  return extractPlainText(contentJson).trim().length > 0;
}

export class AutosaveController {
  #saveFn;
  #onCreated;
  #onConflict;
  #onChange;
  #setTimeoutFn;
  #clearTimeoutFn;
  #debounceMs;
  #hasContentFn;

  #timerId = null;
  #epoch = 0;
  #inFlightPromise = null;
  #lastFlushOutcome = null;

  #state = {
    editorRevision: 0,
    lastSavedRevision: 0,
    serverVersion: null,
    blogId: null,
    inFlight: false,
    latestSnapshot: null,
    status: 'idle',
    error: null,
    conflictDetails: null,
  };

  constructor({
    saveFn,
    onCreated,
    onConflict,
    onChange,
    setTimeoutFn = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeoutFn = (id) => globalThis.clearTimeout(id),
    debounceMs = 1500,
    hasContentFn = hasNonEmptyContent,
  }) {
    if (typeof saveFn !== 'function') {
      throw new Error('AutosaveController requires a saveFn');
    }
    this.#saveFn = saveFn;
    this.#onCreated = onCreated;
    this.#onConflict = onConflict;
    this.#onChange = onChange;
    this.#setTimeoutFn = setTimeoutFn;
    this.#clearTimeoutFn = clearTimeoutFn;
    this.#debounceMs = debounceMs;
    this.#hasContentFn = hasContentFn;
  }

  getState() {
    return { ...this.#state };
  }

  getLatestSnapshot() {
    return this.#state.latestSnapshot ? { ...this.#state.latestSnapshot } : null;
  }

  getLastFlushOutcome() {
    return this.#lastFlushOutcome;
  }

  hasUnsavedChanges() {
    const { editorRevision, lastSavedRevision, status, blogId, latestSnapshot } = this.#state;
    if (status === 'deleted') {
      return true;
    }
    if (blogId === null && !this.#isMeaningful(latestSnapshot)) {
      return false;
    }
    return (
      editorRevision > lastSavedRevision ||
      status === 'unsaved' ||
      status === 'saving' ||
      status === 'failed' ||
      status === 'conflict'
    );
  }

  resetNew() {
    this.#clearTimer();
    this.#epoch += 1;
    this.#inFlightPromise = null;
    this.#lastFlushOutcome = null;
    this.#state = {
      editorRevision: 0,
      lastSavedRevision: 0,
      serverVersion: null,
      blogId: null,
      inFlight: false,
      latestSnapshot: null,
      status: 'idle',
      error: null,
      conflictDetails: null,
    };
    this.#notify();
  }

  initializeExisting({ blogId, serverVersion, snapshot }) {
    this.#clearTimer();
    this.#epoch += 1;
    this.#inFlightPromise = null;
    this.#lastFlushOutcome = null;
    this.#state = {
      editorRevision: 0,
      lastSavedRevision: 0,
      serverVersion,
      blogId,
      inFlight: false,
      latestSnapshot: snapshot ? { ...snapshot, revision: 0 } : null,
      status: 'idle',
      error: null,
      conflictDetails: null,
    };
    this.#notify();
  }

  resolveConflictWithRemote({ blogId, serverVersion, snapshot }) {
    this.initializeExisting({ blogId, serverVersion, snapshot });
  }

  markDeleted(errorMessage = 'This blog was deleted elsewhere.') {
    if (this.#state.status === 'deleted') {
      return;
    }
    this.#clearTimer();
    this.#epoch += 1;
    this.#inFlightPromise = null;
    this.#lastFlushOutcome = 'deleted';
    this.#state = {
      ...this.#state,
      inFlight: false,
      status: 'deleted',
      error: errorMessage || 'This blog was deleted elsewhere.',
      conflictDetails: null,
    };
    this.#notify();
  }

  recordEdit(snapshot, options = {}) {
    const { immediate = false } = options;
    const nextRevision = this.#state.editorRevision + 1;
    const nextSnapshot = {
      title: snapshot.title ?? '',
      contentJson: snapshot.contentJson,
      status: snapshot.status ?? 'DRAFT',
      revision: nextRevision,
    };

    this.#state = {
      ...this.#state,
      editorRevision: nextRevision,
      latestSnapshot: nextSnapshot,
    };

    if (this.#state.status === 'conflict' || this.#state.status === 'deleted') {
      this.#notify();
      return;
    }

    this.#clearTimer();

    if (this.#state.blogId === null && !this.#isMeaningful(nextSnapshot)) {
      if (!this.#state.inFlight) {
        this.#state = {
          ...this.#state,
          lastSavedRevision: nextRevision,
          status: 'idle',
          error: null,
        };
      }
      this.#notify();
      return;
    }

    if (!this.#state.inFlight) {
      this.#state = {
        ...this.#state,
        status: 'unsaved',
        error: null,
      };
    } else {
      this.#state = {
        ...this.#state,
        error: null,
      };
    }

    this.#notify();

    if (immediate) {
      void this.flush();
      return;
    }

    this.#timerId = this.#setTimeoutFn(() => {
      this.#timerId = null;
      void this.flush();
    }, this.#debounceMs);
  }

  async flush() {
    const { ok } = await this.flushWithOutcome();
    return ok;
  }

  async flushWithOutcome() {
    this.#clearTimer();

    if (this.#state.status === 'deleted') {
      this.#lastFlushOutcome = 'deleted';
      return { ok: false, outcome: 'deleted' };
    }

    if (this.#state.status === 'conflict') {
      this.#lastFlushOutcome = 'conflict';
      return { ok: false, outcome: 'conflict' };
    }

    if (this.#state.inFlight && this.#inFlightPromise) {
      return this.#inFlightPromise;
    }

    if (
      this.#state.editorRevision <= this.#state.lastSavedRevision &&
      this.#state.status !== 'failed'
    ) {
      this.#lastFlushOutcome = 'saved';
      return { ok: true, outcome: 'saved' };
    }

    if (!this.#state.latestSnapshot) {
      this.#lastFlushOutcome = 'saved';
      return { ok: true, outcome: 'saved' };
    }

    if (this.#state.blogId === null && !this.#isMeaningful(this.#state.latestSnapshot)) {
      this.#state = {
        ...this.#state,
        lastSavedRevision: this.#state.editorRevision,
        status: 'idle',
        error: null,
      };
      this.#lastFlushOutcome = 'saved';
      this.#notify();
      return { ok: true, outcome: 'saved' };
    }

    this.#inFlightPromise = this.#runSaveLoop();
    try {
      return await this.#inFlightPromise;
    } finally {
      this.#inFlightPromise = null;
    }
  }

  async retry() {
    if (this.#state.status === 'conflict' || this.#state.status === 'deleted') {
      return false;
    }
    return this.flush();
  }

  dispose() {
    this.#clearTimer();
    this.#epoch += 1;
    this.#inFlightPromise = null;
  }

  async #runSaveLoop() {
    const callEpoch = this.#epoch;

    while (true) {
      if (this.#epoch !== callEpoch) {
        return { ok: false, outcome: this.#outcomeForCurrentStatus() };
      }

      const snapshotToSave = this.#state.latestSnapshot;
      if (!snapshotToSave) {
        this.#lastFlushOutcome = 'saved';
        return { ok: true, outcome: 'saved' };
      }

      const expectedBlogId = this.#state.blogId;
      const isCreate = expectedBlogId === null;
      if (isCreate && !this.#isMeaningful(snapshotToSave)) {
        this.#state = {
          ...this.#state,
          inFlight: false,
          lastSavedRevision: snapshotToSave.revision,
          status: 'idle',
          error: null,
        };
        this.#lastFlushOutcome = 'saved';
        this.#notify();
        return { ok: true, outcome: 'saved' };
      }

      this.#state = {
        ...this.#state,
        inFlight: true,
        status: 'saving',
        error: null,
      };
      this.#notify();

      try {
        const saved = await this.#saveFn({
          mode: isCreate ? 'create' : 'update',
          blogId: expectedBlogId,
          expectedVersion: this.#state.serverVersion,
          title: snapshotToSave.title,
          contentJson: snapshotToSave.contentJson,
          status: snapshotToSave.status,
        });

        if (this.#epoch !== callEpoch || this.#state.blogId !== expectedBlogId) {
          return { ok: false, outcome: this.#outcomeForCurrentStatus() };
        }

        const nextLastSaved = Math.max(this.#state.lastSavedRevision, snapshotToSave.revision);
        const hasPendingNewerEdits = this.#state.editorRevision > nextLastSaved;

        this.#state = {
          ...this.#state,
          blogId: saved.id,
          serverVersion: saved.version,
          lastSavedRevision: nextLastSaved,
          inFlight: hasPendingNewerEdits,
          status: hasPendingNewerEdits ? 'saving' : 'saved',
          error: null,
          conflictDetails: null,
        };
        this.#notify();

        if (isCreate) {
          this.#onCreated?.(saved);
        }

        if (!hasPendingNewerEdits) {
          this.#lastFlushOutcome = 'saved';
          return { ok: true, outcome: 'saved' };
        }
      } catch (err) {
        if (this.#epoch !== callEpoch || this.#state.blogId !== expectedBlogId) {
          return { ok: false, outcome: this.#outcomeForCurrentStatus() };
        }

        if (err?.status === 409 || err?.isConflict) {
          this.#clearTimer();
          this.#lastFlushOutcome = 'conflict';
          this.#state = {
            ...this.#state,
            inFlight: false,
            status: 'conflict',
            error: err?.message || 'This blog was modified elsewhere.',
            conflictDetails: err?.details || {},
          };
          this.#notify();
          this.#onConflict?.(err);
          return { ok: false, outcome: 'conflict' };
        }

        if (err?.status === 404 || err?.isNotFound) {
          this.markDeleted(err?.message || 'This blog was deleted elsewhere.');
          return { ok: false, outcome: 'deleted' };
        }

        this.#lastFlushOutcome = 'failed';
        this.#state = {
          ...this.#state,
          inFlight: false,
          status: 'failed',
          error: err?.message || 'Failed to save changes.',
        };
        this.#notify();
        return { ok: false, outcome: 'failed' };
      }
    }
  }

  #outcomeForCurrentStatus() {
    if (this.#state.status === 'deleted') return 'deleted';
    if (this.#state.status === 'conflict') return 'conflict';
    return 'failed';
  }

  #isMeaningful(snapshot) {
    if (!snapshot) return false;
    const titleNonEmpty = typeof snapshot.title === 'string' && snapshot.title.trim().length > 0;
    return titleNonEmpty || this.#hasContentFn(snapshot.contentJson);
  }

  #clearTimer() {
    if (this.#timerId !== null) {
      this.#clearTimeoutFn(this.#timerId);
      this.#timerId = null;
    }
  }

  #notify() {
    this.#onChange?.(this.getState());
  }
}
