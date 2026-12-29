# The exam-aware scheduler

Ordinary spaced-repetition apps (Anki, SM-2) ask "when will this card be about to be forgotten?"
and schedule it then, however far away that is. That is right for lifelong memory and wrong for
an exam: a card scheduled for the week after the exam is a card you never revise.

This scheduler plans **backward from the exam date**. It keeps SM-2's idea (easy cards come back
less often, hard ones more often) but bends it around a deadline:

1. **Every card is seen in time.** New cards are spread evenly over the days until
   `examDate − 2`: `ceil(cards not yet seen ÷ introduction days left)` a day.
2. **Every card is checked just before the exam.** No due date is ever on or after the exam
   day. The last two days form the _final window_; each card gets one more review there, and the
   cards are split evenly over the two days so the last evening is not a wall of 120 cards.
3. **Skipping a day is not a disaster.** Nothing is stored about the plan itself. Every day the
   queue is recomputed from the cards' current state, so missed cards spread over the days left
   instead of all landing on tomorrow.
4. **The learner's time is respected.** The daily queue fits in the minutes the learner chose
   (estimated at 20 s per new card and 10 s per review). When it does not fit, the most important
   cards come first and the rest roll to tomorrow, and the API says so.

Everything here is a pure function of `(cards, progress, today, exam)`. There is no database
and no clock: `today` is passed in, which is what makes the simulations in
`simulation.test.ts` possible.

## The pieces

| File          | What it does                                                                               |
| ------------- | ------------------------------------------------------------------------------------------ |
| `timeline.ts` | The key days of an exam (last introduction day, final window) and the phase `today` is in. |
| `grade.ts`    | `gradeCard`: SM-2 style ease and interval update, capped at the day before the exam.       |
| `plan.ts`     | `planNewCards`: today's even share of the new cards.                                       |
| `session.ts`  | `buildDailySession`: today's queue, in priority order, cut to the daily time.              |
| `progress.ts` | `readiness`, `readinessOf`, `forecast` and `examProgress`: what the dashboard shows.       |

## Answering a card (`gradeCard`)

| Answer | Ease  | Next interval                                       |
| ------ | ----- | --------------------------------------------------- |
| AGAIN  | −0.20 | 0: due **today**, so it comes back in this session  |
| HARD   | −0.15 | `previous × 1.2` (at least 1 day)                   |
| GOOD   | ±0    | 1 day for a new card, else `previous × ease`        |
| EASY   | +0.15 | 3 days for a new card, else `previous × ease × 1.3` |

Ease never drops below 1.3. The due date is then capped at `examDate − 1`, and the interval stored
is the real gap, so a capped card grows from where it actually is. On the exam day (and after) an
answer is recorded but nothing is rescheduled.

## Building the day (`buildDailySession`)

Before the final window the queue is, in priority order:

1. **Today's share of new cards**, oldest first. A card never seen cannot be recalled in the exam,
   and this share is what keeps guarantee 1.
2. **Due reviews**, most overdue first, then the weakest (lowest ease).

In the final window (`examDate − 2` and `examDate − 1`) a card answered GOOD or EASY there is
_checked_ and not asked again before the exam. Each window day takes at least an even share of
the unchecked cards, even if they are not due until tomorrow.

The queue is cut where the daily time runs out; what is left is reported as `overCapacity` and
comes back tomorrow. Cards answered AGAIN today go at the end, on top of the cap (their time was
already counted). The learner can ask for the whole plan anyway (`ignoreCap`).

**Learning more today** (`moreNew`): a learner who finished today's plan can bring the next
`MORE_NEW_CARDS` (5) new cards forward, past the daily time. Nothing about it is stored: tomorrow
the share is recomputed from the cards still unseen, so the days ahead get fewer new cards.
The session reports `moreNewCards`, how many cards one more "learn more" would bring forward.

**Exam day** is a short, optional "last look": the weakest cards, at most half the daily time, no
new cards. **After the exam** nothing is planned.

### The trade-off when the deadline is too close

If the exam is tomorrow and 120 cards were never seen, 120 × 20 s is 40 minutes, but the learner
gave 15. The scheduler does not silently break the learner's time limit, and it does not pretend
the plan fits either: it shows the 45 oldest new cards, reports
`overCapacity: { deferred: 75, minutesNeeded: 40 }`, and lets the learner choose to keep going.
Guarantee 1 holds only when the plan fits in the time given; the over-capacity report is how the
learner finds out it does not.

## Readiness

`readiness` = the share of **all** the exam's cards whose latest answer was GOOD or EASY and that
are not overdue (or were already checked in the final window), from 0 to 100. Unseen cards count
against it: a card you have never seen is not ready. Neither is a card met only today: recalling
it a minute after reading it says little, so it counts once it is remembered on a later day.

## A tiny worked example

Ten cards, exam on the 11th, 10 minutes a day, today is the 1st.

- **Introduction days:** the 1st to the 9th (`examDate − 2`), 9 days. Day 1 introduces
  `ceil(10 / 9) = 2` cards. The learner answers both GOOD: they are due on the 2nd.
- **The 2nd:** 8 new cards left over 8 days, so 1 new card, plus the 2 reviews. Answered GOOD
  again, their interval grows to `1 × 2.5 → 3` days: due on the 5th.
- **The learner skips the 3rd and 4th.** On the 5th, 7 cards are left for 5 days:
  `ceil(7 / 5) = 2` a day. The missed day is absorbed, not doubled up.
- **A card answered EASY on the 7th** would get `3 × 2.65 × 1.3 ≈ 10` days, the 17th, after the
  exam. It is capped to the 10th, the day before.
- **The 9th and 10th (the final window):** the cards not yet checked are split between the two days,
  5 and 5, whatever their due dates.
- **The 11th:** a two-minute last look at the weakest cards, then the exam.
