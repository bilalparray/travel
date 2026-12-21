import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { hash } from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { createApp } from '../dist/app.js';
import { loadAuthConfig } from '../dist/config/auth.js';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createAuthRepository } from '../dist/modules/auth/auth.repository.js';
import { createHomepageService } from '../dist/modules/homepage/homepage.service.js';
import { createPublicRepository } from '../dist/modules/public-catalogue/public.repository.js';
import { createMediaRepository } from '../dist/modules/media/media.repository.js';
import { homepageYoutubeVideo } from '@tuktuk/shared';

const connectionString = process.env.HOMEPAGE_TEST_DATABASE_URL;
assert.ok(connectionString);
const local = new URL(connectionString);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(local.hostname));
assert.match(local.pathname, /^\/tuktuk_test_[a-z0-9_]+$/);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const origin = 'http://localhost:4201';
const config = loadAuthConfig({ AUTH_ALLOWED_ORIGINS: origin, JWT_ACCESS_SECRET: 'homepage-local-test-access-0123456789',
  JWT_REFRESH_SECRET: 'homepage-local-test-refresh-0123456789' });
const service = createHomepageService(db);
let server, root, owner, manager, logo, destination;
const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-TukTuk-CSRF': '1' };
async function request(path, method = 'GET', body, cookie, csrf = true) {
  const response = await fetch(root + path, { method,
    headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(!csrf ? { 'X-TukTuk-CSRF': '' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
}
const admin = (path, method, body) => request('/admin/website/' + path, method, body, owner);
const write = body => admin('content', 'POST', body);
const home = async () => {
  const result = await request('/public/home');
  assert.equal(result.status, 200);
  return result.body.content;
};
before(async () => {
  server = createApp({ config, repository: createAuthRepository(db) }, undefined, undefined, undefined, undefined,
    undefined, createPublicRepository(db), undefined, undefined, service, undefined, db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  for (const role of ['OWNER', 'MANAGER']) {
    const email = role.toLowerCase() + '@example.test';
    const password = 'synthetic-homepage-2026';
    await db.adminAccount.create({ data: { displayName: role, email, role, passwordHash: await hash(password) } });
    const response = await fetch(root + '/auth/login', { method: 'POST', headers, body: JSON.stringify({ email, password }) });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
    if (role === 'OWNER') owner = cookie;
    else manager = cookie;
  }
  logo = await db.mediaAsset.create({ data: {
    imagekitFileId: 'private-phase13-provider-id', url: 'https://ik.imagekit.io/test/valley.jpg',
    mimeType: 'image/jpeg', defaultAltText: 'A river winding through the valley',
  } });
  destination = await db.destination.create({ data: { name: 'River Valley', slug: 'river-valley', countryCode: 'IN',
    status: 'PUBLISHED', publishedAt: new Date() } });
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await db.$disconnect();
});

test('guest reviews require moderation, protect private fields and support duplicate retries', async () => {
  const key = randomUUID();
  const input = { displayName: 'Synthetic guest', rating: 5, comment: 'Disposable review test.' };
  const submit = async (body, submissionKey = key) => fetch(root + '/public/reviews', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submissionKey },
    body: JSON.stringify(body),
  });
  assert.equal((await submit({ ...input, rating: 6 })).status, 400);
  const duplicates = await Promise.all([submit(input), submit(input)]);
  for (const response of duplicates) {
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { received: true });
  }
  assert.equal((await submit({ ...input, rating: 4 })).status, 409);
  assert.equal((await request('/public/reviews')).body.total, 0);
  assert.deepEqual((await request('/public/home')).body.reviews, []);
  assert.equal((await request('/admin/reviews')).status, 401);
  assert.equal((await request('/admin/reviews', 'GET', undefined, manager)).status, 403);
  const pending = await request('/admin/reviews?status=PENDING', 'GET', undefined, owner);
  assert.equal(pending.body.total, 1);
  const review = pending.body.items[0];
  const path = '/admin/reviews/' + review.id;
  const approval = { status: 'APPROVED', updatedAt: review.updatedAt };
  assert.equal((await request(path, 'PATCH', approval, owner, false)).status, 403);
  const approved = await request(path, 'PATCH', approval, owner);
  assert.equal(approved.status, 200);
  const published = (await request('/public/reviews')).body.items[0];
  assert.deepEqual(Object.keys(published).sort(), ['comment', 'createdAt', 'displayName', 'id', 'rating']);
  assert.equal(published.rating, 5);
  assert.deepEqual((await request('/public/home')).body.reviews, [published]);
  assert.equal((await request(path, 'PATCH', approval, owner)).status, 409);
  assert.equal((await request(path, 'PATCH', { status: 'HIDDEN', updatedAt: approved.body.updatedAt }, owner)).status, 200);
  assert.equal((await request('/public/reviews')).body.total, 0);
  assert.deepEqual((await request('/public/home')).body.reviews, []);
  assert.equal(await db.auditLog.count({ where: { entityType: 'AGENCY_REVIEW', entityId: review.id } }), 2);
});

test('YouTube URLs are canonicalized, identify Shorts, and reject unsafe destinations', () => {
  const id = 'dQw4w9WgXcQ';
  for (const url of ['https://youtu.be/' + id, 'https://www.youtube.com/watch?v=' + id, 'https://youtube.com/embed/' + id])
    assert.deepEqual(homepageYoutubeVideo(url), { youtubeId: id, isShort: false });
  assert.deepEqual(homepageYoutubeVideo('https://youtube.com/shorts/' + id), { youtubeId: id, isShort: true });
  for (const url of ['https://youtube.com.example.com/watch?v=' + id, 'https://youtube.com/shorts/short',
    'http://youtu.be/' + id, 'https://youtube.com:99/embed/' + id, 'https://name@youtube.com/watch?v=' + id,
    'https://youtube.com/watch?v=' + id + '&v=aaaaaaaaaaa', '<iframe></iframe>'])
    assert.equal(homepageYoutubeVideo(url), null, url);
});

test('homepage administration requires active owner credentials, CSRF, and strict input', async () => {
  assert.equal((await request('/admin/website/settings')).status, 401);
  assert.equal((await request('/admin/website/settings', 'GET', undefined, manager)).status, 403);
  assert.equal((await request('/admin/website/content', 'POST', {}, owner, false)).status, 403);
  assert.equal((await admin('settings')).cache, 'private, no-store');
  assert.equal((await write({ kind: 'videos', title: 'Unsafe', description: '', youtubeUrl: 'https://example.test/abc', position: 0, status: 'DRAFT' })).status, 400);
});

test('banner publication verifies the CTA, orders public content, and removes withdrawn targets', async () => {
  const attrs = { kind: 'banners', title: 'Explore the valley', subtitle: 'A travel guide', mediaAssetId: logo.id,
    ctaLabel: 'Explore', ctaPath: '/destinations/river-valley', position: 10, status: 'PUBLISHED' };
  assert.equal((await write({ ...attrs, ctaPath: 'javascript:alert(1)' })).status, 400);
  assert.equal((await write({ ...attrs, ctaPath: '/destinations/missing' })).status, 400);
  const first = await write(attrs);
  const second = await write({ ...attrs, title: 'First slide', position: 1 });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal((await write({ ...attrs, status: 'DRAFT', title: 'Invisible draft' })).status, 201);
  assert.deepEqual((await home()).banners.map(banner => banner.title), ['First slide', attrs.title]);
  assert.equal((await home()).banners[0].ctaPath, attrs.ctaPath);
  assert.doesNotMatch(JSON.stringify(await home()), /private-phase13-provider-id|mediaAssetId/);
  const body = { ...attrs, updatedAt: first.body.updatedAt, position: 0 };
  const conflicting = await Promise.all([admin('content/' + first.body.id, 'PATCH', body), admin('content/' + first.body.id, 'PATCH', body)]);
  assert.deepEqual(conflicting.map(result => result.status).sort(), [200, 409]);
  await db.destination.update({ where: { id: destination.id }, data: { status: 'DRAFT' } });
  assert.ok((await home()).banners.every(banner => banner.ctaPath === null));
});

test('published videos, benefits and FAQs are ordered, safe projections and configurable', async () => {
  const video = { kind: 'videos', title: 'Landscape video', description: '', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ', position: 5, status: 'PUBLISHED' };
  assert.equal((await write(video)).status, 201);
  assert.equal((await write({ ...video, youtubeUrl: 'https://youtube.com/watch?v=dQw4w9WgXcQ' })).status, 409);
  assert.equal((await write({ ...video, title: 'Short', youtubeUrl: 'https://youtube.com/shorts/YQHsXMglC9A', position: 0 })).status, 201);
  assert.equal((await write({ ...video, title: 'Private', youtubeUrl: 'https://youtu.be/aaaaaaaaaaa', status: 'ARCHIVED' })).status, 400);
  const benefit = { kind: 'benefits', title: 'Trip planning', description: 'Ask about an itinerary', icon: 'map', position: 0, status: 'PUBLISHED' };
  assert.equal((await write({ ...benefit, icon: '<script>' })).status, 400);
  assert.equal((await write(benefit)).status, 201);
  assert.equal((await write({ kind: 'faqs', question: 'Visible question?', answer: '<b>Safe text</b>', position: 1, status: 'PUBLISHED' })).status, 201);
  assert.equal((await write({ kind: 'faqs', question: 'Draft question?', answer: 'Draft answer', position: 0, status: 'DRAFT' })).status, 201);
  const publicHome = await home();
  assert.deepEqual(publicHome.videos.map(row => row.format), ['SHORT', 'LANDSCAPE']);
  assert.equal(publicHome.benefits[0].title, 'Trip planning');
  assert.equal(publicHome.faqs.length, 1);
  assert.equal(publicHome.faqs[0].answer, '<b>Safe text</b>');
  const { body: settings } = await admin('settings');
  const { sections, updatedAt } = settings;
  assert.equal((await admin('settings', 'PATCH', { updatedAt, heroVisible: true, sections: sections.map(() => sections[0]) })).status, 400);
  const changed = sections.map(section => ({ ...section, visible: section.type !== 'benefits', heading: section.type === 'videos' ? 'Our videos' : null })).reverse();
  assert.equal((await admin('settings', 'PATCH', { updatedAt, heroVisible: false, sections: changed })).status, 200);
  const next = await home();
  assert.equal(next.banners.length, 0);
  assert.equal(next.benefits.length, 0);
  assert.equal(next.sections[0].type, changed[0].type);
  assert.equal(next.sections.find(section => section.type === 'videos').heading, 'Our videos');
});

test('homepage gallery forks shared membership, supports alt text and keeps media assets', async () => {
  const { body: before } = await admin('settings');
  const first = await admin('gallery', 'PATCH', { updatedAt: before.updatedAt,
    gallery: { expected: null, items: [{ mediaAssetId: logo.id, altTextOverride: 'Homepage river photo' }] } });
  assert.equal(first.status, 200);
  assert.equal((await home()).gallery[0].alt, 'Homepage river photo');
  const { id, updatedAt } = first.body.gallery;
  await db.destination.update({ where: { id: destination.id }, data: { galleryId: id } });
  const fork = await admin('gallery', 'PATCH', { updatedAt: first.body.updatedAt,
    gallery: { expected: { id, updatedAt }, items: [{ mediaAssetId: logo.id, altTextOverride: 'A different caption' }] } });
  assert.equal(fork.status, 200);
  assert.notEqual(fork.body.gallery.id, id);
  assert.equal((await db.galleryItem.findFirstOrThrow({ where: { galleryId: id } })).altTextOverride, 'Homepage river photo');
  const removed = await admin('gallery', 'PATCH', { updatedAt: fork.body.updatedAt, gallery: {
    expected: { id: fork.body.gallery.id, updatedAt: fork.body.gallery.updatedAt }, items: [],
  } });
  assert.equal(removed.status, 200);
  assert.equal((await home()).gallery.length, 0);
  assert.equal(await db.mediaAsset.count({ where: { id: logo.id } }), 1);
  assert.ok(await db.auditLog.count({ where: { entityType: 'HOMEPAGE_SETTINGS' } }) >= 4);
});

test('deletion state blocks new references and preserves a retryable record until finalization', async () => {
  const actor = await db.adminAccount.findFirstOrThrow({ where: { role: 'OWNER' } });
  const repository = createMediaRepository(db);
  const asset = await db.mediaAsset.create({ data: {
    imagekitFileId: 'pending-delete-test', url: 'https://example.test/pending.png', mimeType: 'image/png',
  } });
  const settings = await db.agencySettings.upsert({ where: { singleton: true }, create: {}, update: {} });
  await repository.beginDelete(asset.id, actor.id);
  assert.ok((await repository.get(asset.id)).deletionPendingAt);
  await assert.rejects(db.agencySettings.update({
    where: { id: settings.id }, data: { footerMediaId: asset.id },
  }));
  const gallery = await db.gallery.create({ data: { name: 'Deletion test' } });
  await assert.rejects(db.galleryItem.create({ data: {
    galleryId: gallery.id, mediaAssetId: asset.id, position: 0,
  } }));
  await assert.rejects(db.homepageBanner.create({ data: {
    title: 'Deletion test', mediaAssetId: asset.id,
  } }));
  await repository.finishDelete(asset.id, actor.id);
  assert.equal(await repository.get(asset.id), null);
  assert.equal(await db.auditLog.count({ where: { entityId: asset.id, action: 'DELETE' } }), 1);
});

test('confirmed deletion detaches all uses, preserves gallery order and withdraws affected banners', async () => {
  const actor = await db.adminAccount.findFirstOrThrow({ where: { role: 'OWNER' } });
  const repository = createMediaRepository(db);
  const target = await db.mediaAsset.create({ data: {
    imagekitFileId: 'delete-used-test', url: 'https://example.test/used.png', mimeType: 'image/png',
  } });
  const remaining = await db.mediaAsset.create({ data: {
    imagekitFileId: 'delete-remaining-test', url: 'https://example.test/remaining.png', mimeType: 'image/png',
  } });
  const gallery = await db.gallery.create({ data: { name: 'Used-image deletion test', items: { create: [
    { mediaAssetId: target.id, position: 0 }, { mediaAssetId: remaining.id, position: 1 },
  ] } } });
  const banner = await db.homepageBanner.create({ data: {
    title: 'Used image test banner', mediaAssetId: target.id, status: 'PUBLISHED',
  } });
  const settings = await db.agencySettings.upsert({
    where: { singleton: true }, create: { logoMediaId: target.id, footerMediaId: target.id, planningMediaId: target.id },
    update: { logoMediaId: target.id, footerMediaId: target.id, planningMediaId: target.id },
  });
  await assert.rejects(repository.beginDelete(target.id, actor.id));
  await repository.beginDelete(target.id, actor.id, true);
  const asset = await repository.get(target.id);
  assert.ok(asset.deletionPendingAt);
  assert.equal(asset.used, false);
  const items = await db.galleryItem.findMany({ where: { galleryId: gallery.id } });
  assert.equal(items.length, 1);
  assert.equal(items[0].mediaAssetId, remaining.id);
  assert.equal(items[0].position, 0);
  const withdrawn = await db.homepageBanner.findUniqueOrThrow({ where: { id: banner.id } });
  assert.equal(withdrawn.status, 'DRAFT');
  assert.equal(withdrawn.mediaAssetId, null);
  const agency = await db.agencySettings.findUniqueOrThrow({ where: { id: settings.id } });
  assert.equal(agency.logoMediaId, null);
  assert.equal(agency.footerMediaId, null);
  assert.equal(agency.planningMediaId, null);
  await repository.finishDelete(target.id, actor.id);
  assert.equal(await repository.get(target.id), null);
  assert.ok(await repository.get(remaining.id));
});
