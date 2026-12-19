import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { AutosaveController } from './AutosaveController.js';

function makeDoc(text) {
  if (!text) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('AutosaveController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid edits via 1.5s debounce into a single save', async () => {
    const saveFn = vi.fn().mockResolvedValue({ id: 'b1', version: 0 });
    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });

    controller.recordEdit({ title: 'A', contentJson: makeDoc('One'), status: 'DRAFT' });
    vi.advanceTimersByTime(600);
    controller.recordEdit({ title: 'AB', contentJson: makeDoc('One two'), status: 'DRAFT' });
    vi.advanceTimersByTime(600);
    controller.recordEdit({ title: 'ABC', contentJson: makeDoc('One two three'), status: 'DRAFT' });

    expect(saveFn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1500);

    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(saveFn).toHaveBeenCalledWith({
      mode: 'create',
      blogId: null,
      expectedVersion: null,
      title: 'ABC',
      contentJson: makeDoc('One two three'),
      status: 'DRAFT',
    });
    expect(controller.getState().status).toBe('saved');
    expect(controller.getState().blogId).toBe('b1');
    expect(controller.getState().serverVersion).toBe(0);
  });

  it('sends exactly one follow-up save with the new serverVersion when edits happen in flight', async () => {
    let resolveFirst;
    const firstPromise = new Promise((res) => {
      resolveFirst = res;
    });
    const saveFn = vi
      .fn()
      .mockImplementationOnce(() => firstPromise)
      .mockResolvedValueOnce({ id: 'b1', version: 1 });

    const onCreated = vi.fn();
    const controller = new AutosaveController({ saveFn, onCreated, debounceMs: 1500 });

    controller.recordEdit({ title: 'First', contentJson: makeDoc('Hello'), status: 'DRAFT' });
    vi.advanceTimersByTime(1500);

    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(controller.getState().inFlight).toBe(true);

    // Rapid edits while first POST is still in flight
    controller.recordEdit({ title: 'First', contentJson: makeDoc('Hello world'), status: 'DRAFT' });
    controller.recordEdit({ title: 'First!', contentJson: makeDoc('Hello world!'), status: 'DRAFT' });

    // Still only 1 request in flight; no overlapping call
    expect(saveFn).toHaveBeenCalledTimes(1);

    resolveFirst({ id: 'b1', version: 0 });
    await vi.runAllTicks();
    await Promise.resolve();
    await Promise.resolve();

    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(saveFn).toHaveBeenCalledTimes(2);
    expect(saveFn).toHaveBeenNthCalledWith(2, {
      mode: 'update',
      blogId: 'b1',
      expectedVersion: 0,
      title: 'First!',
      contentJson: makeDoc('Hello world!'),
      status: 'DRAFT',
    });
    expect(controller.getState().serverVersion).toBe(1);
    expect(controller.getState().status).toBe('saved');
    expect(controller.getState().inFlight).toBe(false);
  });

  it('never issues overlapping requests when flush is called during an active save', async () => {
    let resolveFirst;
    const saveFn = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockResolvedValueOnce({ id: 'b1', version: 2 });

    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 1,
      snapshot: { title: 'Init', contentJson: makeDoc('Init'), status: 'DRAFT' },
    });

    controller.recordEdit({ title: 'Edit 1', contentJson: makeDoc('Edit 1'), status: 'DRAFT' });
    const p1 = controller.flush();
    expect(saveFn).toHaveBeenCalledTimes(1);

    controller.recordEdit({ title: 'Edit 2', contentJson: makeDoc('Edit 2'), status: 'DRAFT' });
    const p2 = controller.flush();
    expect(saveFn).toHaveBeenCalledTimes(1);

    resolveFirst({ id: 'b1', version: 1 });
    await Promise.all([p1, p2]);

    expect(saveFn).toHaveBeenCalledTimes(2);
    expect(saveFn).toHaveBeenNthCalledWith(2, expect.objectContaining({
      mode: 'update',
      expectedVersion: 1,
      title: 'Edit 2',
    }));
  });

  it('pauses autosave on 409 conflict and preserves the latest unsaved snapshot', async () => {
    const conflictErr = Object.assign(new Error('Conflict'), {
      status: 409,
      isConflict: true,
      details: { currentVersion: 5 },
    });
    const saveFn = vi.fn().mockRejectedValue(conflictErr);
    const onConflict = vi.fn();

    const controller = new AutosaveController({ saveFn, onConflict, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 4,
      snapshot: { title: 'Base', contentJson: makeDoc('Base'), status: 'DRAFT' },
    });

    controller.recordEdit({ title: 'Mine', contentJson: makeDoc('My local text'), status: 'DRAFT' });
    await vi.advanceTimersByTimeAsync(1500);

    expect(controller.getState().status).toBe('conflict');
    expect(controller.getState().latestSnapshot.title).toBe('Mine');
    expect(controller.getState().latestSnapshot.contentJson).toEqual(makeDoc('My local text'));
    expect(onConflict).toHaveBeenCalledTimes(1);

    // Further edits keep snapshot updated without triggering saves while paused
    controller.recordEdit({ title: 'Mine 2', contentJson: makeDoc('More text'), status: 'DRAFT' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(controller.getState().latestSnapshot.title).toBe('Mine 2');
  });

  it('uses POST on first save and PUT with updated expectedVersion on subsequent saves', async () => {
    const saveFn = vi
      .fn()
      .mockResolvedValueOnce({ id: 'blog-99', version: 0 })
      .mockResolvedValueOnce({ id: 'blog-99', version: 1 });

    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });

    controller.recordEdit({ title: 'Draft', contentJson: makeDoc('Body'), status: 'DRAFT' });
    await vi.advanceTimersByTimeAsync(1500);

    expect(saveFn).toHaveBeenNthCalledWith(1, expect.objectContaining({
      mode: 'create',
      blogId: null,
      expectedVersion: null,
    }));

    controller.recordEdit({ title: 'Draft', contentJson: makeDoc('Body'), status: 'PUBLISHED' }, { immediate: true });
    await Promise.resolve();
    await Promise.resolve();

    expect(saveFn).toHaveBeenNthCalledWith(2, expect.objectContaining({
      mode: 'update',
      blogId: 'blog-99',
      expectedVersion: 0,
      status: 'PUBLISHED',
    }));
  });

  it('never creates an empty new blog', async () => {
    const saveFn = vi.fn();
    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });

    controller.recordEdit({ title: '   ', contentJson: makeDoc(''), status: 'DRAFT' });
    await vi.advanceTimersByTimeAsync(3000);
    await controller.flush();

    expect(saveFn).not.toHaveBeenCalled();
    expect(controller.getState().blogId).toBeNull();
    expect(controller.getState().status).toBe('idle');
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it('transitions to terminal deleted state on PUT 404, keeps snapshot, notifies once, and sends no more saves', async () => {
    const notFoundErr = Object.assign(new Error('Blog not found: b1'), {
      status: 404,
      isNotFound: true,
    });
    const saveFn = vi.fn().mockRejectedValue(notFoundErr);
    const onChange = vi.fn();

    const controller = new AutosaveController({ saveFn, onChange, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 1,
      snapshot: { title: 'Test title', contentJson: makeDoc('Initial body'), status: 'DRAFT' },
    });
    onChange.mockClear();

    controller.recordEdit({
      title: 'Test title',
      contentJson: makeDoc('Edited body'),
      status: 'DRAFT',
    });
    await vi.advanceTimersByTimeAsync(1500);

    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(controller.getState().status).toBe('deleted');
    expect(controller.hasUnsavedChanges()).toBe(true);
    expect(controller.getLatestSnapshot()).toEqual({
      title: 'Test title',
      contentJson: makeDoc('Edited body'),
      status: 'DRAFT',
      revision: 1,
    });

    const deletedNotifications = onChange.mock.calls.filter(
      ([state]) => state.status === 'deleted'
    );
    expect(deletedNotifications).toHaveLength(1);

    // Calling markDeleted twice is a no-op with no extra notification
    controller.markDeleted('Duplicate');
    expect(onChange.mock.calls.filter(([state]) => state.status === 'deleted')).toHaveLength(1);

    // Further edits, timers, flush, and retry send zero further requests
    controller.recordEdit({
      title: 'Test title after delete',
      contentJson: makeDoc('Still typed'),
      status: 'DRAFT',
    });
    await vi.advanceTimersByTimeAsync(5000);

    const flushBool = await controller.flush();
    const flushDetailed = await controller.flushWithOutcome();
    const retryResult = await controller.retry();

    expect(flushBool).toBe(false);
    expect(flushDetailed).toEqual({ ok: false, outcome: 'deleted' });
    expect(retryResult).toBe(false);
    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(controller.hasUnsavedChanges()).toBe(true);
    expect(controller.getLatestSnapshot()?.title).toBe('Test title after delete');
  });

  it('preserves text typed while an in-flight PUT fails with 404', async () => {
    let rejectSave;
    const saveFn = vi.fn().mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectSave = reject;
        })
    );

    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 1,
      snapshot: { title: 'Test title', contentJson: makeDoc('Start'), status: 'DRAFT' },
    });

    controller.recordEdit({
      title: 'Test title',
      contentJson: makeDoc('First draft'),
      status: 'DRAFT',
    });
    vi.advanceTimersByTime(1500);
    expect(saveFn).toHaveBeenCalledTimes(1);

    // Typed while PUT is in flight
    controller.recordEdit({
      title: 'Test title updated',
      contentJson: makeDoc('Typed during flight'),
      status: 'DRAFT',
    });

    rejectSave(Object.assign(new Error('Blog not found: b1'), { status: 404, isNotFound: true }));
    await vi.runAllTicks();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.getState().status).toBe('deleted');
    expect(controller.getLatestSnapshot()).toEqual({
      title: 'Test title updated',
      contentJson: makeDoc('Typed during flight'),
      status: 'DRAFT',
      revision: 2,
    });
    expect(saveFn).toHaveBeenCalledTimes(1);
  });

  it('transitions from conflict to deleted via markDeleted (GET 404 path) identically', async () => {
    const conflictErr = Object.assign(new Error('Conflict'), {
      status: 409,
      isConflict: true,
      details: { currentVersion: 5 },
    });
    const saveFn = vi.fn().mockRejectedValue(conflictErr);
    const onChange = vi.fn();

    const controller = new AutosaveController({ saveFn, onChange, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 4,
      snapshot: { title: 'Test title', contentJson: makeDoc('Base'), status: 'DRAFT' },
    });

    controller.recordEdit({
      title: 'Test title',
      contentJson: makeDoc('Local conflict text'),
      status: 'DRAFT',
    });
    await vi.advanceTimersByTimeAsync(1500);
    expect(controller.getState().status).toBe('conflict');

    onChange.mockClear();
    controller.markDeleted('Blog not found: b1');

    expect(controller.getState().status).toBe('deleted');
    expect(controller.getState().conflictDetails).toBeNull();
    expect(controller.hasUnsavedChanges()).toBe(true);
    expect(controller.getLatestSnapshot()?.contentJson).toEqual(makeDoc('Local conflict text'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(await controller.flushWithOutcome()).toEqual({ ok: false, outcome: 'deleted' });
    expect(saveFn).toHaveBeenCalledTimes(1);
  });

  it('keeps 500/network failures retryable and transitions to deleted if retry gets 404', async () => {
    const serverErr = Object.assign(new Error('Server error'), { status: 500, isServerError: true });
    const notFoundErr = Object.assign(new Error('Blog not found: b1'), {
      status: 404,
      isNotFound: true,
    });
    const saveFn = vi
      .fn()
      .mockRejectedValueOnce(serverErr)
      .mockRejectedValueOnce(notFoundErr);

    const controller = new AutosaveController({ saveFn, debounceMs: 1500 });
    controller.initializeExisting({
      blogId: 'b1',
      serverVersion: 1,
      snapshot: { title: 'Test title', contentJson: makeDoc('Init'), status: 'DRAFT' },
    });

    controller.recordEdit({
      title: 'Test title',
      contentJson: makeDoc('Test body'),
      status: 'DRAFT',
    });
    await vi.advanceTimersByTimeAsync(1500);

    expect(controller.getState().status).toBe('failed');
    expect(controller.hasUnsavedChanges()).toBe(true);

    const retryOutcome = await controller.retry();
    expect(retryOutcome).toBe(false);
    expect(saveFn).toHaveBeenCalledTimes(2);
    expect(controller.getState().status).toBe('deleted');
    expect(await controller.retry()).toBe(false);
    expect(saveFn).toHaveBeenCalledTimes(2);
  });
});
