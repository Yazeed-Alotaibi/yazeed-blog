/* Build the standalone schedule health checker.
   node tools/checkerpage.js [--check] */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.join(__dirname, '..');
const sourceDir = path.join(root, 'src/checker');
/* React and esbuild are the simulation's own pinned copies. */
const gameDir = path.join(root, 'src/game');
const gameRequire = createRequire(path.join(gameDir, 'package.json'));
const site = 'https://yazeed.blog';
const { checker } = require('../content/pages.json');
const output = path.join(root, checker.slug + '.html');
const url = site + '/' + checker.slug + '.html';
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const escape = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

function metadata() {
  const { title, description, updated } = checker;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Calculation Desk', item: site + '/' },
          { '@type': 'ListItem', position: 2, name: 'Schedule health checker', item: url }
        ]
      },
      {
        '@type': 'WebApplication', name: 'Schedule health checker', url, description,
        applicationCategory: 'BusinessApplication', operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript', inLanguage: 'en', dateModified: updated,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }
      }
    ]
  };
  return `<title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${url}">
  <meta property="og:site_name" content="Calculation Desk">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:image" content="${site}/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>`;
}

/* A page view and nothing else. Nothing about a schedule is ever sent, and
   the fixed address keeps anything a visitor adds to the URL out of it. */
function analytics() {
  return `<script>
    if (location.origin === '${site}') {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', 'G-J4XTN125MF', { page_location: '${url}' });
      const tag = document.createElement('script');
      tag.async = true;
      tag.src = 'https://www.googletagmanager.com/gtag/js?id=G-J4XTN125MF';
      document.head.appendChild(tag);
    }
  </script>`;
}

function tokens(file, start, end) {
  const css = read(path.join(root, 'src/site/styles', file));
  const from = css.indexOf(start);
  const to = css.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error('Cannot locate design tokens in ' + file);
  return css.slice(from, to);
}

function build() {
  const esbuild = gameRequire('esbuild');
  const features = JSON.parse(read(path.join(root, 'src/features/manifest.json'))).features;
  const feature = features.find(f => f.kind === 'checker' && f.id === checker.slug && f.status !== 'draft');
  if (!feature) throw new Error('Missing checker in the feature manifest');
  const guide = read(path.join(root, 'content', checker.slug + '.html')).trim();
  const options = { minify: true, target: 'es2022', charset: 'utf8' };
  const css = [
    tokens('bench.css', '@font-face', '* { box-sizing:'),
    tokens('command-deck.css', ':root {', 'body {'),
    read(path.join(sourceDir, 'ui/checker.css'))
  ].join('\n');
  const styles = esbuild.transformSync(css, { ...options, loader: 'css' }).code;
  const bundle = (entry, more) => esbuild.buildSync({
    ...options, absWorkingDir: root, entryPoints: [entry], bundle: true, write: false, platform: 'browser',
    nodePaths: [path.join(gameDir, 'node_modules')], ...more
  /* "<!--" inside a script can swallow the closing tag that follows it. */
  }).outputFiles[0].text.replace(/<!--/g, '\\x3C!--');
  /* The engine is a script of its own because its text also starts the worker. */
  const engine = bundle('src/checker/core.js', { format: 'iife', globalName: 'PM_SCHEDULE' });
  const ui = bundle('src/checker/ui/App.jsx', {
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: '/*! React, React DOM and Scheduler\n' + read(path.join(gameDir, 'node_modules/react/LICENSE')) + '*/' }
  });
  if ([engine, ui].some(script => /<\/script\b/i.test(script)) || /<\/style\b/i.test(styles)) {
    throw new Error('Unsafe closing tag in a checker asset');
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${metadata()}
  <link rel="icon" href="data:,">
  <link rel="preload" href="fonts/libre-franklin-var.woff2" as="font" type="font/woff2" crossorigin>
  <style>${styles}</style>
  ${analytics()}
</head>
<body data-family="${escape(feature.instrumentFamily)}">
  <!-- Generated by tools/checkerpage.js from src/checker/ and content/. -->
  <a href="#guide" class="skip">Skip to the guide</a>
  <header class="doc-head">
    <a href="/"><b aria-hidden="true">Σ</b><span class="brand-name">Calculation Desk</span></a>
    <a href="/#calc-sections">Open all calculators</a>
  </header>
  <main>
    <div id="app-root">
      <div class="empty-shell"><div class="opening">
        <h1>Schedule health checker</h1>
        <p>Open a Primavera P6 or Microsoft Project schedule. See which activities break the logic, the float or the dates, and what to ask the contractor to fix.</p>
        <noscript><p>Enable JavaScript to check a schedule. You can read the guide below without it.</p></noscript>
      </div></div>
    </div>
    <article id="guide" tabindex="-1" aria-labelledby="guide-title">
      ${guide}
    </article>
  </main>
  <script id="engine">
${engine}</script>
  <script>
${ui}</script>
</body>
</html>
`;
}

function main(args) {
  if (args.length > 1 || (args.length && args[0] !== '--check')) {
    console.error('Usage: node tools/checkerpage.js [--check]');
    return 2;
  }
  const html = build();
  const same = fs.existsSync(output) && fs.readFileSync(output, 'utf8') === html;
  if (args.length && !same) {
    console.error('Schedule checker page missing or stale. Run node tools/check.js.');
    return 1;
  }
  if (!same) fs.writeFileSync(output, html);
  console.log(path.basename(output) + (same ? ' is current' : ' written'));
  return 0;
}

module.exports = { build };
if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    if (error.code === 'MODULE_NOT_FOUND') console.error('Run npm ci --prefix src/game first.');
    process.exitCode = 1;
  }
}
