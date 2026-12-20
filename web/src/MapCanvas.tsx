import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as WebMap } from 'maplibre-gl';
import Supercluster from 'supercluster';
import { language } from './client';
import { GeoapifyCredit, useOnlineProvider } from './AddressSearch';
import { Glyph, label } from './ReaderControls';
import { project, radiusRing, type Area, type Coordinates, type Place } from './places';

type Lib = typeof import('maplibre-gl');
type City = [number, number, string, string];
let loading: Promise<Lib> | undefined;
function loadMap() {
  if (!loading)
    loading = new Promise<Lib>((resolve, reject) => {
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = '/assets/maplibre-gl.css';
      document.head.append(style);
      const tag = document.createElement('script');
      tag.src = '/assets/maplibre-gl.js';
      tag.onload = () => resolve((window as Window & { maplibregl?: Lib }).maplibregl!);
      tag.onerror = reject;
      document.head.append(tag);
    });
  return loading;
}

function point(p: Coordinates): [number, number] {
  return [p.longitude, Math.max(-85.0511, Math.min(85.0511, p.latitude))];
}

type PinProps = { index: number };
type Selection = { place: Place; center: boolean };
type Props = {
  pins: Place[];
  focus?: Selection;
  onSelect: (p: Place) => void;
  onCenter: (p: Coordinates) => void;
  near?: Area;
  picker?: { target?: Coordinates; choose: (point: Coordinates) => void };
};

function labels(map: WebMap, cities: City[]) {
  const occupied: { x: number; y: number }[] = [];
  const width = map.getContainer().clientWidth,
    height = map.getContainer().clientHeight;
  const visible = [];
  const bounds = map.getBounds();
  for (const [x, y, en, zh] of cities) {
    if (x < bounds.getWest() || x > bounds.getEast() || y < bounds.getSouth() || y > bounds.getNorth())
      continue;
    const pos = map.project([x, y]);
    if (pos.x < 37 || pos.x > width - 37 || pos.y < 14 || pos.y > height - 14) continue;
    if (occupied.some((p) => Math.abs(p.x - pos.x) < 112 && Math.abs(p.y - pos.y) < 42)) continue;
    occupied.push(pos);
    visible.push({ x: pos.x, y: pos.y, name: language === 'zh' && zh ? zh : en });
    if (visible.length >= 24) break;
  }
  return visible;
}

export function MapCanvas({ pins, focus, onSelect, onCenter, near, picker }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<WebMap>();
  const [fallback, fail] = useState(false);
  const [streets, toggle] = useState(false);
  const [notice, warn] = useState(false);
  const provider = useOnlineProvider();
  const [regional, hasRegion] = useState(false);
  const [detail, setDetail] = useState(false);
  const [cities, showCities] = useState<City[]>([]);
  const [regionLabels, showRegionLabels] = useState<City[]>([]);
  const [, draw] = useState(0);
  const initial = useRef(pins);
  const cluster = useMemo(
    () =>
      new Supercluster<PinProps>({ radius: 43, maxZoom: 17 }).load(
        pins.map((p, index) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: point(p) },
          properties: { index },
        })),
      ),
    [pins],
  );
  useEffect(() => {
    let instance: WebMap | undefined;
    const cancel = new AbortController();
    let frame = 0;
    const render = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          draw((x) => x + 1);
        });
    };
    async function start() {
      const lib = await loadMap();
      if (cancel.signal.aborted || !element.current) return;
      const places = initial.current;
      const view = (instance = new lib.Map({
        container: element.current,
        center: places.length === 1 ? point(places[0]) : [10, 20],
        zoom: places.length === 1 ? 3 : 0.7,
        minZoom: 0,
        maxZoom: 19,
        renderWorldCopies: false,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        scrollZoom: false,
        style: {
          version: 8,
          sources: { land: { type: 'geojson', data: location.origin + '/assets/land.json' } },
          layers: [
            { id: 'sea', type: 'background', paint: { 'background-color': '#dfeaf0' } },
            {
              id: 'land',
              type: 'fill',
              source: 'land',
              filter: ['==', ['get', 'kind'], 'land'],
              paint: { 'fill-color': '#fff6dc', 'fill-outline-color': '#d4c9ad' },
            },
            {
              id: 'lakes',
              type: 'fill',
              source: 'land',
              filter: ['==', ['get', 'kind'], 'lake'],
              paint: { 'fill-color': '#d4e6f2' },
            },
            {
              id: 'rivers',
              type: 'line',
              source: 'land',
              minzoom: 2,
              filter: ['==', ['get', 'kind'], 'river'],
              paint: { 'line-color': '#bdd9eb', 'line-width': 1.1 },
            },
            {
              id: 'borders',
              type: 'line',
              source: 'land',
              filter: ['==', ['get', 'kind'], 'boundary'],
              paint: { 'line-color': '#b7ab91', 'line-dasharray': [3, 3], 'line-width': 1 },
            },
          ],
        },
      }));
      view.addControl(new lib.ScaleControl({ maxWidth: 92, unit: 'metric' }), 'bottom-left');
      view.touchZoomRotate.disableRotation();
      const update = () => {
        const c = view.getCenter();
        onCenter({ longitude: c.lng, latitude: c.lat });
        render();
      };
      view.on('idle', () => {
        if (cancel.signal.aborted) return;
        setDetail(
          !!view.getLayer('roads') &&
            view.getZoom() >= 10 &&
            view.queryRenderedFeatures({ layers: ['roads', 'building', 'park'] }).length > 0,
        );
      });
      view.on('move', render);
      view.on('moveend', update);
      view.on('resize', render);
      view.on('error', () => warn(true));
      view.once('load', () => {
        if (cancel.signal.aborted) return;
        setMap(view);
        if (places.length > 1)
          view.fitBounds(
            places.reduce((bounds, p) => bounds.extend(point(p)), new lib.LngLatBounds()),
            { padding: 48, maxZoom: 5, duration: 0 },
          );
        update();
        const options = { signal: cancel.signal };
        fetch('/assets/cities.json', options)
          .then((r) => r.json())
          .then(showCities)
          .catch(() => {});
        fetch('/api/v1/places/region', options)
          .then(async (response) => {
            if (response.status === 204) return;
            if (!response.ok) throw Error();
            const data = await response.json();
            if (cancel.signal.aborted || !data.features?.length) return;
            view.addSource('region', { type: 'geojson', data });
            for (const [type, color] of [
              ['park', '#d4e0cc'],
              ['water', '#c2deee'],
              ['building', '#ddcaaa'],
            ]) {
              view.addLayer({
                id: type,
                type: 'fill',
                source: 'region',
                minzoom: 11,
                filter: ['==', ['get', 'kind'], type],
                paint: { 'fill-color': color, 'fill-outline-color': '#ccbea4' },
              });
            }
            view.addLayer({
              id: 'roads',
              type: 'line',
              source: 'region',
              minzoom: 10,
              filter: ['==', ['get', 'kind'], 'road'],
              paint: {
                'line-color': '#fff',
                'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 17, 6],
              },
            });
            const names: City[] = [];
            for (const feature of data.features) {
              if (!feature.properties.name) continue;
              const coords = feature.geometry.coordinates;
              if (feature.geometry.type === 'Point')
                names.push([coords[0], coords[1], feature.properties.name, '']);
              if (feature.geometry.type === 'LineString') {
                const mid = coords[Math.floor(coords.length / 2)];
                names.push([mid[0], mid[1], feature.properties.name, '']);
              }
            }
            showRegionLabels(names);
            hasRegion(true);
          })
          .catch(() => {
            if (!cancel.signal.aborted) warn(true);
          });
      });
    }
    start().catch(() => {
      if (!cancel.signal.aborted) fail(true);
    });
    return () => {
      cancel.abort();
      cancelAnimationFrame(frame);
      instance?.remove();
    };
  }, [onCenter]);

  useEffect(() => {
    if (!map || !streets) return;
    // One interactive viewport only. Browser HTTP caching and referrer behavior are preserved.
    map.addSource('osm', {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
    });
    map.addLayer(
      { id: 'osm', source: 'osm', type: 'raster' },
      map.getLayer('radius') ? 'radius' : undefined,
    );
    if (focus && !near) map.easeTo({ center: point(focus.place), zoom: 15, duration: 350 });
    return () => {
      if (!map.getStyle()) return;
      if (map.getLayer('osm')) map.removeLayer('osm');
      if (map.getSource('osm')) map.removeSource('osm');
    };
  }, [map, streets]);
  useEffect(() => {
    if (map && focus?.center)
      map.easeTo({
        center: point(focus.place),
        zoom: Math.max(map.getZoom(), streets || regional ? 15 : 5),
        duration: 350,
      });
  }, [map, focus]);
  useEffect(() => {
    if (!map || !near) return;
    const ring = radiusRing(near);
    map.addSource('radius-area', {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } },
    });
    map.addLayer({
      id: 'radius',
      source: 'radius-area',
      type: 'fill',
      paint: { 'fill-color': '#f6c715', 'fill-opacity': 0.16 },
    });
    map.addLayer({
      id: 'radius-edge',
      source: 'radius-area',
      type: 'line',
      paint: { 'line-color': '#ab7417', 'line-dasharray': [3, 2], 'line-width': 2 },
    });
    const pixels = Math.max(
      90,
      Math.min(map.getContainer().clientWidth, map.getContainer().clientHeight) - 66,
    );
    const zoom = Math.log2(
      (pixels * 40075 * Math.cos((point(near)[1] * Math.PI) / 180)) / (1024 * near.radiusKm),
    );
    map.easeTo({ center: point(near), zoom: Math.max(0, zoom), duration: 350 });
    return () => {
      if (!map.getStyle()) return;
      if (map.getLayer('radius-edge')) map.removeLayer('radius-edge');
      if (map.getLayer('radius')) map.removeLayer('radius');
      if (map.getSource('radius-area')) map.removeSource('radius-area');
    };
  }, [map, near]);
  useEffect(() => {
    if (map && picker?.target) map.jumpTo({ center: point(picker.target), zoom: 14 });
  }, [map, picker?.target]);
  useEffect(() => {
    if (!map || !picker) return;
    const moveToTap = (event: import('maplibre-gl').MapMouseEvent) => {
      map.panTo(event.lngLat, { duration: 0 });
    };
    map.on('click', moveToTap);
    return () => {
      map.off('click', moveToTap);
    };
  }, [map, !!picker]);
  const zoom = map?.getZoom() ?? 0;
  const clusters = map
    ? cluster.getClusters(
        map.getBounds().toArray().flat() as [number, number, number, number],
        Math.floor(zoom),
      )
    : [];
  const names = useMemo(
    () => (map && !streets ? labels(map, zoom >= 12 ? [...regionLabels, ...cities] : cities) : []),
    [
      map,
      streets,
      cities,
      regionLabels,
      zoom,
      map?.getCenter().lng,
      map?.getCenter().lat,
      map?.getContainer().clientWidth,
      language,
    ],
  );
  return (
    <>
      <div className={'canvas-wrap' + (fallback ? ' simple-map' : '')}>
        <div ref={element} className="private-canvas" aria-label={label('Map', '地图')} />
        {fallback && <div className="land" />}
        {names.map(({ name, x, y }, i) => (
          <span className="map-name" style={{ left: x, top: y }} key={i}>
            {name}
          </span>
        ))}
        {map && picker && !streets && !detail && zoom >= 10 && (
          <div className="street-hint">
            <strong>{label('No local streets here', '这里还没有本地街道数据')}</strong>
            <span>
              {label(
                'Online streets share this area with OpenStreetMap.',
                '开启在线街道图会向 OpenStreetMap 发送当前区域。',
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                toggle(true);
                warn(false);
              }}
            >
              {label('Show online streets', '开启在线街道图')}
            </button>
          </div>
        )}
        {map && picker && (
          <span className="pick-target" aria-hidden="true">
            <Glyph name="place" />
          </span>
        )}
        {map && near && (
          <span
            className="near-dot"
            style={{ left: map.project(point(near)).x, top: map.project(point(near)).y }}
          />
        )}
        {map &&
          clusters.map((c) => {
            const [lng, lat] = c.geometry.coordinates;
            const pos = map.project([lng, lat]);
            const style = { left: pos.x, top: pos.y };
            if ('cluster' in c.properties) {
              const id = c.properties.cluster_id;
              return (
                <button
                  className="place-cluster"
                  key={'c' + id}
                  style={style}
                  type="button"
                  aria-label={label('Zoom to group', '放大标记组') + ' ' + c.properties.point_count}
                  onClick={() =>
                    map.easeTo({
                      center: [lng, lat],
                      zoom: cluster.getClusterExpansionZoom(id),
                      duration: 350,
                    })
                  }
                >
                  {c.properties.point_count}
                </button>
              );
            }
            const pin = pins[c.properties.index];
            return (
              <button
                type="button"
                key={pin.id}
                className="map-marker"
                style={style}
                title={pin.label}
                aria-label={pin.label}
                aria-pressed={focus?.place.id === pin.id}
                onClick={() => onSelect(pin)}
              >
                <Glyph name="place" />
              </button>
            );
          })}
        {fallback &&
          pins.map((p) => (
            <button
              type="button"
              key={p.id}
              className="map-marker"
              aria-label={p.label}
              title={p.label}
              style={{ left: project(p).x * 100 + '%', top: project(p).y * 100 + '%' }}
              onClick={() => onSelect(p)}
            >
              <Glyph name="place" />
            </button>
          ))}
        {streets && (
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener"
            className="osm-credit"
          >
            © OpenStreetMap contributors
          </a>
        )}
      </div>
      {map && (
        <div className="map-tools">
          <button
            type="button"
            aria-label={label('Zoom out', '缩小')}
            disabled={zoom <= 0}
            onClick={() => map.zoomOut()}
          >
            −
          </button>
          <button
            type="button"
            aria-label={label('Zoom in', '放大')}
            disabled={zoom >= 19}
            onClick={() => map.zoomIn()}
          >
            +
          </button>
          <button
            type="button"
            aria-pressed={streets}
            onClick={() => {
              toggle(!streets);
              warn(false);
            }}
          >
            {streets ? label('Local map', '本地底图') : label('Online streets', '在线街道图')}
          </button>
          <button type="button" onClick={() => map.easeTo({ zoom: 0, center: [0, 0] })}>
            {label('World', '全球')}
          </button>
        </div>
      )}
      {map && picker && (
        <button
          type="button"
          className="use-center"
          disabled={zoom < 10}
          onClick={() => {
            const center = map.getCenter();
            picker.choose({ latitude: center.lat, longitude: center.lng });
          }}
        >
          {zoom < 10
            ? label('Zoom in to choose a spot', '放大地图后选点')
            : label('Use this spot', '选定此处')}
        </button>
      )}
      {fallback && (
        <p className="map-credit">
          {label('WebGL unavailable. Showing an overview.', '当前设备不支持 WebGL，已切换到概览图。')}
        </p>
      )}
      {!picker && !streets && !detail && zoom >= 8 && (
        <p className="map-detail-tip">
          {label(
            'For street detail, enable Online streets or load an offline area on your Mac.',
            '查看街道详情可开启在线街道图，或在 Mac 上加载离线区域。',
          )}
        </p>
      )}
      {notice && (
        <p role="alert">
          {label(
            'Some map detail could not load. Your pins are still available.',
            '部分地图数据未能加载，标记仍可查看。',
          )}
        </p>
      )}
      <p className="map-credit">
        {provider === 'Geoapify' && (
          <>
            <GeoapifyCredit />{' '}
          </>
        )}
        {streets
          ? label('Online streets are on for this visit.', '本次查看已启用在线街道图。')
          : label(
              'Local · Natural Earth. Online streets share the area in view with OpenStreetMap.',
              '本地底图 · Natural Earth。开启在线街道图会向 OpenStreetMap 发送浏览区域。',
            )}
        {!streets && (
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
            {' '}
            © OpenStreetMap contributors
          </a>
        )}
      </p>
    </>
  );
}
