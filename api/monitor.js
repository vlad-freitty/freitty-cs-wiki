// CS monitoring (Керівник, Адміністратор, Власник).
// GET  /api/monitor            snapshot: calls and orders for 8 weeks + shift schedule; refreshes from HubSpot when older than 30 min
// GET  /api/monitor?refresh=1  refresh now (not more often than every 2 minutes)
// POST /api/monitor {shifts}   save the shift schedule (Kyiv time). Past days keep the schedule that was in force then.
import { currentUser, withAccess, store, json, readBody, sameOrigin, cfg } from './_lib.js';
import { hsToken, sync, kv, readCalls, qualLeft, syncQualTimes, details, STALE_MS, STAGES, OPEN_STAGES, DAYS } from './_hubspot.js';
import { mockSnapshot, mockDetails } from './_monitor_mock.js';

const SHIFTS_DOC = 'config/monitor-shifts';
// Who is CS (HubSpot owner ids) and the staffing model parameters. A list kept in the wiki, not in HubSpot.
const SETTINGS_DOC = 'config/monitor-settings';
export const DEFAULT_ERLANG = { sl: 80, sec: 20, acw: 60, occ: 85 };
export const DEFAULT_SHIFTS = [
  { id: 'morning', name: 'Ранкова', start: '07:00', end: '15:00', days: [1, 2, 3, 4, 5, 6, 7], people: 1 },
  { id: 'day', name: 'Денна', start: '15:00', end: '23:00', days: [1, 2, 3, 4, 5, 6, 7], people: 2 },
  { id: 'night', name: 'Нічна', start: '23:00', end: '07:00', days: [1, 2, 3, 4, 5, 6, 7], people: 1 },
];
const kyivDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

async function shiftsDoc() {
  const d = await store.get(SHIFTS_DOC).catch(() => null);
  return d && Array.isArray(d.versions) && d.versions.length ? d : { versions: [{ from: '2000-01-01', shifts: DEFAULT_SHIFTS }] };
}
function cleanShifts(list) {
  if (!Array.isArray(list) || !list.length || list.length > 12) return null;
  const hm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const seen = new Set();
  const out = [];
  for (const s of list) {
    const name = String(s?.name || '').trim().slice(0, 40);
    let id = String(s?.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 's' + Math.random().toString(36).slice(2, 8);
    while (seen.has(id)) id += 'x';
    const days = [...new Set((s?.days || []).map(Number).filter((n) => n >= 1 && n <= 7))].sort();
    if (!name || !hm.test(s?.start) || !hm.test(s?.end) || s.start === s.end || !days.length) return null;
    const people = Math.max(0, Math.min(50, Math.round(+s.people || 0)));
    seen.add(id); out.push({ id, name, start: s.start, end: s.end, days, people });
  }
  return out;
}

// Compact payload: dictionaries for qualifications and lines, one array per call.
function pack(calls) {
  const qi = new Map(); const li = new Map();
  const idx = (m, v) => (v == null ? -1 : m.has(v) ? m.get(v) : (m.set(v, m.size), m.size - 1));
  // qlag: seconds from the end of the call to its first qualification (-1 unknown)
  const lag = (c) => (c.qset ? Math.max(0, Math.round((Date.parse(c.qset) - Date.parse(c.ts)) / 1000 - (c.dur || 0))) : -1);
  // id: HubSpot call id (every number on the page opens its calls in HubSpot); co: contact bits (-1 not checked)
  const rows = calls.map((c) => [Math.round(Date.parse(c.ts) / 1000), c.dir, c.st, idx(qi, c.q), c.dur ?? -1, idx(li, c.line), c.ph || '', c.own || '', lag(c),
    String(c.id), c.co ?? -1]);
  return { quals: [...qi.keys()], lines: [...li.keys()], rows };
}

export default async function handler(req, res) {
  let u = currentUser(req);
  if (!u) return json(res, 401, { code: 'unauthenticated', error: 'Увійдіть знову' });
  try {
    u = await withAccess(u);
    if (!u.manager) return json(res, 403, { code: 'forbidden', error: 'Моніторинг бачать Керівник, Адміністратор і Власник' });

    if (req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 403, { code: 'invalid_argument', error: 'origin' });
      const body = await readBody(req);
      // {details:{calls, deals}}: number, contact and company for the rows on screen, read live from HubSpot (not stored)
      if (body.details) {
        const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map((x) => String(x)).filter((x) => /^\d{1,20}$/.test(x)))].slice(0, 500);
        const c = ids(body.details.calls); const d = ids(body.details.deals);
        if (!hsToken()) return json(res, 200, cfg.mock() ? mockDetails(c, d) : { calls: {}, deals: {} });
        return json(res, 200, await details(c, d));
      }
      if (body.settings) {
        const st = body.settings; const cur = (await store.get(SETTINGS_DOC).catch(() => null)) || {};
        const next = { ...cur, by: u.id, at: new Date().toISOString() };
        if (Array.isArray(st.team)) next.team = [...new Set(st.team.map((x) => String(x).replace(/\D/g, '')).filter(Boolean))].slice(0, 300);
        if (st.erlang) {
          const e = st.erlang; const n = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
          next.erlang = { sl: n(e.sl, 50, 99, 80), sec: n(e.sec, 5, 300, 20), acw: n(e.acw, 0, 1800, 60), occ: n(e.occ, 50, 100, 85) };
        }
        await store.set(SETTINGS_DOC, next);
        return json(res, 200, { ok: true, settings: next });
      }
      const shifts = cleanShifts(body.shifts);
      if (!shifts) return json(res, 400, { code: 'invalid_argument', error: 'Перевірте зміни: назва, початок і кінець у форматі ГГ:ХХ, хоча б один день' });
      const doc = await shiftsDoc();
      const today = kyivDate();
      const versions = doc.versions.filter((v) => v.from < today);
      versions.push({ from: today, shifts, by: u.id, at: new Date().toISOString() });
      await store.set(SHIFTS_DOC, { versions: versions.slice(-60) });
      return json(res, 200, { ok: true, shifts: { versions } });
    }
    if (req.method !== 'GET') return json(res, 405, { code: 'invalid_argument', error: 'method' });

    const shifts = await shiftsDoc();
    const settings = (await store.get(SETTINGS_DOC).catch(() => null)) || {};
    const base = { now: new Date().toISOString(), days: DAYS, stages: STAGES, open: OPEN_STAGES, shifts, settings: { team: settings.team || [], erlang: { ...DEFAULT_ERLANG, ...(settings.erlang || {}) } }, portal: '44309071' };
    if (!hsToken()) {
      if (cfg.mock()) return json(res, 200, { ...base, ...mockSnapshot(), demo: true });
      return json(res, 200, { ...base, error: 'HUBSPOT_TOKEN не задано у Vercel', calls: pack([]), deals: [] });
    }
    const q = new URL(req.url, 'http://x').searchParams;
    // Qualification times are read from HubSpot history in the background: the page calls ?qual=1 until nothing is left.
    if (q.get('qual') === '1') return json(res, 200, await syncQualTimes(Date.now() + 25000));
    if (q.get('refresh') === '1') await kv.set('co_error', null); // a manual refresh tries the company check again (new token or scopes)
    const syncedAt = await kv.get('synced_at');
    const age = syncedAt ? Date.now() - Date.parse(syncedAt) : Infinity;
    let status = null;
    if (age > STALE_MS || (q.get('refresh') === '1' && age > 2 * 60 * 1000) || q.get('more') === '1') status = await sync();
    const [calls, deals, synced, lastErr, owners, qLeft, qErr, dErr, dco, coErr] = await Promise.all([readCalls(), kv.get('deals'), kv.get('synced_at'), kv.get('last_error'), kv.get('owners'), qualLeft(), kv.get('qual_error'), kv.get('deals_error'), kv.get('deal_co'), kv.get('co_error')]);
    const m = dco || {};
    return json(res, 200, {
      ...base, syncedAt: synced, calls: pack(calls), deals: (deals || []).map((d) => (m[d.id] ? { ...d, cob: m[d.id][0] } : d)), owners: owners || {}, coError: coErr || null,
      partial: !!status?.partial || !synced, busy: !!status?.busy,
      error: status && !status.ok ? status.error : null, lastError: lastErr || null, qualLeft: qLeft, qualError: qErr || null, dealsError: dErr || null,
    });
  } catch (e) {
    console.error('monitor', e);
    return json(res, 500, { code: 'unavailable', error: 'Сервер тимчасово недоступний' });
  }
}
