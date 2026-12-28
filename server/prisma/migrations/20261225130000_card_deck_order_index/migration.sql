-- listByDeck reads a deck's cards oldest first (createdAt, then id). This index serves that order
-- and, with deckId leading, still covers the Card.deckId foreign key.

-- DropIndex
DROP INDEX "Card_deckId_idx";

-- CreateIndex
CREATE INDEX "Card_deckId_createdAt_id_idx" ON "Card"("deckId", "createdAt", "id");
