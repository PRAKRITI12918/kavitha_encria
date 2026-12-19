import { useCallback, useEffect, useRef, useState } from 'react';
import { AutosaveController } from './AutosaveController.js';
import { apiClient } from '../api/client.js';

export function useAutosave({ onCreated, onConflict }) {
  const onCreatedRef = useRef(onCreated);
  const onConflictRef = useRef(onConflict);
  onCreatedRef.current = onCreated;
  onConflictRef.current = onConflict;

  const controllerRef = useRef(null);
  if (!controllerRef.current) {
    controllerRef.current = new AutosaveController({
      debounceMs: 1500,
      saveFn: async ({ mode, blogId, expectedVersion, title, contentJson, status }) => {
        if (mode === 'create') {
          return apiClient.createBlog({ title, contentJson, status });
        }
        return apiClient.updateBlog(blogId, {
          expectedVersion,
          title,
          contentJson,
          status,
        });
      },
      onCreated: (saved) => onCreatedRef.current?.(saved),
      onConflict: (err) => onConflictRef.current?.(err),
      onChange: (nextState) => {
        setState(nextState);
      },
    });
  }

  const [state, setState] = useState(() => controllerRef.current.getState());

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller.dispose();
    };
  }, []);

  const resetNew = useCallback(() => {
    controllerRef.current.resetNew();
  }, []);

  const initializeExisting = useCallback((params) => {
    controllerRef.current.initializeExisting(params);
  }, []);

  const resolveConflictWithRemote = useCallback((params) => {
    controllerRef.current.resolveConflictWithRemote(params);
  }, []);

  const markDeleted = useCallback((errorMessage) => {
    controllerRef.current.markDeleted(errorMessage);
  }, []);

  const recordEdit = useCallback((snapshot, options) => {
    controllerRef.current.recordEdit(snapshot, options);
  }, []);

  const flush = useCallback(() => controllerRef.current.flush(), []);
  const flushWithOutcome = useCallback(() => controllerRef.current.flushWithOutcome(), []);
  const retry = useCallback(() => controllerRef.current.retry(), []);
  const hasUnsavedChanges = useCallback(() => controllerRef.current.hasUnsavedChanges(), []);
  const getLatestSnapshot = useCallback(() => controllerRef.current.getLatestSnapshot(), []);

  return {
    autosaveState: state,
    resetNew,
    initializeExisting,
    resolveConflictWithRemote,
    markDeleted,
    recordEdit,
    flush,
    flushWithOutcome,
    retry,
    hasUnsavedChanges,
    getLatestSnapshot,
  };
}
