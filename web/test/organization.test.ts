import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localInput, tomorrow, toInstant, purposeName } from '../src/organization.ts';

test('the picker uses local minutes, then submits a UTC instant', () => {
  const future = new Date(2031, 5, 12, 16, 45);
  assert.equal(localInput(future), '2031-06-12T16:45');
  assert.equal(toInstant(localInput(future), 0), future.toISOString());
  assert.equal(tomorrow(new Date(2030, 11, 31, 23, 58)), '2031-01-01T09:00');
  assert.equal(toInstant('2031-02-30T15:00', 0), null);
  assert.equal(toInstant('2031-06-12T16:45', future.getTime()), null);
});

test('switching language preserves personal labels', () => {
  assert.equal(purposeName('custom:Fieldwork', 'zh'), 'Fieldwork');
  assert.equal(purposeName('idea', 'zh'), '想法');
  assert.equal(purposeName('idea', 'en'), 'Idea');
});
