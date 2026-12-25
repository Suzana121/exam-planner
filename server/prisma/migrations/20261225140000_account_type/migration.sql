-- Stage 7b: every account says who it is for. Written by hand: existing users are backfilled
-- from what the data already shows, then the default is dropped so new rows must name a type.

-- 1. The type, with a temporary default so existing rows get a value.
CREATE TYPE "AccountType" AS ENUM ('STUDENT', 'PUPIL', 'PARENT', 'TEACHER');
ALTER TABLE "User" ADD COLUMN "accountType" "AccountType" NOT NULL DEFAULT 'STUDENT';

-- 2. Child profiles are pupils.
UPDATE "User" SET "accountType" = 'PUPIL' WHERE "parentId" IS NOT NULL;

-- 3. Adults who manage child profiles are parents.
UPDATE "User" SET "accountType" = 'PARENT'
WHERE "parentId" IS NULL
  AND EXISTS (SELECT 1 FROM "User" AS "child" WHERE "child"."parentId" = "User"."id");

-- 4. No default from now on: the app always chooses (sign-up, or PUPIL for a child profile).
ALTER TABLE "User" ALTER COLUMN "accountType" DROP DEFAULT;
