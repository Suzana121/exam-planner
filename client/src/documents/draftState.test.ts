import { describe, expect, it } from 'vitest';
import type { Suggestion } from '../api/documents';
import {
  cleanMarked,
  draftReducer,
  initialDraft,
  readyCards,
  sideOf,
  type DraftAction,
  type DraftState,
} from './draftState';

const suggestion = (id: string, extra: Partial<Suggestion> = {}): Suggestion => ({
  id,
  front: `מושג ${id}`,
  back: `הגדרה ${id}`,
  rule: 'separator',
  confidence: 'high',
  blockId: 'b1',
  ...extra,
});

const run = (state: DraftState, ...actions: DraftAction[]) => actions.reduce(draftReducer, state);

describe('initialDraft', () => {
  it('checks confident suggestions and leaves low-confidence ones unchecked', () => {
    const state = initialDraft([
      suggestion('s1', { page: 2 }),
      suggestion('s2', { confidence: 'low', rule: 'heading' }),
    ]);

    expect(state.cards).toEqual([
      { key: 's1', front: 'מושג s1', back: 'הגדרה s1', checked: true, rule: 'separator', page: 2 },
      { key: 's2', front: 'מושג s2', back: 'הגדרה s2', checked: false, rule: 'heading' },
    ]);
    expect(state.pick).toBeNull();
  });
});

describe('draftReducer', () => {
  const start = () => initialDraft([suggestion('s1'), suggestion('s2')]);

  it('edits one side of one card, keeping the other cards as they were', () => {
    const before = start();
    const after = draftReducer(before, { type: 'edit', key: 's1', field: 'back', value: 'חדש' });

    expect(after.cards[0]?.back).toBe('חדש');
    expect(after.cards[1]).toBe(before.cards[1]);
  });

  it('toggles, checks all, clears all, and removes', () => {
    const state = run(start(), { type: 'toggle', key: 's1' });
    expect(state.cards.map((c) => c.checked)).toEqual([false, true]);

    expect(run(state, { type: 'checkAll', checked: true }).cards.every((c) => c.checked)).toBe(
      true,
    );
    expect(run(state, { type: 'checkAll', checked: false }).cards.some((c) => c.checked)).toBe(
      false,
    );
    expect(run(state, { type: 'remove', key: 's2' }).cards.map((c) => c.key)).toEqual(['s1']);
  });

  it('makes a card from a term and then a definition marked in the text, newest first', () => {
    const state = run(
      start(),
      { type: 'pick', role: 'term', text: ' פוטוסינתזה: ', key: 'm1' },
      { type: 'pick', role: 'definition', text: '– תהליך שבו צמחים הופכים אור לאנרגיה', key: 'm2' },
    );

    expect(state.cards[0]).toEqual({
      key: 'm2',
      front: 'פוטוסינתזה',
      back: 'תהליך שבו צמחים הופכים אור לאנרגיה',
      checked: true,
      rule: 'marked',
    });
    expect(state.pick).toBeNull();
    expect(state.lastMarked).toBe('פוטוסינתזה');
  });

  it('works the other way round: definition first, then the term', () => {
    const state = run(
      start(),
      { type: 'pick', role: 'definition', text: 'יחידת החיים', key: 'm1' },
      { type: 'pick', role: 'term', text: 'תא', key: 'm2' },
    );

    expect(state.cards[0]).toMatchObject({ front: 'תא', back: 'יחידת החיים' });
  });

  it('replaces a pick of the same side, ignores empty marks, and cancels', () => {
    const picked = run(
      start(),
      { type: 'pick', role: 'term', text: 'תא', key: 'm1' },
      { type: 'pick', role: 'term', text: 'גרעין', key: 'm2' },
      { type: 'pick', role: 'definition', text: '  ', key: 'm3' },
    );

    expect(picked.pick).toEqual({ role: 'term', text: 'גרעין' });
    expect(picked.cards).toHaveLength(2);
    expect(run(picked, { type: 'cancelPick' }).pick).toBeNull();
  });
});

describe('readyCards', () => {
  it('sends only chosen cards with both sides, trimmed', () => {
    const state = run(
      initialDraft([suggestion('s1'), suggestion('s2'), suggestion('s3')]),
      { type: 'toggle', key: 's2' },
      { type: 'edit', key: 's3', field: 'front', value: '  ' },
      { type: 'edit', key: 's1', field: 'back', value: ' הגדרה ' },
    );

    expect(readyCards(state)).toEqual([{ front: 'מושג s1', back: 'הגדרה' }]);
  });
});

describe('cleanMarked', () => {
  it('drops punctuation a selection catches', () => {
    expect(cleanMarked('• אנזים –', 'term')).toBe('אנזים');
    expect(cleanMarked(': חלבון\nשמזרז תגובה.', 'definition')).toBe('חלבון שמזרז תגובה.');
  });
});

describe('sideOf', () => {
  it('takes one side of a "term – definition" paragraph', () => {
    expect(sideOf('אנזים – חלבון שמזרז תגובה', 'term')).toBe('אנזים');
    expect(sideOf('אנזים – חלבון שמזרז תגובה', 'definition')).toBe('חלבון שמזרז תגובה');
    expect(sideOf('Cell: the unit of life', 'term')).toBe('Cell');
  });

  it('keeps a paragraph without a separator whole', () => {
    expect(sideOf('תא הוא יחידת החיים', 'definition')).toBe('תא הוא יחידת החיים');
    expect(sideOf('דו-חיים חיים במים', 'term')).toBe('דו-חיים חיים במים');
  });
});
