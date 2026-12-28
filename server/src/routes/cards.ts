import { Router } from 'express';
import { authOf } from '../auth/session.js';
import {
  CARD_NOT_FOUND,
  deckExamOf,
  EXAM_NOT_FOUND,
  requireDeckAccess,
  type ExamAccess,
} from '../exams/access.js';
import type { Card, CardRepository } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';

export interface CardsDeps {
  cards: CardRepository;
  access: ExamAccess;
}

export interface CardBody {
  id: string;
  front: string;
  back: string;
}

export const toCardBody = ({ id, front, back }: Card): CardBody => ({ id, front, back });

const { examParams, cardParams } = schemas;

/** The cards of an exam's deck, at /api/exams/:examId/cards. Mount behind `requireAuth`. */
export function cardsRouter({ cards, access }: CardsDeps): Router {
  const router = Router({ mergeParams: true });

  router.get('/', validate({ params: examParams }), async (req, res) => {
    const exam = await access.exam(authOf(res).user, req.params.examId);
    res.json({ cards: (await cards.listByDeck(exam.deckId)).map(toCardBody) });
  });

  router.post(
    '/',
    validate({ params: examParams, body: schemas.createCardBody }),
    requireDeckAccess(access),
    async (req, res) => {
      const { deckId } = deckExamOf(res);
      // A soft limit: two cards added at the same moment may pass it by one. Imports, which add
      // thousands, check it under a lock (see CardRepository.addMany).
      if ((await cards.count(deckId)) >= schemas.MAX_CARDS_PER_DECK) {
        throw new AppError(400, schemas.EXAM_FULL);
      }
      const card = await cards.create(deckId, req.body);
      // No card means the exam (and its deck) was deleted a moment ago.
      if (!card) throw new AppError(404, EXAM_NOT_FOUND);
      res.status(201).json({ card: toCardBody(card) });
    },
  );

  router.patch(
    '/:cardId',
    validate({ params: cardParams, body: schemas.updateCardBody }),
    requireDeckAccess(access),
    async (req, res) => {
      const { deckId } = deckExamOf(res);
      const card = await cards.update(deckId, req.params.cardId, req.body);
      if (!card) throw new AppError(404, CARD_NOT_FOUND);
      res.json({ card: toCardBody(card) });
    },
  );

  router.delete(
    '/:cardId',
    validate({ params: cardParams }),
    requireDeckAccess(access),
    async (req, res) => {
      if (!(await cards.delete(deckExamOf(res).deckId, req.params.cardId))) {
        throw new AppError(404, CARD_NOT_FOUND);
      }
      res.status(204).end();
    },
  );

  return router;
}
