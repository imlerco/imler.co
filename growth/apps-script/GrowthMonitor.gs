/**
 * imler.co Growth Monitor: hourly auto-update
 *
 * Fills the Weekly and Case Studies tabs from Google Analytics 4 and Studio.
 *   Weekly:       Site users, Sessions, Start-form clicks, Form visits, Leads (GA), Requests (Studio)
 *   Case Studies: page views for each case study and the resume
 * Instagram and LinkedIn followers and the Notes column are never touched; keep typing those.
 *
 * One-time setup
 *   1. In the editor's left sidebar: Services (+) > Google Analytics Data API > Add.
 *   2. Put your GA4 property ID (numbers only) in PROPERTY_ID below.
 *   3. Choose the function "setup" in the toolbar and click Run. Approve the permissions.
 *      That fills the sheet now and schedules an update every hour.
 */

const PROPERTY_ID = 'PASTE_YOUR_PROPERTY_ID';  // the live copy in the sheet has the real ID   // GA4 > Admin > Property details > Property ID, e.g. 512345678
const START_DATE = '2026-11-30';                // first Monday in the sheet (GA tag went live Dec 2)

const SUPABASE_URL = 'https://segclfoyyjcabeykgsiv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AjN7TaLRlD9zqsAIn_iiWw_x3bJrxY4'; // public key, safe to share

const CASE_STUDY_PATHS = {          // Case Studies tab header -> page path on imler.co
  'ForceUSA': '/forceusa/',
  'Oasis': '/oasis/',
  'Vanderhall': '/vanderhall/',
  'TAFI': '/tafi/',
  'TaylorMed': '/taylormed/',
  'The Current': '/the-current/',
  'Cedar City': '/cedar-city/',
  'Resume': '/resume/',
};

/** Run once: fills the sheet and schedules hourly updates. */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'updateGrowthMonitor'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('updateGrowthMonitor').timeBased().everyHours(1).create();
  updateGrowthMonitor();
}

/** Pulls the latest numbers and writes them into the sheet. Runs every hour. */
function updateGrowthMonitor() {
  if (!/^\d+$/.test(PROPERTY_ID)) throw new Error('Set PROPERTY_ID at the top of the script to your GA4 property ID (numbers only).');
  const ss = SpreadsheetApp.getActive();
  const weekly = ss.getSheetByName('Weekly');
  const cases = ss.getSheetByName('Case Studies');

  const ga = readAnalytics_();          // { 'yyyy-MM-dd': { users, sessions, clicks, formVisits, leads, pages: {path: views} } }
  const requests = readRequests_();     // { 'yyyy-MM-dd': count }

  const thisMonday = mondayKey_(todayKey_());
  const weeks = [];
  for (let k = START_DATE; k <= thisMonday; k = addDaysKey_(k, 7)) weeks.push(k);

  // Weekly tab: columns B-G only.
  weeks.forEach(function (wk) {
    const row = findOrAddWeekRow_(weekly, wk);
    const g = ga[wk] || {};
    weekly.getRange(row, 2, 1, 6).setValues([[
      g.users || 0, g.sessions || 0, g.clicks || 0, g.formVisits || 0, g.leads || 0, requests[wk] || 0,
    ]]);
  });

  // Case Studies tab: columns B onward, matched by header name.
  const header = cases.getRange(1, 1, 1, cases.getLastColumn()).getValues()[0];
  weeks.forEach(function (wk) {
    const row = findOrAddWeekRow_(cases, wk);
    const pages = (ga[wk] && ga[wk].pages) || {};
    const values = header.slice(1).map(function (name) {
      const path = CASE_STUDY_PATHS[String(name).trim()];
      return path ? (pages[path] || 0) : '';
    });
    cases.getRange(row, 2, 1, values.length).setValues([values]);
  });

  weekly.getRange('N1:N2').setValues([['Last auto-update'], [new Date()]]);
  weekly.getRange('N2').setNumberFormat('yyyy-mm-dd h:mm am/pm');
}

/* ---------- Google Analytics ---------- */

function report_(dimensions, metrics, filter) {
  const req = AnalyticsData.newRunReportRequest();
  req.dateRanges = [{ startDate: START_DATE, endDate: 'today' }];
  req.dimensions = dimensions.map(function (n) { return { name: n }; });
  req.metrics = metrics.map(function (n) { return { name: n }; });
  req.limit = 10000;
  if (filter) req.dimensionFilter = filter;
  const res = AnalyticsData.Properties.runReport(req, 'properties/' + PROPERTY_ID);
  return (res.rows || []).map(function (r) {
    return {
      dims: r.dimensionValues.map(function (v) { return v.value; }),
      mets: r.metricValues.map(function (v) { return Number(v.value) || 0; }),
    };
  });
}

const str_ = function (field, value, matchType) {
  return { filter: { fieldName: field, stringFilter: { value: value, matchType: matchType || 'EXACT' } } };
};
const inList_ = function (field, values) {
  return { filter: { fieldName: field, inListFilter: { values: values } } };
};

function readAnalytics_() {
  const out = {};
  const wk = function (isoWeek) {
    const k = isoWeekToMonday_(isoWeek);
    out[k] = out[k] || { users: 0, sessions: 0, clicks: 0, formVisits: 0, leads: 0, pages: {} };
    return out[k];
  };

  // Users and sessions per ISO week (Monday to Sunday). Users are de-duplicated within each week.
  report_(['isoYearIsoWeek'], ['totalUsers', 'sessions']).forEach(function (r) {
    const w = wk(r.dims[0]); w.users = r.mets[0]; w.sessions = r.mets[1];
  });

  // Key events.
  report_(['isoYearIsoWeek', 'eventName'], ['eventCount'], inList_('eventName', ['start_request_click', 'generate_lead']))
    .forEach(function (r) {
      const w = wk(r.dims[0]);
      if (r.dims[1] === 'start_request_click') w.clicks = r.mets[0];
      if (r.dims[1] === 'generate_lead') w.leads = r.mets[0];
    });

  // Views of the request form on start.imler.co.
  report_(['isoYearIsoWeek'], ['screenPageViews'], {
    andGroup: { expressions: [str_('hostName', 'start.imler.co'), str_('pagePath', '/start', 'BEGINS_WITH')] },
  }).forEach(function (r) { wk(r.dims[0]).formVisits = r.mets[0]; });

  // Case study and resume views on imler.co.
  const paths = Object.keys(CASE_STUDY_PATHS).map(function (k) { return CASE_STUDY_PATHS[k]; });
  report_(['isoYearIsoWeek', 'pagePath'], ['screenPageViews'], {
    andGroup: { expressions: [inList_('hostName', ['imler.co', 'www.imler.co']), inList_('pagePath', paths.concat(paths.map(function (p) { return p.replace(/\/$/, ''); })))] },
  }).forEach(function (r) {
    const path = r.dims[1].replace(/\/?$/, '/');
    const w = wk(r.dims[0]);
    w.pages[path] = (w.pages[path] || 0) + r.mets[0];
  });

  return out;
}

/* ---------- Studio requests ---------- */

function readRequests_() {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/request_counts_by_week', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + SUPABASE_PUBLISHABLE_KEY },
    payload: JSON.stringify({ since: START_DATE }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Studio request counts failed (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200));
  const out = {};
  JSON.parse(res.getContentText()).forEach(function (r) { out[r.week_start] = r.requests; });
  return out;
}

/* ---------- sheet and date helpers ---------- */

function findOrAddWeekRow_(sheet, wk) {
  const last = sheet.getLastRow();
  if (last >= 2) {
    const dates = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < dates.length; i++) {
      const v = dates[i][0];
      if (v instanceof Date && sheetKey_(v) === wk) return i + 2;
    }
  }
  // Week not in the sheet yet: add a row below the last one, copying its formulas and formats.
  const row = last + 1;
  sheet.getRange(last, 1, 1, sheet.getLastColumn()).copyTo(sheet.getRange(row, 1, 1, sheet.getLastColumn()));
  const firstCol = sheet.getRange(row, 1);
  firstCol.setFormula('=A' + last + '+7');
  sheet.getRange(row, 2, 1, sheet.getLastColumn() - 1).getFormulas()[0].forEach(function (f, i) {
    if (!f) sheet.getRange(row, i + 2).clearContent();
  });
  return row;
}

// Dates are handled as plain yyyy-MM-dd strings (UTC math) so the script's and the sheet's
// time zones can't shift a week by a day.
function isoWeekToMonday_(isoYearIsoWeek) {     // "202649" -> "2026-11-30"
  const year = Number(isoYearIsoWeek.slice(0, 4)), week = Number(isoYearIsoWeek.slice(4));
  const jan4 = Date.UTC(year, 0, 4);
  const jan4Dow = (new Date(jan4).getUTCDay() + 6) % 7;      // Monday = 0
  return utcKey_(jan4 - jan4Dow * 864e5 + (week - 1) * 7 * 864e5);
}
function todayKey_() { return Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd'); }
function mondayKey_(k) { const t = utc_(k); return utcKey_(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5); }
function addDaysKey_(k, n) { return utcKey_(utc_(k) + n * 864e5); }
function utc_(k) { const p = k.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function utcKey_(t) { return new Date(t).toISOString().slice(0, 10); }
function sheetKey_(v) { return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd'); }
