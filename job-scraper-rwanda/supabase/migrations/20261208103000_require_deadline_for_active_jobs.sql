-- Keep historical rows for review, but remove incomplete listings from active
-- production use. The extractor and digest must supply a confirmed deadline
-- before a job can be active.
UPDATE public.jobs
SET is_active = false,
    skip_reason = COALESCE(skip_reason, 'required_field_missing:deadline')
WHERE is_active = true
  AND deadline IS NULL;

ALTER TABLE public.jobs
  ADD CONSTRAINT jobs_active_requires_deadline
  CHECK (NOT is_active OR deadline IS NOT NULL);
