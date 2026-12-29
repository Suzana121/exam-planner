# Data model decisions

- An exam belongs to its learner (`Exam.ownerId`), even when a guardian created it for a child.
  Card progress (`CardState`, `Review`) therefore needs no user id: it is keyed by exam.
- Cards belong to a `Deck` (the material), not to the exam (the learner's plan over a deck).
  See stage 7a.
- A child profile is a `User` with `parentId`. `User.accountType` (STUDENT, PUPIL, PARENT,
  TEACHER) only shapes what the app shows; permissions never read it: the guardian/child
  relation is `parentId`, `requireGuardian` means "not a child profile" (any adult may add
  child profiles), and a child profile is always `PUPIL`.
