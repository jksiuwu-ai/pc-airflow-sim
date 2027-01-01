import { useEffect, useState } from 'react';
import type { HeatJob } from './engine/cfd/localHeatWorker';

type Result = Pick<HeatJob, 'thermal' | 'advice'>;

// Publish temperatures and comparisons atomically. The instant zonal result
// remains usable during edits, on pause, or if the browser blocks workers.
export function useLocalHeat(job: HeatJob, paused: boolean): Result {
  const [done, setDone] = useState<{ job: HeatJob; result: Result }>();
  useEffect(() => {
    if (paused || done?.job === job || typeof Worker === 'undefined') return;
    let worker: Worker | undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./engine/cfd/localHeatWorker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<Result>) => {
          if (!cancelled) setDone({ job, result: data });
          worker?.terminate();
        };
        worker.onerror = () => worker?.terminate();
        worker.postMessage(job);
      } catch {
        worker?.terminate();
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [job, paused, done]);
  return done?.job === job ? done.result : job;
}
