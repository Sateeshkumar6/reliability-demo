// Demo copy of the Reliability Workspace for static hosting (GitHub Pages).
// It answers the dashboard's server calls from a fixed SAP snapshot saved with the site. Nothing here connects to SAP.
// Sign-in needs no password, and notes are kept in this browser only (localStorage).
"use strict";
(() => {
 const SNAPSHOT_LABEL = "17 Dec 2026, 17:16 IST";
 const realFetch = window.fetch.bind(window);
 const base = new URL('.', document.currentScript.src);
 const files = {sales:'sales-snapshot.json', pr:'pr-snapshot.json'};
 const loaded = {};
 const load = name => loaded[name] ??= realFetch(new URL(files[name], base)).then(response => {
  if (!response.ok) throw new Error('The demo data file ' + files[name] + ' could not be loaded.');
  return response.json();
 });
 const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {status, headers:{'Content-Type':'application/json', ...headers}});
 const problem = (status, error) => json(status, {error});

 // Browser-only storage for the demo sign-in and notes; falls back to memory where storage is blocked.
 const memory = {};
 const storage = {
  get(key, fallback) {
   try { const value = localStorage.getItem(key); return value == null ? fallback : JSON.parse(value); }
   catch { return key in memory ? memory[key] : fallback; }
  },
  set(key, value) {
   try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); }
   catch { memory[key] = value; }
  },
 };
 const USER = 'reliability-demo-user', NOTES = 'reliability-demo-notes';

 const istFormat = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'});
 const istParts = () => Object.fromEntries(istFormat.formatToParts(new Date()).map(({type, value}) => [type, value]));
 const istToday = () => { const p = istParts(); return `${p.year}-${p.month}-${p.day}`; };
 const istStamp = () => { const p = istParts(); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+05:30`; };
 const addDays = (day, days) => new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
 const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
 const showDay = value => new Intl.DateTimeFormat('en-GB', {day:'2-digit', month:'short', year:'numeric', timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z'));

 async function body(init) {
  try { return JSON.parse(init?.body || 'null'); } catch { return null; }
 }
 async function snapshot(name, since) {
  const data = await load(name);
  const {prLineNumbers, ...snapshot} = data;
  const state = {status:'demo', revision:data.revision, lastSyncedAt:data.syncedAt, refreshSeconds:900};
  if (since !== data.revision) state.snapshot = snapshot;
  return json(200, state);
 }
 async function addNote(request) {
  const user = storage.get(USER, null);
  if (!user) return problem(401, 'Sign in to add notes.');
  const keys = request && typeof request === 'object' ? Object.keys(request).sort().join() : '';
  if (keys !== 'followUp,note,prEntry,prLine' || !Number.isInteger(request.prEntry) || !Number.isInteger(request.prLine) || typeof request.note !== 'string')
   return problem(400, 'Check the note and follow-up date.');
  const note = request.note.replace(/\r\n?/g, '\n').trim();
  if (!note || note.length > 2000) return problem(400, 'Write a note of up to 2,000 characters.');
  let followUp = request.followUp || null;
  if (followUp !== null) {
   if (typeof followUp !== 'string' || !validDay(followUp)) return problem(400, 'Pick a valid follow-up date.');
   const today = istToday();
   if (followUp < today || followUp > addDays(today, 730)) return problem(400, 'Pick a follow-up date from today up to two years ahead.');
  }
  const line = (await load('pr')).prLineNumbers[request.prEntry + '/' + request.prLine];
  if (!line) return problem(404, 'This PR line was not found in the demo data.');
  const notes = storage.get(NOTES, []);
  const entry = [notes.reduce((top, item) => Math.max(top, item[0]), 0) + 1, request.prEntry, request.prLine, line[0], line[1], note, followUp, istStamp(), user.user, user.name];
  notes.push(entry);
  storage.set(NOTES, notes);
  return json(200, {entry});
 }
 async function demoRange(name, request, label) {
  const data = await load(name);
  return problem(400, `This demo holds a fixed SAP snapshot of ${label} from ${showDay(data.from)} to ${showDay(data.to)}. Other date ranges need the live dashboard connected to SAP.`);
 }

 window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  const at = url.pathname.indexOf('/api/');
  if (url.origin !== location.origin || at < 0) return realFetch(input, init);
  const path = url.pathname.slice(at);
  const method = (init.method || 'GET').toUpperCase();
  try {
   if (method === 'GET') {
    if (path === '/api/snapshot') return snapshot('sales', url.searchParams.get('since'));
    if (path === '/api/pr-snapshot') return snapshot('pr', url.searchParams.get('since'));
    if (path === '/api/me') {
     const user = storage.get(USER, null);
     return json(200, {user:user?.user ?? null, name:user?.name ?? null, signIn:true});
    }
    if (path === '/api/pr-activity') {
     const after = Number(url.searchParams.get('after')) || 0;
     return json(200, {entries:storage.get(NOTES, []).filter(entry => entry[0] > after)});
    }
   } else if (method === 'POST') {
    const request = await body(init);
    if (path === '/api/login') {
     const name = typeof request?.user === 'string' ? request.user.trim().replace(/\s+/g, ' ') : '';
     if (!name || name.length > 50) return problem(400, 'Enter your name.');
     const user = {user:name, name};
     storage.set(USER, user);
     return json(200, user);
    }
    if (path === '/api/logout') { storage.set(USER, null); return json(200, {user:null}); }
    if (path === '/api/pr-activity') return addNote(request);
    if (path === '/api/purchase-requests') return demoRange('pr', request, 'PRs posted');
    if (path === '/api/sales-orders') return demoRange('sales', request, 'Sales Orders');
    if (path === '/api/order-bom') {
     const data = await load('sales');
     if (request?.from === data.from && request?.to === data.to)
      return new Response(data.bom, {status:200, headers:{'Content-Type':'text/csv; charset=utf-8', 'X-BOM-Cycles':String(data.bomStats?.cycles ?? 0), 'X-BOM-Unclassified':String(data.bomStats?.unclassified ?? 0)}});
     return demoRange('sales', request, 'Sales Orders');
    }
   }
   return problem(404, 'Not available in this demo.');
  } catch (error) {
   return problem(503, error.message || 'The demo data could not be loaded.');
  }
 };

 // A clear label on every page: this is a fixed copy, not live SAP.
 document.addEventListener('DOMContentLoaded', () => {
  const style = document.createElement('style');
  style.textContent = '.demo-banner{background:#fff4d8;color:#5b3f00;border-bottom:1px solid #ecd492;padding:8px 20px;font-size:.84rem;line-height:1.4;text-align:center}.demo-banner b{color:#3f2c00}main>.demo-banner{margin:-28px -28px 18px;border-radius:14px 14px 0 0}';
  document.head.append(style);
  const banner = document.createElement('div');
  banner.className = 'demo-banner';
  banner.setAttribute('role', 'note');
  banner.innerHTML = '<b>Demo copy</b> · SAP Business One data as of ' + SNAPSHOT_LABEL + ' · not live and not connected to SAP · sign-in and notes stay in this browser only';
  (document.querySelector('.workspace-content') || document.querySelector('main') || document.body).prepend(banner);
 });
})();
