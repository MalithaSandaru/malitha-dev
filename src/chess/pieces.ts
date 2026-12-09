// Original minimal piece set (40×40). Colours come from CSS via the
// `.f` (filled body), `.d` (inner detail line) and `.e` (detail dot) classes.

const BASE = '<rect class="f" x="11" y="29.5" width="18" height="4.5" rx="1.6"/>';

const SHAPES: Record<string, string> = {
  p:
    '<circle class="f" cx="20" cy="12.5" r="4.5"/>' +
    '<path class="f" d="M15.5 29.5c0-4.5 1.6-8.6 4.5-12 2.9 3.4 4.5 7.5 4.5 12z"/>' +
    BASE,
  r:
    '<path class="f" d="M12 8.5h3.4v3h3V8.5h3.2v3h3V8.5H28V15l-2.2 2.2v12.3H14.2V17.2L12 15z"/>' +
    '<path class="d" d="M14.2 17.2h11.6"/>' +
    '<rect class="f" x="10.5" y="29.5" width="19" height="4.5" rx="1.6"/>',
  n:
    '<path class="f" d="M14.5 29.5c-.3-4.8 1.6-8.2 4.6-11.2l-5 1.9c-1.7.6-3.4-.6-3.2-2.4.1-.6.4-1.1.8-1.5l6.6-7.1.6-3.2 2.6 2.2c5.6.6 8.1 5.6 8.1 12.2v9.1z"/>' +
    '<circle class="e" cx="17.6" cy="12.4" r="1"/>' +
    BASE,
  b:
    '<circle class="f" cx="20" cy="6.2" r="1.9"/>' +
    '<path class="f" d="M20 8.2c3.8 3 6.2 6.8 6.2 10.6 0 3.4-2.6 5.6-6.2 5.6s-6.2-2.2-6.2-5.6c0-3.8 2.4-7.6 6.2-10.6z"/>' +
    '<path class="d" d="M22.6 13.2l-3.4 4.2"/>' +
    '<path class="f" d="M16.4 24.2h7.2l1.6 5.3H14.8z"/>' +
    BASE,
  q:
    '<circle class="f" cx="11" cy="11.2" r="1.9"/><circle class="f" cx="20" cy="7.6" r="1.9"/><circle class="f" cx="29" cy="11.2" r="1.9"/>' +
    '<path class="f" d="M11.4 13.4l3.4 11.6h10.4l3.4-11.6-5.2 6-3.4-9.2-3.4 9.2z"/>' +
    '<path class="f" d="M14.8 25h10.4l1.2 4.5H13.6z"/>' +
    BASE,
  k:
    '<path class="f" d="M18.8 3.8h2.4v2.6h2.6v2.4h-2.6v4h-2.4v-4h-2.6V6.4h2.6z"/>' +
    '<path class="f" d="M12.8 15.6c0-1.9 1.4-3 3.4-3h7.6c2 0 3.4 1.1 3.4 3L25 25H15z"/>' +
    '<path class="f" d="M15 25h10l1.2 4.5H13.8z"/>' +
    BASE,
};

/** Inline SVG for a piece char ('P', 'n', …). */
export function pieceSvg(p: string): string {
  const color = p < 'a' ? 'w' : 'b';
  return `<svg class="pc pc-${color}" viewBox="0 0 40 40" aria-hidden="true">${SHAPES[p.toLowerCase()]}</svg>`;
}
