import { describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { evenShare, newCardsLeftToday, planNewCards } from './plan.js';

const today = '2027-01-01' as CalendarDay;
const inDays = (n: number) => addDays(today, n);

describe('planNewCards', () => {
  it('spreads cards over the days until examDate − 2, rounding up', () => {
    // Exam in 20 days: introduction days are today … day 18, i.e. 19 days.
    expect(planNewCards(120, today, inDays(20))).toBe(7);
    expect(planNewCards(19, today, inDays(20))).toBe(1);
    expect(planNewCards(0, today, inDays(20))).toBe(0);
  });

  it('asks for everything on the deadline day and after it', () => {
    expect(planNewCards(30, today, inDays(2))).toBe(30);
    expect(planNewCards(30, today, inDays(1))).toBe(30);
  });

  it('introduces nothing on the exam day or after', () => {
    expect(planNewCards(30, today, today)).toBe(0);
    expect(planNewCards(30, today, inDays(-1))).toBe(0);
  });
});

describe('newCardsLeftToday', () => {
  it('keeps the day’s quota stable as cards are introduced', () => {
    // 120 cards, 19 days: quota 7. After 3 today, 4 are left, not ceil(117 / 19) = 7.
    expect(newCardsLeftToday(117, 3, today, inDays(20))).toBe(4);
    expect(newCardsLeftToday(113, 7, today, inDays(20))).toBe(0);
  });

  it('never asks for more cards than are left', () => {
    expect(newCardsLeftToday(2, 0, today, inDays(1))).toBe(2);
  });
});

describe('evenShare', () => {
  it('rounds up, and asks for everything when no days are left', () => {
    expect(evenShare(10, 3)).toBe(4);
    expect(evenShare(10, 0)).toBe(10);
    expect(evenShare(-1, 3)).toBe(0);
  });
});
