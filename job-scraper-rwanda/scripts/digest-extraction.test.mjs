import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyExtraction, toDigestJob } from './digest-extraction.mjs';

const syncStartedAt = '2026-11-12T05:00:00Z';
const addedAt = '2026-11-12T05:00:02Z';
const promoted = { extraction_status: 'done', promoted_job_id: 'job-id', syncStartedAt, addedAt };

test('waits until extraction is complete and the main record is visible', () => {
  assert.equal(classifyExtraction({ extraction_status: 'pending' }), 'waiting');
  assert.equal(classifyExtraction(promoted), 'waiting');
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-12T05:00:01Z', deadline: '2026-11-30' } }), 'ready');
});

test('filters completed duplicates, expired posts and non-jobs, and leaves failures retryable', () => {
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-11T12:00:00Z', deadline: '2026-11-30' } }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'done' }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'skipped_expired' }), 'excluded');
  assert.equal(classifyExtraction({ extraction_status: 'failed' }), 'failed');
});

test('holds completed jobs with a missing or malformed deadline out of the email', () => {
  const published = scraped_at => ({ scraped_at, deadline: null });
  assert.equal(classifyExtraction({ ...promoted, published: published('2026-11-12T05:00:01Z') }), 'quality_hold');
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-12T05:00:01Z', deadline: 'next Friday' } }), 'quality_hold');
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-12T05:00:01Z', deadline: '2026-11-31' } }), 'quality_hold');
});

test('uses canonical published deadline and salary fields in the digest', () => {
  const mapped = toDigestJob({
    deadline: null,
    salary_min: null,
    published: {
      title: 'Engineer',
      job_url: 'https://example.test/job',
      deadline: '2026-12-31',
      salary_min: 2645,
      salary_max: 3095,
      salary_currency: 'USD',
      salary_period: 'month',
    },
  });

  assert.equal(mapped.deadline, '2026-12-31');
  assert.equal(mapped.salary_min, 2645);
  assert.equal(mapped.salary_max, 3095);
  assert.equal(mapped.salary_currency, 'USD');
  assert.equal(mapped.salary_period, 'month');
});

test('allows a completed job with a confirmed structured date', () => {
  assert.equal(classifyExtraction({ ...promoted, published: { scraped_at: '2026-11-12T05:00:01Z', deadline: '2026-11-30' } }), 'ready');
});
