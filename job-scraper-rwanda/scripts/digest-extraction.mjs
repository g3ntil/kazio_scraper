export function classifyExtraction(job) {
  const status = job.extraction_status;
  if (status === 'failed') return 'failed';
  if (typeof status === 'string' && status.startsWith('skipped')) return 'excluded';
  if (status !== 'done') return 'waiting';
  if (!job.promoted_job_id) return 'excluded';
  if (!job.published) return 'waiting';

  // A completed extraction is not reportable unless the production row has
  // a real application deadline. Keep this separate from extractor status:
  // status `done` only means the model finished its work.
  if (!isValidDeadline(job.published.deadline)) return 'quality_hold';

  const saved = Date.parse(job.syncStartedAt ?? job.addedAt);
  const published = Date.parse(job.published.scraped_at);
  if (!Number.isFinite(saved) || !Number.isFinite(published)) return 'waiting';
  // Extraction may link a duplicate to a job already in the main table.
  return published >= saved ? 'ready' : 'excluded';
}

export function toDigestJob(job) {
  const published = job.published ?? {};
  return {
    ...job,
    title: published.title,
    url: published.job_url,
    deadline: published.deadline,
    salary_min: published.salary_min,
    salary_max: published.salary_max,
    salary_currency: published.salary_currency,
    salary_period: published.salary_period,
  };
}

function isValidDeadline(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
