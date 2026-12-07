export function classifyExtraction(job) {
  const status = job.extraction_status;
  if (status === 'failed') return 'failed';
  if (typeof status === 'string' && status.startsWith('skipped')) return 'excluded';
  if (status !== 'done') return 'waiting';
  if (!job.promoted_job_id) return 'excluded';
  if (!job.published) return 'waiting';

  const saved = Date.parse(job.syncStartedAt ?? job.addedAt);
  const published = Date.parse(job.published.scraped_at);
  if (!Number.isFinite(saved) || !Number.isFinite(published)) return 'waiting';
  // Extraction may link a duplicate to a job already in the main table.
  return published >= saved ? 'ready' : 'excluded';
}
