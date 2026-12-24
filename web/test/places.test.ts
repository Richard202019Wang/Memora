import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinates,
  formatPoint,
  radiusRing,
  project,
  position,
  viewport,
  world,
} from '../src/places.ts';

test('coordinates accept Chinese or English commas and reject invalid input', () => {
  assert.deepEqual(coordinates('  45.25， -79.125 '), { latitude: 45.25, longitude: -79.125 });
  const pole = { latitude: -90, longitude: 180 };
  assert.deepEqual(coordinates(formatPoint(pole)), pole);
  assert.deepEqual(coordinates('0, 0'), { latitude: 0, longitude: 0 });
  for (const bad of [
    '',
    ' , ',
    '90.1,0',
    '30,-181',
    '1e5,20',
    'Infinity,0',
    '-45.2,7,9',
    'Tokyo',
    '3,',
  ]) {
    assert.equal(coordinates(bad), undefined);
  }
});

test('the world map projects north up, zooms to a point and clamps panning at every edge', () => {
  const city = { latitude: 45, longitude: -90 };
  assert.deepEqual(position(city, world), { left: 0.25, top: 0.25 });
  assert.deepEqual(project({ latitude: 90, longitude: 180 }), { x: 1, y: 0 });
  const { x, y } = project(city);
  assert.deepEqual(position(city, viewport(x, y, 4)), { left: 0.5, top: 0.5 });
  assert.deepEqual(viewport(-1, 3, 2), { x: 0.25, y: 0.75, zoom: 2 });
  assert.deepEqual(viewport(0, 1, 0), world);
  assert.equal(viewport(0, 1, 1000).zoom, 128);
});

test('the nearby ring uses kilometers and stays continuous across the dateline', () => {
  const ring = radiusRing({ latitude: 0, longitude: 179.999, radiusKm: 5 });
  assert.deepEqual(ring[0], ring.at(-1));
  assert.ok(Math.abs(ring[0][1] - 0.044966) < 0.00001);
  assert.ok(ring.every(([x, y]) => Math.abs(x - 179.999) < 0.05 && Math.abs(y) < 0.05));
});
