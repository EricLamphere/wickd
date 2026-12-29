import { describe, expect, it } from 'vitest';
import { ACTION_SLOT_PX, GAP_PX, LABEL_RESERVE_PX, linksMinWidth, toolbarLayout } from './toolbarLayout';

const shared = (links: number, actions: number) => linksMinWidth(links) + GAP_PX + actions * ACTION_SLOT_PX;

describe('toolbarLayout', () => {
  it('shares one row while the link icons, the actions and one opened label fit', () => {
    const width = shared(3, 5) + LABEL_RESERVE_PX;
    expect(toolbarLayout(width, 3, 5)).toEqual({ singleRow: true, labelRoom: LABEL_RESERVE_PX });
  });

  it('gives the links their own row once they would have to shrink past their icons', () => {
    const width = shared(3, 5) + LABEL_RESERVE_PX - 1;
    expect(toolbarLayout(width, 3, 5)).toEqual({ singleRow: false, labelRoom: width - 5 * ACTION_SLOT_PX });
  });

  it('lets an opened label take every spare pixel on a shared row', () => {
    const width = shared(3, 4) + 300;
    expect(toolbarLayout(width, 3, 4).labelRoom).toBe(300);
  });

  it('never reports negative room', () => {
    expect(toolbarLayout(100, 3, 5).labelRoom).toBe(0);
  });

  it('is one row with no actions (a test node)', () => {
    expect(toolbarLayout(120, 3, 0).singleRow).toBe(true);
  });

  it('assumes one row before the first measurement', () => {
    expect(toolbarLayout(0, 3, 5).singleRow).toBe(true);
  });

  it('measures the links at their icons', () => {
    expect(linksMinWidth(3)).toBe(92);
    expect(linksMinWidth(0)).toBe(0);
  });
});
