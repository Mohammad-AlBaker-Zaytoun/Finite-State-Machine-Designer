import { describe, expect, it } from 'vitest';
import { sampleMachine, trace } from '../../src/core';
import { Player } from '../../src/ui/player';

function play(word: string, once = false): { player: Player; finished: () => number } {
  const found = trace(sampleMachine('ends'), word);
  if (!found) throw new Error('The sample has a start state.');
  let finishes = 0;
  const nothing = (): void => undefined;
  const player = new Player(found, word, { frame: nothing, state: nothing, finish: () => { finishes++; } }, { once });
  return { player, finished: () => finishes };
}

function runOut(player: Player): void {
  for (let i = 0; i < 5000 && player.advance(1 / 60, 1); i++);
}

describe('the player', () => {
  it('reads every letter, then finishes once', () => {
    const { player, finished } = play('0101');
    runOut(player);
    expect([player.index, player.done, finished()]).toEqual([4, true, 1]);
    expect(player.letterIndex).toBe(3);
  });

  it('finishes on the empty word', () => {
    const { player, finished } = play('');
    runOut(player);
    expect([player.index, finished()]).toEqual([0, 1]);
  });

  it('stops after one letter when stepping, and steps back', () => {
    const { player } = play('01', true);
    runOut(player);
    expect([player.index, player.done]).toEqual([0, false]);
    player.stepForward();
    runOut(player);
    expect(player.index).toBe(1);
    player.stepBack();
    expect([player.index, player.playing]).toEqual([0, false]);
  });

  it('pauses and goes on', () => {
    const { player } = play('01');
    player.toggle();
    expect(player.advance(5, 1)).toBe(false);
    player.toggle();
    runOut(player);
    expect(player.done).toBe(true);
  });
});
