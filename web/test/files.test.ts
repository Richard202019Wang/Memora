import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeNote, urlOf, tasks } from '../src/files.ts';
test('only complete unauthenticated HTTP URLs become links', () => {
  assert.equal(urlOf('https://example.org')?.href, 'https://example.org/');
  for (const unsafe of [
    'javascript:alert(1)',
    'https://user:pass@example.org',
    'https://example.org and text',
    'data:,text',
    '//example.org',
  ])
    assert.equal(urlOf(unsafe), undefined);
});
test('import preserves both languages and enforces file and content limits', async () => {
  assert.deepEqual(await decodeNote(new File(['Book\r\n书'], '书单.md'), true), {
    title: '书单',
    content: 'Book\n书',
  });
  for (const file of [
    new File([' '], 'a.txt'),
    new File([new Uint8Array([255])], 'a.md'),
    new File(['x'.repeat(10001)], 'b.txt'),
    new File(['x'], 'b.png'),
    new File(['text'], '.md'),
  ])
    await assert.rejects(decodeNote(file, true));
});
test('only standalone task lists become a compact preview', () => {
  assert.deepEqual(tasks('- [x] 外套\n- [ ] Camera'), [
    { label: '外套', done: true },
    { label: 'Camera', done: false },
  ]);
  assert.equal(tasks('Next trip\n- [ ] Camera'), null);
  assert.equal(tasks('- [ ] Item\n'.repeat(12))?.length, 5);
});
