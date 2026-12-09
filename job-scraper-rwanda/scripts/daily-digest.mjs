import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { classifyExtraction, toDigestJob } from './digest-extraction.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT || 3000);
const base = `http://127.0.0.1:${port}`;
const stateFile = new URL('../output/daily-digest.json', import.meta.url);
const sources = {
  jobinrwanda: 'Job in Rwanda', brightermonday: 'BrighterMonday',
  ndangira: 'Ndangira', greatrwandajobs: 'Great Rwanda Jobs',
};
const identity = ({ source, key, addedAt }) => JSON.stringify([source, key, addedAt]);

async function api(route, body) {
  const response = await fetch(`${base}/api/${route}`, {
    signal: AbortSignal.timeout(120_000),
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${route} returned HTTP ${response.status}`);
  return response.json();
}

async function save(state) {
  const temp = new URL(stateFile.href + '.tmp');
  await mkdir(new URL('../output/', import.meta.url), { recursive: true });
  await writeFile(temp, JSON.stringify(state));
  await rename(temp, stateFile);
}

const oneLine = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function jobLine(job) {
  let url = '';
  try {
    const candidate = new URL(job.url);
    if (['http:', 'https:'].includes(candidate.protocol) && !candidate.username && !candidate.password) url = candidate.href;
  } catch { /* An absent or invalid link does not prevent reporting the job. */ }
  return `- ${oneLine(job.title) || '(Untitled job)'} — ${sources[job.source]}${url ? `\n  ${url}` : ''}`;
}

function jobHtml(job) {
  const title = escapeHtml(oneLine(job.title) || 'Untitled job');
  const company = escapeHtml(oneLine(job.company) || sources[job.source] || 'Employer');
  let url = '';
  try {
    const candidate = new URL(job.url);
    if (['http:', 'https:'].includes(candidate.protocol) && !candidate.username && !candidate.password) url = candidate.href;
  } catch { /* omit an invalid link */ }
  const compensation = job.salary_min != null || job.salary_max != null
    ? `${job.salary_min == null ? '—' : Number(job.salary_min).toLocaleString('en-US')} – ${job.salary_max == null ? '—' : Number(job.salary_max).toLocaleString('en-US')} ${escapeHtml(job.salary_currency || '')}${job.salary_period ? ` / ${escapeHtml(job.salary_period)}` : ''}`.trim()
    : 'Not stated';
  const deadline = job.deadline ? escapeHtml(job.deadline) : 'Not stated';
  const link = url ? `<a href="${escapeHtml(url)}" style="color:#176b51;text-decoration:none;font-weight:700">View posting →</a>` : '';
  return `<tr><td style="padding:18px 20px;border-bottom:1px solid #e9eee9"><div style="font-size:16px;font-weight:700;color:#1d3328;line-height:1.4">${title}</div><div style="margin-top:4px;color:#65736b;font-size:13px">${company} · ${escapeHtml(sources[job.source] || job.source)}</div><div style="margin-top:12px;font-size:12px;color:#44564b"><span style="display:inline-block;margin-right:18px"><b>Salary:</b> ${compensation}</span><span><b>Deadline:</b> ${deadline}</span></div><div style="margin-top:12px;font-size:13px">${link}</div></td></tr>`;
}

function reportHtml({ day, jobs, failures, scraped, tracked }) {
  const total = jobs.length;
  const sourcesDone = Object.entries(scraped?.sources ?? {}).filter(([, value]) => value.stage === 'done').length;
  const issues = failures.length
    ? `<div style="margin-top:20px;padding:16px 18px;background:#fff8eb;border:1px solid #f2dfb7;border-radius:10px"><div style="font-weight:700;color:#79520b;margin-bottom:8px">Needs attention</div><ul style="margin:0;padding-left:20px;color:#614f30;font-size:13px;line-height:1.7">${failures.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`
    : `<div style="margin-top:20px;padding:14px 16px;background:#edf7f1;border-radius:10px;color:#245d43;font-size:13px">All checked scrape and extraction steps completed without reported errors.</div>`;
  const rows = total ? jobs.map(jobHtml).join('') : `<tr><td style="padding:22px;color:#65736b;text-align:center">No new extracted jobs were confirmed today.</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f3f6f3;font-family:Arial,Helvetica,sans-serif;color:#1d3328"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f3;padding:28px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;background:#fff;border:1px solid #e4ebe5;border-radius:16px;overflow:hidden"><tr><td style="padding:30px 32px;background:#183f32;color:#fff"><div style="font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#b8d7c6;font-weight:700">Kazio · Scraper report</div><div style="font-size:27px;line-height:1.2;font-weight:700;margin-top:10px">Daily sourcing, checked.</div><div style="font-size:14px;color:#d8e8df;margin-top:8px">${escapeHtml(day)} · Rwanda opportunities</div></td></tr><tr><td style="padding:24px 32px 8px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="33%" style="padding:14px;background:#f3f7f4;border-radius:10px"><div style="font-size:24px;font-weight:700;color:#183f32">${total}</div><div style="font-size:11px;color:#65736b;margin-top:4px">new verified jobs</div></td><td width="8"></td><td width="33%" style="padding:14px;background:#f3f7f4;border-radius:10px"><div style="font-size:24px;font-weight:700;color:#183f32">${sourcesDone}/4</div><div style="font-size:11px;color:#65736b;margin-top:4px">sources completed</div></td><td width="8"></td><td width="33%" style="padding:14px;background:#f3f7f4;border-radius:10px"><div style="font-size:24px;font-weight:700;color:#183f32">${Number(tracked || 0)}</div><div style="font-size:11px;color:#65736b;margin-top:4px">new rows checked</div></td></tr></table>${issues}<div style="margin:26px 0 12px;font-size:17px;font-weight:700">Today’s verified postings</div></td></tr><tr><td style="padding:0 20px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e9eee9;border-radius:10px;overflow:hidden">${rows}</table></td></tr><tr><td style="padding:18px 32px 26px;color:#7a877f;font-size:11px;line-height:1.6">Salary and deadline show “Not stated” when the source does not provide a confirmed value. No values are estimated for this report.<br>Generated automatically by the Kazio scraper.</td></tr></table></td></tr></table></body></html>`;
}

async function send(batch) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': batch.key,
    },
    body: JSON.stringify(batch.message),
  });
  if (!response.ok) throw new Error(`Resend returned HTTP ${response.status}; the digest remains queued.`);
  const result = await response.json();
  if (!result.id) throw new Error('Resend did not return a message ID; the digest remains queued.');
}

async function main() {
  dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
  const { RESEND_API_KEY, JOB_DIGEST_FROM, JOB_DIGEST_TO } = process.env;
  const canSend = Boolean(RESEND_API_KEY && JOB_DIGEST_FROM && JOB_DIGEST_TO);
  if (process.argv.includes('--check')) {
    console.log(canSend ? 'Email settings are present.' : 'Email needs RESEND_API_KEY, JOB_DIGEST_FROM and JOB_DIGEST_TO.');
    return;
  }
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (process.argv.includes('--scheduled')) {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    if (hour < 7) return;
    try {
      const previous = JSON.parse(await readFile(stateFile, 'utf8'));
      if (previous.lastReportDate === day) return;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }

  let child;
  try {
    let before;
    try { before = await api('pipeline'); }
    catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error;
      let startupError;
      child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'],
        env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
      });
      child.on('error', error => { startupError = error; });
      for (let attempt = 0; attempt < 60; attempt++) {
        if (startupError || child.exitCode !== null) throw startupError ?? new Error('Scraper server exited during startup.');
        try { before = await api('pipeline'); break; }
        catch (error) { if (error.cause?.code !== 'ECONNREFUSED') throw error; }
        await delay(500);
      }
    }
    if (!Array.isArray(before?.addedJobs)) throw new Error('Could not read the scraper job ledger.');
    if (before.running || before.syncing) throw new Error('The scraper is already running. Try again after it finishes.');

    let state;
    try { state = JSON.parse(await readFile(stateFile, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      // Exclude old entries on first use, even if email is set up later.
      state = { seen: before.addedJobs.map(identity), pending: null };
      await save(state);
    }
    // An older digest could have queued staging rows before extraction was required.
    if (state.pending && !Array.isArray(state.pending.publishedIds)) {
      state.pending = null;
      await save(state);
    }
    const acknowledge = async () => {
      await send(state.pending);
      console.log(`Resend accepted the digest for ${state.pending.publishedIds.length} extracted jobs.`);
      state.seen.push(...state.pending.ids);
      state.publishedIds = [...(state.publishedIds ?? []), ...state.pending.publishedIds];
      state.lastReportDate = state.pending.reportDate ?? state.lastReportDate;
      state.pending = null;
      await save(state);
    };

    const failures = [];
    const start = await api('scrape/all', { background: true });
    if (start.status !== 'started') throw new Error('The scraper did not confirm the run started.');
    const deadline = Date.now() + 4 * 60 * 60_000;
    let progress;
    do {
      if (Date.now() > deadline) throw new Error('Scrape did not finish within four hours.');
      await delay(5000);
      progress = await api('pipeline');
    } while (progress.running);

    for (const [source, name] of Object.entries(sources)) {
      const result = progress.sources[source];
      if (result.stage !== 'done') failures.push(`${name}: scrape ${result.stage}${result.incomplete ? ` (${result.incomplete} incomplete)` : ''}`);
      if (!['done', 'partial'].includes(result.stage) || !result.enriched) continue;
      try { await api('scrape/sync-to-staging', { source }); }
      catch (error) { failures.push(`${name}: ${error.message}`); }
    }

    progress = await api('pipeline');
    if (progress.error) failures.push(oneLine(progress.error));
    if (canSend && state.pending) await acknowledge();
    const seen = new Set(state.seen);
    const tracked = new Set(progress.addedJobs.filter(job => Object.hasOwn(sources, job.source) && !seen.has(identity(job))).map(identity));
    let candidates = [];
    if (tracked.size) {
      const extractionDeadline = Date.now() + 20 * 60_000;
      do {
        const rows = await api('pipeline/jobs?includePublished=1');
        candidates = rows.filter(job => tracked.has(identity(job)));
        if (!candidates.every(job => Object.hasOwn(job, 'published'))) throw new Error('Restart the scraper server to load extraction-aware digest support.');
        if ((candidates.length === tracked.size && !candidates.some(job => classifyExtraction(job) === 'waiting')) || Date.now() >= extractionDeadline) break;
        await delay(30_000);
      } while (true);
    }
    const sent = new Set(state.publishedIds ?? []);
    const ready = candidates.filter(job => classifyExtraction(job) === 'ready' && !sent.has(job.promoted_job_id));
    const jobs = [...new Map(ready.map(job => [job.promoted_job_id, toDigestJob(job)])).values()];
    const excluded = candidates.filter(job => classifyExtraction(job) === 'excluded' || sent.has(job.promoted_job_id));
    const qualityHeld = candidates.filter(job => classifyExtraction(job) === 'quality_hold');
    if (excluded.length) {
      state.seen.push(...excluded.map(identity));
      await save(state);
    }
    const waiting = tracked.size - candidates.length + candidates.filter(job => classifyExtraction(job) === 'waiting').length;
    const failed = candidates.filter(job => classifyExtraction(job) === 'failed').length;
    const deadlineFailures = candidates.filter(job => classifyExtraction(job) === 'failed' && /required_field_missing:deadline/i.test(job.extraction_error || '')).length;
    if (waiting) failures.push(`Extraction: ${waiting} job${waiting === 1 ? '' : 's'} still processing after the 20-minute wait. They remain queued for retry and were not included in this email.`);
    if (failed) failures.push(`Extraction: ${failed} job${failed === 1 ? '' : 's'} failed and were not published. They need a source correction or review before retry.`);
    if (deadlineFailures) failures.push(`Quality gate: ${deadlineFailures} job${deadlineFailures === 1 ? '' : 's'} held because no valid application deadline was confirmed. They were not published.`);
    if (qualityHeld.length) failures.push(`Quality gate: ${qualityHeld.length} completed job${qualityHeld.length === 1 ? '' : 's'} held because no valid application deadline was confirmed. These jobs were not published in this email.`);
    if (!canSend) throw new Error(`Email settings are missing. ${jobs.length} newly extracted jobs remain queued.`);
    if (jobs.length || state.lastReportDate !== day) {
      const ids = ready.map(identity);
      const message = {
        from: JOB_DIGEST_FROM, to: [JOB_DIGEST_TO],
        subject: `Kazio daily report (${day}): ${jobs.length} new ${jobs.length === 1 ? 'job' : 'jobs'}`,
        html: reportHtml({ day, jobs, failures, scraped: progress, tracked: tracked.size }),
        text: [
          jobs.length ? `${jobs.length} newly extracted postings confirmed in Kazio's main jobs table.` : 'No newly extracted jobs were confirmed in this run.',
          ...(jobs.length ? [jobs.map(jobLine).join('\n\n')] : []),
          ...(failures.length ? [`Run notes:\n${failures.join('\n')}`] : []),
        ].join('\n\n'),
      };
      const key = 'kazio-daily/' + createHash('sha256').update(JSON.stringify({ ids, message })).digest('hex');
      state.pending = { ids, key, message, reportDate: day, publishedIds: jobs.map(job => job.promoted_job_id) };
      await save(state);
      await acknowledge();
    }
    if (failures.length) console.warn(`Daily report sent with ${failures.length} warning${failures.length === 1 ? '' : 's'}. See the report notes for details.`);
  } finally { child?.kill(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
