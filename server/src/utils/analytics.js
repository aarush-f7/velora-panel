import { ApiError } from './errors.js';

export const IST_TIMEZONE = 'Asia/Kolkata';
export const ALLOWED_DAYS = [7, 30, 90];

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatIstDate(date) {
  return istDateFormatter.format(date instanceof Date ? date : new Date(date));
}

export function parseDaysQuery(rawDays, defaultDays = 30) {
  if (rawDays === undefined || rawDays === '') {
    return defaultDays;
  }

  if (typeof rawDays !== 'string' || !/^\d+$/.test(rawDays)) {
    throw new ApiError(400, `days must be one of: ${ALLOWED_DAYS.join(', ')}`);
  }

  const days = Number(rawDays);
  if (!ALLOWED_DAYS.includes(days)) {
    throw new ApiError(400, `days must be one of: ${ALLOWED_DAYS.join(', ')}`);
  }

  return days;
}

export function getIstDayRange(days, now = new Date()) {
  const todayStr = formatIstDate(now);
  const todayStart = new Date(`${todayStr}T00:00:00.000+05:30`);
  const dayMs = 24 * 60 * 60 * 1000;
  const startDate = new Date(todayStart.getTime() - (days - 1) * dayMs);
  const endDate = new Date(todayStart.getTime() + dayMs);

  const dateKeys = [];
  for (let i = 0; i < days; i += 1) {
    dateKeys.push(formatIstDate(new Date(startDate.getTime() + i * dayMs)));
  }

  return { startDate, endDate, dateKeys, todayStr };
}

export function canViewRevenue(user) {
  return user?.role === 'admin' || user?.role === 'manager';
}

// Protect against CSV formula injection in Excel / Google Sheets / LibreOffice
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  const str = String(value);
  const needsNeutralize = /^[\s]*[=+\-@\t\r]/.test(str);
  const safeStr = needsNeutralize ? `'${str}` : str;

  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }

  return safeStr;
}

export function buildCsv(headers, rows) {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
