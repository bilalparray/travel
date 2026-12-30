import sharp from 'sharp';

const places = [
  [
    "Doodhpathri",
    "https://images.unsplash.com/photo-1693031786397-f951d461b4d1?auto=format&fit=crop&w=1600&q=85",
    "Walk across the meadows of Budgam towards the Shaliganga river."
  ],
  [
    "Aru valley",
    "https://images.unsplash.com/photo-1702733757515-24c762dc02aa?auto=format&fit=crop&w=1600&q=85",
    "Explore the pine forests and high meadows beyond Pahalgam."
  ],
  [
    "Betaab valley",
    "https://images.unsplash.com/photo-1694368907704-90f2350672bb?auto=format&fit=crop&w=1600&q=85",
    "Follow the Lidder through a valley framed by wooded slopes."
  ],
  [
    "Gurez",
    "https://images.unsplash.com/photo-1642746502666-3f037d768625?auto=format&fit=crop&w=1600&q=85",
    "Explore the Kishanganga valley around Dawar when the pass is open."
  ],
  [
    "Aharbal",
    "https://images.unsplash.com/photo-1653546763382-443c0dc15d8a?auto=format&fit=crop&w=1600&q=85",
    "View the waterfall on the Veshu River from marked paths."
  ],
  [
    "Nigeen lake",
    "https://images.unsplash.com/photo-1665326574969-9bb97f8bb4ef?auto=format&fit=crop&w=1600&q=85",
    "Take a quiet shikara ride across this lake in Srinagar."
  ],
  [
    "Tangmarg",
    "https://images.unsplash.com/photo-1684517429702-846c1fb744d3?auto=format&fit=crop&w=1600&q=85",
    "Pause in the forested foothills on the way to Gulmarg."
  ],
  [
    "Dachigam",
    "https://images.unsplash.com/photo-1609115949847-2ebfa912b5e6?auto=format&fit=crop&w=1600&q=85",
    "Visit the national park near Srinagar with advance entry arrangements."
  ]
];

const fares = [
  ['Toyota', 'Etios', 'SEDAN', 4, 2300],
  ['Honda', 'Amaze', 'SEDAN', 4, 3000],
  ['Chevrolet', 'Tavera', 'SUV', 7, 2600],
  ['Maruti Suzuki', 'Ertiga', 'VAN', 7, 3000],
  ['Toyota', 'Innova', 'VAN', 7, 3000],
  ['Maruti Suzuki', 'Dzire', 'SEDAN', 4, 3000],
  ['Mahindra', 'Scorpio', 'SUV', 7, 3500],
  ['Toyota', 'Innova Crysta', 'SUV', 7, 4500],
  ['Force', 'Traveller 12', 'MINIBUS', 12, 6000],
  ['Toyota', 'Fortuner', 'SUV', 7, 6500],
  ['Force', 'Traveller 14', 'MINIBUS', 14, 6500],
  ['Force', 'Urbania', 'MINIBUS', 12, 7500],
];

const tours = [
  ['Dal Lake houseboat break', 'SSH', 12600],
  ['Srinagar lake retreat', 'SSSH', 15800],
  ['Pahalgam and Dal Lake', 'SSPH', 16000],
  ['Four stops in Kashmir', 'SGPH', 17100],
  ['Srinagar and Lidder valley', 'SSSPH', 18600],
  ['Gulmarg and Pahalgam escape', 'SSGPH', 19800],
  ['Two nights in Pahalgam', 'SSSPP', 18400],
  ['Dal Lake and mountain stay', 'SSSSPH', 21600],
  ['Kashmir mountain circuit', 'SSGPPH', 22900],
  ['Kashmir at leisure', 'SSSSPP', 21400],
];

const hotels = [
  ['Aksa Hotel Srinagar', 'Srinagar', [['Deluxe', 5500], ['Super Deluxe', 6500], ['Royal Nest / Family Suite', 11000]]],
  ['Aksa Resort Pahalgam', 'Pahalgam', [['Super Deluxe', 5500], ['Royal Nest', 6500], ['Family Suite', 7500]]],
  ['Radisson Hotel Srinagar', 'Srinagar', []],
  ['Radisson Hotel Sonamarg', 'Sonamarg', []],
  ['Country Inn & Suites by Radisson Sonamarg', 'Sonamarg', []],
  ['Four Points by Sheraton Sonmarg Resort', 'Sonamarg', []],
  ['Welcomhotel Pine N Peak', 'Pahalgam', []],
  ['The Hermitage by Grand Resorts', 'Pahalgam', []],
  ['Hotel Highland Park', 'Gulmarg', []],
  ['Hotel Hilltop', 'Gulmarg', []],
  ['Hotel Vintage', 'Gulmarg', []],
  ['Sun Shine Hotel', 'Sonamarg', []],
];

export async function expand({ preview, request, list, create, carsOnly, publishAll = false }) {
  const read = path => preview ? [] : list(path);
  const existing = (rows, name) => rows.find(row => row.name.toLowerCase() === name.toLowerCase());
  const cars = await read('cars');
  const failed = [];
  const pending = [];
  async function save(path, data, match) {
    const row = await create(path, data, match);
    if (publishAll && row.status !== 'PUBLISHED') {
      pending.push({ path, row, name: data.name });
    }
    return row;
  }
  const categories = preview ? fares.map(([, , code]) => ({ code, id: crypto.randomUUID() }))
    : await request('admin/cars/categories');
  for (const [manufacturer, model, code, seats, price] of fares) {
    const name = manufacturer + ' ' + model + ' AC';
    const category = categories.find(row => row.code === code);
    if (!category) throw Error('Missing category: ' + code);
    const data = {
      name, manufacturer, model, seats, vehicleCategoryId: category.id,
      hasAc: true, driverIncluded: true, transmission: 'MANUAL', luggageCapacity: 0,
      pricingType: 'PER_DAY', currencyCode: 'INR', startingPrice: String(price),
      description: 'Srinagar day hire. Confirm transmission and luggage space before booking.',
      includedCharges: 'Driver, fuel and tolls',
      termsAndConditions: '2026 reference fare. Confirm before booking. https://www.kashmirtourpackagestaxi.com/taxi-service-kashmir/srinagar-taxi-rates/',
    };
    try {
      await save('cars', data, existing(cars, name));
    } catch (error) {
      if (!/HTTP 50[0234]$/.test(error.message)) throw error;
      console.warn(name, error.message, 'Checking whether the vehicle was saved.');
      await new Promise(resolve => setTimeout(resolve, 3000));
      try {
        const current = await read('cars');
        await save('cars', data, existing(current, name));
      } catch (retryError) {
        failed.push(name);
        console.error(name, retryError.message);
      }
    }
  }
  if (carsOnly) {
    if (failed.length) throw Error('Unconfirmed vehicles: ' + failed.join(', '));
    return;
  }
  const [media, destinations, packages, properties] = await Promise.all(
    ['media', 'destinations', 'packages', 'hotels'].map(read),
  );
  const ids = new Map(destinations.map(row => [row.name.toLowerCase(), row.id]));
  if (publishAll) {
    for (const name of ['Srinagar', 'Gulmarg', 'Pahalgam', 'Sonamarg']) {
      const row = existing(destinations, name);
      if (row?.status === 'DRAFT') pending.push({ path: 'destinations', row, name });
    }
  }
  const gallery = asset => ({ expected: null, items: [{ mediaAssetId: asset.id, altTextOverride: null }] });
  const covers = new Map();
  for (const [name, url, description] of places) {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error('Photo unavailable: ' + name);
    const { width, height, format } = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    const image = await create('media/external', {
      url, width, height, mimeType: 'image/' + format, defaultAltText: name + ', Kashmir',
    }, media.find(row => row.url === url));
    covers.set(name, gallery(image));
    const place = await save('destinations', {
      name, description, region: 'Jammu and Kashmir', countryCode: 'IN', gallery: gallery(image),
    }, existing(destinations, name));
    ids.set(name.toLowerCase(), place.id);
  }
  const location = name => {
    if (preview && !ids.has(name.toLowerCase())) ids.set(name.toLowerCase(), crypto.randomUUID());
    const id = ids.get(name.toLowerCase());
    if (!id) throw Error('Missing destination: ' + name);
    return id;
  };
  const stops = { S: 'Srinagar', P: 'Pahalgam', H: 'Srinagar', G: 'Gulmarg' };
  const sights = {
    S: ['Visit Nishat Bagh and the Dal Lake waterfront.', 'Explore the old city and its artisan workshops.', 'Walk through Shalimar Bagh.', 'Visit the shore of Nigeen Lake.'],
    P: ['Walk beside the Lidder River.', 'Explore Aru Valley by local taxi.'],
    G: ['Explore the meadows above Tangmarg.'],
    H: ['Check into a Dal Lake houseboat and enjoy the waterfront.'],
  };
  for (const [name, route, price] of tours) {
    const visits = {};
    const itinerary = [...route].map(code => {
      const title = code === 'H' ? 'Dal Lake houseboat' : stops[code];
      const description = sights[code][visits[code] ?? 0];
      visits[code] = (visits[code] ?? 0) + 1;
      return { title, description, destinationId: location(stops[code]) };
    });
    itinerary.push({ title: 'Departure', description: 'Return to Srinagar for your onward journey.', destinationId: location('Srinagar') });
    await save('packages', {
      name, category: 'LEISURE', pricingType: 'PER_PERSON', currencyCode: 'INR',
      startingPrice: String(price), minTravellers: 2, maxTravellers: 2, durationNights: route.length,
      summary: route.length + ' nights in Kashmir, priced per person for two travellers.',
      gallery: covers.get(route.includes("G") ? "Tangmarg" : route.includes("P") ? "Aru valley" : "Nigeen lake"),
      destinationIds: [...new Set(itinerary.map(day => day.destinationId))], itinerary,
      importantInformation: 'Pathika reference rate, 15 Sep 2026 to 15 Mar 2027. Confirm itinerary and inclusions. https://www.pathikatravels.com/kashmir/',
    }, existing(packages, name));
  }
  for (const [name, city, rooms] of hotels) {
    const hotel = await save('hotels', {
      name, category: name.includes('Resort') ? 'RESORT' : 'HOTEL',
      address: city + ', Jammu and Kashmir', destinationId: location(city),
    }, existing(properties, name));
    if (!rooms.length) continue;
    const path = 'hotels/' + hotel.id + '/rooms';
    const current = await read(path);
    for (const [room, price] of rooms) {
      await save(path, { name: room, maxGuests: 2, currencyCode: 'INR', nightlyPrice: String(price),
        description: 'Published starting rate with breakfast. Confirm occupancy and dates. https://www.aksahotel.com/',
      }, existing(current, room));
    }
  }
  const rejected = [];
  for (const { path, row, name } of pending) {
    if (preview) {
      console.log('Would publish', name);
      continue;
    }
    if (row.status === 'ARCHIVED') continue;
    try {
      const result = await request('admin/' + path + '/' + row.id + '/status',
        { status: 'PUBLISHED' }, 'PATCH');
      if (result.status !== 'PUBLISHED') throw Error('Status not confirmed');
      console.log('Published', name);
    } catch (error) {
      rejected.push(name);
      console.error(name, error.message);
    }
  }
  if (rejected.length) throw Error('Publication incomplete: ' + rejected.join(', '));
  if (failed.length) throw Error('Other sections completed. Unconfirmed vehicles: ' + failed.join(', '));
}

