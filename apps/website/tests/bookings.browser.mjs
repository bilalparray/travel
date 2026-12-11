import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function verifyBookings(page, base) {
  const originalViewport = page.viewportSize();
  const folder = resolve('docs/bookings/screenshots');
  await mkdir(folder, { recursive: true });
  const screenshots = (name) => process.env.BOOKING_BROWSER_SKIP_BOOKING_SCREENSHOTS ? Promise.resolve() :
    page.screenshot({ path: resolve(folder, name + '.png'), fullPage: true, animations: 'disabled' });
  const paths = ['package/valley-walking-tour', 'hotel/riverside-lodge', 'car/valley-shuttle'];
  const name = 'Synthetic Booking Browser Test';
  const email = 'synthetic-booking-browser@example.test';
  const submitted = [];
  let nextError = true;
  let release;
  await page.route('**/api/v1/public/bookings', async (route) => {
    submitted.push({ body: route.request().postDataJSON(), key: route.request().headers()['idempotency-key'] });
    if (nextError) {
      nextError = false;
      return route.fulfill({ status: 400, json: { error: { message: 'Check the travel details.' } } });
    }
    if (release) await release.promise;
    return route.continue();
  });

  await page.goto(base + '/packages/valley-walking-tour');
  await page.getByRole('link', { name: 'Request booking' }).click();
  await page.waitForURL('**/book/package/valley-walking-tour');
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    for (const path of paths) {
      const response = await page.goto(base + '/book/' + path, { waitUntil: 'networkidle' });
      assert.equal(response.status(), 200);
      assert.match(response.headers()['cache-control'], /no-store/);
      assert.match(response.headers()['x-robots-tag'], /noindex/);
      assert.match(await response.text(), /content="noindex, nofollow"/);
      await page.getByRole('heading', { name: 'Request a booking' }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' overflow at ' + width);
      const field = page.getByLabel('Full name');
      await field.focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('formcontrolname')), 'phone');
      if ([360, 1440].includes(width)) await screenshots('public-' + path.split('/')[0] + '-' + width);
    }
  }

  for (const path of paths) {
    await page.goto(base + '/book/' + path, { waitUntil: 'networkidle' });
    const initial = submitted.length;
    const button = page.getByRole('button', { name: 'Send booking request' });
    await button.click();
    await page.getByText('Enter your full name.').waitFor();
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Mobile number').fill(path.startsWith('hotel/') ? '98765 43210' : '+1 (202) 555-0102');
    await page.getByLabel('Email (optional)').fill(email);
    await page.getByRole('checkbox').check();
    if (path.startsWith('package/')) {
      await page.getByLabel('Preferred departure date').fill('2099-03-05');
      await button.click();
      await page.getByText(/party size within the package limits/).waitFor();
      await page.getByLabel('Adults').fill('2');
      await button.click();
      await page.getByText('Check the travel details.').waitFor();
      assert.equal(await page.getByLabel('Full name').inputValue(), name);
    } else if (path.startsWith('hotel/')) {
      await page.getByLabel('Room category (optional)').selectOption('river-suite');
      await page.getByLabel('Check-in').fill('2099-03-05');
      await page.getByLabel('Check-out').fill('2099-03-04');
      await button.click();
      await page.getByText('Check the stay dates, room count and guest capacity.').waitFor();
      await page.getByLabel('Check-out').fill('2099-03-07');
      await page.getByLabel('Adults').fill('4');
      await button.click();
      await page.getByText('Check the stay dates, room count and guest capacity.').waitFor();
      await page.getByLabel('Adults').fill('3');
    } else {
      assert.equal(await page.getByLabel(/Return date/).count(), 0);
      await page.getByLabel('Trip type').selectOption('ROUND_TRIP');
      await page.getByLabel('Pickup location').fill('Town Square');
      await page.getByLabel('Drop-off location').fill('Central Station');
      await page.getByLabel('Pickup date and time').fill('2099-03-05T09:15');
      await button.click();
      await page.getByText(/Check the pickup and return times/).waitFor();
      await page.getByLabel(/Return date/).fill('2099-03-05T14:30');
    }
    let unblock;
    release = { promise: new Promise((resolve) => { unblock = resolve; }) };
    try {
      await button.click();
      const loading = page.getByRole('button', { name: 'Sending request…' });
      await loading.waitFor();
      assert.equal(await loading.isDisabled(), true);
      await loading.evaluate((element) => element.click());
    } finally { unblock(); release = undefined; }
    await page.getByRole('heading', { name: 'Request received' }).waitFor();
    await page.getByText('TT-BROWSER-BOOKING').waitFor();
    assert.equal(submitted.length - initial, path.startsWith('package/') ? 2 : 1);
    const last = submitted.at(-1);
    assert.match(last.key, /^[0-9a-f-]{36}$/);
    assert.equal(last.body.contact.phone, path.startsWith('hotel/') ? '+919876543210' : '+12025550102');
    if (path.startsWith('package/')) assert.equal(last.key, submitted.at(-2).key);
    if (path.startsWith('hotel/')) assert.equal(last.body.details.roomSlug, 'river-suite');
    if (path.startsWith('car/')) assert.equal(last.body.details.pickupAt, '2099-03-05T03:45:00.000Z');
    assert.ok(!page.url().includes(email));
    const rerendered = await (await page.request.get(page.url())).text();
    assert.ok(!rerendered.includes(email) && !rerendered.includes(name) && !rerendered.includes('TT-BROWSER-BOOKING'));
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  }
  await page.setViewportSize({ width: 360, height: 920 });
  await screenshots('public-success-360');
  await page.getByRole('link', { name: 'Track this booking' }).click();
  await page.waitForURL('**/track-booking');
  const reference = page.getByLabel('Booking reference');
  assert.equal(await reference.inputValue(), 'TT-BROWSER-BOOKING');
  await page.getByLabel('Booking mobile number').fill('+12025550199');
  await page.getByRole('button', { name: 'Check status' }).click();
  await page.getByRole('alert').getByText('No booking matches that reference and mobile number.').waitFor();
  await page.getByLabel('Booking mobile number').fill('+1 (202) 555-0102');
  await page.getByRole('button', { name: 'Check status' }).click();
  await page.getByRole('heading', { name: 'Confirmed', exact: true }).waitFor();
  assert.equal(new URL(page.url()).search, '');
  if (originalViewport) await page.setViewportSize(originalViewport);
}
