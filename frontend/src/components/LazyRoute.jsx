import { Component, Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import LoadingState from './LoadingState.jsx';
import ErrorState from './ErrorState.jsx';

export class ChunkLoadError extends Error {
  constructor(cause) {
    super(cause?.message || 'Failed to load page chunk.', { cause });
    this.name = 'ChunkLoadError';
  }
}

function defaultReload() {
  window.location.reload();
}

function RouteLoadingFallback() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8">
      <LoadingState />
    </main>
  );
}

class ChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { chunkError: null, passthroughError: null };
  }

  static getDerivedStateFromError(error) {
    if (error instanceof ChunkLoadError) {
      return { chunkError: error, passthroughError: null };
    }
    return { chunkError: null, passthroughError: error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.chunkError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ chunkError: null, passthroughError: null });
      this.props.onResetError?.();
    }
  }

  handleRetry = () => {
    if (this.props.shouldReloadOnRetry) {
      this.props.onReload();
      return;
    }
    this.setState({ chunkError: null, passthroughError: null });
    this.props.onRetry();
  };

  render() {
    if (this.state.passthroughError) {
      throw this.state.passthroughError;
    }
    if (this.state.chunkError) {
      return (
        <main className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8">
          <ErrorState
            title="Could not load page"
            message="Unable to load this page. Check your connection and try again."
            onRetry={this.handleRetry}
          />
        </main>
      );
    }
    return this.props.children;
  }
}

export default function LazyRoute({ load, reload = defaultReload }) {
  const { pathname } = useLocation();
  const [retryCount, setRetryCount] = useState(0);

  const LazyComponent = useMemo(
    () =>
      lazy(() =>
        load().catch((err) => {
          throw new ChunkLoadError(err);
        })
      ),
    [load, retryCount]
  );

  const handleRetry = useCallback(() => {
    setRetryCount((prev) => prev + 1);
  }, []);

  const handleResetError = useCallback(() => {
    setRetryCount(0);
  }, []);

  return (
    <ChunkErrorBoundary
      resetKey={pathname}
      shouldReloadOnRetry={retryCount >= 1}
      onRetry={handleRetry}
      onResetError={handleResetError}
      onReload={reload}
    >
      <Suspense fallback={<RouteLoadingFallback />}>
        <LazyComponent />
      </Suspense>
    </ChunkErrorBoundary>
  );
}
