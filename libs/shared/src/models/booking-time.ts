/** Calendar date in the agency's configured timezone. */
export function bookingCalendarDate(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short' }).format(now);
}

export function bookingLocalTime(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
  }).format(instant).replace(' ', 'T');
}

/** Resolve a wall-clock input without interpreting it in the browser timezone. */
export function bookingUtcTime(local: string, timezone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const expected = Date.parse(local + 'Z');
  if (!Number.isFinite(expected)) return null;
  let utc = expected;
  for (let attempt = 0; attempt < 3; attempt++) {
    const formatted = bookingLocalTime(new Date(utc), timezone);
    if (formatted === local) return new Date(utc).toISOString();
    utc += expected - Date.parse(formatted + 'Z');
  }
  return null;
}
