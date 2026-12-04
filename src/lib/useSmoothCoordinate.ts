import { useEffect, useRef, useState } from 'react';

type Coord = { latitude: number; longitude: number };

/** Glides a map marker between location updates instead of jumping. */
export function useSmoothCoordinate(target: Coord | null, durationMs = 900): Coord | null {
  const [current, setCurrent] = useState<Coord | null>(target);
  const from = useRef<Coord | null>(target);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!target) return;
    const start = from.current ?? target;
    const t0 = Date.now();
    if (frame.current) cancelAnimationFrame(frame.current);
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / durationMs);
      const e = 1 - Math.pow(1 - t, 3);
      const next = {
        latitude: start.latitude + (target.latitude - start.latitude) * e,
        longitude: start.longitude + (target.longitude - start.longitude) * e,
      };
      from.current = next;
      setCurrent(next);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [target?.latitude, target?.longitude, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  return current;
}
