-- Stage 7d: one exam per learner per deck, replacing one exam per learner per assignment.
-- Checked before writing: no (deckId, ownerId) pair has two exams in the existing data.
-- The new unique index's leading deckId covers the deck foreign key, so the old index on
-- deckId alone goes; assignmentId gets an index of its own for its foreign key.

-- DropIndex
DROP INDEX "Exam_assignmentId_ownerId_key";

-- DropIndex
DROP INDEX "Exam_deckId_idx";

-- CreateIndex
CREATE INDEX "Exam_assignmentId_idx" ON "Exam"("assignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Exam_deckId_ownerId_key" ON "Exam"("deckId", "ownerId");
