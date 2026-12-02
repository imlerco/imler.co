// Google Analytics 4 for imler.co. Feeds the imler.co Growth Monitor.
window.dataLayer = window.dataLayer || [];
function gtag(){ dataLayer.push(arguments); }
gtag('js', new Date());
gtag('config', 'G-3R2KRQXB4E');

// Key events: clicks toward the request form and out to social profiles.
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a[href]');
  if (!a) return;
  var url;
  try { url = new URL(a.href, location.href); } catch (_) { return; }
  var host = url.hostname.replace(/^www\./, '');
  var from = location.pathname;
  if (host === 'start.imler.co') {
    gtag('event', 'start_request_click', { link_url: url.href, from_page: from, link_text: (a.textContent || '').trim().slice(0, 60) });
  } else if (url.protocol === 'mailto:') {
    gtag('event', 'email_click', { from_page: from });
  } else {
    var networks = { 'linkedin.com': 'linkedin', 'instagram.com': 'instagram', 'behance.net': 'behance', 'frankimler.myportfolio.com': 'adobe_portfolio' };
    if (networks[host]) gtag('event', 'social_click', { network: networks[host], link_url: url.href, from_page: from });
  }
});
