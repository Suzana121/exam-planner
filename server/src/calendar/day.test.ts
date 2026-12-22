import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  fromDbDate,
  isTimeZone,
  parseCalendarDay,
  todayIn,
  toDbDate,
  type CalendarDay,
} from './day.js';

const day = (value: string) => value as CalendarDay;

describe('todayIn', () => {
  it('is still the Israeli day at 00:30 Israel time, though UTC is a day behind', () => {
    // 2026-12-22 00:30 in Israel (UTC+2 in winter) is 2026-12-21 22:30 UTC.
    const now = new Date('2026-12-21T22:30:00Z');

    expect(todayIn('Asia/Jerusalem', now)).toBe('2026-12-22');
    expect(todayIn('UTC', now)).toBe('2026-12-21');
  });

  it('follows summer time (UTC+3)', () => {
    expect(todayIn('Asia/Jerusalem', new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-02');
    expect(todayIn('Asia/Jerusalem', new Date('2026-07-01T20:30:00Z'))).toBe('2026-07-01');
  });
});

describe('parseCalendarDay', () => {
  it.each(['2026-12-22', '2028-02-29'])('accepts %s', (value) => {
    expect(parseCalendarDay(value)).toBe(value);
  });

  it.each(['2026-02-30', '2027-02-29', '2026-13-01', '22/12/2026', '2026-1-5', ''])(
    'rejects %j',
    (value) => {
      expect(parseCalendarDay(value)).toBeNull();
    },
  );
});

describe('day arithmetic', () => {
  it('round-trips through the database representation', () => {
    expect(toDbDate(day('2026-12-22')).toISOString()).toBe('2026-12-22T00:00:00.000Z');
    expect(fromDbDate(new Date('2026-12-22T00:00:00Z'))).toBe('2026-12-22');
  });

  it('adds days across months, years and leap days', () => {
    expect(addDays(day('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(day('2028-02-28'), 1)).toBe('2028-02-29');
    expect(addDays(day('2026-03-01'), -1)).toBe('2026-02-28');
  });

  it('counts days between, across a daylight-saving change', () => {
    expect(daysBetween(day('2026-12-22'), day('2026-12-22'))).toBe(0);
    expect(daysBetween(day('2026-03-20'), day('2026-03-30'))).toBe(10);
    expect(daysBetween(day('2026-12-22'), day('2026-12-21'))).toBe(-1);
  });
});

describe('isTimeZone', () => {
  it('knows real zones and rejects made-up ones', () => {
    expect(isTimeZone('Asia/Jerusalem')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
  });
});
