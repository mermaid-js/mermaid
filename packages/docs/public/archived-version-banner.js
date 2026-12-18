(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var host = window.location.hostname;
  if (host !== 'mermaid.js.org' && host !== 'localhost' && host !== '127.0.0.1') {
    return;
  }

  var scriptEl =
    document.currentScript || document.querySelector('script[src*="/archived-version-banner.js"]');
  var currentMajor = Number((scriptEl && scriptEl.getAttribute('data-mermaid-major')) || '');
  var currentVersion = (scriptEl && scriptEl.getAttribute('data-mermaid-version')) || '';

  if (!currentMajor) {
    var pathMatch = /^\/v(\d+)(\/|$)/.exec(window.location.pathname);
    if (pathMatch) currentMajor = Number(pathMatch[1]);
  }
  if (!currentMajor) return;

  if (document.getElementById('mermaid-archived-version-banner')) return;

  var BANNER_HEIGHT = '36px';
  document.documentElement.style.setProperty('--vp-layout-top-height', BANNER_HEIGHT);

  var style = document.createElement('style');
  style.textContent = [
    '#mermaid-archived-version-banner {',
    '  position: fixed;',
    '  top: 0;',
    '  left: 0;',
    '  right: 0;',
    '  z-index: 40;',
    '  height: ' + BANNER_HEIGHT + ';',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  gap: 10px;',
    '  padding: 0 14px;',
    '  background: var(--vp-c-bg-soft, #f6f6f7);',
    '  border-bottom: 1px solid var(--vp-c-divider, rgba(60, 60, 67, 0.12));',
    '  color: var(--vp-c-text-1, #213547);',
    '  font-family: var(--vp-font-family-base, system-ui, -apple-system, sans-serif);',
    '  font-size: 13px;',
    '  line-height: 1;',
    '  box-sizing: border-box;',
    '}',
    '.dark #mermaid-archived-version-banner {',
    '  background: var(--vp-c-bg-soft, #202127);',
    '  border-bottom-color: var(--vp-c-divider, rgba(82, 82, 89, 0.48));',
    '  color: var(--vp-c-text-1, #dfdfd6);',
    '}',
    '#mermaid-archived-version-banner .mavb-badge {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  padding: 3px 7px;',
    '  border-radius: 999px;',
    '  background: rgba(255, 53, 112, 0.14);',
    '  color: #b50950;',
    '  font-weight: 600;',
    '  font-size: 11px;',
    '  white-space: nowrap;',
    '}',
    '.dark #mermaid-archived-version-banner .mavb-badge {',
    '  background: rgba(255, 144, 186, 0.18);',
    '  color: #ff90ba;',
    '}',
    '#mermaid-archived-version-banner .mavb-text {',
    '  white-space: nowrap;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '}',
    '#mermaid-archived-version-banner .mavb-link {',
    '  color: var(--vp-c-brand-1, #b50950);',
    '  font-weight: 600;',
    '  text-decoration: none;',
    '  white-space: nowrap;',
    '}',
    '.dark #mermaid-archived-version-banner .mavb-link {',
    '  color: var(--vp-c-brand-1, #ff90ba);',
    '}',
    '#mermaid-archived-version-banner .mavb-link:hover {',
    '  text-decoration: underline;',
    '}',
    '#mermaid-archived-version-banner .mavb-select {',
    '  height: 24px;',
    '  padding: 0 6px;',
    '  border-radius: 6px;',
    '  border: 1px solid var(--vp-c-divider, rgba(60, 60, 67, 0.29));',
    '  background: var(--vp-c-bg, #ffffff);',
    '  color: inherit;',
    '  font-size: 12px;',
    '  cursor: pointer;',
    '}',
    '.dark #mermaid-archived-version-banner .mavb-select {',
    '  background: var(--vp-c-bg, #1b1b1f);',
    '}',
    '@media (max-width: 640px) {',
    '  #mermaid-archived-version-banner .mavb-detail { display: none; }',
    '}',
  ].join('\n');
  document.head.appendChild(style);

  function getRelativeDocPath() {
    var prefix = '/v' + currentMajor + '/';
    var pathname = window.location.pathname;
    if (pathname.indexOf(prefix) === 0) {
      return pathname.slice(prefix.length);
    }
    return '';
  }

  function navigateToVersion(targetBasePath) {
    var normalizedBase = targetBasePath.endsWith('/') ? targetBasePath : targetBasePath + '/';
    var rel = getRelativeDocPath();
    if (!rel || rel === 'index.html') {
      window.location.href = normalizedBase + window.location.hash;
      return;
    }
    var candidate = normalizedBase + rel;
    fetch(candidate, { method: 'HEAD' })
      .then(function (res) {
        window.location.href = (res.ok ? candidate : normalizedBase) + window.location.hash;
      })
      .catch(function () {
        window.location.href = normalizedBase;
      });
  }

  var banner = document.createElement('div');
  banner.id = 'mermaid-archived-version-banner';
  banner.className = 'vp-raw';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Documentation version notice');

  var badge = document.createElement('span');
  badge.className = 'mavb-badge';
  badge.textContent = 'v' + currentMajor + (currentVersion ? ' (' + currentVersion + ')' : '');

  var text = document.createElement('span');
  text.className = 'mavb-text';
  text.innerHTML =
    'Archived docs<span class="mavb-detail"> for Mermaid v' + currentMajor + '</span>.';

  var latestLink = document.createElement('a');
  latestLink.className = 'mavb-link';
  latestLink.href = '/';
  latestLink.target = '_self';
  latestLink.textContent = 'View latest →';
  latestLink.addEventListener('click', function (e) {
    e.preventDefault();
    navigateToVersion('/');
  });

  banner.appendChild(badge);
  banner.appendChild(text);
  banner.appendChild(latestLink);
  document.body.prepend(banner);

  fetch('/versions.json')
    .then(function (res) {
      return res.ok ? res.json() : null;
    })
    .then(function (manifest) {
      if (!manifest || !manifest.latest) return;
      latestLink.textContent = 'View latest (v' + manifest.latest.major + ') →';

      var select = document.createElement('select');
      select.className = 'mavb-select';
      select.setAttribute('aria-label', 'Switch documentation version');

      var latestOpt = document.createElement('option');
      latestOpt.value = manifest.latest.path || '/';
      latestOpt.textContent = 'v' + manifest.latest.major + ' (Latest)';
      select.appendChild(latestOpt);

      var archived = Array.isArray(manifest.archived) ? manifest.archived : [];
      archived.forEach(function (item) {
        var opt = document.createElement('option');
        opt.value = item.path;
        opt.textContent = 'v' + item.major + ' (' + item.version + ')';
        if (item.major === currentMajor) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });

      select.addEventListener('change', function () {
        navigateToVersion(select.value);
      });

      banner.appendChild(select);
    })
    .catch(function () {
      // Ignore manifest fetch failure; static latest link still works.
    });
})();
