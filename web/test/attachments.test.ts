import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachmentForm,
  addedFile,
  chooseCover,
  clock,
  moveAsset,
  validateAssets,
  topics,
} from '../src/attachments.ts';
import type { DraftAsset } from '../src/attachments.ts';
import { compareReview, type Answer } from '../src/assistant/model.ts';

test('article terms come from multiple paragraphs and retain their original spelling', () => {
  assert.deepEqual(topics(['Archive Archive', 'Archive and storage', 'storage', 'single']), [
    'Archive',
    'storage',
  ]);
  assert.deepEqual(topics(['Once Once Once']), []);
});

test('a reordered draft associates each uploaded file with its manifest slot and retains the cover', () => {
  const existing: DraftAsset = {
    key: 'stored',
    id: 18,
    kind: 'image',
    cover: true,
    name: 'Old.png',
    size: 80,
  };
  const photo = addedFile(new File(['photo'], 'New.jpg', { type: 'image/jpeg' }), 'image');
  const pdf = addedFile(new File(['doc'], 'Ticket.pdf', { type: 'application/pdf' }), 'pdf');
  const before = [existing, pdf, photo];
  const items = moveAsset(before, 2, 0);
  const form = attachmentForm(items, 'Trip', '', 'en', 4);
  assert.equal(form.get('revision'), '4');
  assert.equal(form.getAll('files').length, 2);
  assert.deepEqual(JSON.parse(String(form.get('attachments'))), [
    { file: 0, kind: 'image', cover: false },
    { id: 18, cover: true },
    { file: 1, kind: 'pdf', cover: false },
  ]);
  assert.equal(before[0], existing);
  assert.equal(chooseCover([pdf, photo])[1].cover, true);
  assert.equal(clock(124950), '2:04');
});

test('WebP galleries share the per-image, per-note and attachment limits', () => {
  const photo = addedFile(new File(['photo'], 'Photo.webp', { type: 'image/webp' }), 'image');
  const pdf = addedFile(new File(['doc'], 'Ticket.pdf', { type: 'application/pdf' }), 'pdf');
  const twenty = Array(20).fill(photo);
  assert.equal(validateAssets([...twenty, pdf, pdf, pdf, pdf]), '');
  assert.equal(validateAssets([...twenty, photo]), 'tooManyFiles');
  assert.equal(validateAssets([...twenty, pdf, pdf, pdf, pdf, pdf]), 'tooManyFiles');
  assert.equal(validateAssets([{ ...photo, size: 10 * 1024 * 1024 + 1 }]), 'imageSize');
  assert.equal(validateAssets(Array(16).fill({ ...photo, size: 10 * 1024 * 1024 })), 'tooManyFiles');
  assert.equal(validateAssets([addedFile(new File(['x'], 'file', { type: 'text/plain' }), 'image')]), 'imageType');
});

test('review distinguishes multiple positions in the same attachment without double counting', () => {
  const answer = (pages: number[]): Answer => ({
    status: 'answered',
    findings: pages.map((n) => ({
      text: 'fact',
      source: {
        id: 3,
        title: 'Book',
        quote: 'fact',
        origin: { attachmentId: 12, name: 'Book.pdf', kind: 'pdf', ordinal: n - 1, position: n },
      },
    })),
  });
  assert.deepEqual(compareReview(answer([1, 2]), answer([1, 3, 3])), { added: 1, absent: 1 });
  const old = { ...answer([1]), sourceVersions: { 3: 1 } };
  assert.deepEqual(compareReview(old, { ...answer([1]), sourceVersions: { 3: 2 } }), {
    added: 1,
    absent: 1,
  });
  assert.deepEqual(compareReview(old, answer([1])), { added: 0, absent: 0 });
});
