import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';

// Set this only for a fresh, disposable local PostgreSQL database.
const databaseUrl = process.env.TUKTUK_MIGRATION_TEST_URL;
const migration = await readFile(
  new URL('../prisma/migrations/20261209000000_initial_database/migration.sql', import.meta.url),
  'utf8',
);
let connection;
let execute;

const uuid = (n) => "'00000000-0000-4000-8000-" + String(n).padStart(12, '0') + "'";
const [admin, destination, pkg, hotel, room, category, car, booking] = Array.from(
  { length: 8 },
  (_, index) => uuid(index + 1),
);
const snapshot = `'{"version":1,"name":"Test","slug":"test","cataloguePrice":null}'`;
const createBooking = (type = 'PACKAGE') => `
  INSERT INTO bookings (id, reference, type, source, contact_name, contact_phone)
  VALUES (${booking}, 'TEST-0001', '${type}', 'WEBSITE', 'Guest', '+919876543210');`;
const packageDetail = (adults = 2, price = snapshot) => `
  INSERT INTO package_booking_details (booking_id, package_id, departure_date, adult_count, catalogue_snapshot)
  VALUES (${booking}, ${pkg}, '2030-01-01', ${adults}, ${price});`;
const hotelDetail = (end = '2030-01-02', rooms = 1, adults = 2, requestedRoom = room) => `
  INSERT INTO hotel_booking_details
    (booking_id, hotel_id, room_category_id, check_in_date, check_out_date, room_count, adult_count, catalogue_snapshot)
  VALUES (${booking}, ${hotel}, ${requestedRoom}, '2030-01-01', '${end}', ${rooms}, ${adults}, ${snapshot});`;
const carDetail = (type = 'ONE_WAY', returnAt = 'NULL', dropoff = "'Hotel'", passengers = 2) => `
  INSERT INTO car_booking_details
    (booking_id, car_id, trip_type, pickup_at, return_at, travel_timezone, pickup_location, dropoff_location, passenger_count, catalogue_snapshot)
  VALUES (${booking}, ${car}, '${type}', '2030-01-01 09:00Z', ${returnAt}, 'Asia/Kolkata', 'Station', ${dropoff}, ${passengers}, ${snapshot});`;
const cancel = (reason = "'Customer withdrew'") => `
  INSERT INTO booking_status_history (booking_id, sequence, from_status, to_status, reason)
  VALUES (${booking}, 2, 'PENDING', 'CANCELLED', ${reason});`;
const confirm = `
  INSERT INTO booking_status_history (booking_id, sequence, from_status, to_status, changed_by_admin_id)
  VALUES (${booking}, 2, 'PENDING', 'CONFIRMED', ${admin});`;
const stageConfirmation = (
  amount = "agreed_amount = 0, currency_code = 'INR',",
  details = `'{
  "version":1,"type":"PACKAGE","packageId":${JSON.stringify(pkg.slice(1, -1))},
  "departureDate":"2030-01-02","adultCount":2,"childCount":0
}'`,
) => `UPDATE bookings SET ${amount} confirmed_details = ${details} WHERE id = ${booking};`;
const anonymize = `
  UPDATE bookings SET anonymized_at = now(), contact_name = NULL, contact_phone = NULL WHERE id = ${booking};`;

before(async () => {
  if (databaseUrl) {
    const url = new URL(databaseUrl);
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
      'Use a local test server',
    );
    assert.ok(url.pathname.startsWith('/tuktuk_test_'), 'Use a disposable tuktuk_test_* database');
    assert.equal(url.search, '', 'Use a local connection string without overrides');
    const { Client } = await import('pg');
    connection = new Client({ connectionString: databaseUrl });
    await connection.connect();
    execute = async (sql) => {
      const result = await connection.query(sql);
      return Array.isArray(result) ? result.at(-1).rows : result.rows;
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    connection = new PGlite();
    execute = async (sql) => (await connection.exec(sql)).at(-1)?.rows;
  }
  const [{ count }] = await execute(
    "SELECT count(*)::int AS count FROM pg_class WHERE relnamespace = 'public'::regnamespace",
  );
  assert.equal(count, 0, 'Use an empty database');
  await execute(migration);
  await execute(`
    INSERT INTO admin_accounts (id,email,display_name,password_hash,role) VALUES (${admin},'admin@example.com','Admin','fixture','OWNER');
    INSERT INTO destinations (id,slug,name,country_code) VALUES (${destination},'test','Test','IN');
    INSERT INTO tour_packages (id,slug,name,category,pricing_type,duration_nights,min_travellers,max_travellers,starting_price,discounted_price,currency_code)
    VALUES (${pkg},'test','Test','OTHER','PER_PERSON',0,2,4,10,10,'INR');
    INSERT INTO hotels (id,destination_id,slug,name,category,meal_plans)
    VALUES (${hotel},${destination},'test','Test','HOUSEBOAT',ARRAY['BREAKFAST']::hotel_meal_plan[]);
    INSERT INTO hotel_room_categories (id,hotel_id,slug,name,max_guests) VALUES (${room},${hotel},'test','Test',2);
    INSERT INTO vehicle_categories (id,code,slug,name) VALUES (${category},'SEDAN','sedan','Sedan');
    INSERT INTO cars (id,vehicle_category_id,slug,name,seats,manufacturer,model,luggage_capacity,has_ac,transmission,driver_included)
    VALUES (${car},${category},'test','Test',4,'Manufacturer','Model',2,true,'MANUAL',true);
  `);
});

after(async () => {
  if (databaseUrl) await connection?.end();
  else await connection?.close();
});

test(
  'concurrent destination inserts with the same slug produce exactly one row',
  {
    skip: !databaseUrl,
  },
  async () => {
    const { Client } = await import('pg');
    const other = new Client({ connectionString: databaseUrl });
    await other.connect();
    try {
      const sql =
        "INSERT INTO destinations (slug, name, country_code) VALUES ('concurrent-slug', 'Fixture', 'IN')";
      const results = await Promise.allSettled([execute(sql), other.query(sql)]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      const failed = results.find((result) => result.status === 'rejected');
      assert.equal(failed.reason.code, '23505');
    } finally {
      await execute("DELETE FROM destinations WHERE slug = 'concurrent-slug'");
      await other.end();
    }
  },
);

test(
  'serializable destination archival conflicts with a dependent publisher that checks destination readiness',
  {
    skip: !databaseUrl,
  },
  async () => {
    const { Client } = await import('pg');
    const publisher = new Client({ connectionString: databaseUrl });
    await publisher.connect();
    const raceDestination = uuid(92);
    const raceHotel = uuid(93);
    try {
      await execute(`INSERT INTO destinations (id, slug, name, country_code, status, published_at)
      VALUES (${raceDestination}, 'race-destination', 'Race Destination', 'IN', 'PUBLISHED', now());
      INSERT INTO hotels (id, destination_id, slug, name, category)
      VALUES (${raceHotel}, ${raceDestination}, 'race-hotel', 'Race Hotel', 'HOTEL')`);
      await execute('BEGIN ISOLATION LEVEL SERIALIZABLE');
      await publisher.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const [dependency] = await execute(`SELECT EXISTS(SELECT FROM hotels
      WHERE destination_id = ${raceDestination} AND status = 'PUBLISHED') AS published`);
      assert.equal(dependency.published, false);
      const { rows } = await publisher.query(
        `SELECT status FROM destinations WHERE id = ${raceDestination}`,
      );
      assert.equal(rows[0].status, 'PUBLISHED');
      await publisher.query(
        `UPDATE hotels SET status = 'PUBLISHED', published_at = now() WHERE id = ${raceHotel}`,
      );
      await publisher.query('COMMIT');
      await assert.rejects(
        execute(`UPDATE destinations SET status = 'ARCHIVED' WHERE id = ${raceDestination}`),
        (error) => error.code === '40001',
      );
      await execute('ROLLBACK');
      const [result] = await execute(
        `SELECT status FROM destinations WHERE id = ${raceDestination}`,
      );
      assert.equal(result.status, 'PUBLISHED');
    } finally {
      await execute('ROLLBACK');
      await publisher.end();
    }
  },
);

test(
  'gallery attachment and metadata deletion serialize through the media foreign key',
  {
    skip: !databaseUrl,
  },
  async () => {
    const { Client } = await import('pg');
    const other = new Client({ connectionString: databaseUrl });
    await other.connect();
    const asset = uuid(90);
    const gallery = uuid(91);
    try {
      await execute(`INSERT INTO media_assets (id, imagekit_file_id, url, mime_type)
      VALUES (${asset}, 'concurrency-fixture', 'https://ik.imagekit.io/test/fixture.png', 'image/png');
      INSERT INTO galleries (id, name) VALUES (${gallery}, 'Concurrency fixture')`);
      await execute('BEGIN');
      await execute(
        `INSERT INTO gallery_items (gallery_id, media_asset_id, position) VALUES (${gallery}, ${asset}, 0)`,
      );
      const deletion = assert.rejects(
        other.query(`DELETE FROM media_assets WHERE id = ${asset}`),
        (error) => error.code === '23503',
      );
      await execute('COMMIT');
      await deletion;
    } finally {
      await execute('ROLLBACK');
      await execute(
        `DELETE FROM galleries WHERE id = ${gallery}; DELETE FROM media_assets WHERE id = ${asset}`,
      );
      await other.end();
    }
  },
);

// Successful cases force deferred checks before rolling back to keep fixtures independent.
function valid(name, sql, verify) {
  test(name, async () => {
    await execute('BEGIN');
    try {
      await execute(sql);
      await execute('SET CONSTRAINTS ALL IMMEDIATE');
      if (verify) await verify();
    } finally {
      await execute('ROLLBACK');
    }
  });
}

function invalid(name, sql, expected = '23514', atCommit = false) {
  test(name, async () => {
    await execute('BEGIN');
    try {
      if (atCommit) await execute(sql);
      await assert.rejects(execute(atCommit ? 'COMMIT' : sql), { code: expected });
    } finally {
      await execute('ROLLBACK');
    }
  });
}

test('migration creates 26 tables and 16 enums', async () => {
  const [{ tables, enums }] = await execute(`SELECT
    (SELECT count(*)::int FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r') AS tables,
    (SELECT count(*)::int FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typtype = 'e') AS enums`);
  assert.deepEqual({ tables, enums }, { tables: 26, enums: 16 });
});

test('a complete request commits with its initial event', async () => {
  const distinctBooking = (sql) =>
    sql.replaceAll(booking, uuid(9)).replaceAll('TEST-0001', 'TEST-0002');
  await execute('BEGIN');
  try {
    await execute(distinctBooking(createBooking() + packageDetail()));
    await execute('COMMIT');
  } finally {
    await execute('ROLLBACK');
  }
  assert.deepEqual(
    await execute(
      `SELECT sequence, from_status, to_status FROM booking_status_history WHERE booking_id = ${uuid(9)}`,
    ),
    [{ sequence: 1, from_status: null, to_status: 'PENDING' }],
  );
});

invalid('rejects an incomplete booking at commit', createBooking(), '23514', true);
invalid('rejects a detail from another service', createBooking() + hotelDetail());
invalid('rejects a duplicate detail', createBooking() + packageDetail() + packageDetail(), '23505');
invalid(
  'booking type cannot change',
  createBooking() + "UPDATE bookings SET type = 'HOTEL' WHERE reference = 'TEST-0001';",
);
invalid(
  'booking reference cannot change',
  createBooking() + "UPDATE bookings SET reference = 'CHANGED-0001' WHERE reference = 'TEST-0001';",
);
invalid(
  'rejects a website booking without a phone',
  createBooking().replace("'+919876543210'", 'NULL'),
);
invalid(
  'rejects a direct status update',
  createBooking() + `UPDATE bookings SET status = 'CONTACTED' WHERE id = ${booking};`,
);
invalid('rejects a skipped sequence', createBooking() + cancel().replace(', 2,', ', 3,'));
invalid(
  'rejects transitions out of a terminal status',
  createBooking() +
    cancel() +
    `
  INSERT INTO booking_status_history (booking_id, sequence, from_status, to_status)
  VALUES (${booking}, 3, 'CANCELLED', 'CONTACTED');`,
);
invalid('requires a cancellation reason', createBooking() + cancel('NULL'));
invalid(
  'requires a rejection reason',
  createBooking() + cancel("'   '").replace("'CANCELLED'", "'REJECTED'"),
);
invalid(
  'rejects negative booking amounts',
  createBooking() +
    `UPDATE bookings SET estimated_amount = -1, currency_code = 'INR' WHERE id = ${booking};`,
);
invalid(
  'rejects a discount above the starting price',
  `UPDATE tour_packages SET discounted_price = 11 WHERE id = ${pkg};`,
);
invalid(
  'rejects negative duration',
  `UPDATE tour_packages SET duration_nights = -1 WHERE id = ${pkg};`,
);
invalid(
  'rejects reversed traveller limits',
  `UPDATE tour_packages SET min_travellers = 5 WHERE id = ${pkg};`,
);
invalid(
  'rejects a nonpositive traveller limit',
  `UPDATE tour_packages SET min_travellers = 0 WHERE id = ${pkg};`,
);
invalid('rejects an undersized package group', createBooking() + packageDetail(1));
invalid(
  'rejects a package with zero adults',
  `UPDATE tour_packages SET min_travellers = NULL WHERE id = ${pkg};` +
    createBooking() +
    packageDetail(0),
);
invalid(
  'rejects hotel checkout on check-in day',
  createBooking('HOTEL') + hotelDetail('2030-01-01'),
);
invalid('rejects zero rooms', createBooking('HOTEL') + hotelDetail('2030-01-02', 0, 1));
invalid(
  'rejects a group exceeding selected-room capacity',
  createBooking('HOTEL') + hotelDetail('2030-01-02', 1, 3),
);
valid(
  'accepts capacity spread across multiple rooms',
  createBooking('HOTEL') + hotelDetail('2030-01-02', 2, 4),
);
invalid('requires a round-trip return', createBooking('CAR') + carDetail('ROUND_TRIP'));
invalid('requires a multi-day return', createBooking('CAR') + carDetail('MULTI_DAY'));
invalid(
  'rejects a one-way return',
  createBooking('CAR') + carDetail('ONE_WAY', "'2030-01-01 10:00Z'"),
);
invalid(
  'rejects a return before pickup',
  createBooking('CAR') + carDetail('LOCAL_SIGHTSEEING', "'2030-01-01 08:00Z'"),
);
valid(
  'accepts a round trip returning after pickup',
  createBooking('CAR') + carDetail('ROUND_TRIP', "'2030-01-01 10:00Z'"),
);
valid(
  'accepts local sightseeing without a return',
  createBooking('CAR') + carDetail('LOCAL_SIGHTSEEING'),
);
invalid(
  'requires a pickup location',
  createBooking('CAR') + carDetail().replace("'Station'", 'NULL'),
);
invalid(
  'requires a meaningful drop-off location',
  createBooking('CAR') + carDetail('ONE_WAY', 'NULL', 'chr(9)'),
);
invalid(
  'rejects zero passengers',
  createBooking('CAR') + carDetail('ONE_WAY', 'NULL', "'Hotel'", 0),
);
invalid(
  'rejects passenger counts above capacity',
  createBooking('CAR') + carDetail('ONE_WAY', 'NULL', "'Hotel'", 5),
);
invalid(
  'requires the agreed amount on confirmation',
  createBooking() + packageDetail() + stageConfirmation('') + confirm,
);
invalid(
  'requires an administrator on confirmation',
  createBooking() + packageDetail() + stageConfirmation() + confirm.replace(admin, 'NULL'),
);
invalid(
  'rejects a confirmation snapshot left on a pending booking',
  createBooking() + packageDetail() + stageConfirmation(),
  '23514',
  true,
);
valid(
  'derives confirmation metadata from the history event',
  createBooking() + packageDetail() + stageConfirmation() + confirm,
  async () => {
    const [{ valid: matches }] = await execute(`SELECT b.confirmed_by_id = h.changed_by_admin_id
    AND b.confirmed_at = h.created_at AND b.status = h.to_status AND b.agreed_amount = 0 AS valid
    FROM bookings b JOIN booking_status_history h ON h.booking_id = b.id AND h.sequence = 2 WHERE b.id = ${booking};`);
    assert.equal(matches, true);
  },
);
invalid(
  'rejects changes to the historical catalogue snapshot',
  createBooking() +
    packageDetail() +
    `UPDATE package_booking_details SET catalogue_snapshot = '{}' WHERE booking_id = ${booking};`,
);
valid(
  'accepts an equal discount in the catalogue snapshot',
  createBooking() +
    packageDetail(
      `2`,
      `'{"version":1,"name":"Test","slug":"test","cataloguePrice":{"amount":"10","basis":"PER_PERSON","currencyCode":"INR"},"catalogueDiscountedPrice":"10"}'`,
    ),
);
invalid(
  'restricts deletion of referenced catalogue rows',
  createBooking() + packageDetail() + `DELETE FROM tour_packages WHERE id = ${pkg};`,
  '23503',
);
invalid(
  'agency settings support only one row',
  'INSERT INTO agency_settings DEFAULT VALUES; INSERT INTO agency_settings DEFAULT VALUES;',
  '23505',
);
invalid(
  'agency settings reject a false singleton key',
  'INSERT INTO agency_settings (singleton) VALUES (false);',
);
invalid(
  'publication requires a timestamp',
  `UPDATE destinations SET status = 'PUBLISHED' WHERE id = ${destination};`,
);
const publish = `UPDATE destinations SET status = 'PUBLISHED', published_at = now() WHERE id = ${destination};`;
invalid(
  'published-slug protection survives archiving',
  publish +
    `UPDATE destinations SET status = 'ARCHIVED' WHERE id = ${destination}; UPDATE destinations SET slug = 'changed' WHERE id = ${destination};`,
);
invalid(
  'first publication timestamp is immutable',
  publish + `UPDATE destinations SET published_at = NULL WHERE id = ${destination};`,
);
invalid(
  'rejects reason rewriting before anonymization',
  createBooking() +
    cancel() +
    `UPDATE booking_status_history SET reason = '[redacted]' WHERE booking_id = ${booking} AND sequence = 2;`,
);
invalid(
  'requires reason erasure at anonymization commit',
  createBooking() + packageDetail() + cancel() + anonymize,
  '23514',
  true,
);
valid(
  'reason redaction preserves event identity and status',
  createBooking() +
    packageDetail() +
    cancel() +
    anonymize +
    `
  UPDATE booking_status_history SET reason = '[redacted]' WHERE booking_id = ${booking} AND sequence = 2;`,
  async () => {
    assert.deepEqual(
      await execute(
        `SELECT sequence, from_status, to_status, reason FROM booking_status_history WHERE booking_id = ${booking} AND sequence = 2;`,
      ),
      [{ sequence: 2, from_status: 'PENDING', to_status: 'CANCELLED', reason: '[redacted]' }],
    );
  },
);
invalid(
  'anonymized bookings cannot accumulate new personal reasons',
  createBooking() + packageDetail() + anonymize + cancel(),
);

const carConfirmation =
  createBooking('CAR') +
  carDetail() +
  stageConfirmation(
    undefined,
    `'{
  "version":1,"type":"CAR","carId":${JSON.stringify(car.slice(1, -1))},"tripType":"ONE_WAY",
  "pickupAt":"2030-01-01T09:00:00Z","travelTimezone":"Asia/Kolkata",
  "pickupLocation":"Station","dropoffLocation":"Hotel","passengerCount":2
}'`,
  ) +
  confirm;
const eraseCarRequest = `
  UPDATE car_booking_details SET pickup_location = NULL, dropoff_location = NULL WHERE booking_id = ${booking};`;
const anonymizeConfirmedCar = `
  UPDATE bookings SET anonymized_at = now(), contact_name = NULL, contact_phone = NULL,
    confirmed_details = confirmed_details || '{"pickupLocation":null,"dropoffLocation":null}'::jsonb
  WHERE id = ${booking};`;
invalid(
  'anonymizing a confirmed car booking requires erasure of both sets of locations',
  carConfirmation + anonymize + eraseCarRequest,
  '23514',
  true,
);
valid(
  'redacts both sets of car locations and keeps confirmation data',
  carConfirmation + anonymizeConfirmedCar + eraseCarRequest,
  async () => {
    const [row] =
      await execute(`SELECT b.status, b.confirmed_details->>'passengerCount' AS passengers,
      (b.confirmed_by_id IS NOT NULL AND b.confirmed_details->'pickupLocation' = 'null'::jsonb
      AND b.confirmed_details->'dropoffLocation' = 'null'::jsonb
      AND c.pickup_location IS NULL AND c.dropoff_location IS NULL) AS redacted
      FROM bookings b JOIN car_booking_details c ON c.booking_id = b.id WHERE b.id = ${booking};`);
    assert.deepEqual(row, { status: 'CONFIRMED', passengers: '2', redacted: true });
  },
);

test('failed booking commit also rolls back a newly created customer', async () => {
  const customer = uuid(10);
  await execute('BEGIN');
  try {
    await execute(`
      INSERT INTO customers (id, full_name, phone) VALUES (${customer}, 'Guest', '+919876543210');
      ${createBooking()}
      UPDATE bookings SET customer_id = ${customer} WHERE id = ${booking};`);
    await assert.rejects(execute('COMMIT'), { code: '23514' });
  } finally {
    await execute('ROLLBACK');
  }
  assert.deepEqual(await execute(`SELECT id FROM customers WHERE id = ${customer}`), []);
});

valid(
  'customers can share an international phone number',
  `
  INSERT INTO customers (full_name, phone) VALUES ('Guest One', '+919876543210'), ('Guest Two', '+919876543210');`,
);
invalid(
  'rejects a whitespace-only customer name',
  `
  INSERT INTO customers (full_name, phone) VALUES (chr(9), '+919876543210');`,
);

const replacementRoom = uuid(11);
const otherHotel = uuid(12);
const otherRoom = uuid(13);
const addHotelRooms = `
  INSERT INTO hotels (id, destination_id, slug, name, category)
  VALUES (${otherHotel}, ${destination}, 'other', 'Other', 'HOTEL');
  INSERT INTO hotel_room_categories (id, hotel_id, slug, name, max_guests)
  VALUES (${replacementRoom}, ${hotel}, 'small', 'Small', 1),
         (${otherRoom}, ${otherHotel}, 'other', 'Other', 4);`;
const hotelConfirmation = (finalRoom, roomCount = 1, hotelId = hotel) =>
  stageConfirmation(
    undefined,
    `'${JSON.stringify({
      version: 1,
      type: 'HOTEL',
      hotelId: hotelId.slice(1, -1),
      roomCategoryId: finalRoom?.slice(1, -1),
      checkInDate: '2030-01-02',
      checkOutDate: '2030-01-03',
      roomCount,
      adultCount: 2,
      childCount: 0,
    })}'`,
  ) + confirm;

valid(
  'assigns a room category when no room was requested',
  createBooking('HOTEL') + hotelDetail(undefined, 1, 2, 'NULL') + hotelConfirmation(room),
);
valid(
  'confirms the originally requested room category',
  createBooking('HOTEL') + hotelDetail() + hotelConfirmation(room),
);
valid(
  'confirms a different same-hotel category using the final room count',
  addHotelRooms + createBooking('HOTEL') + hotelDetail() + hotelConfirmation(replacementRoom, 2),
);
invalid(
  'rejects a room category in a different hotel',
  addHotelRooms + createBooking('HOTEL') + hotelDetail() + hotelConfirmation(otherRoom),
);
invalid(
  'rejects a change to the originally requested hotel',
  addHotelRooms +
    createBooking('HOTEL') +
    hotelDetail() +
    hotelConfirmation(otherRoom, 1, otherHotel),
);
invalid(
  'rejects insufficient capacity in the final room category',
  addHotelRooms + createBooking('HOTEL') + hotelDetail() + hotelConfirmation(replacementRoom),
);
invalid(
  'requires a final category when the request specified one',
  createBooking('HOTEL') + hotelDetail() + hotelConfirmation(undefined),
);
valid(
  'preserves the original request and final assignment after a catalogue capacity change',
  addHotelRooms +
    createBooking('HOTEL') +
    hotelDetail() +
    hotelConfirmation(replacementRoom, 2) +
    `UPDATE hotel_room_categories SET max_guests = 1 WHERE id = ${room};
   UPDATE hotel_room_categories SET hotel_id = ${otherHotel} WHERE id = ${replacementRoom};`,
  async () => {
    const [row] = await execute(`
      SELECT d.hotel_id, d.room_category_id, d.room_count, d.check_in_date::text AS check_in_date,
        d.catalogue_snapshot = ${snapshot}::jsonb AS same_snapshot,
        b.confirmed_details->>'roomCategoryId' AS final_room,
        b.confirmed_details->>'roomCount' AS final_room_count
      FROM hotel_booking_details d JOIN bookings b ON b.id = d.booking_id WHERE b.id = ${booking};`);
    assert.deepEqual(row, {
      hotel_id: hotel.slice(1, -1),
      room_category_id: room.slice(1, -1),
      room_count: 1,
      check_in_date: '2030-01-01',
      same_snapshot: true,
      final_room: replacementRoom.slice(1, -1),
      final_room_count: '2',
    });
  },
);

const inquiry = uuid(14);
const createInquiry = (kind = 'CUSTOM_TRIP') => `
  INSERT INTO inquiries (id, kind, source, contact_name, contact_email, message)
  VALUES (${inquiry}, '${kind}', 'WEBSITE', 'Guest', 'guest@example.com', 'Trip request');`;
const tripDetails = `
  INSERT INTO custom_trip_inquiry_details
    (inquiry_id, preferred_destination_id, destination_notes, accommodation_preference, transportation_preference, adult_count)
  VALUES (${inquiry}, ${destination}, 'Notes', 'Accommodation', 'Transport', 2);`;
const anonymizeInquiry = `
  UPDATE inquiries SET anonymized_at = now(), contact_name = NULL, contact_email = NULL, message = NULL
  WHERE id = ${inquiry};`;
const redactTrip = `
  UPDATE custom_trip_inquiry_details SET destination_notes = NULL, accommodation_preference = NULL,
    transportation_preference = NULL WHERE inquiry_id = ${inquiry};`;
valid('accepts a custom trip with one details row', createInquiry() + tripDetails);
invalid('requires a custom-trip details row at commit', createInquiry(), '23514', true);
invalid(
  'rejects duplicate custom-trip details',
  createInquiry() + tripDetails + tripDetails,
  '23505',
);
invalid('rejects custom-trip details on a general inquiry', createInquiry('GENERAL') + tripDetails);
invalid(
  'rejects deleting a required custom-trip details row at commit',
  createInquiry() +
    tripDetails +
    `DELETE FROM custom_trip_inquiry_details WHERE inquiry_id = ${inquiry};`,
  '23514',
  true,
);
invalid(
  'requires custom-trip notes and preferences to be erased at anonymization commit',
  createInquiry() + tripDetails + anonymizeInquiry,
  '23514',
  true,
);
invalid(
  'rejects restoring a preference on an anonymized trip',
  createInquiry() +
    tripDetails +
    anonymizeInquiry +
    redactTrip +
    `UPDATE custom_trip_inquiry_details SET transportation_preference = 'Restored' WHERE inquiry_id = ${inquiry};`,
);
valid(
  'redacts custom-trip free text and preserves structured details',
  createInquiry() + tripDetails + anonymizeInquiry + redactTrip,
  async () => {
    const [row] = await execute(`SELECT d.preferred_destination_id, d.adult_count,
      (i.anonymized_at IS NOT NULL AND d.destination_notes IS NULL AND d.accommodation_preference IS NULL
       AND d.transportation_preference IS NULL) AS redacted
      FROM custom_trip_inquiry_details d JOIN inquiries i ON i.id = d.inquiry_id WHERE i.id = ${inquiry};`);
    assert.deepEqual(row, {
      preferred_destination_id: destination.slice(1, -1),
      adult_count: 2,
      redacted: true,
    });
  },
);
