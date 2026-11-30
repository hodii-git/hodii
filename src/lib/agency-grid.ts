/**
 * The agencies directory grid and its page size come from the same numbers, so a page always ends on a full row.
 * The grid is `repeat(auto-fill, minmax(min(100%, CARD_MIN_REM), 1fr))` with a gap of GAP_REM; the browser decides
 * how many columns fit, `agencyColumns` repeats that sum, and `agencyPageSize` asks the server for whole rows.
 */
export const AGENCY_CARD_MIN_REM = 18;
export const AGENCY_GRID_GAP_REM = 1;
/** Columns assumed before the grid has been measured (server render and first paint) on a wide screen. */
export const AGENCY_DEFAULT_COLUMNS = 5;
const MIN_ROWS = 4;
const MIN_CARDS = 12;
/** The server never returns more than this many agencies in one page. */
export const AGENCY_MAX_PAGE_SIZE = 60;

export const agencyGridColumns = `repeat(auto-fill,minmax(min(100%,${AGENCY_CARD_MIN_REM}rem),1fr))`;

/** How many columns the grid has at `widthPx`, given the pixel size of 1rem. Same sum CSS auto-fill uses. */
export function agencyColumns(widthPx: number, remPx: number): number {
  if (!Number.isFinite(widthPx) || widthPx <= 0 || !Number.isFinite(remPx) || remPx <= 0) return AGENCY_DEFAULT_COLUMNS;
  const card = AGENCY_CARD_MIN_REM * remPx;
  const gap = AGENCY_GRID_GAP_REM * remPx;
  return Math.max(1, Math.floor((widthPx + gap) / (card + gap)));
}

/** A whole number of rows: at least MIN_ROWS rows and at least MIN_CARDS cards, so one column does not mean four-card pages. */
export function agencyPageSize(columns: number): number {
  const cols = Math.max(1, Math.floor(columns));
  const rows = Math.max(MIN_ROWS, Math.ceil(MIN_CARDS / cols));
  return Math.min(AGENCY_MAX_PAGE_SIZE, cols * rows);
}

export const AGENCY_DEFAULT_PAGE_SIZE = agencyPageSize(AGENCY_DEFAULT_COLUMNS);
