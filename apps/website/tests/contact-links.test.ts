import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callLink, contactMessage, whatsAppLink, type ContactContext } from '../src/app/core/contact-links';

test('contact links validate channels independently and normalize international punctuation', () => {
  assert.equal(callLink('+1 (202) 555-0106'), 'tel:+12025550106');
  assert.equal(whatsAppLink('+91 (11) 2345-6789'), 'https://wa.me/911123456789?text=Hello%2C%20I%20would%20like%20to%20plan%20a%20trip.');
  for (const value of [null, '', '99999', 'javascript:alert(1)', '+0 123 456 789']) {
    assert.equal(callLink(value), null);
    assert.equal(whatsAppLink(value), null);
  }
});

test('WhatsApp messages use catalogue names and only complete booking references', () => {
  const cases: [ContactContext, string][] = [
    [{ kind: 'packages', name: 'River & Ridge' }, 'Hello, I am interested in River & Ridge. Please share more details.'],
    [{ kind: 'hotels', name: 'Riverside Lodge' }, 'Hello, I would like to inquire about Riverside Lodge.'],
    [{ kind: 'cars', name: 'Valley Van' }, 'Hello, I am interested in renting Valley Van.'],
    [{ kind: 'destinations', name: 'River Valley' }, 'Hello, I would like to plan a trip to River Valley.'],
    [{ kind: 'booking', reference: 'TT-FIXTURE-BOOKING' }, 'Hello, I would like assistance with my booking TT-FIXTURE-BOOKING.'],
  ];
  for (const [context, message] of cases) {
    const href = whatsAppLink('+12025550106', context);
    assert.ok(href);
    assert.equal(new URL(href).searchParams.get('text'), message);
  }
  assert.equal(contactMessage({ kind: 'booking', reference: 'test@example.test' }), contactMessage());
});
