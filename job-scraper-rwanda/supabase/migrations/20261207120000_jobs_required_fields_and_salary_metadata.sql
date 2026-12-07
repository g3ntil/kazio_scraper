ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS salary_currency text,
  ADD COLUMN IF NOT EXISTS salary_period text;

-- Recover metadata only where the source explicitly recorded it.
UPDATE public.jobs j
SET salary_currency = upper(coalesce(b.base_salary_jsonld->>'currency',
  (regexp_match(coalesce(b.salary_raw,''), '\\m(RWF|USD|EUR|GBP|KES|UGX|TZS|BIF|CDF|ZAR)\\M', 'i'))[1])),
    salary_period = CASE
      WHEN lower(coalesce(b.salary_raw,'')) ~ 'hour' THEN 'hour'
      WHEN lower(coalesce(b.salary_raw,'')) ~ 'day' THEN 'day'
      WHEN lower(coalesce(b.salary_raw,'')) ~ 'week' THEN 'week'
      WHEN lower(coalesce(b.salary_raw,'')) ~ 'month' THEN 'month'
      WHEN lower(coalesce(b.salary_raw,'')) ~ 'year|annual' THEN 'year'
      ELSE NULL END
FROM public.raw_brightermonday_jobs b
WHERE j.job_url = b.source_url
  AND (j.salary_min IS NOT NULL OR j.salary_max IS NOT NULL)
  AND (j.salary_currency IS NULL OR j.salary_period IS NULL);

ALTER TABLE public.jobs ALTER COLUMN company SET NOT NULL;
ALTER TABLE public.jobs ALTER COLUMN description SET NOT NULL;

ALTER TABLE public.jobs
  ADD CONSTRAINT jobs_title_nonblank CHECK (length(btrim(title)) > 0) NOT VALID,
  ADD CONSTRAINT jobs_company_nonblank CHECK (length(btrim(company)) > 0) NOT VALID,
  ADD CONSTRAINT jobs_description_minimum CHECK (length(btrim(description)) >= 50) NOT VALID,
  ADD CONSTRAINT jobs_http_url CHECK (job_url ~* '^https?://[^ ]+$') NOT VALID,
  ADD CONSTRAINT jobs_salary_nonnegative CHECK ((salary_min IS NULL OR salary_min >= 0) AND (salary_max IS NULL OR salary_max >= 0)) NOT VALID,
  ADD CONSTRAINT jobs_salary_order CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max) NOT VALID,
  ADD CONSTRAINT jobs_salary_currency_format CHECK (salary_currency IS NULL OR salary_currency ~ '^[A-Z]{3}$') NOT VALID,
  ADD CONSTRAINT jobs_salary_period_allowed CHECK (salary_period IS NULL OR salary_period IN ('hour','day','week','month','year')) NOT VALID;

ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_title_nonblank;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_company_nonblank;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_http_url;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_salary_nonnegative;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_salary_order;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_salary_currency_format;
ALTER TABLE public.jobs VALIDATE CONSTRAINT jobs_salary_period_allowed;
