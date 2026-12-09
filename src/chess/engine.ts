// Negamax + alpha-beta search with piece-square tables (Simplified Evaluation Function).
import { EMPTY, Game, type Move } from './rules.ts';

export type Level = 'casual' | 'focused';
export interface EngineMove {
  from: number;
  to: number;
  promotion: string;
}

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Tables from White's point of view, index 0 = a8. Black mirrors with `sq ^ 56`.
const PST: Record<string, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
};
const KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];
const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

const MATE = 100000;
const INF = 1e9;
const QUIESCE_DEPTH = 6;
const ENDGAME_MATERIAL = 2600; // non-pawn material (both sides) at or below this = endgame

/** Static evaluation in centipawns from the side to move's perspective. */
export function evaluate(g: Game): number {
  const b = g.board;
  let score = 0;
  let nonPawn = 0;
  let wk = -1;
  let bk = -1;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === EMPTY) continue;
    const white = p < 'a';
    const t = white ? p.toLowerCase() : p;
    const idx = white ? sq : sq ^ 56;
    if (t === 'k') {
      if (white) wk = idx;
      else bk = idx;
      continue;
    }
    const v = VALUE[t] + PST[t][idx];
    score += white ? v : -v;
    if (t !== 'p') nonPawn += VALUE[t];
  }
  const kingTable = nonPawn <= ENDGAME_MATERIAL ? KING_END : KING_MID;
  score += kingTable[wk] - kingTable[bk];
  return g.turn === 'w' ? score : -score;
}

function orderScore(m: Move): number {
  let s = 0;
  if (m.captured !== EMPTY) s += 10000 + 10 * VALUE[m.captured.toLowerCase()] - VALUE[m.piece.toLowerCase()];
  if (m.promotion) s += 9000 + VALUE[m.promotion.toLowerCase()];
  return s;
}

function ordered(moves: Move[]): Move[] {
  return moves
    .map((m) => ({ m, s: orderScore(m) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.m);
}

function quiesce(g: Game, alpha: number, beta: number, depth: number): number {
  const stand = evaluate(g);
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (depth === 0) return alpha;
  for (const m of ordered(g.pseudoMoves(true))) {
    g.make(m);
    if (g.leftInCheck()) {
      g.unmake();
      continue;
    }
    const s = -quiesce(g, -beta, -alpha, depth - 1);
    g.unmake();
    if (s >= beta) return s;
    if (s > alpha) alpha = s;
  }
  return alpha;
}

function negamax(g: Game, depth: number, alpha: number, beta: number, ply: number, useQuiesce: boolean): number {
  if (depth === 0) return useQuiesce ? quiesce(g, alpha, beta, QUIESCE_DEPTH) : evaluate(g);
  let best = -INF;
  let legal = 0;
  for (const m of ordered(g.pseudoMoves())) {
    g.make(m);
    if (g.leftInCheck()) {
      g.unmake();
      continue;
    }
    legal++;
    const s = -negamax(g, depth - 1, -beta, -alpha, ply + 1, useQuiesce);
    g.unmake();
    if (s > best) best = s;
    if (s > alpha) alpha = s;
    if (alpha >= beta) break;
  }
  if (legal === 0) return g.inCheck() ? -MATE + ply : 0;
  return best;
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Focused: depth 3 + quiescence, strongest move.
 * Casual: depth 2, no quiescence, random pick among moves within 40cp of the best.
 */
export function chooseMove(fen: string, level: Level, rand: () => number = Math.random): EngineMove | null {
  const g = new Game(fen);
  // Shuffle first so equal-scored moves vary between games; ordering sort is stable.
  const legal = ordered(shuffle(g.moves(), rand));
  if (!legal.length) return null;

  const focused = level === 'focused';
  const depth = focused ? 3 : 2;
  const scored: { m: Move; s: number }[] = [];
  let alpha = -INF;
  for (const m of legal) {
    g.make(m);
    // Casual searches each root move with a full window so scores are exact for the random pick.
    const s = -negamax(g, depth - 1, -INF, focused ? -alpha : INF, 1, focused);
    g.unmake();
    scored.push({ m, s });
    if (s > alpha) alpha = s;
  }

  let pick: Move;
  if (focused) {
    pick = scored.reduce((a, b) => (b.s > a.s ? b : a)).m;
  } else {
    const near = scored.filter((x) => x.s >= alpha - 40);
    pick = near[Math.floor(rand() * near.length)].m;
  }
  return { from: pick.from, to: pick.to, promotion: pick.promotion };
}
