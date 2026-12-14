/* imler.co Growth Monitor
   Reads the "imler.co Growth Monitor Data" Google Sheet live (tabs: Weekly, Case Studies, Targets, Notes)
   and shows the last 4 weeks of data against the targets on the Targets tab.
   Rules:
   - A week counts once it has any number entered. KPIs use the latest 4 finished weeks (Monday + 7 days has passed);
     the current week shows in the trend and table only. Before any week has finished, all weeks are used.
   - Count KPIs are summed over the window. If fewer than 4 weeks have data, their targets are scaled to the weeks available.
   - Rates are window totals divided (not an average of weekly rates). Rates are never scaled.
   - Instagram growth is the latest count minus the count just before the window (or the first count in the window).
   - LinkedIn profile viewers is LinkedIn's rolling 90-day total, so its KPI is the latest reading, compared with the previous period's last reading.
   - Status: at or above "Green at or above" is On track; at or above "Yellow at or above" is Watch; below that is Needs attention. */

const SHEET_ID = "1Xa38SSmDlLfdtYl-J-VRk8SmulAT6BsXjQYEbyUKUy4";
const WINDOW = 4;
const DEMO = new URLSearchParams(location.search).has("demo");

const $ = (id) => document.getElementById(id);
const fmtInt = (n) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
const fmtPct = (n, d = 1) => (n == null ? "–" : (n * 100).toFixed(d) + "%");
const fmtDate = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const fmtDateY = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- data loading ---------- */

function sheetUrl(tab) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}&cachebust=${Date.now()}`;
}

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// "1,234" -> 1234, "5.0%" -> 0.05, "" -> null
function num(s) {
  if (s == null) return null;
  const t = String(s).trim().replace(/,/g, "");
  if (t === "") return null;
  if (t.endsWith("%")) { const v = parseFloat(t); return isNaN(v) ? null : v / 100; }
  const v = parseFloat(t);
  return isNaN(v) ? null : v;
}

function parseDate(s) {
  const m = String(s || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

async function fetchTab(tab) {
  const res = await fetch(sheetUrl(tab), { cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't read the "${tab}" tab (HTTP ${res.status}).`);
  const text = await res.text();
  if (/^\s*</.test(text)) throw new Error(`The "${tab}" tab isn't shared publicly. Set the sheet to "Anyone with the link can view".`);
  return parseCSV(text);
}

const FIELDS = ["users", "sessions", "clicks", "formVisits", "leadsGa", "requests", "ig", "li"];

function readWeekly(rows) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => { for (const n of names) { const i = head.indexOf(n.toLowerCase()); if (i >= 0) return i; } return -1; };
  const map = {
    week: col("Week of (Mon)"), users: col("Site users"), sessions: col("Sessions"), clicks: col("Start-form clicks"),
    formVisits: col("Form visits"), leadsGa: col("Leads (GA)"), requests: col("Requests (Studio)"),
    ig: col("Instagram followers"), li: col("LinkedIn profile viewers (90 days)", "LinkedIn profile viewers", "LinkedIn followers"), note: col("Notes"),
  };
  const missing = Object.entries(map).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) throw new Error(`The Weekly tab is missing columns: ${missing.join(", ")}.`);
  // When the hourly sync last ran (Weekly!N2, written by the Apps Script). This, not the page load time,
  // is how fresh the numbers are.
  const syncIdx = col("Last auto-update");
  const lastSync = syncIdx >= 0 && rows[1] ? parseDateTime(rows[1][syncIdx]) : null;
  const weeks = rows.slice(1).map((r) => {
    const w = { week: parseDate(r[map.week]), note: (r[map.note] || "").trim() };
    FIELDS.forEach((f) => (w[f] = num(r[map[f]])));
    w.hasData = FIELDS.some((f) => w[f] != null);
    return w;
  }).filter((w) => w.week && w.hasData).sort((a, b) => a.week - b.week);
  weeks.lastSync = lastSync;
  return weeks;
}

// "2026-12-13 11:21 PM" or "2026-12-13 23:21:05" -> Date (local time)
function parseDateTime(s) {
  const m = String(s || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?/i);
  if (!m) return null;
  let h = +(m[4] || 0);
  if (m[6]) h = (h % 12) + (/pm/i.test(m[6]) ? 12 : 0);
  return new Date(+m[1], +m[2] - 1, +m[3], h, +(m[5] || 0));
}

function readTargets(rows) {
  const t = {};
  rows.slice(1).forEach((r) => {
    const key = (r[0] || "").trim();
    if (!key || !/^[a-z_]+$/.test(key)) return;
    t[key] = { name: r[1], measured: r[2], green: num(r[3]), yellow: num(r[4]), unit: (r[5] || "").trim(), source: r[6] };
  });
  return t;
}

function readCases(rows) {
  const head = rows[0];
  const pages = head.slice(1).map((h) => h.trim()).filter(Boolean);
  const weeks = rows.slice(1).map((r) => ({ week: parseDate(r[0]), views: pages.map((_, i) => num(r[i + 1])) }))
    .filter((w) => w.week && w.views.some((v) => v != null));
  return { pages, weeks };
}

function readNotes(rows) {
  return rows.slice(1).filter((r) => (r[0] || "").trim()).map((r) => ({ topic: r[0].trim(), text: (r[1] || "").trim() }));
}

/* ---------- sample data for ?demo ---------- */

function demoData() {
  const start = new Date(2026, 10, 30), weekly = [], caseWeeks = [];
  const users = [96, 142, 131, 168, 155, 190], req = [0, 1, 1, 2, 1, 3], ga = [0, 1, 0, 2, 1, 2];
  users.forEach((u, i) => {
    weekly.push({ week: addDays(start, i * 7), users: u, sessions: Math.round(u * 1.3), clicks: Math.round(u * 0.055), formVisits: Math.round(u * 0.05) + 1,
      leadsGa: ga[i], requests: req[i], ig: 412 + i * 9, li: 96 + i * 11, note: i === 0 ? "Partial week" : "", hasData: true });
    caseWeeks.push({ week: addDays(start, i * 7), views: [22, 15, 18, 9, 6, 11, 4, 14].map((v) => v + i * 2) });
  });
  return {
    weekly,
    cases: { pages: ["ForceUSA", "Oasis", "Vanderhall", "TAFI", "TaylorMed", "The Current", "Cedar City", "Resume"], weeks: caseWeeks },
    targets: {
      site_users: { name: "Site users", measured: "Sum of the last 4 full weeks", green: 300, yellow: 150, unit: "count" },
      start_clicks: { name: "Start-form clicks", measured: "Sum of the last 4 full weeks", green: 20, yellow: 10, unit: "count" },
      requests: { name: "Project requests", measured: "Requests (Studio), sum of the last 4 full weeks", green: 4, yellow: 2, unit: "count" },
      click_rate: { name: "Click rate", measured: "Start-form clicks / site users, last 4 full weeks", green: 0.05, yellow: 0.03, unit: "percent" },
      lead_rate: { name: "Lead rate", measured: "Requests (Studio) / site users, last 4 full weeks", green: 0.015, yellow: 0.0075, unit: "percent" },
      ig_growth: { name: "Instagram followers gained", measured: "Latest count minus the count 4 weeks earlier", green: 40, yellow: 15, unit: "count" },
      li_viewers: { name: "LinkedIn profile viewers", measured: "Latest 90-day profile viewer count", green: 150, yellow: 75, unit: "count" },
    },
    notes: [{ topic: "Sample data", text: "These numbers are made up to preview the layout. Remove ?demo from the address to see the real sheet." }],
  };
}

/* ---------- calculations ---------- */

const sum = (rows, f) => {
  const vals = rows.map((r) => r[f]).filter((v) => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};

function statusOf(value, t) {
  if (value == null || !t || t.green == null || t.yellow == null) return { cls: "s-grey", text: "No data yet" };
  if (value >= t.green) return { cls: "s-green", text: "On track" };
  if (value >= t.yellow) return { cls: "s-yellow", text: "Watch" };
  return { cls: "s-red", text: "Needs attention" };
}

function growth(all, win, field) {
  const inWin = win.filter((r) => r[field] != null);
  if (!inWin.length) return null;
  const last = inWin[inWin.length - 1];
  const before = all.filter((r) => r.week < win[0].week && r[field] != null).pop();
  const base = before || inWin[0];
  const weeks = Math.round((last.week - base.week) / 6048e5);
  if (weeks < 1) return null;
  return { value: last[field] - base[field], weeks, from: base, to: last };
}

function buildKpis(d) {
  const all = d.weekly;
  // Only finished weeks (Monday + 7 days has passed) count toward the KPIs; the current week
  // still shows in the trend and table. Before any week has finished, use what there is.
  const today = new Date();
  const full = all.filter((r) => addDays(r.week, 7) <= today);
  const base = full.length ? full : all;
  const win = base.slice(-WINDOW);
  const prev = base.slice(-WINDOW * 2, -WINDOW);
  const scale = win.length / WINDOW;
  const comparable = prev.length > 0 && win.length > 0;
  // Earlier period scaled to the same number of weeks, so a shorter history still compares weekly pace.
  const pace = comparable ? win.length / prev.length : 1;
  const T = d.targets;
  const scaled = (t, s) => (t ? { ...t, green: t.green * s, yellow: t.yellow * s } : t);
  const ratio = (a, b) => (a == null || !b ? null : a / b);

  const users = sum(win, "users"), clicks = sum(win, "clicks"), requests = sum(win, "requests");
  const pUsers = sum(prev, "users"), pClicks = sum(prev, "clicks"), pReq = sum(prev, "requests");
  const ig = growth(all, win, "ig");
  // LinkedIn reports profile viewers as a rolling 90-day total, so the KPI is the latest reading.
  const liRows = win.filter((r) => r.li != null), liLast = liRows[liRows.length - 1];
  const liPrev = prev.filter((r) => r.li != null).pop();

  const k = [
    { key: "site_users", field: "users", value: users, prev: comparable && pUsers != null ? pUsers * pace : null, t: scaled(T.site_users, scale), kind: "count",
      calc: () => `${win.map((r) => fmtInt(r.users)).join(" + ")} = ${fmtInt(users)} users` },
    { key: "start_clicks", field: "clicks", value: clicks, prev: comparable && pClicks != null ? pClicks * pace : null, t: scaled(T.start_clicks, scale), kind: "count",
      calc: () => `${win.map((r) => fmtInt(r.clicks)).join(" + ")} = ${fmtInt(clicks)} clicks` },
    { key: "requests", field: "requests", value: requests, prev: comparable && pReq != null ? pReq * pace : null, t: scaled(T.requests, scale), kind: "count",
      calc: () => `${win.map((r) => fmtInt(r.requests)).join(" + ")} = ${fmtInt(requests)} requests` },
    { key: "click_rate", field: "clicks", value: ratio(clicks, users), prev: comparable ? ratio(pClicks, pUsers) : null, t: T.click_rate, kind: "rate",
      calc: () => `${fmtInt(clicks)} start-form clicks ÷ ${fmtInt(users)} site users = ${fmtPct(ratio(clicks, users), 2)}` },
    { key: "lead_rate", field: "requests", value: ratio(requests, users), prev: comparable ? ratio(pReq, pUsers) : null, t: T.lead_rate, kind: "rate",
      calc: () => `${fmtInt(requests)} requests ÷ ${fmtInt(users)} site users = ${fmtPct(ratio(requests, users), 2)}` },
    { key: "ig_growth", field: "ig", value: ig && ig.value, prev: null, t: ig ? scaled(T.ig_growth, ig.weeks / WINDOW) : T.ig_growth, kind: "growth", g: ig,
      calc: () => ig ? `${fmtInt(ig.to.ig)} (week of ${fmtDate(ig.to.week)}) − ${fmtInt(ig.from.ig)} (week of ${fmtDate(ig.from.week)}) = ${fmtInt(ig.value)} over ${ig.weeks} week${ig.weeks > 1 ? "s" : ""}` : "Needs follower counts from at least 2 weeks." },
    { key: "li_viewers", field: "li", value: liLast ? liLast.li : null, prev: liPrev ? liPrev.li : null, t: T.li_viewers, kind: "level",
      calc: () => liLast ? `${fmtInt(liLast.li)} profile viewers over the 90 days before the week of ${fmtDate(liLast.week)} (LinkedIn's rolling total)` : "Enter LinkedIn profile viewers in the Weekly tab." },
  ];
  k.forEach((x) => {
    x.name = (T[x.key] && T[x.key].name) || x.key;
    x.measured = T[x.key] && T[x.key].measured;
    x.status = statusOf(x.value, x.t);
    x.fmt = (v) => (x.kind === "rate" ? fmtPct(v, x.key === "lead_rate" ? 2 : 1) : fmtInt(v));
  });
  return { k, win, prev, scale, comparable, pace };
}

/* ---------- rendering ---------- */

let state = null, openKey = null;

function deltaHtml(x) {
  if (x.prev == null || x.value == null) return `<span class="delta flat">No earlier period to compare</span>`;
  if (x.kind === "rate") {
    const pts = (x.value - x.prev) * 100;
    const cls = pts > 0.05 ? "up" : pts < -0.05 ? "down" : "flat";
    return `<span class="delta ${cls}">${pts >= 0 ? "▲" : "▼"} ${Math.abs(pts).toFixed(2)} pts vs prior ${state.prev.length} wk${state.prev.length > 1 ? "s" : ""}</span>`;
  }
  if (!x.prev) return `<span class="delta flat">Prior period was 0</span>`;
  if (x.kind === "level") {
    const p = (x.value - x.prev) / x.prev;
    const cls = p > 0.005 ? "up" : p < -0.005 ? "down" : "flat";
    return `<span class="delta ${cls}">${p >= 0 ? "▲" : "▼"} ${Math.abs(p * 100).toFixed(0)}% vs earlier reading</span>`;
  }
  const p = (x.value - x.prev) / x.prev;
  const cls = p > 0.005 ? "up" : p < -0.005 ? "down" : "flat";
  return `<span class="delta ${cls}">${p >= 0 ? "▲" : "▼"} ${Math.abs(p * 100).toFixed(0)}% vs prior ${state.prev.length} wk${state.prev.length > 1 ? "s" : ""}${state.pace !== 1 ? " (weekly pace)" : ""}</span>`;
}

function spark(values) {
  const v = values.filter((n) => n != null);
  if (v.length < 2) return "";
  const w = 200, h = 34, max = Math.max(...v), min = Math.min(...v), span = max - min || 1;
  const pts = v.map((n, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 3 - ((n - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--signal)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

function renderKpis() {
  const { k } = state;
  $("kpis").innerHTML = k.map((x) => `
    <button class="kpi" type="button" data-key="${x.key}" aria-expanded="${openKey === x.key}" aria-controls="detail">
      <div class="row"><span class="name">${esc(x.name)}</span><span class="pill ${x.status.cls}">${x.status.text}</span></div>
      <span class="value">${x.fmt(x.value)}</span>
      <span class="meta">${x.t && x.t.green != null ? `Target ${x.fmt(x.t.green)} · red below ${x.fmt(x.t.yellow)}` : "No target set"}</span>
      ${x.kind === "growth" ? `<span class="delta flat">${x.g ? `Over ${x.g.weeks} week${x.g.weeks > 1 ? "s" : ""}` : "Needs 2 weeks of counts"}</span>` : deltaHtml(x)}
      ${spark(state.d.weekly.slice(-12).map((r) => x.kind === "rate" ? (r.users ? (r[x.field] ?? 0) / r.users : null) : r[x.field]))}
    </button>`).join("");
  $("kpis").querySelectorAll(".kpi").forEach((b) => b.addEventListener("click", () => {
    openKey = openKey === b.dataset.key ? null : b.dataset.key;
    renderKpis(); renderDetail();
  }));
}

function renderDetail() {
  const el = $("detail");
  const x = state.k.find((y) => y.key === openKey);
  if (!x) { el.hidden = true; return; }
  const rows = state.d.weekly.slice(-12).map((r) => `<tr><td>${fmtDateY(r.week)}</td><td>${fmtInt(r[x.field])}</td>${x.kind === "rate" ? `<td>${fmtInt(r.users)}</td><td>${r.users ? x.fmt((r[x.field] ?? 0) / r.users) : "–"}</td>` : ""}<td>${state.win.includes(r) ? "Yes" : ""}</td></tr>`).join("");
  const label = { users: "Site users", clicks: "Start-form clicks", requests: "Requests (Studio)", ig: "Instagram followers", li: "LinkedIn profile viewers (90 days)" }[x.field];
  el.hidden = false;
  el.innerHTML = `
    <button class="btn close" type="button" id="close-detail">Close</button>
    <h3>${esc(x.name)}: ${x.fmt(x.value)} <span class="pill ${x.status.cls}">${x.status.text}</span></h3>
    <dl>
      <dt>Measured as</dt><dd>${esc(x.measured || "")}</dd>
      <dt>Calculation</dt><dd>${esc(x.calc())}</dd>
      <dt>Thresholds</dt><dd>${x.t && x.t.green != null ? `On track at ${x.fmt(x.t.green)} or more; Watch at ${x.fmt(x.t.yellow)} or more; Needs attention below that.` : "No target set on the Targets tab."}
        ${x.kind !== "rate" && x.t && state.d.targets[x.key] && x.t.green !== state.d.targets[x.key].green ? ` Scaled from the 4-week target of ${x.fmt(state.d.targets[x.key].green)} / ${x.fmt(state.d.targets[x.key].yellow)} because ${x.kind === "growth" ? `growth covers ${x.g.weeks}` : `only ${state.win.length}`} week${(x.kind === "growth" ? x.g.weeks : state.win.length) > 1 ? "s" : ""}.` : ""}</dd>
    </dl>
    <div class="table-scroll"><table>
      <thead><tr><th>Week of</th><th>${label}</th>${x.kind === "rate" ? "<th>Site users</th><th>Rate</th>" : ""}<th>In window</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  $("close-detail").addEventListener("click", () => { openKey = null; renderKpis(); renderDetail(); });
}

function renderSummary() {
  const { k, win, comparable } = state;
  const s = $("summary");
  if (!win.length) {
    $("period").textContent = "No weekly numbers have been entered yet.";
    s.innerHTML = `<div class="q"><p class="label">Where things stand</p><p><strong>Waiting on data</strong>Add the first week's numbers to the Weekly tab, then press Refresh.</p></div>`;
    return;
  }
  const end = addDays(win[win.length - 1].week, 6);
  $("period").textContent = `Reporting period: ${fmtDateY(win[0].week)} – ${fmtDateY(end)} (${win.length} week${win.length > 1 ? "s" : ""} with data).`;
  const measured = k.filter((x) => x.status.cls !== "s-grey");
  const green = measured.filter((x) => x.status.cls === "s-green").length;
  const red = k.filter((x) => x.status.cls === "s-red");
  const moves = k.filter((x) => x.kind === "count" && x.prev && x.value != null).map((x) => ({ x, p: (x.value - x.prev) / x.prev }))
    .sort((a, b) => Math.abs(b.p) - Math.abs(a.p));
  const change = moves[0]
    ? `<strong>${esc(moves[0].x.name)} ${moves[0].p >= 0 ? "up" : "down"} ${Math.abs(moves[0].p * 100).toFixed(0)}%</strong>compared with the ${state.prev.length} week${state.prev.length > 1 ? "s" : ""} before${state.pace !== 1 ? ", at a weekly pace" : ""}.`
    : `<strong>Too early to tell</strong>${comparable ? "No change in the counts." : "Needs at least 2 weeks of data to compare."}`;
  s.innerHTML = `
    <div class="q"><p class="label">Where things stand</p><p><strong>${fmtDate(win[0].week)} – ${fmtDate(end)}</strong>Last ${win.length} week${win.length > 1 ? "s" : ""} with data.</p></div>
    <div class="q"><p class="label">On track?</p><p><strong>${green} of ${measured.length} on track</strong>${measured.length < k.length ? `${k.length - measured.length} measure${k.length - measured.length > 1 ? "s need" : " needs"} more data.` : "All measures have data."}</p></div>
    <div class="q"><p class="label">What's changing</p><p>${change}</p></div>
    <div class="q"><p class="label">Needs attention</p><p>${red.length ? `<strong>${red.length} in the red</strong>${red.map((x) => esc(x.name)).join(", ")}.` : "<strong>Nothing in the red</strong>No measure is below its Watch level."}</p></div>`;
  const inProgress = state.d.weekly.length > 0 && !win.includes(state.d.weekly[state.d.weekly.length - 1]);
  $("window-note").textContent = (state.scale < 1 ? `Count targets scaled to ${win.length} of 4 weeks` : "Last 4 full weeks") + (inProgress ? " · current week in progress" : "");
}

function renderFunnel() {
  const { win } = state;
  const steps = [["Site users", sum(win, "users")], ["Start-form clicks", sum(win, "clicks")], ["Form visits", sum(win, "formVisits")], ["Requests (Studio)", sum(win, "requests")]];
  const top = steps[0][1] || 0;
  $("funnel-note").textContent = win.length ? `Last ${win.length} week${win.length > 1 ? "s" : ""}` : "";
  if (!top) { $("funnel").innerHTML = `<p class="label">No site users recorded yet.</p>`; return; }
  $("funnel").innerHTML = steps.map(([name, v], i) => {
    const w = v == null ? 0 : Math.max(1, (v / top) * 100);
    const conv = i && steps[i - 1][1] ? `${fmtPct((v || 0) / steps[i - 1][1])} of the step above` : "";
    return `<div class="step"><div class="row"><span>${name}</span><strong>${fmtInt(v)}</strong></div>
      <div class="bar" style="width:${w}%" role="img" aria-label="${name}: ${fmtInt(v)}"></div>${conv ? `<div class="conv">${conv}</div>` : ""}</div>`;
  }).join("") + `<p class="label" style="margin-top:6px">Form visits can be higher than clicks: people also reach start.imler.co directly.</p>`;
}

function renderTrend() {
  const rows = state.d.weekly.slice(-12);
  const el = $("trend");
  if (rows.length < 2) { el.innerHTML = `<p class="label">The trend line appears once 2 weeks have data.</p>`; return; }
  const W = 640, H = 252, L = 44, R = 40, Tp = 26, B = 30, iw = W - L - R, ih = H - Tp - B;
  const maxL = Math.max(10, ...rows.map((r) => r.users || 0));
  const maxR = Math.max(4, ...rows.map((r) => Math.max(r.clicks || 0, r.requests || 0)));
  const x = (i) => L + (i / (rows.length - 1)) * iw;
  const yL = (v) => Tp + ih - (v / maxL) * ih, yR = (v) => Tp + ih - (v / maxR) * ih;
  const line = (f, y, color) => {
    const pts = rows.map((r, i) => (r[f] == null ? null : `${x(i).toFixed(1)},${y(r[f]).toFixed(1)}`)).filter(Boolean).join(" ");
    return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5"/>` +
      rows.map((r, i) => (r[f] == null ? "" : `<circle cx="${x(i)}" cy="${y(r[f])}" r="3.5" fill="${color}"/>`)).join("");
  };
  let grid = "";
  for (let g = 0; g <= 4; g++) {
    const yy = Tp + (ih * g) / 4;
    grid += `<line class="grid" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text class="axis" x="${L - 6}" y="${yy + 4}" text-anchor="end">${Math.round(maxL * (1 - g / 4))}</text><text class="axis" x="${W - R + 6}" y="${yy + 4}">${Math.round(maxR * (1 - g / 4))}</text>`;
  }
  const labels = rows.map((r, i) => `<text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${fmtDate(r.week)}</text>`).join("");
  const hits = rows.map((r, i) => `<rect class="hit" data-i="${i}" x="${x(i) - iw / (rows.length - 1) / 2}" y="${Tp}" width="${iw / (rows.length - 1)}" height="${ih}" tabindex="0" aria-label="Week of ${fmtDate(r.week)}: ${fmtInt(r.users)} users, ${fmtInt(r.clicks)} clicks, ${fmtInt(r.requests)} requests"/>`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly site users, start-form clicks and requests">${grid}
    <text class="axis" x="4" y="10">Users</text><text class="axis" x="${W - 4}" y="10" text-anchor="end">Clicks, requests</text>
    ${line("users", yL, "var(--c1)")}${line("clicks", yR, "var(--c2)")}${line("requests", yR, "var(--c3)")}${labels}${hits}</svg>`;
  const tip = $("tip");
  const show = (e, r) => {
    tip.hidden = false;
    tip.innerHTML = `<strong>Week of ${fmtDateY(r.week)}</strong><br>Site users: ${fmtInt(r.users)}<br>Start-form clicks: ${fmtInt(r.clicks)}<br>Requests (Studio): ${fmtInt(r.requests)}${r.note ? `<br><em>${esc(r.note)}</em>` : ""}`;
    const b = e.target.getBoundingClientRect();
    const cx = e.clientX ?? b.left + b.width / 2, cy = e.clientY ?? b.top;
    tip.style.left = Math.min(cx + 14, innerWidth - 230) + "px"; tip.style.top = cy + 14 + "px";
  };
  el.querySelectorAll(".hit").forEach((h) => {
    const r = rows[+h.dataset.i];
    h.addEventListener("mousemove", (e) => show(e, r));
    h.addEventListener("focus", (e) => show(e, r));
    h.addEventListener("mouseleave", () => (tip.hidden = true));
    h.addEventListener("blur", () => (tip.hidden = true));
  });
}

function sortableTable(container, cols, rows, initial) {
  let sortCol = initial.col, dir = initial.dir;
  const draw = () => {
    const sorted = [...rows].sort((a, b) => {
      const va = a[sortCol], vb = b[sortCol];
      if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
      return (va > vb ? 1 : va < vb ? -1 : 0) * (dir === "ascending" ? 1 : -1);
    });
    container.innerHTML = `<table><thead><tr>${cols.map((c) => `<th ${c.key === sortCol ? `aria-sort="${dir}"` : 'aria-sort="none"'} scope="col"><button type="button" data-k="${c.key}">${c.label}</button></th>`).join("")}</tr></thead>
      <tbody>${sorted.map((r) => `<tr>${cols.map((c) => { const v = c.show(r); return `<td${v === "–" ? ' class="empty"' : ""}>${v}</td>`; }).join("")}</tr>`).join("")}</tbody></table>`;
    container.querySelectorAll("th button").forEach((b) => b.addEventListener("click", () => {
      if (sortCol === b.dataset.k) dir = dir === "ascending" ? "descending" : "ascending";
      else { sortCol = b.dataset.k; dir = "descending"; }
      draw();
    }));
  };
  draw();
}

function renderCases() {
  const { pages, weeks } = state.d.cases;
  const winWeeks = state.win.map((w) => +w.week);
  const inWin = weeks.filter((w) => winWeeks.includes(+w.week));
  $("cs-note").textContent = inWin.length ? `Views, last ${inWin.length} week${inWin.length > 1 ? "s" : ""}` : "";
  if (!inWin.length) { $("cases").innerHTML = `<p class="label">No case study views entered for the current weeks yet.</p>`; return; }
  const rows = pages.map((p, i) => ({ page: p, views: inWin.reduce((a, w) => a + (w.views[i] || 0), 0) }));
  const total = rows.reduce((a, r) => a + r.views, 0) || 1;
  rows.forEach((r) => (r.share = r.views / total));
  sortableTable($("cases"), [
    { key: "page", label: "Page", show: (r) => esc(r.page) },
    { key: "views", label: "Views", show: (r) => fmtInt(r.views) },
    { key: "share", label: "Share of case study views", show: (r) => `<span class="share" style="width:${Math.round(r.share * 120)}px"></span>${fmtPct(r.share)}` },
  ], rows, { col: "views", dir: "descending" });
}

function renderWeekly() {
  const rows = state.d.weekly.map((r) => ({ ...r, weekTs: +r.week, clickRate: r.users ? (r.clicks ?? 0) / r.users : null, leadRate: r.users ? (r.requests ?? 0) / r.users : null }));
  if (!rows.length) { $("weekly").innerHTML = `<p class="label">No weeks entered yet.</p>`; return; }
  sortableTable($("weekly"), [
    { key: "weekTs", label: "Week of", show: (r) => fmtDateY(r.week) },
    { key: "users", label: "Users", show: (r) => fmtInt(r.users) },
    { key: "sessions", label: "Sessions", show: (r) => fmtInt(r.sessions) },
    { key: "clicks", label: "Start clicks", show: (r) => fmtInt(r.clicks) },
    { key: "formVisits", label: "Form visits", show: (r) => fmtInt(r.formVisits) },
    { key: "leadsGa", label: "Leads (GA)", show: (r) => fmtInt(r.leadsGa) },
    { key: "requests", label: "Requests (Studio)", show: (r) => fmtInt(r.requests) },
    { key: "clickRate", label: "Click rate", show: (r) => fmtPct(r.clickRate) },
    { key: "leadRate", label: "Lead rate", show: (r) => fmtPct(r.leadRate, 2) },
    { key: "ig", label: "Instagram", show: (r) => fmtInt(r.ig) },
    { key: "li", label: "LinkedIn viewers", show: (r) => fmtInt(r.li) },
    { key: "note", label: "Notes", show: (r) => esc(r.note) || "–" },
  ], rows, { col: "weekTs", dir: "descending" });
}

function renderNotes() {
  $("source").href = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
  $("notes").innerHTML = state.d.notes.map((n) => `<dt>${esc(n.topic)}</dt><dd>${esc(n.text)}</dd>`).join("");
  const ga = sum(state.win, "leadsGa"), st = sum(state.win, "requests");
  $("gap").textContent = ga == null || st == null ? "" :
    `In the current period: Requests (Studio) ${fmtInt(st)}, Leads (GA) ${fmtInt(ga)}, a difference of ${fmtInt(st - ga)}.`;
}

/* ---------- main ---------- */

async function load() {
  const btn = $("refresh"); btn.disabled = true;
  $("refreshed").textContent = "Loading data…";
  const banner = $("banner"); banner.hidden = true; banner.className = "banner";
  try {
    let d;
    if (DEMO) {
      d = demoData();
      banner.hidden = false;
      banner.textContent = "Sample data for previewing the layout. These are not real numbers.";
    } else {
      const [w, c, t, n] = await Promise.all(["Weekly", "Case Studies", "Targets", "Notes"].map(fetchTab));
      d = { weekly: readWeekly(w), cases: readCases(c), targets: readTargets(t), notes: readNotes(n) };
    }
    state = { d, ...buildKpis(d) };
    renderSummary(); renderKpis(); renderDetail(); renderFunnel(); renderTrend(); renderCases(); renderWeekly(); renderNotes();
    // Header shows how fresh the data is (the sheet's last sync), not when this page loaded.
    const sync = DEMO ? null : d.weekly.lastSync;
    const time = (t) => `${fmtDateY(t)}, ${t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    if (DEMO) $("refreshed").textContent = "Sample data";
    else if (sync) {
      $("refreshed").textContent = `Data as of ${time(sync)}`;
      const hours = (Date.now() - sync) / 36e5;
      if (hours > 3) {
        banner.hidden = false;
        banner.textContent = `The data hasn't synced since ${time(sync)}. It normally updates every hour, so the hourly sync may have stopped. Numbers below are from that time.`;
      }
    } else $("refreshed").textContent = "Data as of: last sync time not found in the sheet";
  } catch (e) {
    banner.hidden = false; banner.classList.add("error");
    banner.textContent = `The data didn't load. ${e.message || e}`;
    $("refreshed").textContent = "Data not loaded";
  } finally {
    btn.disabled = false;
  }
}

$("refresh").addEventListener("click", load);
load();
