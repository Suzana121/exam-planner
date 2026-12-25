-- Stage 7a: split the material (Deck, Card) from the learner's plan (Exam, CardState, Review).
-- Written by hand: every existing exam gets a personal deck with the exam's own id, so cards
-- keep pointing at the same id (Card."deckId" = old Card."examId"). Backfill first, then
-- constraints, so a failure leaves only nullable columns behind.

-- 1. The deck table.
CREATE TABLE "Deck" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Deck_pkey" PRIMARY KEY ("id")
);

-- 2. One personal deck per exam, reusing the exam's id.
INSERT INTO "Deck" ("id", "ownerId", "title", "createdAt")
SELECT "id", "ownerId", "title", "createdAt" FROM "Exam";

-- 3. Cards move to the deck of their exam.
ALTER TABLE "Card" ADD COLUMN "deckId" TEXT;
UPDATE "Card" SET "deckId" = "examId";

-- 4. Each exam studies its own deck.
ALTER TABLE "Exam" ADD COLUMN "deckId" TEXT;
UPDATE "Exam" SET "deckId" = "id";

-- 5. Constraints, indexes and keys.
ALTER TABLE "Card" ALTER COLUMN "deckId" SET NOT NULL;
ALTER TABLE "Exam" ALTER COLUMN "deckId" SET NOT NULL;

CREATE INDEX "Deck_ownerId_idx" ON "Deck"("ownerId");
CREATE INDEX "Card_deckId_idx" ON "Card"("deckId");
CREATE INDEX "Exam_deckId_idx" ON "Exam"("deckId");

ALTER TABLE "Deck" ADD CONSTRAINT "Deck_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Card" ADD CONSTRAINT "Card_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Progress is per exam and card, so many learners can study one card.
DROP INDEX "CardState_examId_idx";
ALTER TABLE "CardState" DROP CONSTRAINT "CardState_pkey",
ADD CONSTRAINT "CardState_pkey" PRIMARY KEY ("examId", "cardId");
CREATE INDEX "CardState_cardId_idx" ON "CardState"("cardId");
CREATE INDEX "Review_cardId_idx" ON "Review"("cardId");

-- Cards no longer know their exam.
ALTER TABLE "Card" DROP CONSTRAINT "Card_examId_fkey";
DROP INDEX "Card_examId_idx";
ALTER TABLE "Card" DROP COLUMN "examId";
