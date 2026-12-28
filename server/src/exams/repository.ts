import type { CalendarDay } from '../calendar/day.js';

/**
 * An exam as the app sees it: one learner's plan over a deck. The date is a calendar day,
 * never a Date. `deckOwnerId` is who wrote the material: the learner for personal material,
 * a teacher for shared material (stage 7d).
 */
export interface Exam {
  id: string;
  ownerId: string;
  deckId: string;
  deckOwnerId: string;
  /** The author's display name, read in the same query (for "from <teacher>"). */
  deckOwnerName: string;
  /** The author's guardian, if the author is a child profile: they may edit the cards too. */
  deckOwnerParentId: string | null;
  /** Set while the exam comes from a classroom's assignment; its title and date are the teacher's. */
  assignmentId: string | null;
  title: string;
  examDate: CalendarDay;
  dailyMinutes: number;
  createdAt: Date;
}

export interface ExamWithCardCount extends Exam {
  cardCount: number;
}

export type ExamInput = Pick<Exam, 'title' | 'examDate' | 'dailyMinutes'>;

export interface Card {
  id: string;
  deckId: string;
  front: string;
  back: string;
  createdAt: Date;
}

export type CardText = Pick<Card, 'front' | 'back'>;

/** Data access for exams. Routes depend on this interface, so tests can use an in-memory fake. */
export interface ExamRepository {
  /** The exams of one or more learners in one query, the nearest first. */
  listByOwners(ownerIds: string[]): Promise<ExamWithCardCount[]>;
  /**
   * The exams these learners study on one deck, in one query over the unique
   * `[deckId, ownerId]` index: at most one each. For a teacher's view of shared material.
   */
  listOnDeck(deckId: string, ownerIds: string[]): Promise<ExamWithCardCount[]>;
  findById(id: string): Promise<Exam | null>;
  /**
   * Creates the exam. Without `deckId` it gets a new personal deck in the same write (owned by
   * the learner, titled like the exam); with `deckId` it studies that existing deck. A learner
   * has at most one exam per deck (unique `[deckId, ownerId]`): a second one throws.
   */
  create(data: ExamInput & { ownerId: string; deckId?: string }): Promise<Exam>;
  /**
   * Returns null when the exam is gone. Only the exam changes: the deck keeps the title it was
   * created with (nothing shows it), and the API shows `Exam.title`.
   */
  update(id: string, data: Partial<ExamInput>): Promise<Exam | null>;
  /**
   * Deletes the exam with its progress, and its deck with the cards when no other exam and no
   * assignment uses that deck, in one transaction. Returns false when there was no such exam,
   * and 'shared' (deleting nothing) for the author's exam on a deck shared with a classroom:
   * card routes reach a deck only through an exam, so the author would lose the way to edit it.
   */
  delete(id: string): Promise<boolean | 'shared'>;
}

/** Data access for a deck's cards. Every method is scoped by deckId. */
export interface CardRepository {
  /** Oldest first, so the list keeps the order the cards were written in. */
  listByDeck(deckId: string): Promise<Card[]>;
  count(deckId: string): Promise<number>;
  /** Returns null when the deck is gone. */
  create(deckId: string, card: CardText): Promise<Card | null>;
  /**
   * Adds the cards `pick` chooses, given the deck's cards as they are right now, in one
   * transaction and in the order given. The deck is locked meanwhile, so a duplicate check or
   * a card limit inside `pick` cannot race, even between exams that share the deck. Returns
   * how many were added, or null when the deck is gone. If `pick` throws, nothing is added.
   */
  addMany(deckId: string, pick: (existing: CardText[]) => CardText[]): Promise<number | null>;
  /** Returns null when the card is not in this deck. */
  update(deckId: string, cardId: string, data: Partial<CardText>): Promise<Card | null>;
  /** Returns false when the card is not in this deck. */
  delete(deckId: string, cardId: string): Promise<boolean>;
}
