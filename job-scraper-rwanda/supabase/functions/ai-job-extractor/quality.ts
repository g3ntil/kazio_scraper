// Never turn incidental contact details or guessed qualifications into requirements.
function validDateParts(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
}

export function parseDeadlineDate(value: unknown): string | null {
  if (!value) return null;
  const s = String(value).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return validDateParts(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (m) return validDateParts(+m[3], +m[2], +m[1]);
  const months: Record<string, number> = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)[,\s-]+(\d{4})$/i);
  if (m && months[m[2].slice(0,3).toLowerCase()]) return validDateParts(+m[3], months[m[2].slice(0,3).toLowerCase()], +m[1]);
  m = s.match(/^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(\d{4})$/i);
  if (m && months[m[1].slice(0,3).toLowerCase()]) return validDateParts(+m[3], months[m[1].slice(0,3).toLowerCase()], +m[2]);
  return null;
}

export function extractDeadlineFromText(text: string): string | null {
  const re = /(?:application\s+)?(?:deadline|closing\s+date|applications?\s+close(?:s)?|last\s+date\s+to\s+apply|received\s+no\s+later\s+than|submit(?:ted)?\s+(?:by|before)|apply\s+by|due\s+date)[^\n.]{0,100}?((?:\d{4}-\d{1,2}-\d{1,2})|(?:\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4})|(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[A-Za-z]+[,]?\s+\d{4})|(?:[A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}))/ig;
  for (const match of text.matchAll(re)) {
    const date = parseDeadlineDate(match[1]);
    if (date) return date;
  }
  return null;
}

export function parseSalaryFields(row: Record<string, any>) {
  const raw = row.base_salary_jsonld;
  let json: any = raw;
  if (typeof raw === 'string') { try { json = JSON.parse(raw); } catch { json = null; } }
  const value = (v: any) => {
    if (v === null || v === undefined || (typeof v === 'string' && !v.trim())) return null;
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  let min = value(json?.minValue ?? json?.value?.minValue ?? json?.value?.value ?? json?.value);
  let max = value(json?.maxValue ?? json?.value?.maxValue ?? json?.value?.value ?? json?.value);
  let currency = typeof json?.currency === 'string' ? json.currency.toUpperCase() : null;
  let period = typeof (json?.unitText ?? json?.value?.unitText) === 'string' ? String(json?.unitText ?? json?.value?.unitText).toLowerCase() : null;
  if (period && !['hour','day','week','month','year'].includes(period)) {
    period = /hour/.test(period) ? 'hour' : /day/.test(period) ? 'day' : /week/.test(period) ? 'week' : /month/.test(period) ? 'month' : /year|annual/.test(period) ? 'year' : null;
  }
  const text = String(row.salary_raw ?? '').trim();
  if (min === null && max === null && text) {
    const amounts = [...text.matchAll(/(?:^|\D)(\d{1,3}(?:[ ,]\d{3})+|\d{4,})(?:\.\d+)?/g)].map(m => value(m[1])).filter((n): n is number => n !== null);
    if (amounts.length) { min = amounts[0]; max = amounts.length > 1 ? amounts[1] : amounts[0]; }
  }
  const combined = `${text} ${JSON.stringify(json ?? '')}`.toUpperCase();
  if (!currency) currency = (combined.match(/\b(RWF|USD|EUR|GBP|KES|UGX|TZS|BIF|CDF|ZAR)\b/) ?? [])[1] ?? null;
  if (!period) {
    const p = combined.match(/\b(HOURLY|PER HOUR|DAILY|PER DAY|WEEKLY|PER WEEK|MONTHLY|PER MONTH|ANNUAL(?:LY)?|YEARLY|PER YEAR)\b/);
    if (p) period = /HOUR/.test(p[1]) ? 'hour' : /DAY/.test(p[1]) ? 'day' : /WEEK/.test(p[1]) ? 'week' : /MONTH/.test(p[1]) ? 'month' : 'year';
  }
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return { min, max, currency, period, sourceText: text || (raw ? JSON.stringify(raw) : '') };
}

export function normalizeLocation(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const parts = value.split(/\s*\|\s*/).map(x => x.trim()).filter(Boolean);
  return [...new Map(parts.map(x => [x.toLowerCase(), x])).values()].join(' | ') || null;
}

export function supportedDegree(value: unknown, description: string): string | null {
  const patterns: Record<string, RegExp> = {
    none: /no (?:formal )?(?:degree|education|qualification)(?: is)? required/i,
    certificate: /\bcertificate\b/i,
    diploma: /\bdiploma\b/i,
    bachelor: /\bbachelor|\bbaccalaur|\blicence\b|\bundergraduate degree\b/i,
    master: /\bmaster|\bma[iî]trise\b/i,
    phd: /\bph\.?d\b|\bdoctorat|\bdoctoral/i,
  };
  return typeof value === 'string' && patterns[value]?.test(description) ? value : null;
}

export function applicationDestination(candidate: unknown, description: string, sourceUrl: string) {
  const fallback = { apply_method: 'external_link', apply_contact: sourceUrl };
  if (typeof candidate !== 'string') return fallback;
  const email = candidate.trim().toLowerCase();
  if (!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email)) return fallback;
  if (/hotline|fraud|whistle|safeguard|privacy|abuse/i.test(email)) return fallback;
  const text = description.toLowerCase();
  let from = 0;
  let confirmed = false;
  while (true) {
    const index = text.indexOf(email, from);
    if (index < 0) break;
    const context = text.slice(Math.max(0, index - 220), index + email.length + 220);
    if (/do not send|don't send|not (?:for|accept)|fraud|suspicious|scam|reporting|complaint/i.test(context)) return fallback;
    if (/appl(?:y|ication)|submit|send.{0,60}(?:cv|resume|résumé)|recruitment/i.test(context)) confirmed = true;
    from = index + email.length;
  }
  return confirmed ? { apply_method: 'email', apply_contact: email } : fallback;
}
