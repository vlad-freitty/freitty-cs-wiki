// Local test data for CS monitoring (npm run dev without HUBSPOT_TOKEN). Invented: no real calls, numbers or companies.
// Shapes follow HubSpot: phantom «missed» legs a second before an answered call, callbacks, Insta orders, follow-ups.
let cache = null;
// Invented contacts for local tests: numbers in the fictional 555-01xx range.
export function mockDetails(callIds, dealIds) {
  const N = ['Daniel Okafor', 'Maria Lopez', 'Harjit Sandhu', 'Oleh Kravets', 'Aisha Rahman', 'Tomas Novak', null];
  const C = ['NORTHLINE CARRIERS LLC', 'BLUE RIVER FREIGHT INC', 'ARC TRANSPORT LLC', null, 'KESTREL LOGISTICS LLC'];
  const one = (id) => { const k = Number(String(id).slice(-6)) || 0; const name = N[k % N.length]; const co = C[(k >> 1) % C.length];
    return { ph: '+1312555' + String(100 + (k % 100)).padStart(4, '0'), name, contact: k % 9 ? String(9e9 + k) : null, callerId: k % 9 ? null : 'WIRELESS CALLER', co: k % 9 ? co : null, coId: co && k % 9 ? String(7e9 + (k % 50)) : null }; };
  const out = { calls: {}, deals: {}, coDenied: false };
  callIds.forEach((id) => { out.calls[id] = one(id); }); dealIds.forEach((id) => { out.deals[id] = one(id); });
  return out;
}
export function mockSnapshot() {
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return cache.snap;
  let seed = 20261129;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (arr, w) => { let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
  const LINES = ['Google Ads FREITTY', 'Google Maps FREITTY Denver', 'Google Maps FREITTY Columbus', 'Google Maps FREITTY Greenville', 'Website Freitty', 'Walk In', 'LinkedIn', 'Google Maps Ads'];
  const Q = ['Deal', 'Shopping Around', 'Scout', 'Follow Up / Update', 'External Driver', 'Channel Transfer', 'Not Our Location', 'Service is Not Supported', 'Wrong Number', 'Robocalls / Silent', 'Partnership - Carrier', 'Looking For Job', 'Vendor / Seller', 'Qualified Interrupted', null];
  const QW = [16, 18, 6, 22, 7, 4, 5, 3, 4, 4, 2, 2, 1, 2, 4];
  const now = Date.now();
  const start = now - 92 * 864e5;
  const calls = []; let id = 1;
  const opAt = (t) => { const h = new Date(t).getUTCHours(); const pool = h >= 4 && h < 12 ? ['105', '106'] : h < 20 ? ['101', '102', '103'] : ['103', '104']; return pool[Math.floor(rnd() * pool.length)]; };
  const add = (t, dir, st, q, dur, line, ph) => { if (t > now) return; const own = st === 0 || dir === 0 ? opAt(t) : null; const lag = q ? (own === '104' ? 600 + rnd() * 5400 : 20 + rnd() * rnd() * 2400) : 0; calls.push({ id: String(id++), ts: new Date(t).toISOString(), dir, st, q, dur, line, ph, own, qlag: q && q !== 'Missed Call' ? Math.round(lag) : -1 }); };
  // Hourly inbound intensity by UTC hour: Chicago business day (14–24 UTC) is busiest.
  const HOURLY = [3, 2, 1.5, 1, .6, .4, .3, .3, .4, .6, .9, 1.2, 2, 3.5, 6, 8, 9, 9.5, 9, 8.5, 8, 7, 6, 4.5];
  const people = Array.from({ length: 2600 }, (_, i) => 'm' + i.toString(36) + Math.floor(rnd() * 1e6).toString(36));
  for (let day = start - (start % 864e5); day < now; day += 864e5) {
    const dow = new Date(day).getUTCDay();
    const k = dow === 0 ? .35 : dow === 6 ? .55 : 1;
    for (let h = 0; h < 24; h++) {
      const n = Math.round(HOURLY[h] * k * (0.7 + rnd() * 0.6));
      for (let i = 0; i < n; i++) {
        const t = day + h * 3600e3 + Math.floor(rnd() * 3600e3);
        const ph = rnd() < .03 ? '' : people[Math.floor(rnd() * rnd() * people.length)];
        const line = pick(LINES, [30, 9, 6, 6, 14, 8, 3, 8]);
        // Night (UTC 4–12) is thinly staffed: more missed calls.
        const missP = h >= 4 && h <= 12 ? .22 : h >= 14 && h <= 17 ? .1 : .06;
        if (rnd() < missP) {
          add(t, 1, rnd() < .6 ? 1 : 2, 'Missed Call', null, line, ph);
          const r = rnd();
          if (r < .55) add(t + (60 + rnd() * 480) * 1000, 0, 0, pick(Q, QW), Math.round(30 + rnd() * 240), line, ph);          // callback within 10 min
          else if (r < .75) add(t + (900 + rnd() * 7200) * 1000, 0, 0, pick(Q, QW), Math.round(30 + rnd() * 200), line, ph);  // late callback
          else if (r < .85) add(t + (120 + rnd() * 1200) * 1000, 1, 0, pick(Q, QW), Math.round(40 + rnd() * 200), line, ph);  // client got through himself
        } else {
          if (rnd() < .18) add(t - 1000 - rnd() * 3000, 1, 2, 'Missed Call', null, line, ph); // routing leg: not a real miss
          const q = now - t < 45 * 60e3 && rnd() < .5 ? null : pick(Q, QW);
          const dur = q === 'Robocalls / Silent' ? Math.round(5 + rnd() * 20) : Math.round(25 + rnd() * rnd() * 600);
          add(t, 1, 0, q, dur, line, ph);
        }
        if (rnd() < .25) add(t + (1800 + rnd() * 20000) * 1000, 0, rnd() < .3 ? 3 : 0, rnd() < .3 ? 'No Answer' : pick(Q, QW), Math.round(20 + rnd() * 180), line, ph);
      }
    }
  }
  // Orders: FREITTY Hub Orders, created over 8 weeks; most arrive within a day, some get stuck.
  const ST = { NEW: '1368516779', INSTA: '1406172998', ACC: '1368516780', ARR: '1368516781', PROG: '1368516782', PROC: '1368516783', CLOSED: '1368516784', PAID: '1369952597', CANC: '1369952598', CANCUS: '1368516785' };
  const LOCS = ['Markham, IL', 'Denver, CO', 'Stockton, CA', 'Columbus, OH', 'Greenville, SC', 'Portland, OR', 'Reno, NV', 'Dallas, TX'];
  const LOCW = [30, 18, 14, 10, 9, 6, 4, 3]; const LOCWIN = [.82, .7, .77, .6, .74, .5, .66, .8];
  const CO = ['NORTHLINE CARRIERS LLC', 'BLUE RIVER FREIGHT INC', 'ARC TRANSPORT LLC', 'MIDWAY HAULING INC', 'KESTREL LOGISTICS LLC', 'PRAIRIE ROAD INC', 'SUMMIT DRAYAGE LLC', 'IRONWOOD EXPRESS INC', 'GRANITE LANE LLC', 'OAKMONT CARRIERS INC'];
  const deals = []; let n = 11000;
  for (let t = start; t < now; t += (40 + rnd() * 80) * 60e3) {
    const insta = rnd() < .22; const own = !insta && rnd() < .7;
    const ph = people[Math.floor(rnd() * people.length)];
    const num = (insta ? 'FR00' : 'F00') + (n++);
    const li2 = LOCS.indexOf(pick(LOCS, LOCW)); const oid = own ? opAt(t) : null;
    const d = { id: String(5e10 + n), co: CO[Math.floor(rnd() * CO.length)], num, own, oid, insta, cr: new Date(t).toISOString(), ent: {}, ex: {}, loc: LOCS[li2], amt: Math.round(20 + rnd() * rnd() * 400), why: null };
    const first = insta ? ST.INSTA : ST.NEW;
    d.ent[first] = d.cr;
    const age = now - t;
    const toAcc = (0.2 + rnd() * rnd() * 30) * 3600e3; const toArr = (0.5 + rnd() * rnd() * 40) * 3600e3;
    if (age > toAcc && rnd() < .93) {
      d.ex[first] = new Date(t + toAcc).toISOString(); d.ent[ST.ACC] = d.ex[first];
      const winP = LOCWIN[li2] * (oid === '104' ? .8 : oid === '101' ? 1.1 : 1);
      if (age > toAcc + toArr && rnd() < winP) {
        const ta = t + toAcc + toArr; d.ex[ST.ACC] = new Date(ta).toISOString(); d.ent[ST.ARR] = d.ex[ST.ACC];
        const steps = [[ST.PROG, 2], [ST.PROC, 6], [ST.CLOSED, 20], [ST.PAID, 30]]; let tt = ta; d.st = ST.ARR;
        for (const [stg, hrs] of steps) { tt += (0.5 + rnd() * hrs) * 3600e3; if (tt > now) break; d.ent[stg] = new Date(tt).toISOString(); d.st = stg; }
      } else if (age > toAcc + 6 * 3600e3) { const c = rnd() < .5 ? ST.CANC : ST.CANCUS; d.st = c; d.ent[c] = new Date(t + toAcc + 6 * 3600e3).toISOString(); d.why = rnd() < .3 ? pick(['Client found another location', 'Price', 'No show', 'Duplicate'], [3, 3, 2, 1]) : null; }
      else d.st = ST.ACC;
    } else if (age > 10 * 864e5 && rnd() < .8) { d.st = ST.CANC; d.ent[ST.CANC] = new Date(t + 864e5).toISOString(); } else d.st = first;
    if (!own || insta) {
      d.ph = [ph];
      const r = rnd();
      if (r < .7) add(t + (5 + rnd() * 50) * 60e3, 0, 0, 'Follow Up / Update', Math.round(40 + rnd() * 200), 'Google Ads FREITTY', ph);
      else if (r < .85) add(t + (70 + rnd() * 300) * 60e3, 0, 0, 'Follow Up / Update', Math.round(40 + rnd() * 200), 'Google Ads FREITTY', ph);
    }
    deals.push(d);
  }
  calls.sort((a, b) => (a.ts < b.ts ? -1 : 1));
  const qi = new Map(); const li = new Map();
  const idx = (m, v) => (v == null ? -1 : m.has(v) ? m.get(v) : (m.set(v, m.size), m.size - 1));
  // ids for HubSpot links; contact checks for deal / channel transfer / follow-up calls (bits: 1 contact, 2 company, 4 name)
  const coQ = /deal|channel|follow/i;
  const rows = calls.map((c, i) => { const chk = c.st === 0 && coQ.test(c.q || ''); const r2 = rnd();
    return [Math.round(Date.parse(c.ts) / 1000), c.dir, c.st, idx(qi, c.q), c.dur ?? -1, idx(li, c.line), c.ph || '', c.own || '', c.qlag ?? -1,
      String(1.2e11 + i), chk ? (r2 < .06 ? 0 : r2 < .16 ? 5 : r2 < .2 ? 3 : 7) : -1]; });
  deals.forEach((d) => { d.cob = rnd() < .08 ? 0 : 2; });
  const owners = { 101: { n: 'Оператор А' }, 102: { n: 'Оператор Б' }, 103: { n: 'Оператор В' }, 104: { n: 'Оператор Г' }, 105: { n: 'Оператор Д' }, 106: { n: 'Оператор Е', off: true } };
  const snap = { syncedAt: new Date(now - 7 * 60e3).toISOString(), calls: { quals: [...qi.keys()], lines: [...li.keys()], rows }, deals, owners, partial: false };
  cache = { at: Date.now(), snap };
  return snap;
}
