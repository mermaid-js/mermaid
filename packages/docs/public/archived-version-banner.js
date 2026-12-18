(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var host = window.location.hostname;
  if (host !== 'mermaid.js.org' && host !== 'localhost' && host !== '127.0.0.1') return;

  var script =
    document.currentScript || document.querySelector('script[src*="/archived-version-banner.js"]');
  var pathMatch = /^\/v(\d+)(\/|$)/.exec(window.location.pathname);
  var major = Number(
    (script && script.getAttribute('data-mermaid-major')) || (pathMatch && pathMatch[1]) || ''
  );
  var version = (script && script.getAttribute('data-mermaid-version')) || '';
  if (!major || document.getElementById('mermaid-archived-version-banner')) return;

  document.documentElement.style.setProperty('--vp-layout-top-height', '36px');
  var style = document.createElement('style');
  style.textContent =
    '#mermaid-archived-version-banner{position:fixed;inset:0 0 auto;z-index:40;height:36px;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 14px;background:var(--vp-c-bg-soft,#f6f6f7);border-bottom:1px solid var(--vp-c-divider,rgba(60,60,67,.12));color:var(--vp-c-text-1,#213547);font:13px/1 var(--vp-font-family-base,system-ui,sans-serif);box-sizing:border-box}' +
    '.dark #mermaid-archived-version-banner{background:var(--vp-c-bg-soft,#202127);border-bottom-color:var(--vp-c-divider,rgba(82,82,89,.48));color:var(--vp-c-text-1,#dfdfd6)}' +
    '#mermaid-archived-version-banner .mavb-badge{padding:3px 7px;border-radius:999px;background:rgba(255,53,112,.14);color:#b50950;font-weight:600;font-size:11px;white-space:nowrap}' +
    '.dark #mermaid-archived-version-banner .mavb-badge{background:rgba(255,144,186,.18);color:#ff90ba}' +
    '#mermaid-archived-version-banner .mavb-link{color:var(--vp-c-brand-1,#b50950);font-weight:600;text-decoration:none;white-space:nowrap}' +
    '.dark #mermaid-archived-version-banner .mavb-link{color:var(--vp-c-brand-1,#ff90ba)}' +
    '#mermaid-archived-version-banner .mavb-link:hover{text-decoration:underline}' +
    '#mermaid-archived-version-banner .mavb-select{height:24px;padding:0 6px;border-radius:6px;border:1px solid var(--vp-c-divider,rgba(60,60,67,.29));background:var(--vp-c-bg,#fff);color:inherit;font-size:12px;cursor:pointer}' +
    '.dark #mermaid-archived-version-banner .mavb-select{background:var(--vp-c-bg,#1b1b1f)}' +
    '@media(max-width:640px){#mermaid-archived-version-banner .mavb-detail{display:none}}';
  document.head.appendChild(style);

  function switchVersion(targetBase) {
    var base = targetBase.endsWith('/') ? targetBase : targetBase + '/';
    var prefix = '/v' + major + '/';
    var rel =
      window.location.pathname.indexOf(prefix) === 0
        ? window.location.pathname.slice(prefix.length)
        : '';
    if (!rel || rel === 'index.html') {
      window.location.href = base + window.location.hash;
      return;
    }
    var candidate = base + rel;
    fetch(candidate, { method: 'HEAD' })
      .then(function (res) {
        window.location.href = (res.ok ? candidate : base) + window.location.hash;
      })
      .catch(function () {
        window.location.href = base;
      });
  }

  var bar = document.createElement('div');
  bar.id = 'mermaid-archived-version-banner';
  bar.className = 'vp-raw';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Documentation version notice');

  var badge = document.createElement('span');
  badge.className = 'mavb-badge';
  badge.textContent = 'v' + major + (version ? ' (' + version + ')' : '');

  var text = document.createElement('span');
  text.innerHTML = 'Archived docs<span class="mavb-detail"> for Mermaid v' + major + '</span>.';

  var link = document.createElement('a');
  link.className = 'mavb-link';
  link.href = '/';
  link.target = '_self';
  link.textContent = 'View latest →';
  link.addEventListener('click', function (e) {
    e.preventDefault();
    switchVersion('/');
  });

  bar.append(badge, text, link);
  document.body.prepend(bar);

  fetch('/versions.json')
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (manifest) {
      if (!manifest || !manifest.latest) return;
      link.textContent = 'View latest (v' + manifest.latest.major + ') →';
      var select = document.createElement('select');
      select.className = 'mavb-select';
      select.setAttribute('aria-label', 'Switch documentation version');
      select.add(
        new Option('v' + manifest.latest.major + ' (Latest)', manifest.latest.path || '/')
      );
      (manifest.archived || []).forEach(function (item) {
        select.add(
          new Option(
            'v' + item.major + ' (' + item.version + ')',
            item.path,
            false,
            item.major === major
          )
        );
      });
      select.addEventListener('change', function () {
        switchVersion(select.value);
      });
      bar.appendChild(select);
    })
    .catch(function () {});
})();
