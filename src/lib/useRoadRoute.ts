import { useEffect, useRef, useState } from 'react';

import type { Coord } from './maps';
import { distanceKm } from './format';

export type RoadRoute = { coords: Coord[]; distanceM: number; durationS: number };

// Open-source routing on OpenStreetMap roads (OSRM). No key or billing. These
// public servers are for light use; production would run its own OSRM/Valhalla.
const SERVERS = ['https://routing.openstreetmap.de/routed-car', 'https://router.project-osrm.org'];

async function fetchRoute(from: Coord, to: Coord): Promise<RoadRoute | null> {
  const path = `/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson`;
  for (const server of SERVERS) {
    try {
      const res = await fetch(server + path);
      if (!res.ok) continue;
      const json = await res.json();
      const r = json.routes?.[0];
      if (json.code !== 'Ok' || !r) continue;
      return {
        coords: (r.geometry.coordinates as [number, number][]).map(([longitude, latitude]) => ({ latitude, longitude })),
        distanceM: r.distance,
        durationS: r.duration,
      };
    } catch {
      // try the next server
    }
  }
  return null;
}

/**
 * Road route from `from` to `to`. Refetches only when the start moves more than
 * ~150 m (or the destination changes), so a moving driver doesn't flood the server.
 * Returns null while loading or if routing is unavailable (callers draw a straight line).
 */
export function useRoadRoute(from: Coord | null, to: Coord | null): RoadRoute | null {
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const lastFrom = useRef<Coord | null>(null);
  const lastTo = useRef<string | null>(null);

  useEffect(() => {
    if (!from || !to) return;
    const toKey = `${to.latitude.toFixed(5)},${to.longitude.toFixed(5)}`;
    const moved = lastFrom.current
      ? distanceKm({ lat: lastFrom.current.latitude, lng: lastFrom.current.longitude }, { lat: from.latitude, lng: from.longitude })
      : Infinity;
    if (toKey === lastTo.current && moved < 0.15) return;
    lastFrom.current = from;
    lastTo.current = toKey;
    let cancelled = false;
    fetchRoute(from, to).then((r) => {
      if (!cancelled) setRoute(r);
    });
    return () => {
      cancelled = true;
    };
  }, [from?.latitude, from?.longitude, to?.latitude, to?.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  return route;
}
