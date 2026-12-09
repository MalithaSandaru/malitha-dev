// Runs the search off the main thread so the board never stutters.
import { chooseMove, type Level } from './engine.ts';

interface Request {
  id: number;
  fen: string;
  level: Level;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<Request>) => void) | null;
  postMessage(data: unknown): void;
};

ctx.onmessage = (e) => {
  const { id, fen, level } = e.data;
  ctx.postMessage({ id, move: chooseMove(fen, level) });
};
