'use strict';

// NODE_PATH=/path/to/playwright/node_modules xvfb-run -a node tests/game-browser.cjs
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

const root = resolve(__dirname, '..');
const route = '/project-management-simulation.html';
const mobile = { viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true };
const timeout = 5000;
const screenshots = process.env.GAME_BROWSER_SCREENSHOTS;

async function startServer() {
  const server = createServer(async (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    const path = new URL(req.url, 'http://localhost').pathname;
    const font = /^\/fonts\/[\w.-]+\.woff2$/.test(path);
    if (path === route || font) {
      try {
        res.setHeader('Content-Type', font ? 'font/woff2' : 'text/html; charset=utf-8');
        res.end(await readFile(root + path));
        return;
      } catch (error) {
        console.error(error);
      }
    }
    res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

async function heading(page) {
  const h1 = page.getByRole('heading', { level: 1 });
  assert.equal(await h1.count(), 1);
  assert.ok(await h1.isVisible(), 'The main heading must be visible');
  assert.match(await h1.textContent(), /project management simulation/i);
}

async function open(page, url, seed) {
  page.setDefaultTimeout(timeout);
  await page.bringToFront();
  await page.goto('about:blank');
  const response = await page.goto(url + '#' + seed);
  assert.equal(response.status(), 200);
  assert.equal(await page.evaluate(() => document.visibilityState), 'visible');
  await page.evaluate(() => document.fonts.ready);
}

async function play(page, url, { seed, answers, grade, message }) {
  await open(page, url, seed);
  const activate = await page.evaluate(() => navigator.maxTouchPoints > 0) ? 'tap' : 'click';
  const press = name => page.getByRole('button', { name, exact: true })[activate]();
  await page.getByRole('button', { name: 'Start month 1', exact: true }).waitFor();
  await heading(page);
  if (screenshots && seed === 'QA2093') {
    await page.screenshot({
      path: resolve(screenshots, 'charter-' + page.viewportSize().width + '.png')
    });
  }
  await press('Start month 1');
  for (const [index, letter] of Array.from(answers).entries()) {
    const option = page.locator('.responses button').nth(letter.charCodeAt(0) - 65);
    await option.waitFor();
    await heading(page);
    await option[activate]();
    await heading(page);
    await press(index + 1 === answers.length ? 'View close-out report' : 'Next month');
  }
  await page.getByRole('heading', { name: 'Close-out report', exact: true }).waitFor();
  await heading(page);
  assert.equal(await page.locator('.verdict b').innerText(), grade);
  assert.match(await page.locator('.verdict').innerText(), new RegExp(answers.length + ' of 10 months played'));
  if (message) assert.match(await page.locator('.workspace').innerText(), message);
}

async function canvasFrame(page, name) {
  assert.equal(await page.evaluate(() => document.visibilityState), 'visible');
  return page.locator('.site canvas').screenshot({ path: screenshots && resolve(screenshots, name + '.png') });
}

// Compare rendered pixels with a small tolerance for antialiasing and moving machinery.
async function changedPixels(page, first, second) {
  return page.evaluate(async images => {
    const [before, after] = await Promise.all(images.map(async source => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + source;
      await image.decode();
      return image;
    }));
    if (before.width !== after.width || before.height !== after.height) return 1;
    const canvas = new OffscreenCanvas(before.width, before.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    // Focus on the building and exclude the road and most of the moving crane.
    const left = Math.round(canvas.width * 0.35);
    const top = Math.round(canvas.height * 0.18);
    const width = Math.round(canvas.width * 0.40);
    const height = Math.round(canvas.height * 0.46);
    const pixels = image => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      return context.getImageData(left, top, width, height).data;
    };
    const a = pixels(before);
    const b = pixels(after);
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 10) count++;
    }
    return count / (width * height);
  }, [first.toString('base64'), second.toString('base64')]);
}

async function checkReplay(page) {
  assert.match(await page.locator('.readings').innerText(), /97\.1%/);
  const canvas = page.locator('.site canvas');
  const ratio = await canvas.evaluate(canvas => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.intersectionRatio);
    });
    observer.observe(canvas);
  }));
  assert.ok(ratio > 0, 'The canvas must intersect the viewport before replay');
  assert.equal(await page.locator('.site.flat').count(), 0, 'Replay must exercise the WebGL renderer');
  const finalNotice = await page.locator('.site-notice').innerText();
  const finalFrame = await canvasFrame(page, 'close-out');
  await page.getByRole('button', { name: 'Watch build', exact: true }).tap();
  let previousFrame = finalFrame;
  for (let month = 1; month <= 10; month++) {
    await page.waitForFunction(month =>
      document.querySelector('.site-notice')?.textContent.startsWith('Month ' + month + ' · '), month);
    const frame = await canvasFrame(page, 'replay-' + month);
    assert.ok(!frame.equals(previousFrame), 'Canvas must change in replay month ' + month);
    if (month === 1) assert.ok(await changedPixels(page, finalFrame, frame) > 0.25, 'The first month must show early construction');
    previousFrame = frame;
  }
  await page.getByRole('button', { name: 'Watch build', exact: true }).waitFor();
  assert.equal(await page.locator('.site-notice').innerText(), finalNotice);
  const finishedFrame = await canvasFrame(page, 'replay-finished');
  await page.getByRole('button', { name: 'Pause motion' }).tap();
  const pausedFrame = await canvasFrame(page, 'close-out-paused');
  for (const [label, frame] of [['Initial close-out', finalFrame], ['Replay return', finishedFrame]]) {
    const difference = await changedPixels(page, pausedFrame, frame);
    assert.ok(difference < 0.12, label + ' must show the final built site, pixel difference ' + difference);
  }
  console.log('QA2093 grade A, 97.1% earned, replay months 1–10 and final site restored');
}

async function main() {
  const server = await startServer();
  try {
    const url = 'http://127.0.0.1:' + server.address().port + route;
    const browser = await chromium.launch({ headless: false, executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--enable-unsafe-swiftshader'] });
    try {
      const page = await browser.newPage({ ...mobile, reducedMotion: 'no-preference' });
      await play(page, url, { seed: 'QA2093', answers: 'BBACBACBAB', grade: 'A' });
      await checkReplay(page);
      await page.close();
      for (const device of [mobile, { viewport: { width: 1366, height: 900 } }]) {
        const smoke = await browser.newPage({ ...device, reducedMotion: 'reduce' });
        await play(smoke, url, {
          seed: 'QA2093', answers: 'AACB', grade: 'F', message: /cost efficiency fell below/
        });
        await play(smoke, url, {
          seed: 'X700', answers: 'ABCBCBDCCA', grade: 'B', message: /Handover on hold.*Lifts uncertified/
        });
        await smoke.close();
        console.log('Cancellation and blocked handover at ' + device.viewport.width + 'px');
      }
      const staticPage = await browser.newPage({ ...mobile, javaScriptEnabled: false });
      await open(staticPage, url, 'QA2093');
      await heading(staticPage);
      if (screenshots) await staticPage.screenshot({ path: resolve(screenshots, 'charter-no-js-384.png') });
      console.log('One visible simulation heading through play and with JavaScript disabled');
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
