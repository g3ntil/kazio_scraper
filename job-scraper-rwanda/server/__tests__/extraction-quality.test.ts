import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationDestination, supportedDegree, normalizeLocation, parseDeadlineDate, extractDeadlineFromText, parseSalaryFields } from '../../supabase/functions/ai-job-extractor/quality.ts';

test('fraud contacts never become application destinations', () => {
  const text = 'Report suspicious communication to globalhotline@oneacrefund.org, but do not send applications to this email address.';
  assert.deepEqual(applicationDestination('globalhotline@oneacrefund.org', text, 'https://example.com/job'), { apply_method: 'external_link', apply_contact: 'https://example.com/job' });
  assert.equal(applicationDestination('help@example.com', 'Do not send applications to help@example.com.', 'https://example.com/job').apply_method, 'external_link');
});
test('explicit application emails are retained; invented emails are rejected', () => {
  assert.equal(applicationDestination('jobs@example.com', 'Submit your application and CV to jobs@example.com.', 'https://example.com/job').apply_method, 'email');
  assert.equal(applicationDestination('fake@example.com', 'Apply using the portal.', 'https://example.com/job').apply_method, 'external_link');
});
test('seniority does not manufacture a degree requirement', () => {
  assert.equal(supportedDegree('bachelor', 'At least five years of HR experience.'), null);
  assert.equal(supportedDegree('bachelor', 'A bachelor’s degree is required.'), 'bachelor');
  assert.equal(supportedDegree(null, 'At least five years of HR experience.'), null);
});
test('duplicate locations collapse without losing distinct components', () => {
  assert.equal(normalizeLocation('Ngoma | Ngoma'), 'Ngoma');
  assert.equal(normalizeLocation('Kigali | Rwanda'), 'Kigali | Rwanda');
});

test('deadline extraction parses structured and prose dates and rejects impossible dates', () => {
  assert.equal(parseDeadlineDate('2026-12-30T23:59:59Z'), '2026-12-30');
  assert.equal(parseDeadlineDate('30/12/2026'), '2026-12-30');
  assert.equal(parseDeadlineDate('31 February 2026'), null);
  assert.equal(extractDeadlineFromText('Applications close on 30 June 2026. Duties begin later.'), '2026-06-30');
  assert.equal(extractDeadlineFromText('Please apply by July 4, 2026.'), '2026-07-04');
  assert.equal(extractDeadlineFromText('The role starts on 30 June 2026.'), null);
});

test('salary extraction keeps explicit amounts and currency without estimating', () => {
  assert.deepEqual(parseSalaryFields({ salary_raw: 'RWF 500,000 - 700,000 per month' }), {
    min: 500000, max: 700000, currency: 'RWF', period: 'month', sourceText: 'RWF 500,000 - 700,000 per month',
  });
  assert.deepEqual(parseSalaryFields({ salary_raw: 'RWF 500 000 - 700 000 monthly' }), {
    min: 500000, max: 700000, currency: 'RWF', period: 'month', sourceText: 'RWF 500 000 - 700 000 monthly',
  });
  assert.deepEqual(parseSalaryFields({ base_salary_jsonld: { currency: 'RWF', value: { minValue: 400000, maxValue: 800000, unitText: 'MONTH' } } }), {
    min: 400000, max: 800000, currency: 'RWF', period: 'month', sourceText: '{"currency":"RWF","value":{"minValue":400000,"maxValue":800000,"unitText":"MONTH"}}',
  });
  assert.deepEqual(parseSalaryFields({ salary_raw: 'Competitive compensation' }), {
    min: null, max: null, currency: null, period: null, sourceText: 'Competitive compensation',
  });
});
