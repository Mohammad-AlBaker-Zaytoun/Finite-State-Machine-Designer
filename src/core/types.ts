export interface State {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Accept state, drawn with a second ring. */
  acc: boolean;
}

export interface Edge {
  id: string;
  from: string;
  to: string;
  /** What the person typed, such as "0, 1". `letters()` turns it into symbols. */
  label: string;
  /** How far the middle of the arrow is pulled off the straight line. Ignored for loops. */
  bend: number;
  /** Direction in which a loop leaves its state. Ignored for other arrows. */
  ang: number;
}

export interface Start {
  /** The state the start arrow points at. */
  id: string;
  /** Direction from that state to the tail of the arrow. */
  ang: number;
}

export interface Machine {
  name: string;
  note: string;
  states: State[];
  edges: Edge[];
  start: Start | null;
  /** Words already tried, newest first. */
  tests: string[];
}

/** A machine together with the word that was on the ruler. */
export interface Sheet {
  machine: Machine;
  word: string;
}

export type Point = readonly [x: number, y: number];

/** Radius of a state. */
export const R = 30;
export const EPS = 'ε';

export const LIMITS = {
  states: 500,
  edges: 3000,
  name: 64,
  label: 200,
  title: 40,
  note: 200,
  word: 200,
  tests: 8,
  /** Furthest a coordinate may be from the middle of the sheet. */
  reach: 20_000,
  bend: 600,
} as const;
