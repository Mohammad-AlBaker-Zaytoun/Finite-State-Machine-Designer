/** Same limits as src/styles/compact.css. */
const compact = matchMedia('(max-width: 860px), (max-height: 500px)');
const sideways = matchMedia('(max-height: 500px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer = matchMedia('(pointer: coarse)');

export type Layout = 'wide' | 'upright' | 'sideways';

export const layout = (): Layout => (sideways.matches ? 'sideways' : compact.matches ? 'upright' : 'wide');
export const isCompact = (): boolean => compact.matches;
export const isCalm = (): boolean => reducedMotion.matches;
export const isTouchScreen = (): boolean => coarsePointer.matches;
