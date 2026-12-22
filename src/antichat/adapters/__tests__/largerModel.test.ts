import type {ModelView} from '../../contracts';
import {larger} from '../turnExtras';

const model = (change: Partial<ModelView>): ModelView =>
  ({
    id: 'gemma-4-e2b-qat',
    supported: true,
    measured: true,
    fit: 'ok',
    ...change,
  }) as ModelView;

describe('the larger model a small-model phone is pointed to', () => {
  it('fits this phone and is measured', () =>
    expect(larger(model({}))).toBe(true));
  it.each([
    {fit: 'too_large' as const},
    {fit: undefined},
    {supported: false},
    {heldBack: true},
    {measured: false},
    {id: 'lfm3-1.7b'},
  ])('not with %j', change => expect(larger(model(change))).toBe(false));
});
