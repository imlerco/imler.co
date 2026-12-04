# imler.co Growth Monitor: As-Built Document

Live site: https://imler.co/growth/ (sample-data preview: https://imler.co/growth/?demo)
Source data: [imler.co Growth Monitor Data](https://docs.google.com/spreadsheets/d/1Xa38SSmDlLfdtYl-J-VRk8SmulAT6BsXjQYEbyUKUy4/edit) (Google Sheet, owner frankimler@gmail.com)
Project files: `growth/` in the GitHub repo `imlerco/imler.co`
Last updated: December 4, 2026

---

## 1. Purpose and audience

**Business question:** Is imler.co bringing in qualified project requests, and which pages and channels lead to them?

**Audience:** Frank Imler, owner and Creative Director of IMLER + CO, deciding where to spend marketing time (site, case studies, Instagram, LinkedIn). The page is public so it can be shared and graded, so it shows counts only.

**What the audience needs to see quickly:** where things stand this period, whether each measure is on track, what is changing compared with the period before, and what needs attention.

## 2. What was built

A single static web page (`index.html`, `styles.css`, `app.js`) hosted on GitHub Pages at imler.co/growth/. It has no build step and no server code. On every load and every **Refresh data** click it downloads the four tabs of the Google Sheet as CSV and calculates everything in the browser.

Sections, top to bottom:

| Section | What it shows |
|---|---|
| Hero | Headline "imler.co analytics", a one-line purpose statement, the reporting period, and four summary boxes: Where things stand, On track?, What's changing, Needs attention |
| Key measures | Seven KPI cards with value, status (On track / Watch / Needs attention / No data yet, shown as text and color), target, change vs. the earlier period, and a sparkline. Clicking a card opens a detail panel with the definition, the calculation written out with the real numbers, thresholds, and the weekly values behind it |
| Funnel | Site users → Start-form clicks → Form visits → Requests (Studio) for the KPI window, with step-to-step conversion |
| Weekly trend | Line chart of site users (left axis) and start-form clicks and requests (right axis), last 12 weeks, with hover and keyboard-focus tooltips |
| Case study views | Views per case study and resume for the KPI window, sortable, with share bars |
| Weekly data | Every week in the sheet, sortable by any column |
| Data notes | Explanation of Leads (GA) vs. Requests (Studio), the Notes tab rendered as definitions, and a link to the source sheet |

`?demo` loads built-in sample numbers with a yellow "Sample data" banner, for previewing the layout. The page is set to `noindex` and is not linked from the imler.co navigation. It has no Google Analytics tag, so viewing it doesn't count as site traffic.

## 3. Data sources

| Measure | Original source | How it reaches the sheet |
|---|---|---|
| Site users, Sessions | Google Analytics 4 property for imler.co and start.imler.co (measurement ID G-3R2KRQXB4E), metrics `totalUsers`, `sessions` by ISO week | Apps Script, hourly |
| Start-form clicks | GA4 event `start_request_click` (any link from imler.co to start.imler.co), sent by `/ga.js` on imler.co | Apps Script, hourly |
| Form visits | GA4 `screenPageViews` where host is start.imler.co and path begins with `/start` | Apps Script, hourly |
| Leads (GA) | GA4 event `generate_lead`, fired in the browser when the start.imler.co form is accepted | Apps Script, hourly |
| Requests (Studio) | Rows in the Studio app's `project_requests` table (Supabase), counted by the database function `request_counts_by_week()` | Apps Script, hourly |
| Case study views | GA4 `screenPageViews` for each case study path on imler.co | Apps Script, hourly |
| Instagram followers | Instagram profile | Typed by hand every Monday |
| LinkedIn profile viewers (90 days) | LinkedIn profile Analytics, rolling 90-day total | Typed by hand every Monday |
| Targets and thresholds | Decided by Frank | Typed in the Targets tab |

**Sheet tabs:** Weekly (one row per Monday-start week), Case Studies (one row per week, one column per page), Targets (KPI key, green and yellow levels, unit), Notes (definitions and rules).

**Source of truth for leads:** Requests (Studio), because it is counted on the server and can't be hidden by ad blockers.

## 4. Data connection and dependencies

```
Google Analytics 4 ─┐
                    ├─► Apps Script "Growth Monitor Sync" (hourly) ─► Google Sheet ─► imler.co/growth (reads on load/refresh)
Supabase (Studio) ──┘                                                     ▲
Instagram, LinkedIn ──────────────── typed by hand on Mondays ────────────┘
```

- **Page → Sheet:** `app.js` fetches `https://docs.google.com/spreadsheets/d/<SHEET_ID>/gviz/tq?tqx=out:csv&headers=1&sheet=<Tab>` for each tab. The sheet must stay shared as "Anyone with the link can view", or the page shows an error banner.
- **Apps Script:** bound to the sheet (Extensions → Apps Script), project name "Growth Monitor Sync". It uses the Google Analytics Data API advanced service (`AnalyticsData`, v1beta) and `UrlFetchApp`, runs under frankimler@gmail.com's authorization, and has an hourly time-driven trigger created by `setup()`. It writes Weekly columns B–G and Case Studies columns B onward, adds new week rows as needed, and records its last run in Weekly!N2. It never touches follower or Notes columns. A reference copy is in `growth/apps-script/GrowthMonitor.gs`; the live copy holds the real GA4 property ID.
- **Supabase:** the Studio project, migration `0007_request_counts_by_week.sql` in `imlerco/imler-creative-client-portal`. The function returns only week start dates and counts (Mountain time, Monday-start weeks) and is callable with the publishable key.
- **Tracking code:** `/ga.js` on every public imler.co page (except /hours and /growth), and `src/lib/analytics.ts` on the start.imler.co form in the Studio app.
- **Column names the page depends on:** "Week of (Mon)", "Site users", "Sessions", "Start-form clicks", "Form visits", "Leads (GA)", "Requests (Studio)", "Instagram followers", "LinkedIn profile viewers (90 days)", "Notes". Target keys: site_users, start_clicks, requests, click_rate, lead_rate, ig_growth, li_viewers. Renaming any of these breaks the matching card.
- **Hosting:** GitHub Pages from the `main` branch of `imlerco/imler.co`. `styles.css` and `app.js` load with a `?v=` number that must be raised when they change, so browsers don't use stale copies.

## 5. Decisions and assumptions

| Decision | Reason |
|---|---|
| Weekly rows, KPIs over the last 4 finished weeks | Weekly numbers are too small and noisy for a one-person studio; 4 weeks smooths them. The current week is always partial (the sheet updates hourly), so it appears in the chart and table but not the KPIs |
| Before any week has finished, use whatever weeks exist | So the page shows something in the first week |
| Count targets scaled to the weeks available when fewer than 4 | One partial week shouldn't be judged against a 4-week target |
| Rates are window totals divided, not an average of weekly rates | Averages of small-week rates swing wildly |
| Period comparison at a weekly pace when the earlier period is shorter | Allows a comparison before 8 weeks of history exist |
| Lead count uses Requests (Studio), not Leads (GA) | Server-side count is complete; GA misses visitors with blockers (see Step 7 below) |
| LinkedIn uses profile viewers, not followers | Followers barely move week to week; viewers show attention from content and recruiters. LinkedIn only reports it as a rolling 90-day total, so the KPI is the latest reading |
| The 3 requests from Nov 16, 2026 are excluded | They were test entries made while building the form; the data starts Nov 30 |
| Counts only, no names, emails, budgets or client details | The page and sheet are public |
| Status shown as text and color | Readable without relying on color |

**Targets (green at or above / yellow at or above, per 4 weeks):** site users 300 / 150; start-form clicks 20 / 10; requests 4 / 2; click rate 5% / 3%; lead rate 1.5% / 0.75%; Instagram followers gained 40 / 15; LinkedIn profile viewers (latest) 150 / 75. These are starting assumptions set in December 2026, to revisit after 4 weeks of data.

**Conflicting numbers (playbook Step 7):** Leads (GA) and Requests (Studio) both count submitted project requests. Requests (Studio) is counted when the server saves the request; Leads (GA) is counted by the visitor's browser and is missed when tracking is blocked. Expect Requests ≥ Leads. The page uses Requests (Studio) and states the current-period difference in the Data notes.

## 6. Known limitations

- **Hourly, not instant:** sheet values can be up to an hour behind Google Analytics and Studio, and GA itself can take a few hours to finish processing a day.
- **Manual social numbers:** Instagram and LinkedIn need to be typed weekly; a missed Monday leaves a gap.
- **LinkedIn is a rolling total:** it can't show new viewers per week.
- **GA undercounts:** ad blockers and tracking protection hide some visitors, clicks and leads.
- **Public data:** anyone with the link can see the counts and the sheet.
- **Sheet changes can break the page:** renaming tabs, columns or target keys stops the matching section from loading.
- **Apps Script authorization:** if frankimler@gmail.com's Google permissions are revoked or the script is edited without saving, the hourly updates stop. Weekly!N2 shows the last successful run.
- **Time zones:** weeks run Monday to Sunday in Mountain time. GA uses its property time zone, which should stay set to Mountain.
- **Fonts:** the Franklin Gothic web font loads only on imler.co; other hosts fall back to Libre Franklin.

## Needs confirmation

- GA4 property time zone is set to Mountain (America/Denver).
- The targets above are still the ones Frank wants after the first 4 weeks of data.
- Who maintains the Apps Script if Frank's Google account changes.
