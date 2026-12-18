/** National-format mobile numbers on the India travel site use +91. */
export function normalizeCustomerPhone(input: string): string | null {
  const digits = input.replace(/[\s().-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return '+91' + digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return '+' + digits;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
