/*
  Warnings:

  - Added the required column `examId` to the `CardState` table without a default value. This is not possible if the table is not empty.
  - Added the required column `lastGrade` to the `CardState` table without a default value. This is not possible if the table is not empty.
  - Added the required column `lastReviewedOn` to the `CardState` table without a default value. This is not possible if the table is not empty.
  - Added the required column `examId` to the `Review` table without a default value. This is not possible if the table is not empty.
  - Added the required column `reviewedOn` to the `Review` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "CardState_dueDate_idx";

-- DropIndex
DROP INDEX "Review_cardId_reviewedAt_idx";

-- AlterTable
ALTER TABLE "CardState" ADD COLUMN     "examId" TEXT NOT NULL,
ADD COLUMN     "lastGrade" "Grade" NOT NULL,
ADD COLUMN     "lastReviewedOn" DATE NOT NULL;

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "examId" TEXT NOT NULL,
ADD COLUMN     "reviewedOn" DATE NOT NULL;

-- CreateIndex
CREATE INDEX "CardState_examId_idx" ON "CardState"("examId");

-- CreateIndex
CREATE INDEX "Review_examId_reviewedOn_idx" ON "Review"("examId", "reviewedOn");

-- AddForeignKey
ALTER TABLE "CardState" ADD CONSTRAINT "CardState_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
