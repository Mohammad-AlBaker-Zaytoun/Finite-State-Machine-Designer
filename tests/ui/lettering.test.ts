import { expect, it } from 'vitest';
import { letterRuns } from '../../src/ui/lettering';

it('keeps drawn letters apart from the ones that are traced', () => {
  expect(letterRuns('S₁β')).toEqual([{ text: 'S₁β', foreign: false }]);
  expect(letterRuns('aباb')).toEqual([
    { text: 'a', foreign: false }, { text: 'با', foreign: true }, { text: 'b', foreign: false },
  ]);
});
