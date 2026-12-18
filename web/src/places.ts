export type Coordinates = { latitude: number; longitude: number };
export type Pin = Coordinates & { label: string };
export type Place = Pin & { memoryId: number; title: string; provider: string | null };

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
