import { LIMITS, type CardText } from '../api/exams';
import type { Suggestion, SuggestionRule } from '../api/documents';

/**
 * The cards being put together from a document: the server's suggestions, edited, plus cards
 * the user marks in the text. Nothing is saved until the user adds them. Pure, so it is tested
 * without a browser.
 */

export interface DraftCard {
  /** Stable React key: the suggestion's id, or a new one for a marked card. */
  key: string;
  front: string;
  back: string;
  checked: boolean;
  /** Why it is here; `marked` means the user marked it in the text. */
  rule: SuggestionRule | 'marked';
  page?: number;
}

export type Role = 'term' | 'definition';

/** Half a card marked in the text, waiting for its other side. */
export interface Pick {
  role: Role;
  text: string;
}

export interface DraftState {
  cards: DraftCard[];
  pick: Pick | null;
  /** The card that was just completed from the text, to announce it. */
  lastMarked: string | null;
}

export type DraftAction =
  | { type: 'edit'; key: string; field: 'front' | 'back'; value: string }
  | { type: 'toggle'; key: string }
  | { type: 'checkAll'; checked: boolean }
  | { type: 'remove'; key: string }
  /** Text marked as one side of a card. With the other side already picked, a card is made. */
  | { type: 'pick'; role: Role; text: string; key: string }
  | { type: 'cancelPick' };

export function initialDraft(suggestions: Suggestion[]): DraftState {
  return {
    cards: suggestions.map((s) => ({
      key: s.id,
      front: s.front,
      back: s.back,
      // Low-confidence guesses are offered, not chosen.
      checked: s.confidence === 'high',
      rule: s.rule,
      ...(s.page !== undefined && { page: s.page }),
    })),
    pick: null,
    lastMarked: null,
  };
}

/** Marked text without the punctuation a selection tends to catch. */
export function cleanMarked(text: string, role: Role): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return role === 'term'
    ? flat.replace(/^[\s•\-–—:,.]+|[\s:;,.\-–—]+$/g, '')
    : flat.replace(/^[\s:;,\-–—=]+/, '');
}

/** A short term, then ":" or a spaced dash: the same first separator the server reads. */
const ENTRY = /^(.{1,60}?)\s*(?::|\s[-–—]\s)\s*(.+)$/s;

/**
 * The side of a whole paragraph to use when it is marked as one side of a card: from
 * "אנזים – חלבון שמזרז תגובה", the term is "אנזים" and the definition what follows.
 */
export function sideOf(text: string, role: Role): string {
  const match = ENTRY.exec(text);
  if (!match) return text;
  return role === 'term' ? match[1]! : match[2]!;
}

const update = (state: DraftState, key: string, change: (card: DraftCard) => DraftCard) => ({
  ...state,
  // Untouched cards keep their identity, so memoized rows do not re-render.
  cards: state.cards.map((card) => (card.key === key ? change(card) : card)),
});

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'edit':
      return update(state, action.key, (card) => ({ ...card, [action.field]: action.value }));
    case 'toggle':
      return update(state, action.key, (card) => ({ ...card, checked: !card.checked }));
    case 'checkAll':
      return {
        ...state,
        cards: state.cards.map((card) =>
          card.checked === action.checked ? card : { ...card, checked: action.checked },
        ),
      };
    case 'remove':
      return { ...state, cards: state.cards.filter((card) => card.key !== action.key) };
    case 'pick': {
      const text = cleanMarked(action.text, action.role);
      if (!text) return state;
      const other = state.pick;
      if (!other || other.role === action.role) {
        return { ...state, pick: { role: action.role, text }, lastMarked: null };
      }
      const front = action.role === 'term' ? text : other.text;
      const back = action.role === 'term' ? other.text : text;
      // The newest card goes first, where the user will look for it.
      const card: DraftCard = { key: action.key, front, back, checked: true, rule: 'marked' };
      return { cards: [card, ...state.cards], pick: null, lastMarked: front };
    }
    case 'cancelPick':
      return { ...state, pick: null };
  }
}

/** A card is ready to add when it is chosen and both sides have text. */
/** What keeps a checked card from being added, or null when it can be. */
export function problemOf(card: DraftCard): 'noFront' | 'noBack' | 'tooLong' | null {
  if (!card.checked) return null;
  const front = card.front.trim();
  const back = card.back.trim();
  if (!front) return 'noFront';
  if (!back) return 'noBack';
  // Marked text can be a whole paragraph; the server takes up to this much per side.
  if (front.length > LIMITS.cardTextMax || back.length > LIMITS.cardTextMax) return 'tooLong';
  return null;
}

export const isReady = (card: DraftCard) => card.checked && problemOf(card) === null;

export const readyCards = (state: DraftState): CardText[] =>
  state.cards
    .filter(isReady)
    .map(({ front, back }) => ({ front: front.trim(), back: back.trim() }));
