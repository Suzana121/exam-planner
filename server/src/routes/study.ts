import { Router } from 'express';
import { z } from 'zod';
import { authOf } from '../auth/session.js';
import type { CalendarDay } from '../calendar/day.js';
import { CARD_NOT_FOUND, type ExamAccess } from '../exams/access.js';
import type { CardRepository, Exam } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import { AppError } from '../http/errors.js';
import { queryFlag } from '../http/schemas.js';
import { validate } from '../http/validate.js';
import {
  buildDailySession,
  comesBackToday,
  examProgress,
  examTimeline,
  gradeCard,
  GRADES,
  MORE_NEW_CARDS,
  phaseOf,
} from '../scheduler/index.js';
import { activityFrom, activityOf } from '../study/activity.js';
import type { ProgressRepository } from '../study/repository.js';

export interface StudyDeps {
  cards: CardRepository;
  progress: ProgressRepository;
  access: ExamAccess;
  /** Today in the app's time zone. Read once per request. */
  today: () => CalendarDay;
}

const EXAM_OVER = 'המבחן הזה כבר עבר, אז אין בו יותר תרגול. אפשר ליצור מבחן חדש.';
const REVIEW_ID_TAKEN = 'התשובה הזאת כבר נשמרה לכרטיסייה אחרת. רעננו את הדף ונסו שוב.';
const BAD_GRADE = 'הדירוג לא תקין. בחרו אחת מהאפשרויות: שוב, קשה, טוב או קל.';
const BAD_REVIEW_ID = 'לתשובה חסר מזהה תקין. רעננו את הדף ונסו שוב.';
const BAD_EXTRA = 'הבקשה לא תקינה. רעננו את הדף ונסו שוב.';

const flag = queryFlag(BAD_EXTRA);

const sessionQuery = z.object({
  /** The learner chose to keep going past the daily time. */
  extra: flag,
  /** The learner finished today's plan and asked for more new cards. */
  more: flag,
});

const reviewBody = z.object({
  cardId: schemas.id,
  grade: z.enum(GRADES, { error: BAD_GRADE }),
  reviewId: z.uuid({ error: BAD_REVIEW_ID }),
});

/** Study at /api/exams/:examId/{session,reviews,progress}. Mount at /api/exams behind `requireAuth`. */
export function studyRouter({ cards, progress, access, today }: StudyDeps): Router {
  const router = Router();

  async function loadDeck(exam: Exam) {
    const [deck, states] = await Promise.all([
      cards.listByDeck(exam.deckId),
      progress.listByExam(exam.id),
    ]);
    return { cards: deck, progress: states, exam };
  }

  // A guardian may look at a child's session and progress; only answering is the learner's.
  router.get(
    '/:examId/session',
    validate({ params: schemas.examParams, query: sessionQuery }),
    async (req, res) => {
      const exam = await access.exam(authOf(res).user, req.params.examId);
      const day = today();
      const deck = await loadDeck(exam);
      const { items, ...session } = buildDailySession({
        ...deck,
        today: day,
        ignoreCap: req.query.extra,
        moreNew: req.query.more ? MORE_NEW_CARDS : 0,
      });
      const byId = new Map(deck.cards.map((card) => [card.id, card]));
      const cardsOut = items.map(({ cardId, kind }) => {
        const { id, front, back } = byId.get(cardId)!;
        return { id, front, back, kind };
      });
      // `totalCards` tells "nothing due today" apart from "no cards yet".
      res.json({ session: { ...session, cards: cardsOut, totalCards: deck.cards.length } });
    },
  );

  router.post(
    '/:examId/reviews',
    validate({ params: schemas.examParams, body: reviewBody }),
    async (req, res) => {
      const exam = await access.learnerExam(authOf(res).user, req.params.examId);
      const day = today();

      const { cardId, grade, reviewId } = req.body;
      const result = await progress.recordReview(
        { examId: exam.id, cardId, reviewId, grade, reviewedOn: day },
        (current) => {
          // Checked only for answers not yet stored, so a retried answer still gets its reply.
          // Throwing here rolls the transaction back.
          if (phaseOf(day, examTimeline(exam.examDate)) === 'over') {
            throw new AppError(409, EXAM_OVER);
          }
          return gradeCard(current, grade, { cardId, today: day, examDate: exam.examDate });
        },
      );
      if (!result) throw new AppError(404, CARD_NOT_FOUND);
      if (result.status === 'conflict') throw new AppError(409, REVIEW_ID_TAKEN);

      res.json({
        review: {
          cardId,
          grade: result.grade,
          showAgain: comesBackToday(result.grade),
          dueDate: result.progress.dueDate,
          duplicate: result.status === 'duplicate',
        },
      });
    },
  );

  router.get('/:examId/progress', validate({ params: schemas.examParams }), async (req, res) => {
    const exam = await access.exam(authOf(res).user, req.params.examId);
    const day = today();
    const [deck, answers] = await Promise.all([
      loadDeck(exam),
      progress.answersByDay([exam.id], activityFrom(day)),
    ]);
    res.json({
      progress: { ...examProgress({ ...deck, today: day }), activity: activityOf(answers, day) },
    });
  });

  return router;
}
