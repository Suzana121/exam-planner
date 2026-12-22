# Design direction

**Subject:** daily flashcard sessions timed to an exam date, in Hebrew (RTL).
**Audience:** university students and school kids (with a guardian).
**Primary job:** show how many days are left and what to study today.

## Concept: the school notebook

The interface borrows from a Hebrew school notebook: cool ruled paper, navy ink,
the red margin line on the right, and a yellow highlighter. The signature element
is a **tear-off calendar sheet** that counts down to the exam. Boldness goes there;
everything else stays quiet.

## Tokens

| Name        | Hex       | Use                                |
| ----------- | --------- | ---------------------------------- |
| paper       | `#F6F8FC` | page background                    |
| ink         | `#1B2A4A` | text, borders, hard sheet shadow   |
| ink-soft    | `#4A5875` | secondary text                     |
| rule        | `#C9D6EA` | notebook lines, neutral states     |
| margin-red  | `#E0465A` | margin line, sheet binding, errors |
| highlighter | `#F5E663` | "today" emphasis only              |
| ok          | `#2E8A5F` | success states                     |

**Type:** Secular One for display (headlines, the countdown number);
Assistant for body and UI. Scale ratio 1.25 from 18px. Vertical rhythm follows
the 28px notebook line.

**Layout:** single column on mobile; from 52rem the hero splits copy / sheet.
Text aligns to the start (right). Lines stay under ~34em.

## Rules

- One hard offset shadow, on the sheet only. No soft grey card shadows.
- Highlighter marks only what to do today.
- No all-caps labels, no decorative numbering, no gradient washes.
- Motion only in response to an action (flipping a card, tearing a sheet).
