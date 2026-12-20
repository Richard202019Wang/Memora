export type Coordinates = { latitude: number; longitude: number };
export type Pin = { label: string; address: string } & (
  Coordinates | { latitude: null; longitude: null }
);
export type SavedPlace = Pin & {
  id: number;
  memoryId: number;
  title: string;
  provider: string | null;
  meters?: number;
};
export type Place = SavedPlace & Coordinates;
export function isMapped(place: SavedPlace): place is Place {
  return place.latitude != null && place.longitude != null;
}
export type Match = Coordinates & {
  label: string;
  area: string;
  city: boolean;
  saved?: boolean;
  approximate?: boolean;
};
export type Suggestion = {
  id: number;
  memoryId: number;
  title: string;
  label: string;
  context: string;
  matches: Match[];
};
export type Area = Coordinates & { radiusKm: number };

export function coordinates(value: string): Coordinates | undefined {
  const parts = value.trim().split(/\s*[,，]\s*/);
  if (parts.length !== 2 || !parts.every((p) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(p))) return;
  const [latitude, longitude] = parts.map(Number);
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
}

export const formatPoint = ({ latitude, longitude }: Coordinates) =>
  [latitude, longitude]
    .map((n) => n.toLocaleString('en', { useGrouping: false, maximumFractionDigits: 12 }))
    .join(', ');

// The bundled Natural Earth artwork uses a plate carrée projection.
export function project({ latitude, longitude }: Coordinates) {
  return { x: (180 + longitude) / 360, y: (90 - latitude) / 180 };
}

export const world = { x: 0.5, y: 0.5, zoom: 1 };
export type View = typeof world;

export function viewport(x: number, y: number, scale: number): View {
  const zoom = Math.min(128, Math.max(1, scale));
  const margin = 0.5 / zoom;
  const clamp = (n: number) => Math.max(margin, Math.min(1 - margin, n));
  return { x: clamp(x), y: clamp(y), zoom };
}

export function position(place: Coordinates, view: View) {
  const { x, y } = project(place);
  return { left: (x - view.x) * view.zoom + 0.5, top: (y - view.y) * view.zoom + 0.5 };
}

// Destination points on the same mean-radius sphere as the server. Longitudes
// stay continuous across the dateline so the polygon never spans the globe.
export function radiusRing(area: Area): [number, number][] {
  const lat = (area.latitude * Math.PI) / 180;
  const angle = area.radiusKm / 6371.0088;
  const ring: [number, number][] = [];
  for (let i = 0; i < 96; i++) {
    const bearing = (2 * Math.PI * i) / 96;
    const next = Math.asin(
      Math.sin(lat) * Math.cos(angle) + Math.cos(lat) * Math.sin(angle) * Math.cos(bearing),
    );
    const offset = Math.atan2(
      Math.sin(bearing) * Math.sin(angle) * Math.cos(lat),
      Math.cos(angle) - Math.sin(lat) * Math.sin(next),
    );
    ring.push([area.longitude + (offset * 180) / Math.PI, (next * 180) / Math.PI]);
  }
  return [...ring, ring[0]];
}
