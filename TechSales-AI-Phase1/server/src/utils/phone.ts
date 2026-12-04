/**
 * Normalizes Indian & international phone numbers to a canonical form
 * so duplicate customer records are reliably prevented per company.
 */
export function normalizePhone(raw: string): { normalized: string; valid: boolean } {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return { normalized: `+91${digits}`, valid: true };
  }
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return { normalized: `+91${digits.slice(1)}`, valid: true };
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return { normalized: `+${digits}`, valid: true };
  }
  if (digits.length >= 8 && digits.length <= 15) {
    return { normalized: `+${digits}`, valid: true };
  }
  return { normalized: digits, valid: false };
}

export function todayDateIST(): string {
  const now = new Date();
  // Format in Asia/Kolkata (IST) YYYY-MM-DD
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

export function nowTimeIST(): string {
  const now = new Date();
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
}
