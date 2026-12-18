import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

export function agencyCases({ db, request, actors, bookingService, packageRequest }) {
  const guest = { name: 'Phase Twelve Guest', email: 'PHASE12@example.test', phone: '+1 (202) 555-0107',
    subject: 'Phase Twelve Trip', message: 'Please share available trips.' };
  const post = (body, key = randomUUID()) => request('/public/inquiries', { method: 'POST', body, key });
  const admin = (path, options = {}) => request('/admin/' + path, { cookie: actors().owner, ...options });
  const patch = (path, body, options) => admin(path, { method: 'PATCH', body, ...options });
  let inquiry;
  let other;

  test('anonymous inquiry is validated, duplicate-safe and free of personal data', async () => {
    const invalid = await post({ name: guest.name, message: guest.message, phone: '123', status: 'CLOSED' });
    assert.equal(invalid.status, 400);
    assert.equal((await post({ name: guest.name, message: guest.message })).status, 400);
    const key = randomUUID();
    const duplicate = await Promise.all([post(guest, key), post(guest, key)]);
    for (const reply of duplicate) {
      assert.equal(reply.status, 201);
      assert.deepEqual(reply.body, { received: true });
      assert.match(reply.response.headers.get('cache-control'), /no-store/);
    }
    assert.equal((await post({ ...guest, message: 'Different details' }, key)).status, 409);
    assert.equal(await db.inquiry.count({ where: { subject: guest.subject } }), 1);
    inquiry = await db.inquiry.findFirstOrThrow({ where: { subject: guest.subject } });
    assert.equal(inquiry.contactPhone, '+12025550107');
    assert.equal(inquiry.contactEmail, 'phase12@example.test');
    assert.equal(inquiry.status, 'NEW');
    assert.equal(await db.auditLog.count({ where: { entityId: inquiry.id, action: 'CREATE' } }), 1);
  });

  test('shared numbers stay separate and owners can explicitly reuse an active profile', async () => {
    assert.equal((await post({ ...guest, name: 'Other Phase Twelve Guest', email: '', subject: 'Phase Twelve Other' })).status, 201);
    other = await db.inquiry.findFirstOrThrow({ where: { subject: 'Phase Twelve Other' } });
    assert.notEqual(other.customerId, inquiry.customerId);
    const linked = await admin('inquiries', { method: 'POST', body: {
      ...guest, subject: 'Phase Twelve Assisted', source: 'PHONE', existingCustomerId: inquiry.customerId,
    } });
    assert.equal(linked.status, 201);
    assert.equal(linked.body.customerId, inquiry.customerId);
    const hits = await admin('customers?search=%2B1%20(202)%20555-0107&pageSize=1&sort=fullName');
    assert.equal(hits.status, 200);
    assert.equal(hits.body.total, 2);
    assert.equal(hits.body.items.length, 1);
    const history = await admin('customers/' + inquiry.customerId + '/inquiries');
    assert.equal(history.body.total, 2);
  });

  test('inquiry filters, stale updates and allowed status transitions', async () => {
    const found = await admin('inquiries?search=Phase%20Twelve&status=NEW&page=2&pageSize=1&from=2020-01-01&to=2099-01-01');
    assert.equal(found.status, 200);
    assert.equal(found.body.total, 3);
    assert.equal(found.body.items.length, 1);
    const path = 'inquiries/' + inquiry.id;
    const updatedAt = inquiry.updatedAt.toISOString();
    const results = await Promise.all([
      patch(path, { updatedAt, status: 'CONTACTED', internalAdminNotes: 'Followed up manually' }),
      patch(path, { updatedAt, status: 'CONTACTED', internalAdminNotes: 'Also followed up' }),
    ]);
    assert.deepEqual(results.map(item => item.status).sort(), [200, 409]);
    const contacted = results.find(item => item.status === 200).body;
    assert.equal((await patch(path, { updatedAt: contacted.updatedAt, status: 'NEW' })).status, 422);
    const closed = await patch(path, { updatedAt: contacted.updatedAt, status: 'CLOSED' });
    assert.equal(closed.status, 200);
    assert.ok(closed.body.closedAt);
    assert.equal((await patch(path, { updatedAt: closed.body.updatedAt, status: 'CONTACTED' })).status, 422);
    assert.equal(await db.auditLog.count({ where: { entityId: inquiry.id, action: 'STATUS_CHANGE' } }), 2);
  });

  test('editing a customer preserves original booking snapshots and associations', async () => {
    const booking = await bookingService.create({ existingCustomerId: inquiry.customerId, source: 'PHONE',
      contact: { name: guest.name, email: 'phase12@example.test', phone: '+12025550107' }, details: await packageRequest(),
    }, actors().ownerId);
    const original = await db.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { packageDetails: true } });
    const path = 'customers/' + inquiry.customerId;
    const customer = await admin(path);
    assert.equal(customer.status, 200);
    const input = { updatedAt: customer.body.updatedAt, name: 'Updated Guest', phone: '+1 (202) 555-0109', email: 'NEW@example.test' };
    const saved = await patch(path, input);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.phone, '+12025550109');
    assert.equal(saved.body.email, 'new@example.test');
    assert.equal((await patch(path, input)).status, 409);
    const history = await admin(path + '/bookings');
    assert.equal(history.status, 200);
    assert.ok(history.body.items.some(row => row.id === booking.id));
    assert.deepEqual(await db.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { packageDetails: true } }), original);
    assert.equal(await db.auditLog.count({ where: { entityId: inquiry.customerId, action: 'UPDATE' } }), 1);
  });

  test('singleton settings validate, associate media and expose only public settings', async () => {
    const settings = await db.agencySettings.upsert({ where: { singleton: true }, create: {}, update: {} });
    const media = await db.mediaAsset.create({ data: { imagekitFileId: 'fixture-phase12-logo', url: 'https://example.test/logo.png', mimeType: 'image/png' } });
    const initial = await admin('settings');
    assert.equal(initial.status, 200);
    assert.equal(initial.body.id, settings.id);
    const { updatedAt } = initial.body;
    for (const fields of [{ phone: 'abc' }, { whatsapp: '999' }, { email: 'wrong' }, { facebookUrl: 'javascript:alert(1)' }, { defaultCurrency: 'USD' }]) {
      assert.equal((await patch('settings', { updatedAt, ...fields })).status, 400);
    }
    const websiteContent = {
      description: 'Agency introduction', about: 'About this agency', privacyPolicy: 'Privacy notice',
      termsAndConditions: 'Booking conditions', businessHours: 'Monday to Friday',
      footerHeading: 'Plan your journey', footerMessage: 'Contact the agency',
      contactMessage: 'Tell us about your trip',
    };
    const saved = await patch('settings', { updatedAt, name: 'Sample Agency', phone: '+1 (202) 555-0106',
      ...websiteContent, logoMediaId: media.id, footerMediaId: media.id, planningMediaId: media.id,
      websiteUrl: 'https://example.test/' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.logoMedia.url, media.url);
    assert.equal(saved.body.defaultCurrency, 'INR');
    assert.equal(saved.body.defaultTimezone, 'Asia/Kolkata');
    assert.equal((await patch('settings', { updatedAt, tagline: 'Stale' })).status, 409);
    const publicView = await request('/public/settings');
    assert.equal(publicView.body.name, 'Sample Agency');
    assert.equal(publicView.body.phone, '+12025550106');
    assert.equal(publicView.body.logo.url, media.url);
    for (const [field, value] of Object.entries(websiteContent)) assert.equal(publicView.body[field], value);
    assert.equal(publicView.body.footerImage.url, media.url);
    assert.equal(publicView.body.planningImage.url, media.url);
    for (const field of ['id', 'updatedByAdminId', 'logoMediaId', 'footerMediaId', 'planningMediaId', 'inquiryRetentionMonths', 'singleton', 'websiteUrl'])
      assert.equal(Object.hasOwn(publicView.body, field), false, field);
    assert.equal(await db.agencySettings.count(), 1);
    assert.equal((await patch('settings', { updatedAt: saved.body.updatedAt, logoMediaId: null,
      footerMediaId: null, planningMediaId: null, phone: null })).status, 200);
    assert.ok(await db.mediaAsset.findUnique({ where: { id: media.id } }));
  });

  test('owner authorization, CSRF and rollback protect personal data and settings', async () => {
    for (const path of ['inquiries', 'customers', 'settings']) {
      assert.equal((await request('/admin/' + path)).status, 401);
      assert.equal((await admin(path, { cookie: actors().manager })).status, 403);
    }
    const before = await db.agencySettings.findUniqueOrThrow({ where: { singleton: true } });
    const input = { updatedAt: before.updatedAt.toISOString(), name: 'Rollback agency name' };
    assert.equal((await patch('settings', input, { csrf: false })).status, 403);
    await db.$executeRawUnsafe("ALTER TABLE audit_logs ADD CONSTRAINT local_phase12_fail CHECK (entity_type <> 'AGENCY_SETTINGS') NOT VALID");
    try {
      assert.equal((await patch('settings', input)).status, 500);
      assert.deepEqual(await db.agencySettings.findUniqueOrThrow({ where: { singleton: true } }), before);
    } finally {
      await db.$executeRawUnsafe('ALTER TABLE audit_logs DROP CONSTRAINT local_phase12_fail');
    }
  });

  test('seeded vehicle categories cannot be withdrawn while cars remain published', async () => {
    const existing = await db.vehicleCategoryRecord.findFirstOrThrow({ where: { cars: { some: { status: 'PUBLISHED' } } } });
    assert.equal((await patch('vehicle-categories/' + existing.id + '/status', { status: 'DRAFT' })).status, 422);
    const category = await db.vehicleCategoryRecord.create({ data: { code: 'OTHER', name: 'Other', slug: 'phase12-other' } });
    const path = 'vehicle-categories/' + category.id + '/status';
    assert.equal((await patch(path, { status: 'PUBLISHED' })).status, 200);
    assert.equal((await patch(path, { status: 'DRAFT' })).status, 200);
    assert.equal(await db.auditLog.count({ where: { entityId: category.id } }), 2);
  });
}
