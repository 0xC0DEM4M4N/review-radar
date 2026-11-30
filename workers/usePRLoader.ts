'use client';

import { useCallback, useRef, useEffect } from 'react';
import type { PR } from '../lib/store';

export type RepoPageState = { nextPage: number; hasMore: boolean; totalAvailable?: number };

interface ProgressCallback {
  (phase: 'repos' | 'prs', current: number, total: number): void;
}

interface ResultCallback {
  (
    prs: PR[],
    errors: string[],
    user: string,
    complete: boolean,
    apiCalls?: number,
    repoPageState?: Record<string, RepoPageState>,
    callCounts?: { total: number; last1m: number; last5m: number; last1h: number },
    rateLimit?: { limit: number; remaining: number; reset: number } | null,
  ): void;
}

interface ErrorCallback {
  (message: string): void;
}

interface LoaderCallbacks {
  onProgress?: ProgressCallback;
  onResult: ResultCallback;
  onError: ErrorCallback;
}

export function usePRLoader() {
  const workerRef = useRef<Worker | null>(null);
  const callbacksRef = useRef<LoaderCallbacks | null>(null);

  const terminate = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const ensureWorker = useCallback(() => {
    let worker = workerRef.current;
    if (!worker) {
      worker = new Worker(
        new URL('./githubWorker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      worker.onmessage = (e: MessageEvent) => {
        const msg = e.data;
        const cbs = callbacksRef.current;
        if (!cbs) return;

        switch (msg.type) {
          case 'PROGRESS':
            cbs.onProgress?.(msg.phase, msg.current, msg.total);
            break;
          case 'RESULT':
            cbs.onResult(
              msg.prs,
              msg.errors,
              msg.user,
              msg.complete,
              msg.apiCalls,
              msg.repoPageState,
              msg.callCounts,
              msg.rateLimit,
            );
            break;
          case 'ERROR':
            cbs.onError(msg.message);
            terminate();
            callbacksRef.current = null;
            break;
        }
      };

      worker.onerror = (err) => {
        callbacksRef.current?.onError(err.message || 'Worker error');
        terminate();
        callbacksRef.current = null;
      };
    }
    return worker;
  }, [terminate]);

  const load = useCallback((repos: string[], callbacks: LoaderCallbacks) => {
    callbacksRef.current = callbacks;

    // Abort any in-progress load before starting a new one.
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'ABORT' });
    }

    const worker = ensureWorker();
    worker.postMessage({ type: 'LOAD_PRS', repos });
  }, [ensureWorker]);

  const loadMore = useCallback(
    (repos: { repo: string; page: number }[], callbacks: LoaderCallbacks) => {
      callbacksRef.current = callbacks;
      const worker = ensureWorker();
      worker.postMessage({ type: 'LOAD_MORE', repos });
    },
    [ensureWorker]
  );

  useEffect(() => {
    return () => {
      terminate();
    };
  }, [terminate]);

  return { load, loadMore, terminate };
}
