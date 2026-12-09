// Chess UI. Loaded on the first click of the header chess button (see ChessLauncher.astro).
// `?inline` keeps the board CSS inside this lazy chunk; a plain import would be
// hoisted into every page's <head> by Astro.
import chessCss from './chess.css?inline';
import { EMPTY, Game, START_FEN, colorOf, squareName, type Move } from './rules.ts';
import type { EngineMove, Level } from './engine.ts';
import { pieceSvg } from './pieces.ts';

const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const LEVEL_KEY = 'chess-level';
const MIN_THINK_MS = 320; // lets the reply land calmly instead of snapping in instantly

type StatusState = 'idle' | 'thinking' | 'check' | 'over';

function readLevel(): Level {
  try {
    return localStorage.getItem(LEVEL_KEY) === 'casual' ? 'casual' : 'focused';
  } catch {
    return 'focused';
  }
}

const TEMPLATE = `
<div class="chess">
  <div class="chess-board-wrap">
    <div class="chess-board" role="group" aria-label="Chess board. You play White."></div>
    <div class="chess-promo" hidden>
      <div class="chess-promo-row" role="group" aria-label="Choose promotion piece"></div>
    </div>
  </div>
  <div class="chess-bar">
    <p class="chess-status" role="status" aria-live="polite" data-state="idle">
      <span class="chess-dot" aria-hidden="true"></span><span class="chess-status-text">Your move</span>
    </p>
    <div class="chess-actions">
      <button type="button" class="chess-btn" data-act="new">New Game</button>
      <button type="button" class="chess-btn" data-act="undo">Undo</button>
      <div class="chess-seg" role="group" aria-label="Difficulty">
        <button type="button" data-level="casual">Casual</button>
        <button type="button" data-level="focused">Focused</button>
      </div>
    </div>
  </div>
</div>`;

export function mount(root: HTMLElement, dialog: HTMLDialogElement): void {
  const game = new Game();
  let selected = -1;
  let targets: Move[] = [];
  let promoOptions: Move[] | null = null;
  let thinking = false;
  let engineFailed = false;
  let reqId = 0;
  let thinkStarted = 0;
  let level: Level = readLevel();
  let worker: Worker | null = null;

  if (!document.getElementById('chess-css')) {
    const style = document.createElement('style');
    style.id = 'chess-css';
    style.textContent = chessCss;
    document.head.append(style);
  }

  root.innerHTML = TEMPLATE;
  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const boardEl = q<HTMLElement>('.chess-board');
  const promoEl = q<HTMLElement>('.chess-promo');
  const promoRow = q<HTMLElement>('.chess-promo-row');
  const statusEl = q<HTMLElement>('.chess-status');
  const statusText = q<HTMLElement>('.chess-status-text');
  const undoBtn = q<HTMLButtonElement>('[data-act="undo"]');
  const levelBtns = root.querySelectorAll<HTMLButtonElement>('[data-level]');

  // Build the 64 squares once; render() only toggles classes and swaps changed pieces.
  const squares: HTMLButtonElement[] = [];
  const slots: HTMLSpanElement[] = [];
  const pieceCache: string[] = new Array(64).fill('');
  for (let i = 0; i < 64; i++) {
    const r = i >> 3;
    const f = i & 7;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sq ${(r + f) % 2 === 0 ? 'sq-l' : 'sq-d'}`;
    btn.dataset.sq = String(i);
    if (f === 0) btn.insertAdjacentHTML('beforeend', `<span class="coord coord-r" aria-hidden="true">${8 - r}</span>`);
    if (r === 7) btn.insertAdjacentHTML('beforeend', `<span class="coord coord-f" aria-hidden="true">${'abcdefgh'[f]}</span>`);
    const slot = document.createElement('span');
    slot.style.display = 'contents';
    btn.append(slot);
    boardEl.append(btn);
    squares.push(btn);
    slots.push(slot);
  }

  function status(): [string, StatusState] {
    const s = game.status();
    if (s === 'checkmate') return [game.turn === 'b' ? 'Checkmate · You win' : 'Checkmate · AI wins', 'over'];
    if (s === 'stalemate') return ['Stalemate', 'over'];
    if (s !== 'playing') return ['Draw', 'over'];
    if (engineFailed) return ['Engine unavailable', 'over'];
    if (thinking) return ['Thinking…', 'thinking'];
    if (game.inCheck()) return ['Check', 'check'];
    return ['Your move', 'idle'];
  }

  function render(): void {
    const last = game.history[game.history.length - 1];
    const checkSq = game.inCheck() ? game.kings[game.turn] : -1;
    const targetSet = new Set(targets.map((m) => m.to));
    for (let i = 0; i < 64; i++) {
      const p = game.board[i];
      const btn = squares[i];
      if (pieceCache[i] !== p) {
        slots[i].innerHTML = p === EMPTY ? '' : pieceSvg(p);
        pieceCache[i] = p;
      }
      const isTarget = targetSet.has(i);
      btn.classList.toggle('is-selected', i === selected);
      btn.classList.toggle('is-last', !!last && (i === last.from || i === last.to));
      btn.classList.toggle('is-check', i === checkSq);
      btn.classList.toggle('is-target', isTarget && p === EMPTY);
      btn.classList.toggle('is-capture', isTarget && p !== EMPTY);
      const who = p === EMPTY ? '' : `, ${colorOf(p) === 'w' ? 'white' : 'black'} ${NAMES[p.toLowerCase()]}`;
      btn.setAttribute('aria-label', squareName(i) + who);
    }
    const [text, state] = status();
    statusText.textContent = text;
    statusEl.dataset.state = state;
    boardEl.setAttribute('aria-busy', String(thinking));
    undoBtn.disabled = thinking || game.history.length === 0;
    levelBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
  }

  function getWorker(): Worker | null {
    if (worker) return worker;
    try {
      worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return null;
    }
    worker.onmessage = (e: MessageEvent<{ id: number; move: EngineMove | null }>) => {
      const { id, move } = e.data;
      if (id !== reqId) return; // stale reply (New Game / Undo happened)
      const wait = Math.max(0, MIN_THINK_MS - (performance.now() - thinkStarted));
      setTimeout(() => {
        if (id !== reqId) return;
        thinking = false;
        const m = move && game.moves().find((x) => x.from === move.from && x.to === move.to && x.promotion === move.promotion);
        if (m) game.play(m);
        render();
      }, wait);
    };
    worker.onerror = () => {
      thinking = false;
      engineFailed = true;
      render();
    };
    return worker;
  }

  function requestAi(): void {
    const w = getWorker();
    if (!w) {
      engineFailed = true;
      render();
      return;
    }
    thinking = true;
    thinkStarted = performance.now();
    w.postMessage({ id: ++reqId, fen: game.fen(), level });
    render();
  }

  function play(m: Move): void {
    game.play(m);
    selected = -1;
    targets = [];
    render();
    if (game.status() === 'playing') requestAi();
  }

  function openPromo(options: Move[]): void {
    promoOptions = options;
    promoRow.innerHTML = options
      .map(
        (m) =>
          `<button type="button" class="promo-btn" data-promo="${m.promotion}" aria-label="Promote to ${NAMES[m.promotion.toLowerCase()]}">${pieceSvg(m.promotion)}</button>`,
      )
      .join('');
    promoEl.hidden = false;
    promoRow.querySelector<HTMLButtonElement>('button')?.focus();
  }

  function closePromo(): void {
    promoOptions = null;
    promoEl.hidden = true;
  }

  function onSquare(i: number): void {
    if (thinking || promoOptions || engineFailed || game.turn !== 'w' || game.status() !== 'playing') return;
    const hits = targets.filter((m) => m.to === i);
    if (selected >= 0 && hits.length) {
      if (hits.length > 1) openPromo(hits); // the four promotion choices
      else play(hits[0]);
      return;
    }
    const p = game.board[i];
    if (p !== EMPTY && colorOf(p) === 'w' && i !== selected) {
      selected = i;
      targets = game.moves().filter((m) => m.from === i);
    } else {
      selected = -1;
      targets = [];
    }
    render();
  }

  boardEl.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('.sq');
    if (btn) onSquare(Number(btn.dataset.sq));
  });

  promoEl.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-promo]');
    const choice = btn && promoOptions?.find((m) => m.promotion === btn.dataset.promo);
    closePromo();
    if (choice) play(choice);
    else render();
  });

  // Escape while choosing a promotion cancels the choice instead of closing the modal.
  dialog.addEventListener('cancel', (e) => {
    if (!promoOptions) return;
    e.preventDefault();
    closePromo();
    render();
  });

  q<HTMLButtonElement>('[data-act="new"]').addEventListener('click', () => {
    reqId++; // drop any pending AI reply
    thinking = false;
    engineFailed = false;
    closePromo();
    game.load(START_FEN);
    selected = -1;
    targets = [];
    render();
  });

  undoBtn.addEventListener('click', () => {
    if (thinking || !game.history.length) return;
    closePromo();
    // Take back the AI's reply and your move, landing on your turn.
    do game.takeBack();
    while (game.turn !== 'w' && game.history.length);
    selected = -1;
    targets = [];
    render();
  });

  levelBtns.forEach((btn) =>
    btn.addEventListener('click', () => {
      level = btn.dataset.level === 'casual' ? 'casual' : 'focused';
      try {
        localStorage.setItem(LEVEL_KEY, level);
      } catch {}
      render();
    }),
  );

  render();
}
