import type { CameraRef, LngLat, LngLatBounds, ViewPadding } from '@maplibre/maplibre-react-native';

// Free vector tiles: OpenFreeMap (OpenStreetMap data). No API key, no billing,
// no usage limits. MapLibre renders them natively on iOS and Android and shows
// the required OpenStreetMap attribution.
// 'liberty' is a standard light street map; 'positron' (grey) and 'dark' also exist.
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export type Coord = { latitude: number; longitude: number };

export const toLngLat = (c: Coord): LngLat => [c.longitude, c.latitude];

function boundsOf(points: Coord[]): LngLatBounds {
  const lngs = points.map((p) => p.longitude);
  const lats = points.map((p) => p.latitude);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

/**
 * Runs a camera command. On iOS the native camera can be missing for a moment
 * (still mounting, or the screen is closing) and the call rejects with
 * "Invalid reactTag"; a skipped camera move is harmless, so it's ignored.
 */
export function moveCamera(run: () => unknown) {
  try {
    Promise.resolve(run()).catch(() => {});
  } catch {
    // same as above, thrown synchronously
  }
}

/** Frames every point, leaving room for the overlays at the top and bottom. */
export function fitPoints(camera: CameraRef | null, points: Coord[], padding: ViewPadding) {
  if (!camera || points.length < 2) return;
  moveCamera(() => camera.fitBounds(boundsOf(points), { padding, duration: 600 }));
}
