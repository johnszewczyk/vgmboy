const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const serverDir = `${__dirname}/..`;
const sbMobileCss = readFileSync(`${serverDir}/static/accounts/sb-mobile.css`, 'utf8');
const adminCss = readFileSync(`${serverDir}/static/accounts/admin.css`, 'utf8');
const adminJs = readFileSync(`${serverDir}/static/accounts/admin.js`, 'utf8');
const baseHtml = readFileSync(`${serverDir}/templates/accounts/base.html`, 'utf8');

test('sb-mobile.css applies the spcboy-mobile charcoal/dodgerblue card theme across non-player mobile pages', () => {
  assert.match(sbMobileCss, /--sb-m-bg:\s*#101316;/);
  assert.match(sbMobileCss, /--sb-m-chrome:\s*#14181c;/);
  assert.match(sbMobileCss, /--sb-m-card:\s*#181d22;/);
  assert.match(sbMobileCss, /--sb-m-line:\s*#293138;/);
  assert.match(sbMobileCss, /--sb-m-accent:\s*dodgerblue;/);

  // Server info / Admin page (/accounts/)
  assert.match(sbMobileCss, /body\.sbonline-site \.accounts-section\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.metric-card\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.metric-card\.metric-primary\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site :is\(\.account-card-grid > \.account-card,\s*\.invitation-card-grid > \.invitation-card\)\s*\{[\s\S]*background:\s*var\(--sb-m-card-inner\)/);
  assert.match(sbMobileCss, /body\.sbonline-site \.invitation-code-control input\s*\{/);

  // Profile & public profile pages (/profile/, /members/<id>/)
  assert.match(sbMobileCss, /body\.sbonline-site \.profile-identity-card\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.profile-tabs\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.profile-tabs a\[aria-selected="true"\][\s\S]*background:\s*var\(--sb-m-accent\)/);
  assert.match(sbMobileCss, /body\.sbonline-site \.profile-usage-section\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.profile-track-list > li\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.favorite-album-list > li\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.passkey-list li\s*\{/);

  // Log & auth/flow pages (/site-log/, /login/, /join/, etc.)
  assert.match(sbMobileCss, /body\.sbonline-site \.site-log-summary\s*\{/);
  assert.match(sbMobileCss, /body\.sbonline-site \.login-shell,/);
  assert.match(sbMobileCss, /font:\s*16px\/1\.3 var\(--sb-m-font\)/);

  // Balanced braces check
  const opens = (sbMobileCss.match(/\{/g) || []).length;
  const closes = (sbMobileCss.match(/\}/g) || []).length;
  assert.equal(opens, closes);
});

test('account-card-heading removes dead avatar column and base/admin.js set mobile theme-color', () => {
  assert.doesNotMatch(adminCss, /\.account-card-heading\s*\{[^}]*6ch/);
  assert.match(baseHtml, /admin\.css'\s*%\}\?v=20261201-mobile-theme-1/);
  assert.match(baseHtml, /sb-mobile\.css'\s*%\}\?v=20261201-mobile-theme-1/);
  assert.match(baseHtml, /admin\.js'\s*%\}\?v=20261201-mobile-theme-1/);

  const themeMeta = { content: '' };
  const root = { dataset: { themeMode: 'dark' } };
  const docListeners = new Map();
  const context = vm.createContext({
    document: {
      documentElement: root,
      body: { classList: { contains: (c) => c === 'sbonline-site' } },
      querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? themeMeta : null),
      querySelectorAll: () => [],
      addEventListener: (t, fn) => docListeners.set(t, fn),
    },
    window: {
      isSecureContext: false,
      matchMedia: (q) => ({
        matches: q === '(max-width: 780px)' || q === '(prefers-color-scheme: dark)',
        addEventListener() {},
      }),
    },
  });
  vm.runInContext(adminJs, context);
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(themeMeta.content, '#14181c');
});
