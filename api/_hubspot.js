// CS monitoring: pulls calls and orders from HubSpot into Neon and serves a compact snapshot to the page.
// HubSpot is the single source (decision 2026-11-29): Dialpad calls with `call_qualification`, deals in «FREITTY Hub Orders».
// Client phone numbers never leave the server: they are replaced by a keyed hash (POL-02), enough to match a missed call
// with its callback and to count unique callers.
import crypto from 'node:crypto';
import { rawSql, cfg } from './_lib.js';

const env = (k) => (process.env[k] || '').trim();
export const hsToken = () => env('HUBSPOT_TOKEN');
const API = 'https://api.hubapi.com';
export const DAYS = 92;                 // history kept and shown: 13 weeks (3 months)
export const STALE_MS = 30 * 60 * 1000; // refresh when the snapshot is older than 30 minutes
const BUDGET_MS = 45 * 1000;            // one request never syncs longer than this (Vercel limit 60 s): calls 25 s, orders to 38 s, phones to 45 s
export const PIPELINE = '904454955';    // FREITTY Hub Orders
// Stages before «Arrived To Hub» are monitored; after it the order belongs to the hub and payments.
export const STAGES = {
  '1368516779': 'New Order', '1406172998': 'Insta', '1368516780': 'Accepted', '1368516781': 'Arrived To Hub',
  '1368516782': 'In Progress', '1368516783': 'Processed', '1368516784': 'Closed', '1369952597': 'Paid',
  '1368516785': 'Cancelled By Us', '1369952598': 'Customer Cancelled',
};
export const OPEN_STAGES = ['1368516779', '1406172998', '1368516780'];
const ARRIVED = '1368516781';
const STATUS = { COMPLETED: 0, MISSED: 1, CANCELED: 2, NO_ANSWER: 3, BUSY: 3, FAILED: 3 };

/* ---------------- phone hash ---------------- */
let hkey = null;
function phoneKey() {
  if (!hkey) {
    const s = env('SESSION_SECRET') || env('AZURE_CLIENT_SECRET') || (cfg.mock() ? 'local-test-secret' : '');
    if (!s) throw new Error('SESSION_SECRET or AZURE_CLIENT_SECRET is not set');
    hkey = crypto.createHmac('sha256', s).update('freitty-cs-wiki/phone/v1').digest();
  }
  return hkey;
}
export function phoneHash(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(-10);
  if (d.length < 10) return '';
  return crypto.createHmac('sha256', phoneKey()).update(d).digest('base64url').slice(0, 10);
}

/* ---------------- storage: Neon, or memory for local tests ---------------- */
const mem = { calls: new Map(), kv: new Map() };
let ready = null;
async function db(text, params) { return rawSql(text, params); }
async function ensure() {
  if (ready) return ready;
  ready = (async () => {
    const r = await db(`CREATE TABLE IF NOT EXISTS mon_calls (id bigint PRIMARY KEY, ts timestamptz NOT NULL, dir smallint NOT NULL,
      st smallint NOT NULL, q text, dur integer, line text, ph text)`);
    if (r === null) return;
    await db(`ALTER TABLE mon_calls ADD COLUMN IF NOT EXISTS own text`);
    // qset: when the qualification was first filled in (from HubSpot property history); qchk: history already read
    await db(`ALTER TABLE mon_calls ADD COLUMN IF NOT EXISTS qset timestamptz`);
    await db(`ALTER TABLE mon_calls ADD COLUMN IF NOT EXISTS qchk smallint NOT NULL DEFAULT 0`);
    // co: what the call's contact has in HubSpot, bits 1 contact, 2 company, 4 name (null: not checked); cochk: when checked
    await db(`ALTER TABLE mon_calls ADD COLUMN IF NOT EXISTS co smallint`);
    await db(`ALTER TABLE mon_calls ADD COLUMN IF NOT EXISTS cochk timestamptz`);
    await db(`CREATE INDEX IF NOT EXISTS mon_calls_ts ON mon_calls (ts)`);
    await db(`CREATE TABLE IF NOT EXISTS mon_kv (k text PRIMARY KEY, v jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now())`);
  })();
  return ready;
}
export const kv = {
  async get(k) {
    await ensure();
    const r = await db(`SELECT v FROM mon_kv WHERE k = $1`, [k]);
    if (r === null) return mem.kv.has(k) ? structuredClone(mem.kv.get(k)) : null;
    return r[0] ? r[0].v : null;
  },
  async set(k, v) {
    await ensure();
    const r = await db(`INSERT INTO mon_kv (k, v, at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, at = now()`, [k, JSON.stringify(v)]);
    if (r === null) mem.kv.set(k, structuredClone(v));
  },
  // Take the sync lock unless someone took it less than 90 s ago. Returns true when this request may sync.
  async lock() {
    await ensure();
    const now = Date.now();
    const r = await db(`INSERT INTO mon_kv (k, v, at) VALUES ('lock', $1::jsonb, now())
      ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, at = now() WHERE mon_kv.at < now() - interval '90 seconds' RETURNING k`, [JSON.stringify(now)]);
    if (r === null) { const t = mem.kv.get('lock') || 0; if (now - t < 90000) return false; mem.kv.set('lock', now); return true; }
    return r.length > 0;
  },
  async lockQ() {
    const r = await db(`INSERT INTO mon_kv (k, v, at) VALUES ('qlock', '1'::jsonb, now())
      ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, at = now() WHERE mon_kv.at < now() - interval '60 seconds' RETURNING k`, []);
    return r === null ? true : r.length > 0;
  },
  async unlockQ() { await db(`DELETE FROM mon_kv WHERE k = 'qlock'`, []); },
  async unlock() {
    const r = await db(`DELETE FROM mon_kv WHERE k = 'lock'`, []);
    if (r === null) mem.kv.delete('lock');
  },
};
async function upsertCalls(rows) {
  if (!rows.length) return;
  await ensure();
  const cols = [[], [], [], [], [], [], [], [], []];
  rows.forEach((c) => [c.id, c.ts, c.dir, c.st, c.q, c.dur, c.line, c.ph, c.own].forEach((v, i) => cols[i].push(v)));
  const r = await db(`INSERT INTO mon_calls (id, ts, dir, st, q, dur, line, ph, own)
    SELECT * FROM unnest($1::bigint[], $2::timestamptz[], $3::smallint[], $4::smallint[], $5::text[], $6::integer[], $7::text[], $8::text[], $9::text[])
    ON CONFLICT (id) DO UPDATE SET ts = EXCLUDED.ts, dir = EXCLUDED.dir, st = EXCLUDED.st, q = EXCLUDED.q, dur = EXCLUDED.dur, line = EXCLUDED.line, ph = EXCLUDED.ph, own = EXCLUDED.own,
      qchk = CASE WHEN mon_calls.q IS DISTINCT FROM EXCLUDED.q THEN 0 ELSE mon_calls.qchk END`, cols);
  if (r === null) rows.forEach((c) => mem.calls.set(String(c.id), c));
}
export async function readCalls() {
  await ensure();
  const since = new Date(Date.now() - DAYS * 864e5).toISOString();
  const r = await db(`SELECT id::text AS id, ts, dir, st, q, dur, line, ph, own, qset, co FROM mon_calls WHERE ts >= $1 ORDER BY ts`, [since]);
  if (r === null) return [...mem.calls.values()].filter((c) => c.ts >= since).sort((a, b) => (a.ts < b.ts ? -1 : 1));
  return r.map((c) => ({ ...c, ts: new Date(c.ts).toISOString(), qset: c.qset ? new Date(c.qset).toISOString() : null }));
}
async function pruneCalls() {
  const before = new Date(Date.now() - (DAYS + 7) * 864e5).toISOString();
  const r = await db(`DELETE FROM mon_calls WHERE ts < $1`, [before]);
  if (r === null) for (const [k, c] of mem.calls) if (c.ts < before) mem.calls.delete(k);
}

/* ---------------- HubSpot API ---------------- */
let lastSearch = 0;
async function hs(method, path, body, attempt = 0) {
  if (path.includes('/search')) { // search endpoints: at most 5 requests a second per account
    const wait = lastSearch + 220 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastSearch = Date.now();
  }
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + hsToken(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429 && attempt < 4) { await new Promise((res) => setTimeout(res, 1100 * (attempt + 1))); return hs(method, path, body, attempt + 1); }
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const e = new Error(`HubSpot ${r.status} ${path}: ${t.slice(0, 300)}`); e.status = r.status; throw e;
  }
  return r.json();
}
const CALL_PROPS = ['hs_timestamp', 'hs_lastmodifieddate', 'hs_call_direction', 'hs_call_status', 'hs_call_duration', 'call_qualification',
  'dialpad_shared_line_name', 'hs_call_from_number', 'hs_call_to_number', 'hubspot_owner_id'];
function compactCall(o) {
  const p = o.properties || {};
  const dir = p.hs_call_direction === 'OUTBOUND' ? 0 : 1;
  return {
    id: String(o.id), ts: new Date(p.hs_timestamp || o.createdAt).toISOString(), dir,
    st: STATUS[p.hs_call_status] ?? 3, q: (p.call_qualification || '').trim() || null,
    dur: p.hs_call_duration ? Math.round(+p.hs_call_duration / 1000) : null,
    line: (p.dialpad_shared_line_name || '').trim() || null,
    ph: phoneHash(dir ? p.hs_call_from_number : p.hs_call_to_number) || null,
    own: p.hubspot_owner_id || null, // who answered an inbound call or dialled an outbound one
  };
}

// Calls: one cursor on «last modified», ascending. The first run back-fills 8 weeks, later runs take only what changed.
// Search returns at most 10 000 results per query, so the query restarts from the newest cursor before that.
async function syncCalls(deadline) {
  const floor = Date.now() - DAYS * 864e5;
  let cursor = Math.max(+(await kv.get('calls_cursor')) || 0, floor) - 5 * 60 * 1000; // 5 min overlap: late writes in HubSpot
  let after = 0; let total = 0;
  while (Date.now() < deadline) {
    const body = {
      filterGroups: [{ filters: [
        { propertyName: 'hs_lastmodifieddate', operator: 'GTE', value: String(cursor) },
        { propertyName: 'hs_timestamp', operator: 'GTE', value: String(floor) },
      ] }],
      sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'ASCENDING' }],
      properties: CALL_PROPS, limit: 200, ...(after ? { after: String(after) } : {}),
    };
    const j = await hs('POST', '/crm/v3/objects/calls/search', body);
    const res = j.results || [];
    await upsertCalls(res.map(compactCall));
    total += res.length;
    const lastMod = res.length ? Date.parse(res[res.length - 1].properties.hs_lastmodifieddate) : cursor;
    const next = j.paging?.next?.after;
    if (!next) { await kv.set('calls_cursor', Math.max(lastMod, cursor)); return { done: true, total }; }
    if (+next >= 9800) { cursor = lastMod; after = 0; await kv.set('calls_cursor', cursor); }
    else after = +next;
  }
  return { done: false, total };
}

const DEAL_PROPS = ['dealname', 'dealstage', 'createdate', 'hubspot_owner_id', 'amount', 'location', 'cancellation_reason',
  ...Object.keys(STAGES).map((s) => 'hs_v2_date_entered_' + s), ...OPEN_STAGES.map((s) => 'hs_v2_date_exited_' + s)];
async function searchDeals(filters, deadline) {
  const out = []; let after = 0;
  do {
    if (Date.now() > deadline) { const e = new Error('orders: time limit'); e.timeout = true; throw e; }
    const j = await hs('POST', '/crm/v3/objects/deals/search', { filterGroups: [{ filters }], properties: DEAL_PROPS, limit: 200, ...(after ? { after: String(after) } : {}) });
    out.push(...(j.results || []));
    after = j.paging?.next?.after ? +j.paging.next.after : 0;
  } while (after && after < 9800);
  return out;
}
// Order number and company from the deal name «COMPANY | F0011186». FR numbers are Insta orders.
function dealInfo(o) {
  const p = o.properties || {};
  const name = String(p.dealname || '');
  const i = name.lastIndexOf('|');
  const co = (i >= 0 ? name.slice(0, i) : name).trim();
  const num = (i >= 0 ? name.slice(i + 1) : '').trim();
  const ent = {}; const ex = {};
  for (const s of Object.keys(STAGES)) if (p['hs_v2_date_entered_' + s]) ent[s] = p['hs_v2_date_entered_' + s];
  for (const s of OPEN_STAGES) if (p['hs_v2_date_exited_' + s]) ex[s] = p['hs_v2_date_exited_' + s];
  // «TFP Stockton, CA» and «Stockton, CA» are one location
  const loc = String(p.location || '').replace(/^TFP\s+/i, '').trim() || null;
  return { id: String(o.id), co, num, st: p.dealstage, cr: p.createdate, own: !!p.hubspot_owner_id, oid: p.hubspot_owner_id || null,
    insta: /^FR/i.test(num) || p.dealstage === '1406172998', ent, ex, amt: p.amount ? +p.amount : null, loc, why: (p.cancellation_reason || '').trim() || null };
}
const isTest = (d) => /\btest\b/i.test(d.co) || /\btest\b/i.test(d.num);

// Phones of the contacts on client-created orders (no owner, or Insta): the follow-up is an outbound call to them.
async function contactPhones(dealIds, known, deadline) {
  const need = dealIds.filter((id) => !known[id]);
  for (let i = 0; i < need.length; i += 100) {
    if (Date.now() > deadline) return false;
    const part = need.slice(i, i + 100);
    const a = await hs('POST', '/crm/v4/associations/deals/contacts/batch/read', { inputs: part.map((id) => ({ id })) });
    const byDeal = {}; const cids = new Set();
    (a.results || []).forEach((r) => { byDeal[r.from.id] = (r.to || []).map((t) => String(t.toObjectId)); byDeal[r.from.id].forEach((c) => cids.add(c)); });
    const phones = {};
    const ids = [...cids];
    for (let k = 0; k < ids.length; k += 100) {
      const c = await hs('POST', '/crm/v3/objects/contacts/batch/read', { properties: ['phone', 'mobilephone'], inputs: ids.slice(k, k + 100).map((id) => ({ id })) });
      (c.results || []).forEach((x) => { phones[x.id] = [x.properties?.phone, x.properties?.mobilephone].map(phoneHash).filter(Boolean); });
    }
    part.forEach((id) => { known[id] = [...new Set((byDeal[id] || []).flatMap((c) => phones[c] || []))]; });
    await kv.set('deal_phones', known); // keep progress: a request cut off by the time limit loses nothing
  }
  return true;
}

// When was each call qualified: the first non-empty value in the property history of call_qualification.
// Batch read with history takes 50 records; newest calls first, so the page fills from today backwards.
export async function qualLeft() {
  const r = await db(`SELECT count(*)::int AS n FROM mon_calls WHERE q IS NOT NULL AND qchk = 0 AND q <> 'Missed Call'`, []);
  if (r === null) return 0;
  return r[0].n + (await coLeft());
}

/* ---------------- company and name on the contact ----------------
   Calls qualified as a deal, a channel transfer or a follow-up must sit on a contact that has a name and a company,
   and every order must have a company. Checked in the background; links that are still missing are re-checked for a week. */
const CO_Q = `q ~* '(deal|channel|transfer|follow|^ct$|^fu)'`;
const CO_CALLS = `st = 0 AND ${CO_Q} AND ts >= now() - interval '${DAYS} days'
  AND (cochk IS NULL OR (co IS DISTINCT FROM 7 AND ts > now() - interval '7 days' AND cochk < now() - interval '3 hours'))`;
const dealCoDue = (d, m, now) => { const x = m[d.id]; if (!x) return true; return !(x[0] & 2) && now - Date.parse(d.cr) < 7 * 864e5 && now - x[1] > 3 * 3600e3; };
async function coLeft() {
  if (await kv.get('co_error')) return 0; // no access: nothing to wait for
  const r = await db(`SELECT count(*)::int AS n FROM mon_calls WHERE ${CO_CALLS}`, []);
  if (r === null) return 0;
  const deals = (await kv.get('deals')) || []; const m = (await kv.get('deal_co')) || {}; const now = Date.now();
  return r[0].n + deals.filter((d) => dealCoDue(d, m, now)).length;
}
async function assoc(from, to, ids) {
  const j = await hs('POST', `/crm/v4/associations/${from}/${to}/batch/read`, { inputs: ids.map((id) => ({ id: String(id) })) });
  const out = {}; (j.results || []).forEach((r) => { out[String(r.from.id)] = (r.to || []).map((t) => String(t.toObjectId)); });
  return out;
}
// Number, contact and company for the rows a manager opens on the page. Read live from HubSpot and returned to that
// request only: nothing is written to the wiki database (POL-02), the page shows what HubSpot already shows.
export async function details(callIds, dealIds) {
  const out = { calls: {}, deals: {}, coDenied: false };
  const chunks = (a) => { const r = []; for (let i = 0; i < a.length; i += 100) r.push(a.slice(i, i + 100)); return r; };
  const soft = async (f) => { try { return await f(); } catch (e) { if (e.status === 403) { out.coDenied = true; return {}; } throw e; } };
  const callC = {}; const dealC = {}; const dealCo = {};
  for (const part of chunks(callIds)) {
    const j = await hs('POST', '/crm/v3/objects/calls/batch/read', { properties: ['hs_call_from_number', 'hs_call_to_number', 'hs_call_direction', 'hs_call_title'], inputs: part.map((id) => ({ id })) });
    (j.results || []).forEach((o) => {
      const p = o.properties || {}; const inb = p.hs_call_direction !== 'OUTBOUND';
      // Dialpad puts the caller ID in the title: «Missed call from Bharat Joshi»
      const t = String(p.hs_call_title || '').replace(/^(missed call( with voicemail)?|incoming call|outgoing call|call)\s+(from|to|with)\s+/i, '').trim();
      out.calls[o.id] = { ph: (inb ? p.hs_call_from_number : p.hs_call_to_number) || null, callerId: t && !/^[+\d\s().-]+$/.test(t) ? t.slice(0, 80) : null };
    });
    Object.assign(callC, await assoc('calls', 'contacts', part));
  }
  for (const part of chunks(dealIds)) {
    Object.assign(dealC, await assoc('deals', 'contacts', part));
    if (!out.coDenied) Object.assign(dealCo, await soft(() => assoc('deals', 'companies', part)));
  }
  const contactIds = [...new Set([...Object.values(callC), ...Object.values(dealC)].flat())];
  const contacts = {}; const contactCo = {};
  for (const part of chunks(contactIds)) {
    const c = await hs('POST', '/crm/v3/objects/contacts/batch/read', { properties: ['firstname', 'lastname', 'phone', 'mobilephone'], inputs: part.map((id) => ({ id })) });
    (c.results || []).forEach((x) => { const p = x.properties || {}; contacts[x.id] = { name: [p.firstname, p.lastname].map((v) => String(v || '').trim()).filter(Boolean).join(' ') || null, ph: p.phone || p.mobilephone || null }; });
    if (!out.coDenied) Object.assign(contactCo, await soft(() => assoc('contacts', 'companies', part)));
  }
  const coName = {};
  const coIds = [...new Set([...Object.values(contactCo), ...Object.values(dealCo)].flat())];
  for (const part of chunks(coIds)) {
    if (out.coDenied) break;
    const c = await soft(() => hs('POST', '/crm/v3/objects/companies/batch/read', { properties: ['name'], inputs: part.map((id) => ({ id })) }));
    (c.results || []).forEach((x) => { coName[x.id] = String(x.properties?.name || '').trim() || '(без назви)'; });
  }
  // several contacts on one record: the first one that has a name
  const pick = (ids) => { const l = (ids || []).map((id) => ({ id, ...(contacts[id] || {}) })); return l.find((x) => x.name) || l[0] || null; };
  const firstCo = (ids) => (ids || []).find((id) => coName[id]) || null;
  for (const [id, v] of Object.entries(out.calls)) {
    const c = pick(callC[id]); const co = c ? firstCo(contactCo[c.id]) : null;
    Object.assign(v, { contact: c?.id || null, name: c?.name || null, ph: v.ph || c?.ph || null, co: co ? coName[co] : null, coId: co });
  }
  for (const id of dealIds) {
    const c = pick(dealC[id]); const co = firstCo(dealCo[id]) || (c ? firstCo(contactCo[c.id]) : null);
    out.deals[id] = { contact: c?.id || null, name: c?.name || null, ph: c?.ph || null, co: co ? coName[co] : null, coId: co };
  }
  return out;
}

async function syncCompanies(deadline) {
  if (await kv.get('co_error')) return;
  try {
    for (let round = 0; round < 30 && Date.now() < deadline; round++) {
      const rows = await db(`SELECT id::text AS id FROM mon_calls WHERE ${CO_CALLS} ORDER BY ts DESC LIMIT 100`, []);
      if (rows === null || !rows.length) break;
      const ids = rows.map((r) => r.id);
      const cc = await assoc('calls', 'contacts', ids);
      const cids = [...new Set(Object.values(cc).flat())];
      const named = {}; const coOf = {};
      for (let k = 0; k < cids.length; k += 100) {
        const part = cids.slice(k, k + 100);
        const c = await hs('POST', '/crm/v3/objects/contacts/batch/read', { properties: ['firstname', 'lastname'], inputs: part.map((id) => ({ id })) });
        (c.results || []).forEach((x) => { named[x.id] = !!(String(x.properties?.firstname || '').trim() || String(x.properties?.lastname || '').trim()); });
        Object.assign(coOf, await assoc('contacts', 'companies', part));
      }
      const bits = ids.map((id) => (cc[id] || []).reduce((b, c) => b | 1 | ((coOf[c] || []).length ? 2 : 0) | (named[c] ? 4 : 0), 0));
      await db(`UPDATE mon_calls m SET co = u.co, cochk = now() FROM unnest($1::bigint[], $2::smallint[]) AS u(id, co) WHERE m.id = u.id`, [ids, bits]);
    }
    const deals = (await kv.get('deals')) || []; const m = (await kv.get('deal_co')) || {}; const now = Date.now();
    const due = deals.filter((d) => dealCoDue(d, m, now)).map((d) => d.id);
    for (let k = 0; k < due.length && Date.now() < deadline; k += 100) {
      const part = due.slice(k, k + 100);
      const dc = await assoc('deals', 'companies', part);
      part.forEach((id) => { m[id] = [(dc[id] || []).length ? 2 : 0, Date.now()]; });
      await kv.set('deal_co', m);
    }
    const keep = {}; deals.forEach((d) => { if (m[d.id]) keep[d.id] = m[d.id]; }); await kv.set('deal_co', keep);
  } catch (e) {
    // Missing scope (companies read): remember it and stop asking until the next manual refresh
    if (e.status === 403) await kv.set('co_error', { at: new Date().toISOString(), msg: 'У токена HubSpot немає права читати компанії (crm.objects.companies.read). Додайте його в Private App і натисніть «Оновити».' });
    else throw e;
  }
}
export async function syncQualTimes(deadline) {
  await ensure();
  if (!(await kv.lockQ())) return { busy: true };
  try {
  await db(`UPDATE mon_calls SET qchk = 1 WHERE qchk = 0 AND (q IS NULL OR q = 'Missed Call') AND ts < now() - interval '1 day'`, []);
  for (let round = 0; round < 60 && Date.now() < deadline; round++) {
    const rows = await db(`SELECT id::text AS id FROM mon_calls WHERE q IS NOT NULL AND qchk = 0 AND q <> 'Missed Call' ORDER BY ts DESC LIMIT 50`, []);
    if (rows === null || !rows.length) break;
    const j = await hs('POST', '/crm/v3/objects/calls/batch/read', { inputs: rows.map((r) => ({ id: r.id })), properties: ['call_qualification'], propertiesWithHistory: ['call_qualification'] });
    const set = {};
    (j.results || []).forEach((o) => {
      const h = (o.propertiesWithHistory?.call_qualification || []).filter((x) => String(x.value || '').trim()).map((x) => Date.parse(x.timestamp)).filter(Boolean);
      set[o.id] = h.length ? new Date(Math.min(...h)).toISOString() : null;
    });
    const ids = rows.map((r) => r.id);
    await db(`UPDATE mon_calls m SET qset = u.qset, qchk = 1 FROM unnest($1::bigint[], $2::timestamptz[]) AS u(id, qset) WHERE m.id = u.id`, [ids, ids.map((id) => set[id] || null)]);
  }
  await syncCompanies(deadline);
  await kv.set('qual_error', null);
  return { left: await qualLeft() };
  } catch (e) {
    console.error('monitor qual times', e);
    await kv.set('qual_error', { at: new Date().toISOString(), msg: String(e.message || e).slice(0, 300) });
    return { error: true, left: await qualLeft().catch(() => 0) };
  } finally { await kv.unlockQ().catch(() => {}); }
}

// Operator names (HubSpot owners), refreshed once a day. Needs the owners read scope; without it the page shows owner ids.
async function syncOwners() {
  const at = await kv.get('owners_at');
  if (at && Date.now() - Date.parse(at) < 864e5) return;
  const out = {};
  for (const archived of [false, true]) {
    let after = '';
    do {
      const j = await hs('GET', `/crm/v3/owners?limit=100&archived=${archived}${after ? '&after=' + after : ''}`);
      (j.results || []).forEach((o) => { out[String(o.id)] = { n: [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || String(o.id), off: archived }; });
      after = j.paging?.next?.after || '';
    } while (after);
  }
  await kv.set('owners', out); await kv.set('owners_at', new Date().toISOString());
}

async function syncDeals(deadline, phonesDeadline) {
  const since = String(Date.now() - DAYS * 864e5);
  const [open, recent] = await Promise.all([
    searchDeals([{ propertyName: 'pipeline', operator: 'EQ', value: PIPELINE }, { propertyName: 'dealstage', operator: 'IN', values: OPEN_STAGES }], deadline),
    searchDeals([{ propertyName: 'pipeline', operator: 'EQ', value: PIPELINE }, { propertyName: 'createdate', operator: 'GTE', value: since }], deadline),
  ]);
  const byId = new Map();
  [...recent, ...open].forEach((o) => byId.set(String(o.id), dealInfo(o)));
  const deals = [...byId.values()].filter((d) => !isTest(d));
  // Save the orders first (amounts, locations, stages), then fill in contact phones with the time that is left.
  const phones = (await kv.get('deal_phones')) || {};
  const client = deals.filter((d) => !d.own || d.insta).map((d) => d.id);
  const attach = () => deals.forEach((d) => { if (phones[d.id]) d.ph = phones[d.id]; });
  attach(); await kv.set('deals', deals); await kv.set('deals_at', new Date().toISOString());
  const done = await contactPhones(client, phones, phonesDeadline);
  if (done) { const keep = {}; client.forEach((id) => { keep[id] = phones[id] || []; }); await kv.set('deal_phones', keep); }
  attach(); await kv.set('deals', deals);
}

// Brings the snapshot up to date. Returns {ok, partial, error}.
export async function sync() {
  if (!hsToken()) return { ok: false, error: 'HUBSPOT_TOKEN is not set' };
  if (!(await kv.lock())) return { ok: true, busy: true };
  const deadline = Date.now() + BUDGET_MS;
  try {
    // Schema 2 adds the operator to each call and 13 weeks of history: fetch everything once more.
    const schema = (await kv.get('schema')) || 1;
    if (schema < 2) { await kv.set('calls_cursor', 0); await kv.set('synced_at', null); }
    if (schema < 3) { await kv.set('synced_at', null); await kv.set('schema', 3); } // schema 3: orders carry every stage, amount and location
    try { await syncOwners(); } catch (e) { console.error('monitor owners', e.message); await kv.set('owners_error', String(e.message).slice(0, 200)); }
    const t0 = Date.now();
    const c = await syncCalls(t0 + 25000);
    let dealsOk = false;
    try { await syncDeals(t0 + 38000, deadline); dealsOk = true; await kv.set('deals_error', null); }
    catch (e) { if (!e.timeout) throw e; await kv.set('deals_error', { at: new Date().toISOString(), msg: 'Ордери не встигли завантажитись, дотягну наступним оновленням' }); }
    if (c.done && dealsOk) { await kv.set('synced_at', new Date().toISOString()); await pruneCalls(); await kv.set('last_error', null); }
    else await kv.set('partial_at', new Date().toISOString());
    return { ok: true, partial: !(c.done && dealsOk), calls: c.total };
  } catch (e) {
    console.error('monitor sync', e);
    await kv.set('last_error', { at: new Date().toISOString(), msg: String(e.message || e).slice(0, 400) });
    return { ok: false, error: e.status === 401 || e.status === 403 ? 'HubSpot відмовив у доступі: перевірте HUBSPOT_TOKEN і його права' : 'Не вдалося оновити дані з HubSpot' };
  } finally {
    await kv.unlock().catch(() => {});
  }
}
export { ARRIVED };
