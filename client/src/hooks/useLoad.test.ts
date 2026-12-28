import { describe, expect, it } from 'vitest';
import { updateFor, type KeyedLoad } from './useLoad';

const ready = (key: string, data: number[]): KeyedLoad<number[]> => ({
  status: 'ready',
  data,
  key,
});
const add = (n: number) => (data: number[]) => [...data, n];

describe('updateFor', () => {
  it('applies an edit to the data of the key it was made under', () => {
    expect(updateFor(ready('a', [1]), 'a', add(2))).toEqual(ready('a', [1, 2]));
  });

  it('drops an edit made under an older key', () => {
    const state = ready('b', [7]);
    expect(updateFor(state, 'a', add(2))).toBe(state);
  });

  it('leaves a load that is not ready as it is', () => {
    const loading: KeyedLoad<number[]> = { status: 'loading', key: 'a' };
    expect(updateFor(loading, 'a', add(2))).toBe(loading);
  });
});
