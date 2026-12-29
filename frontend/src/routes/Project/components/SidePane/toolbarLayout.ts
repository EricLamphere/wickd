// How the side pane toolbar lays out, from measured widths (never from hover, so opening a
// label can't move the buttons under the pointer).
//
// The "Open in" links are the primary group: on a shared row they shrink at most to their icons
// (one unit, never squeezed further); without room for that plus the actions and one opened
// label, they take a row of their own in long form (labeled, wrapping if need be) and the
// actions go on the row below.

export const ICON_BUTTON_PX = 28;
export const GAP_PX = 4;
/** Room an action needs collapsed: its button plus a gap. */
export const ACTION_SLOT_PX = ICON_BUTTON_PX + GAP_PX;
/** Room kept free on a shared row for one action's label to slide open ("Generate docs YAML"). */
export const LABEL_RESERVE_PX = 128;

export interface ToolbarLayout {
  /** Links and actions share one row. */
  singleRow: boolean;
  /** Most an opened action label may take, so it never pushes past the toolbar's edge. */
  labelRoom: number;
}

/** The links' narrowest form: every link down to its icon. */
export function linksMinWidth(links: number): number {
  return links === 0 ? 0 : links * ICON_BUTTON_PX + (links - 1) * GAP_PX;
}

export function toolbarLayout(width: number, links: number, actions: number): ToolbarLayout {
  const actionsWidth = actions * ACTION_SLOT_PX;
  if (width <= 0) return { singleRow: true, labelRoom: LABEL_RESERVE_PX };
  const shared = linksMinWidth(links) + GAP_PX + actionsWidth;
  const singleRow = actions === 0 || shared + LABEL_RESERVE_PX <= width;
  const room = singleRow ? width - shared : width - actionsWidth;
  return { singleRow, labelRoom: Math.max(0, room) };
}
