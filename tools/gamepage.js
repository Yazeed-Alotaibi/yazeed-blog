/* Build the standalone simulation and its static guide.
   node tools/gamepage.js [--check] */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.join(__dirname, '..');
const gameDir = path.join(root, 'src/game');
const gameRequire = createRequire(path.join(gameDir, 'package.json'));
const site = 'https://yazeed.blog';
const { simulation, pages } = require('../content/pages.json');
const output = path.join(root, simulation.slug + '.html');
const url = site + '/' + simulation.slug + '.html';
const shareImage = site + '/hold-the-line-og.png';
const shareImageAlt = 'Hold the Line project management simulation. A tower crane works above a partially built office, with the remaining work outlined in blue.';
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const escape = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

function metadata() {
  const { title, description, updated } = simulation;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Calculation Desk', item: site + '/' },
          { '@type': 'ListItem', position: 2, name: 'Hold the Line', item: url }
        ]
      },
      {
        '@type': 'WebApplication', name: 'Hold the Line', url, description,
        applicationCategory: 'GameApplication', operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript', inLanguage: 'en', dateModified: updated,
        image: shareImage, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }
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
  <meta property="og:image" content="${shareImage}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escape(shareImageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>`;
}

// Keep previews off the live property. The scenario and query never enter
// the configured page location, even when the player starts another run.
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

// Take the shared fonts and design tokens, leaving the desk layout behind.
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
  const feature = features.find(f => f.kind === 'simulation' && f.id === simulation.slug && f.status !== 'draft');
  if (!feature) throw new Error('Missing simulation in the feature manifest');
  const calculators = simulation.related.map(({ card, label }) => {
    const page = pages.find(p => p.card === card);
    if (!page) throw new Error('No calculator page for ' + card);
    return { label, href: page.slug + '.html' };
  });
  const guide = read(path.join(root, 'content', simulation.slug + '.html')).trim();
  const options = { minify: true, target: 'es2020', charset: 'utf8' };
  const css = [
    tokens('bench.css', '@font-face', '* { box-sizing:'),
    tokens('command-deck.css', ':root {', 'body {'),
    read(path.join(gameDir, 'game.css'))
  ].join('\n');
  const styles = esbuild.transformSync(css, { ...options, loader: 'css' }).code;
  const scripts = ['rng.js', 'events.js', 'engine.js'].map(file =>
    esbuild.transformSync(read(path.join(gameDir, file)), options).code);
  const ui = esbuild.buildSync({
    ...options,
    absWorkingDir: gameDir,
    entryPoints: ['App.jsx'],
    jsx: 'automatic',
    bundle: true,
    write: false,
    platform: 'browser',
    define: {
      'process.env.NODE_ENV': '"production"',
      __REPORT_CALCULATORS__: JSON.stringify(calculators)
    },
    banner: { js: '/*! React, React DOM and Scheduler\n' + read(path.join(gameDir, 'node_modules/react/LICENSE')) + '*/' }
  });
  scripts.push(ui.outputFiles[0].text);
  if (scripts.some(script => /<\/script\b/i.test(script)) || /<\/style\b/i.test(styles)) {
    throw new Error('Unsafe closing tag in a game asset');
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
  <!-- Generated by tools/gamepage.js from src/game/ and content/. -->
  <a href="#guide" class="skip" data-jump>Skip to game guide</a>
  <main>
    <div id="game" tabindex="-1">
      <div class="masthead charter">
        <h1>Hold the Line <span class="game-subtitle">A project management simulation</span></h1>
        <noscript><p>Enable JavaScript to play. You can read the guide below without it.</p></noscript>
      </div>
    </div>
    <article id="guide" tabindex="-1" aria-labelledby="guide-title">
      ${guide}
    </article>
  </main>
  ${scripts.map(code => `<script>\n${code}</script>`).join('\n  ')}
</body>
</html>
`;
}

function main(args) {
  if (args.length > 1 || (args.length && args[0] !== '--check')) {
    console.error('Usage: node tools/gamepage.js [--check]');
    return 2;
  }
  const html = build();
  const same = fs.existsSync(output) && fs.readFileSync(output, 'utf8') === html;
  if (args.length && !same) {
    console.error('Simulation page missing or stale. Run node tools/check.js.');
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
