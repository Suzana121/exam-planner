import type { CalendarDay } from '../calendar/day.js';

/** An exam as the app sees it: the date is a calendar day, never a Date. */
export interface Exam {
  id: string;
  ownerId: string;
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
  examId: string;
  front: string;
  back: string;
  createdAt: Date;
}

export type CardText = Pick<Card, 'front' | 'back'>;

/** Data access for exams. Routes depend on this interface, so tests can use an in-memory fake. */
export interface ExamRepository {
  /** The exams of one or more learners in one query, the nearest first. */
  listByOwners(ownerIds: string[]): Promise<ExamWithCardCount[]>;
  findById(id: string): Promise<Exam | null>;
  create(data: ExamInput & { ownerId: string }): Promise<Exam>;
  /** Returns null when the exam is gone. */
  update(id: string, data: Partial<ExamInput>): Promise<Exam | null>;
  /** Deletes the exam with its cards. Returns false when there was no such exam. */
  delete(id: string): Promise<boolean>;
}

/** Data access for an exam's cards. Every method is scoped by examId. */
export interface CardRepository {
  /** Oldest first, so the list keeps the order the cards were written in. */
  listByExam(examId: string): Promise<Card[]>;
  count(examId: string): Promise<number>;
  /** Returns null when the exam is gone. */
  create(examId: string, card: CardText): Promise<Card | null>;
  /**
   * Adds the cards `pick` chooses, given the exam's cards as they are right now, in one
   * transaction and in the order given. The exam is locked meanwhile, so a duplicate check or
   * a card limit inside `pick` cannot race. Returns how many were added, or null when the
   * exam is gone. If `pick` throws, nothing is added.
   */
  addMany(examId: string, pick: (existing: CardText[]) => CardText[]): Promise<number | null>;
  /** Returns null when the card is not in this exam. */
  update(examId: string, cardId: string, data: Partial<CardText>): Promise<Card | null>;
  /** Returns false when the card is not in this exam. */
  delete(examId: string, cardId: string): Promise<boolean>;
}
