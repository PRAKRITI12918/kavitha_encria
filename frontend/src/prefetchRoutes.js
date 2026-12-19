export function prefetchRoutes(loaders = []) {
  for (const load of loaders) {
    if (typeof load !== 'function') continue;
    Promise.resolve()
      .then(() => load())
      .catch(() => {});
  }
}

export function scheduleIdlePrefetch(
  loaders = [],
  {
    requestIdleCallbackFn = globalThis.requestIdleCallback,
    setTimeoutFn = globalThis.setTimeout,
  } = {}
) {
  if (!Array.isArray(loaders) || loaders.length === 0) {
    return;
  }
  if (globalThis.navigator?.connection?.saveData) {
    return;
  }

  const run = () => prefetchRoutes(loaders);
  if (typeof requestIdleCallbackFn === 'function') {
    requestIdleCallbackFn(run, { timeout: 2000 });
  } else if (typeof setTimeoutFn === 'function') {
    setTimeoutFn(run, 1000);
  }
}
