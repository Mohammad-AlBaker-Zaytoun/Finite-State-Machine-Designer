import { clamp } from './geometry';
import { cleanNumber, isObject } from './clean';
import { blankMachine, newId } from './machine';
import { cleanText, greek, list, pretty, shorten } from './text';
import { LIMITS, R, type Edge, type Machine } from './types';

/*
 * Reads what the first version of this site (2022) kept in the browser:
 *   { nodes: [{ x, y, text, isAcceptState }],
 *     links: [{ type: 'Link', nodeA, nodeB, text, parallelPart, perpendicularPart, lineAngleAdjust }
 *           | { type: 'SelfLink', node, text, anchorAngle }
 *           | { type: 'StartLink', node, text, deltaX, deltaY }] }
 * Links name their states by position in `nodes`.
 */

export interface LegacyResult {
  machine: Machine;
  /** Plain sentences about anything that could not be carried over exactly. */
  notices: string[];
}

/**
 * The old arrows were circle arcs through a point given as a share along the straight line and a
 * distance off it. The new bend is the height of the arc's middle, on the other side by sign.
 */
export function bendFromArc(along: number, off: number, length: number): number {
  if (!off || !length) return 0;
  const u = (along - 0.5) * length;
  const half = length / 2;
  const centre = (u * u + off * off - half * half) / (2 * off);
  const height = centre + Math.sign(off) * Math.hypot(half, centre);
  return clamp(Math.round(-height), -500, 500);
}

export function readLegacy(value: unknown): LegacyResult | null {
  if (!isObject(value) || !Array.isArray(value.nodes) || !Array.isArray(value.links)) return null;
  const m = blankMachine();
  const notices: string[] = [];
  const nodes = value.nodes as unknown[];
  const links = value.links as unknown[];
  if (!nodes.length) return null;

  const cut = new Set<string>();
  const fitted = (text: string, max: number): string => {
    if (Array.from(text).length > max) cut.add(`“${shorten(text)}”`);
    return cleanText(text, max);
  };

  // Damaged nodes keep their place in this list, because links count positions.
  const at = nodes.slice(0, LIMITS.states).map((n) => {
    if (!isObject(n)) return null;
    const state = {
      id: newId(),
      name: fitted(pretty(typeof n.text === 'string' ? n.text : ''), LIMITS.name),
      x: cleanNumber(n.x, 0, LIMITS.reach),
      y: cleanNumber(n.y, 0, LIMITS.reach),
      acc: n.isAcceptState === true,
    };
    m.states.push(state);
    return state;
  });
  const nodeAt = (i: unknown) => (typeof i === 'number' ? at[i] : undefined);

  const wordy = new Set<string>();
  const startNames: string[] = [];
  let joined = 0;
  let lost = nodes.length - m.states.length;

  const addEdge = (edge: Omit<Edge, 'id'>): void => {
    if (/[^\s,]{2,}/.test(edge.label)) wordy.add(edge.label);
    const twin = m.edges.find((e) => e.from === edge.from && e.to === edge.to);
    if (twin) {
      twin.label = fitted([twin.label, edge.label].filter(Boolean).join(', '), LIMITS.label);
      joined++;
    } else m.edges.push({ id: newId(), ...edge });
  };

  for (const l of links.slice(0, LIMITS.edges)) {
    if (!isObject(l)) {
      lost++;
      continue;
    }
    const label = fitted(greek(typeof l.text === 'string' ? l.text : ''), LIMITS.label);
    const node = nodeAt(l.node);
    const a = nodeAt(l.nodeA);
    const b = nodeAt(l.nodeB);
    if (l.type === 'StartLink' && node) {
      const ang = Math.atan2(cleanNumber(l.deltaY, 0, 1e6), cleanNumber(l.deltaX, -R, 1e6));
      m.start ??= { id: node.id, ang };
      startNames.push(node.name || 'a state without a name');
      if (label) notices.push(`The text “${label}” on a start arrow is gone: start arrows carry none now.`);
    } else if (l.type === 'SelfLink' && node) {
      addEdge({ from: node.id, to: node.id, label, bend: 0, ang: cleanNumber(l.anchorAngle, -Math.PI / 2, 7) });
    } else if (l.type === 'Link' && a && b) {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const bend = bendFromArc(cleanNumber(l.parallelPart, 0.5, 1e4), cleanNumber(l.perpendicularPart, 0, 1e6), length);
      addEdge({ from: a.id, to: b.id, label, bend, ang: -Math.PI / 2 });
    } else lost++;
  }
  lost += Math.max(0, links.length - LIMITS.edges);

  if (startNames.length > 1) {
    notices.push(`It had ${startNames.length} start arrows, to ${list(startNames)}. Only the first was kept.`);
  }
  if (joined > 0) notices.push('Arrows between the same two states, the same way, are one arrow now.');
  if (cut.size) notices.push(`Cut because it was too long: ${list([...cut])}.`);
  if (wordy.size) {
    const some = [...wordy].slice(0, 2).map((w) => `“${w}”`);
    notices.push(`Each character on an arrow is one letter now: see ${list(some)}.`);
  }
  if (lost > 0) notices.push(`${lost} damaged or extra ${lost === 1 ? 'part' : 'parts'} of the old sheet could not be read.`);
  m.name = 'My machine';
  return { machine: m, notices };
}
