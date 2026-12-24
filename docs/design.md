# Design direction

**Subject:** a Hebrew (RTL) learning platform: exams planned backward from the exam date, with
classrooms for teachers and child profiles for parents.
**Audience:** university students, school pupils, parents and teachers.
**Primary job:** show how many days are left and what to study today. For a teacher: what the
class does not know yet.

Approved mockup (stage 7.0, December 2026): the design canvas "עיצוב חדש למתכנן למבחן"
(https://claude.ai/artifact/1fWRCUENk9hbtT8ip8CKQ6), with four screens:
- student home
- choosing a learning mode
- a teacher's classroom
- the phone home screen

Build from it.

## Concept: a clear study desk, with the tear-off calendar sheet

The old notebook theme (ruled paper everywhere, a narrow column) is gone, because it looked
small and empty on desktop. The new look is wide, calm and plain. Three things carry over:
- the **tear-off calendar sheet** is the one bold element;
- **highlighter yellow** marks the main action of the day;
- **red** appears only on the sheet's binding and in errors.

## Tokens

| Name        | Hex       | Use                                                   |
| ----------- | --------- | ----------------------------------------------------- |
| page        | `#F3F5FA` | app background                                        |
| surface     | `#FFFFFF` | panels and cards                                      |
| line        | `#E3E8F0` | panel borders, table rows                             |
| ink         | `#16213E` | text, sidebar background, hard shadows                |
| ink-soft    | `#3B4560` | body text in panels                                   |
| muted       | `#5A6478` | dates, hints, secondary labels                        |
| sidebar-txt | `#C9D3EA` | inactive sidebar links (`#9FB0D6` for small headings) |
| blue        | `#2747D6` | readiness bars, chart columns, focus ring, link hover |
| blue-tint   | `#EEF2FF` | chips, icon tiles (text on it `#1F3AA8`)              |
| highlighter | `#F5E663` | the main action, the active nav item, "today" column  |
| binding-red | `#E0465A` | top of the calendar sheet only                        |
| error       | `#A3182D` | on `#FDECEE`: errors, "how many got it wrong"         |
| ok          | `#2E8A5F` | success states                                        |

**Type:** Rubik (400/500/600/700) for everything. Secular One only for the big countdown number,
the logo and the class join code. Page title 34px/700, panel title 21–26px/700, body 15–17px,
line height 1.5–1.6.

**Radius:** 20px hero panel, 16px panels and mode tiles, 12px buttons, 999px chips and bars.

## Layout

- **Desktop** (from about 52rem):
  - A dark ink **sidebar**, 248–280px. It holds the logo, the main links for the role and a
    short list (the next exams, or the teacher's classes). The user's name and role sit at
    the bottom.
  - The active link is a highlighter pill.
  - Content gets padding of 40px 48px and a max width of about 1080–1120px.
  - Grids use `repeat(auto-fit, minmax(260–340px, 1fr))`.
- **Phone:** no sidebar. A white **bottom tab bar** with four items (icon above label, at least
  52px tall, the active one in ink and bold). Content is one column with 20px side padding.
  The main action is full width.
- Nav per role:
  - Student and pupil: היום · המבחנים שלי · הכיתות שלי · ההתקדמות.
  - Parent: adds הילדים.
  - Teacher: היום · הכיתות שלי · חומרי לימוד.
- Text aligns to the start (right). Keep lines under about 34em.

## Screens in the mockup

- **Home (learner):**
  - "מה לומדים היום" with the date.
  - A hero panel: the calendar sheet tilted −2° with a hard 6px ink shadow, then today's
    plan in minutes, chips for what is in it, and the highlighter button
    "להתחיל את התרגול של היום".
  - Under it, one card per exam (readiness bar and next topic) and a week chart with today
    in highlighter.
  - The streak is forgiving: "4 מתוך 7 ימים. היעד: 5".
- **Choosing a learning mode:**
  - A radiogroup of tiles: icon, title, one-sentence explanation, size and time.
  - The selected tile gets an ink border and a hard 4px shadow.
  - "מומלץ להיום" is a highlighter chip.
  - A sticky bar at the bottom names the choice and holds "להתחיל".
- **Teacher's classroom:**
  - The school name above the title "מקצוע, כיתה".
  - The join code in a dashed box, with "העתקת הקוד".
  - Tabs: התקדמות / חומרים / תלמידים.
  - "מה הכיתה עוד לא יודעת": the percentage who got it wrong in red, and the common wrong
    answer.
  - A mock-exam score histogram and a student table (readiness bar, days practised, last
    practice).
- **Phone home:** a small sheet beside today's plan, then exam cards and the bottom tab bar.

## Rules

- Hard offset ink shadows only: on the sheet, the main button and the selected tile. No soft
  grey card shadows and no gradients.
- Highlighter marks only the one thing to do now, and where you are in the nav.
- Numbers always appear in text. Bars and charts are `aria-hidden` and have a text or table
  equivalent.
- No all-caps labels and no decorative numbering.
- Motion only in response to an action (flipping a card, tearing the sheet).
  Respect `prefers-reduced-motion`.
- Focus ring: 3px blue outline, 2px offset.
- Wrap card text and wrong answers in `<bdi>`.

## Practice screen (kept from stage 5, restyled to the new tokens)

- **The card is an index card:**
  - White, with an ink border and a red line under the top margin.
  - It flips (rotateY, 420 ms) when the answer is shown. With reduced motion, the answer
    simply replaces the front.
  - Cards over about 300 characters switch to body type, aligned to the start.
- **Answers** are four equal buttons, right to left שוב / קשה / טוב / קל.
  - Each has a short helper, from "לא זכרתי" to "ידעתי מיד".
  - On phones they sit at the bottom, under the thumb.
- **The finish is the signature moment:** today's sheet tears off the pad, and tomorrow's
  number is under it.
- **`.button-today`** (highlighter fill, ink text, ink border, hard 3px shadow) is the call to
  practise.
