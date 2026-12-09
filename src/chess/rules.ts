// Dependency-free chess rules: legal move generation (castling, en passant,
// promotion), check / checkmate / stalemate, and draw detection.
// Board: 64 chars, index 0 = a8 … 63 = h1. Uppercase = White, '.' = empty.

export type Color = 'w' | 'b';

export const EMPTY = '.';
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const FLAG_NONE = 0;
export const FLAG_DOUBLE = 1;
export const FLAG_EP = 2;
export const FLAG_CASTLE_K = 3;
export const FLAG_CASTLE_Q = 4;

export interface Move {
  from: number;
  to: number;
  piece: string; // moving piece, e.g. 'P' or 'n'
  captured: string; // captured piece or EMPTY
  promotion: string; // promotion piece (cased) or ''
  flag: number;
}

export type Status = 'playing' | 'checkmate' | 'stalemate' | 'fifty' | 'material' | 'repetition';

interface Undo {
  move: Move;
  castling: number;
  ep: number;
  halfmove: number;
}

const FILES = 'abcdefgh';

export const squareName = (i: number): string => FILES[i & 7] + (8 - (i >> 3));
export const squareIndex = (s: string): number => (8 - Number(s[1])) * 8 + FILES.indexOf(s[0]);
export const colorOf = (p: string): Color | null => (p === EMPTY ? null : p < 'a' ? 'w' : 'b');

// Precomputed attack tables
const DIRS: [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1], // orthogonal (0-3)
  [-1, -1], [-1, 1], [1, -1], [1, 1], // diagonal (4-7)
];
const KNIGHT_DIRS: [number, number][] = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1],
];
const KNIGHT: number[][] = [];
const KING: number[][] = [];
const RAYS: number[][][] = [];
const onBoard = (r: number, f: number) => r >= 0 && r < 8 && f >= 0 && f < 8;

for (let sq = 0; sq < 64; sq++) {
  const r = sq >> 3;
  const f = sq & 7;
  KNIGHT[sq] = KNIGHT_DIRS.filter(([dr, df]) => onBoard(r + dr, f + df)).map(([dr, df]) => (r + dr) * 8 + f + df);
  KING[sq] = DIRS.filter(([dr, df]) => onBoard(r + dr, f + df)).map(([dr, df]) => (r + dr) * 8 + f + df);
  RAYS[sq] = DIRS.map(([dr, df]) => {
    const ray: number[] = [];
    for (let rr = r + dr, ff = f + df; onBoard(rr, ff); rr += dr, ff += df) ray.push(rr * 8 + ff);
    return ray;
  });
}

// Castling rights bits: 1 = K, 2 = Q, 4 = k, 8 = q
const CASTLE_MASK: number[] = new Array(64).fill(15);
CASTLE_MASK[60] = 15 & ~3; // e1
CASTLE_MASK[63] = 15 & ~1; // h1
CASTLE_MASK[56] = 15 & ~2; // a1
CASTLE_MASK[4] = 15 & ~12; // e8
CASTLE_MASK[7] = 15 & ~4; // h8
CASTLE_MASK[0] = 15 & ~8; // a8

export class Game {
  board: string[] = [];
  turn: Color = 'w';
  castling = 0;
  ep = -1;
  halfmove = 0;
  fullmove = 1;
  kings: Record<Color, number> = { w: 60, b: 4 };
  history: Move[] = [];
  private undos: Undo[] = [];
  private keys: string[] = [];

  constructor(fen: string = START_FEN) {
    this.load(fen);
  }

  load(fen: string): void {
    const [placement, turn, castling = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    const board: string[] = [];
    for (const ch of placement) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') for (let i = 0; i < Number(ch); i++) board.push(EMPTY);
      else board.push(ch);
    }
    if (board.length !== 64) throw new Error(`Invalid FEN: ${fen}`);
    this.board = board;
    this.turn = turn === 'b' ? 'b' : 'w';
    this.castling =
      (castling.includes('K') ? 1 : 0) | (castling.includes('Q') ? 2 : 0) |
      (castling.includes('k') ? 4 : 0) | (castling.includes('q') ? 8 : 0);
    this.ep = ep !== '-' ? squareIndex(ep) : -1;
    this.halfmove = Number(half) || 0;
    this.fullmove = Number(full) || 1;
    this.kings = { w: board.indexOf('K'), b: board.indexOf('k') };
    this.history = [];
    this.undos = [];
    this.keys = [this.key()];
  }

  fen(): string {
    let s = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (p === EMPTY) {
          empty++;
        } else {
          if (empty) s += empty;
          empty = 0;
          s += p;
        }
      }
      if (empty) s += empty;
      if (r < 7) s += '/';
    }
    const c = this.castling;
    const rights = (c & 1 ? 'K' : '') + (c & 2 ? 'Q' : '') + (c & 4 ? 'k' : '') + (c & 8 ? 'q' : '');
    return `${s} ${this.turn} ${rights || '-'} ${this.ep < 0 ? '-' : squareName(this.ep)} ${this.halfmove} ${this.fullmove}`;
  }

  private key(): string {
    return this.board.join('') + this.turn + this.castling + this.ep;
  }

  isAttacked(sq: number, by: Color): boolean {
    const b = this.board;
    const r = sq >> 3;
    const f = sq & 7;
    if (by === 'w') {
      if (r < 7 && ((f > 0 && b[sq + 7] === 'P') || (f < 7 && b[sq + 9] === 'P'))) return true;
    } else if (r > 0 && ((f > 0 && b[sq - 9] === 'p') || (f < 7 && b[sq - 7] === 'p'))) {
      return true;
    }
    const white = by === 'w';
    const N = white ? 'N' : 'n';
    const K = white ? 'K' : 'k';
    const R = white ? 'R' : 'r';
    const B = white ? 'B' : 'b';
    const Q = white ? 'Q' : 'q';
    for (const t of KNIGHT[sq]) if (b[t] === N) return true;
    for (const t of KING[sq]) if (b[t] === K) return true;
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) {
      const slider = d < 4 ? R : B;
      for (const t of rays[d]) {
        const p = b[t];
        if (p === EMPTY) continue;
        if (p === slider || p === Q) return true;
        break;
      }
    }
    return false;
  }

  inCheck(color: Color = this.turn): boolean {
    return this.isAttacked(this.kings[color], color === 'w' ? 'b' : 'w');
  }

  /** Pseudo-legal moves (may leave own king in check). `capturesOnly` also keeps promotions. */
  pseudoMoves(capturesOnly = false): Move[] {
    const moves: Move[] = [];
    const b = this.board;
    const us = this.turn;
    const white = us === 'w';
    const add = (from: number, to: number, piece: string, captured: string, flag = FLAG_NONE) =>
      moves.push({ from, to, piece, captured, promotion: '', flag });

    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (p === EMPTY || colorOf(p) !== us) continue;
      const t = p.toLowerCase();

      if (t === 'p') {
        const dir = white ? -8 : 8;
        const promoRow = white ? 0 : 7;
        const startRow = white ? 6 : 1;
        const one = sq + dir;
        const pawnMove = (to: number, captured: string) => {
          if (to >> 3 === promoRow) {
            for (const pr of 'qrbn') {
              moves.push({ from: sq, to, piece: p, captured, promotion: white ? pr.toUpperCase() : pr, flag: FLAG_NONE });
            }
          } else {
            add(sq, to, p, captured);
          }
        };
        if (b[one] === EMPTY && (!capturesOnly || one >> 3 === promoRow)) {
          pawnMove(one, EMPTY);
          if (!capturesOnly && sq >> 3 === startRow && b[one + dir] === EMPTY) add(sq, one + dir, p, EMPTY, FLAG_DOUBLE);
        }
        for (const df of [-1, 1]) {
          const ff = (sq & 7) + df;
          if (ff < 0 || ff > 7) continue;
          const to = one + df;
          const tp = b[to];
          if (tp !== EMPTY && colorOf(tp) !== us) pawnMove(to, tp);
          else if (to === this.ep) add(sq, to, p, white ? 'p' : 'P', FLAG_EP);
        }
      } else if (t === 'n' || t === 'k') {
        for (const to of (t === 'n' ? KNIGHT : KING)[sq]) {
          const tp = b[to];
          if (tp === EMPTY) {
            if (!capturesOnly) add(sq, to, p, EMPTY);
          } else if (colorOf(tp) !== us) {
            add(sq, to, p, tp);
          }
        }
      } else {
        const d0 = t === 'b' ? 4 : 0;
        const d1 = t === 'r' ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          for (const to of RAYS[sq][d]) {
            const tp = b[to];
            if (tp === EMPTY) {
              if (!capturesOnly) add(sq, to, p, EMPTY);
              continue;
            }
            if (colorOf(tp) !== us) add(sq, to, p, tp);
            break;
          }
        }
      }
    }

    if (!capturesOnly) {
      const them: Color = white ? 'b' : 'w';
      const safe = (...sqs: number[]) => sqs.every((s) => !this.isAttacked(s, them));
      const empty = (...sqs: number[]) => sqs.every((s) => b[s] === EMPTY);
      if (white && this.kings.w === 60) {
        if (this.castling & 1 && b[63] === 'R' && empty(61, 62) && safe(60, 61, 62)) add(60, 62, 'K', EMPTY, FLAG_CASTLE_K);
        if (this.castling & 2 && b[56] === 'R' && empty(57, 58, 59) && safe(60, 59, 58)) add(60, 58, 'K', EMPTY, FLAG_CASTLE_Q);
      } else if (!white && this.kings.b === 4) {
        if (this.castling & 4 && b[7] === 'r' && empty(5, 6) && safe(4, 5, 6)) add(4, 6, 'k', EMPTY, FLAG_CASTLE_K);
        if (this.castling & 8 && b[0] === 'r' && empty(1, 2, 3) && safe(4, 3, 2)) add(4, 2, 'k', EMPTY, FLAG_CASTLE_Q);
      }
    }
    return moves;
  }

  /** True if the side that just moved left its own king in check. */
  leftInCheck(): boolean {
    const mover: Color = this.turn === 'w' ? 'b' : 'w';
    return this.isAttacked(this.kings[mover], this.turn);
  }

  moves(): Move[] {
    const legal: Move[] = [];
    for (const m of this.pseudoMoves()) {
      this.make(m);
      if (!this.leftInCheck()) legal.push(m);
      this.unmake();
    }
    return legal;
  }

  /** Low-level make (used by search). Use `play` for game moves. */
  make(m: Move): void {
    const b = this.board;
    const white = this.turn === 'w';
    this.undos.push({ move: m, castling: this.castling, ep: this.ep, halfmove: this.halfmove });
    b[m.from] = EMPTY;
    b[m.to] = m.promotion || m.piece;
    if (m.flag === FLAG_EP) {
      b[m.to + (white ? 8 : -8)] = EMPTY;
    } else if (m.flag === FLAG_CASTLE_K) {
      b[m.to - 1] = b[m.to + 1];
      b[m.to + 1] = EMPTY;
    } else if (m.flag === FLAG_CASTLE_Q) {
      b[m.to + 1] = b[m.to - 2];
      b[m.to - 2] = EMPTY;
    }
    if (m.piece === 'K' || m.piece === 'k') this.kings[this.turn] = m.to;
    this.castling &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
    this.ep = m.flag === FLAG_DOUBLE ? (m.from + m.to) >> 1 : -1;
    this.halfmove = m.piece === 'P' || m.piece === 'p' || m.captured !== EMPTY ? 0 : this.halfmove + 1;
    if (!white) this.fullmove++;
    this.turn = white ? 'b' : 'w';
  }

  unmake(): Move | undefined {
    const u = this.undos.pop();
    if (!u) return undefined;
    const m = u.move;
    const b = this.board;
    this.turn = this.turn === 'w' ? 'b' : 'w';
    const white = this.turn === 'w';
    if (!white) this.fullmove--;
    b[m.from] = m.piece;
    if (m.flag === FLAG_EP) {
      b[m.to] = EMPTY;
      b[m.to + (white ? 8 : -8)] = m.captured;
    } else {
      b[m.to] = m.captured;
    }
    if (m.flag === FLAG_CASTLE_K) {
      b[m.to + 1] = b[m.to - 1];
      b[m.to - 1] = EMPTY;
    } else if (m.flag === FLAG_CASTLE_Q) {
      b[m.to - 2] = b[m.to + 1];
      b[m.to + 1] = EMPTY;
    }
    if (m.piece === 'K' || m.piece === 'k') this.kings[this.turn] = m.from;
    this.castling = u.castling;
    this.ep = u.ep;
    this.halfmove = u.halfmove;
    return m;
  }

  /** Play a legal move as part of the game (tracks history and repetition). */
  play(m: Move): void {
    this.make(m);
    this.history.push(m);
    this.keys.push(this.key());
  }

  takeBack(): Move | undefined {
    if (!this.history.length) return undefined;
    this.keys.pop();
    this.history.pop();
    return this.unmake();
  }

  insufficientMaterial(): boolean {
    const others: number[] = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = this.board[sq];
      if (p !== EMPTY && p !== 'K' && p !== 'k') others.push(sq);
    }
    if (others.length === 0) return true;
    if (others.length === 1) return 'nNbB'.includes(this.board[others[0]]);
    if (others.length === 2) {
      const [a, c] = others;
      const pa = this.board[a];
      const pc = this.board[c];
      const shade = (s: number) => ((s >> 3) + (s & 7)) % 2;
      return pa.toLowerCase() === 'b' && pc.toLowerCase() === 'b' && colorOf(pa) !== colorOf(pc) && shade(a) === shade(c);
    }
    return false;
  }

  status(): Status {
    if (this.moves().length === 0) return this.inCheck() ? 'checkmate' : 'stalemate';
    if (this.halfmove >= 100) return 'fifty';
    if (this.insufficientMaterial()) return 'material';
    const k = this.key();
    if (this.keys.filter((x) => x === k).length >= 3) return 'repetition';
    return 'playing';
  }
}
