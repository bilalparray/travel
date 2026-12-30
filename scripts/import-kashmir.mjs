import { expand } from './kashmir-expanded.mjs';
import sharp from 'sharp';
import { createInterface } from 'node:readline/promises';

const api = 'https://tuktuk-test-api.onvoroa.com/api/v1/';
const headers = {
  Origin: 'https://tuktuk-test-admin.onvoroa.com',
  'X-TukTuk-CSRF': '1',
  'Content-Type': 'application/json',
};
const photos = ["https://images.unsplash.com/photo-1569852837213-00d97a707a83?auto=format&fit=crop&w=1600&q=85","https://images.unsplash.com/photo-1771761597948-94fd8f8fd652?auto=format&fit=crop&w=1600&q=85","https://images.unsplash.com/photo-1713951579234-3bfee80f3d9b?auto=format&fit=crop&w=1600&q=85","https://images.unsplash.com/photo-1730898749795-be8eb5a48ea7?auto=format&fit=crop&w=1600&q=85"];
const places = [
  ['Srinagar', 'Explore Dal Lake by shikara and visit the terraced gardens at Nishat Bagh.'],
  ['Gulmarg', 'Explore the meadows beneath the Pir Panjal range and ride the gondola when operating.'],
  ['Pahalgam', 'Follow the Lidder River through pine forest and explore Betaab Valley.'],
  ['Sonamarg', 'Walk beside the Sind River and enjoy mountain views towards Thajiwas.'],
];
const preview = process.argv.includes('--preview');
async function request(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(api + path, {
    headers, method, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(45000),
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw Error(path + ' returned HTTP ' + response.status);
  }
  if (path === 'auth/login') {
    headers.Cookie = response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
  }
  return response.json();
}

async function list(path) {
  const rows = [];
  for (let page = 1; ; page++) {
    const result = await request('admin/' + path + '?pageSize=20&page=' + page);
    if (!result.items?.length && result.total !== 0) throw Error('Unexpected listing: ' + path);
    rows.push(...result.items);
    if (rows.length >= result.total) return rows;
  }
}

async function create(path, data, existing) {
  if (existing) {
    console.log('Reusing', data.name ?? data.defaultAltText);
    return existing;
  }
  const row = preview ? { id: crypto.randomUUID() } : await request('admin/' + path, data);
  if (!row.id) throw Error('Missing ID: ' + path);
  console.log(preview ? 'Preview' : 'Created', data.name ?? data.defaultAltText);
  return row;
}

async function importCars() {
  const vehicles = [
    ['Maruti Suzuki', 'Dzire', 'SEDAN', 4, 2, '2800.00'],
    ['Toyota', 'Innova Crysta', 'SUV', 7, 3, '4500.00'],
    ['Force', 'Traveller', 'MINIBUS', 12, 6, '6500.00'],
  ];
  const categories = preview
    ? vehicles.map(([, , code]) => ({ code, id: crypto.randomUUID() }))
    : await request('admin/cars/categories');
  const cars = preview ? [] : await list('cars');
  for (const [manufacturer, model, code, seats, luggageCapacity, startingPrice] of vehicles) {
    const name = manufacturer + ' ' + model;
    const category = categories.find(item => item.code === code);
    if (!category) throw Error('Missing vehicle category: ' + code);
    await create('cars', {
      name, manufacturer, model, vehicleCategoryId: category.id, seats, luggageCapacity,
      hasAc: true, transmission: 'MANUAL', driverIncluded: true,
      pricingType: 'PER_DAY', currencyCode: 'INR', startingPrice,
      description: 'Private vehicle for Kashmir sightseeing from Srinagar. Sample daily rate.',
      includedCharges: 'Driver and fuel', excludedCharges: 'Parking, tolls and local taxi fees',
    }, cars.find(item => item.name.toLowerCase() === name.toLowerCase()));
  }
}

async function publishCategories() {
  const categories = preview
    ? [{ code: 'SEDAN', status: 'DRAFT' }, { code: 'SUV', status: 'PUBLISHED' }]
    : await request('admin/cars/categories');
  for (const category of categories) {
    if (category.status !== 'DRAFT') continue;
    if (preview) {
      console.log('Would publish', category.code);
      continue;
    }
    const result = await request('admin/vehicle-categories/' + category.id + '/status',
      { status: 'PUBLISHED' }, 'PATCH');
    if (result.status !== 'PUBLISHED') throw Error('Could not confirm ' + category.code);
    console.log('Published', category.code);
  }
  if (!preview) {
    const current = await request('admin/cars/categories');
    if (current.some(category => category.status === 'DRAFT')) throw Error('Draft categories remain.');
    console.log('Verified: no draft vehicle categories remain.');
  }
}

async function run() {
  const publish = process.argv.includes('--publish-categories');
  const carsOnly = process.argv.includes('--cars-only');
  const publishAll = process.argv.includes("--all");
  const expanded = process.argv.includes("--expanded");
  const images = [];
  for (const [index, url] of (publishAll || publish || carsOnly || expanded ? [] : photos).entries()) {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error('Photo unavailable: ' + places[index][0]);
    const { width, height, format } = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    images.push({ url, width, height, mimeType: 'image/' + format, defaultAltText: places[index][0] + ', Kashmir' });
  }
  if (!preview) {
    const input = createInterface({ input: process.stdin });
    const [email, password] = JSON.parse((await input[Symbol.asyncIterator]().next()).value);
    input.close();
    const admin = await request('auth/login', { email, password });
    if (admin.role !== 'OWNER') throw Error('An owner account is required.');
  }
  if (publishAll) {
    await publishCategories();
    return expand({ preview, request, list, create, carsOnly: false, publishAll });
  }
  if (publish) return publishCategories();
  if (expanded) return expand({ preview, request, list, create, carsOnly });
  if (carsOnly) return importCars();
  const [media, destinations, packages, hotels] = preview ? [[], [], [], []] :
    await Promise.all(['media', 'destinations', 'packages', 'hotels'].map(list));
  const ids = [];
  const galleries = [];
  for (const [index, [name, description]] of places.entries()) {
    const image = images[index];
    const asset = await create('media/external', image, media.find(item => item.url === image.url));
    const gallery = { expected: null, items: [{ mediaAssetId: asset.id, altTextOverride: null }] };
    galleries.push(gallery);
    const slug = name.toLowerCase();
    const existing = destinations.find(item => item.slug === slug || item.name.toLowerCase() === slug);
    const place = await create('destinations', {
      name, slug, description, countryCode: 'IN', region: 'Jammu and Kashmir', gallery,
    }, existing);
    ids.push(place.id);
  }
  for (const extended of [false, true]) {
    const name = extended ? 'Kashmir Valleys' : 'Kashmir Highlights';
    const days = [[0, 'Arrival', 'Arrive in Srinagar and visit the Dal Lake waterfront.'],
      [1, 'Gulmarg', 'Explore the meadows and return to Srinagar.']];
    if (extended) days.push([3, 'Sonamarg', 'Visit the Sind Valley and return to Srinagar.']);
    days.push([2, 'Pahalgam', 'Travel to Pahalgam and walk along the Lidder River.'],
      [2, 'Betaab Valley', 'Visit Betaab Valley before returning to Srinagar.'],
      [0, 'Departure', 'Transfer to Srinagar airport.']);
    await create('packages', {
      name, category: 'LEISURE', pricingType: 'PER_PERSON', currencyCode: 'INR',
      startingPrice: extended ? '23500.00' : '18500.00', minTravellers: 2,
      durationNights: days.length - 1, summary: 'Kashmir tour for two guests sharing a room. Test pricing.',
      destinationIds: ids.slice(0, extended ? 4 : 3), gallery: galleries[extended ? 3 : 0],
      itinerary: days.map(([index, title, description]) => ({ title, description, destinationId: ids[index] })),
      inclusions: ['Accommodation', 'Breakfast', 'Private road transfers'],
      exclusions: ['Flights', 'Lunch and dinner', 'Tickets and local taxis', 'Shikara and gondola rides'],
    }, packages.find(item => item.name === name));
  }
  for (const [index, name, category, price, address] of [
    [0, 'Taj Dal View', 'HOTEL', '19000.00', 'Kralsangri Hill, Srinagar'],
    [1, 'The Khyber Himalayan Resort & Spa', 'RESORT', '24000.00', 'Gulmarg, Baramulla'],
  ]) {
    const hotel = await create('hotels', { name, category, address, destinationId: ids[index] },
      hotels.find(item => item.name === name));
    const path = 'hotels/' + hotel.id + '/rooms';
    const rooms = preview ? [] : await list(path);
    await create(path, { name: 'Double room', maxGuests: 2, nightlyPrice: price,
      currencyCode: 'INR', description: 'Test rate for two guests including breakfast.' },
      rooms.find(item => item.name === 'Double room'));
  }
  await importCars();
}
run().catch(error => {
  console.error('Import stopped:', error.message);
  process.exitCode = 1;
});




