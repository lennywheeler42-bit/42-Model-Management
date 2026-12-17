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
