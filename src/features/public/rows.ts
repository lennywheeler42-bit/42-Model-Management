// Rows for the portfolio: every photo at its own shape (no cropping, no
// stretching). Portraits sit side by side, up to `perRow` at a time; a landscape
// photo gets a row of its own. Each item in a row grows in proportion to its
// width-to-height ratio, so all photos in a row end up the same height.
export const LANDSCAPE = 1.1;

export type RowItem = { index: number; ratio: number };

export function justifiedRows(ratios: number[], perRow: number): RowItem[][] {
  const rows: RowItem[][] = [];
  let current: RowItem[] = [];
  const flush = () => { if (current.length) rows.push(current); current = []; };
  ratios.forEach((ratio, index) => {
    if (ratio > LANDSCAPE) {
      flush();
      rows.push([{ index, ratio }]);
      return;
    }
    current.push({ index, ratio });
    if (current.length >= perRow) flush();
  });
  flush();
  return rows;
}

// The page container (globals.css .container): 1280px wide at most, 24px margins.
const CONTAINER = 1280;
const MARGINS = 48;

// The `sizes` hint for one photo in a row: the width it is really drawn at, so the
// browser downloads a copy big enough for it. Without this a landscape photo that
// fills the whole row, or two digitals side by side, got a copy sized for a
// quarter or half of that and looked soft. Phones: one portfolio photo per row,
// two digitals per row. `gap` is the space between photos in a row (px); `half`
// is a lone portrait shown at half width.
export function rowImageSizes(row: RowItem[], item: RowItem, { gap, phone, half = false }: { gap: number; phone: string; half?: boolean }) {
  const total = row.reduce((sum, entry) => sum + entry.ratio, 0);
  const share = (item.ratio / total) * (half ? 0.5 : 1);
  const gaps = Math.round(gap * (row.length - 1) * (item.ratio / total));
  const fraction = Number(share.toFixed(4));
  const wide = `${Math.ceil(fraction * CONTAINER - gaps)}px`;
  const fluid = gaps ? `calc(${fraction} * (100vw - ${MARGINS}px) - ${gaps}px)` : `calc(${fraction} * (100vw - ${MARGINS}px))`;
  return `(max-width: 767px) ${phone}, (max-width: ${CONTAINER + MARGINS - 1}px) ${fluid}, ${wide}`;
}
