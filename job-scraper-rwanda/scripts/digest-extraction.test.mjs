import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyExtraction } from './digest-extraction.mjs';

const syncStartedAt = '2026-11-12T05:00:00Z';
const addedAt = '2026-11-12T05:00:02Z';
const promoted = { extraction_status: 'done', promoted_job_id: 'job-id', syncStartedAt, addedAt };

test('waits until extraction is complete and the main record is visible', () => {
  assert.equal(classifyExtraction({ extraction_status: 'pending' }), 'waiting');
  assert.equal(classifyExtraction(promoted), 'waiting');
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-12T05:00:01Z' } }), 'ready');
});

test('filters completed duplicates, expired posts and non-jobs, and leaves failures retryable', () => {
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-11T12:00:00Z' } }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'done' }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'skipped_expired' }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'failed' }), 'failed');
});
