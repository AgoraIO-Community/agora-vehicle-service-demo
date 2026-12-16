import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { POST } from '../app/api/service/route';
import { mockService } from './mock-service';

async function test() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const traffic = mockService();
  try {
    for (const [width, height] of [
      [1366, 900],
      [390, 844],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: width === 390,
        hasTouch: width === 390,
      });
      page.setDefaultTimeout(7000);
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.routeWebSocket(/.*/, (socket) => {
        void socket.close();
      });
      await page.route('**/*', async (r) => {
        const req = r.request();
        if (req.url() === 'http://127.0.0.1:3213/api/service') {
          const response = await POST(
            new Request(req.url(), { method: 'POST', headers: req.headers(), body: req.postData() }),
          );
          return r.fulfill({
            status: response.status,
            contentType: 'application/json',
            headers: Object.fromEntries(response.headers),
            body: await response.text(),
          });
        }
        if (req.url().startsWith('http://127.0.0.1:3213/') && !req.url().includes('/api/'))
          return r.continue();
        return r.abort();
      });
      const button = (name: string | RegExp) =>
        page.getByRole('button', { name, exact: typeof name === 'string' });
      const snap = async (label: string) => {
        await page.locator('.service-panel fieldset[aria-busy="true"]').waitFor({ state: 'detached' });
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await page.screenshot({ path: 'docs/evidence/' + width + '-' + label + '.png', fullPage: true });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          'overflow ' + label,
        );
        console.log('PASS', width, label);
      };
      const start = async () => {
        await button('Use without voice').click();
        await button('2023 Mazda CX-5').waitFor();
      };
      const contact = async () => {
        await page.getByLabel('Name', { exact: true }).fill('Demo Driver');
        await page.getByLabel('Email', { exact: true }).fill('demo@example.test');
        await button('Review appointment').click();
        await button('Confirm booking').waitFor();
      };
      await page.goto('http://127.0.0.1:3213/');
      await snap('home');
      await start();
      await button('2023 Mazda CX-5').click();
      await snap('intake');
      await button('Check guidance').click();
      await page.locator('summary').filter({ hasText: 'Read excerpt' }).click();
      assert.equal(
        await page.getByRole('link', { name: /Inspecting Washer/ }).getAttribute('href'),
        'https://www.mazdausa.com/static/manuals/2023/cx-5/contents/07030901.html',
      );
      await snap('source');
      await button('Edit').click();
      await page.getByLabel('Year', { exact: true }).fill('2022');
      await button('Check guidance').click();
      await page.getByText(/No matching manual/).waitFor();
      assert.equal(await page.locator('.service-note a').count(), 0);
      await snap('unsupported');
      await page.getByText(/Monday through Friday, 09:00 to 17:00/).waitFor();
      traffic.availability = 'none';
      await button(/General inspection/).click();
      await page.getByText(/No openings found/).waitFor();
      await snap('no-slots');
      traffic.availability = 'open';
      await button(/Routine maintenance/).click();
      const slots = page.locator('.service-slots button');
      await slots.first().click();
      await snap('slots');
      const count = traffic.writes.length;
      traffic.outcome = 'accepted';
      await contact();
      await button('Change selection').click();
      await button(/General inspection/).click();
      await slots.nth(1).click();
      const label = await slots.nth(1).getAttribute('aria-label');
      assert.ok(label && label.includes(' · America/New_York'));
      await contact();
      assert.ok(
        (await page.locator('[data-status=review]').innerText()).includes(label),
      );
      assert.equal(traffic.writes.length, count);
      await snap('review');
      await button('Confirm booking').click();
      await page.getByText(/Appointment confirmed by/).waitFor();
      assert.equal(traffic.writes.length, count + 1);
      assert.equal(traffic.writes.at(-1)?.eventTypeId, 101);
      await snap('booked');
      await button('Close').click();
      await start();
      await button('2023 Mazda CX-5').click();
      await page.getByLabel('What’s happening?').fill('My brakes failed');
      await button('Check guidance').click();
      await page.getByText(/roadside assistance/).waitFor();
      assert.equal(await button(/General inspection/).count(), 0);
      await snap('urgent');
      await button('Edit').click();
      await page.getByLabel('What’s happening?').fill('Rattling over bumps');
      await button('Check guidance').click();
      await button(/Routine maintenance/).click();
      await slots.first().click();
      await contact();
      traffic.outcome = 'timeout';
      await button('Confirm booking').click();
      await page.getByText(/Booking unresolved/).waitFor();
      assert.equal(await button('Confirm booking').count(), 0);
      assert.equal(traffic.writes.length, count + 2);
      await snap('timeout');
      await button('Check status').click();
      await page.getByText(/Appointment confirmed by/).waitFor();
      assert.equal(traffic.writes.length, count + 2);
      await snap('recovered');
      await button('Close').click();
      for (const [shortcut, eventId] of [[/General inspection/, '101'], [/Routine maintenance/, '102']] as const) {
        await button(shortcut).click();
        await button('2023 Mazda CX-5').click();
        await button('Check openings').click();
        await slots.first().waitFor();
        assert.equal(traffic.gets.at(-1)?.searchParams.get('eventTypeId'), eventId);
        assert.equal(await button(shortcut).getAttribute('aria-pressed'), 'true');
        await button('Close').click();
      }
      await button(/Owner’s manual/).click();
      await button('Check guidance').waitFor();
      await button('Close').click();
      assert.equal(traffic.writes.length, count + 2);
      console.log('PASS', width, 'manual and service shortcuts');
      await page.route('**/api/service', (route) =>
        route.fulfill({
          status: 429,
          headers: { 'Retry-After': '32' },
          json: { error: 'Too many new sessions.' },
        }),
      );
      await button('Use without voice').click();
      await page.getByText('Too many new sessions. Try again in 1 minute.').waitFor();
      assert.equal(await page.getByText('Connection needs attention').count(), 0);
      await snap('limited');
      await page.route('**/api/generate-agora-token', (route) =>
        route.fulfill({ json: { uid: '991', token: 'offline', channel: 'offline-test' } }),
      );
      await page.route('**/api/invite-agent', (route) =>
        route.fulfill({
          status: 429,
          headers: { 'Retry-After': '121' },
          json: { error: 'Too many new sessions.' },
        }),
      );
      await button('Talk to a service advisor').click();
      await page.getByText('Too many new sessions. Try again in 3 minutes.').waitFor();
      assert.equal(await page.locator('.service-panel').count(), 0);
      assert.equal(await button('End voice session').count(), 0);
      await snap('limited-voice');
      assert.deepEqual(errors, []);
      await page.close();
    }
    assert.deepEqual(traffic.unexpected, []);
    console.log('PASS desktop and mobile simulated provider, POST count', traffic.writes.length);
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
