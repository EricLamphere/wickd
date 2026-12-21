import { describe, expect, it } from 'vitest';
import { catalogNotice, dismissCatalogNotice, isCatalogNoticeDismissed } from './catalogNotice';

const NOW = Date.parse('2026-12-07T12:00:00Z');

describe('catalogNotice', () => {
  it('shows nothing before the graph loads', () => {
    expect(catalogNotice(undefined, { pro: false, now: NOW })).toBeNull();
  });

  it('warns when there is no catalog and says how to get one', () => {
    const n = catalogNotice(null, { pro: false, now: NOW })!;
    expect(n.tone).toBe('warn');
    expect(n.text).toMatch(/No catalog\.json/);
    expect(n.title).toMatch(/Generate docs/);
    expect(n.title).not.toMatch(/column lineage/);
  });

  it('mentions the column lineage fallback for Pro', () => {
    expect(catalogNotice(null, { pro: true, now: NOW })!.title).toMatch(/column lineage/);
  });

  it('shows the catalog age, muted while recent', () => {
    const n = catalogNotice('2026-12-06T12:00:00Z', { pro: false, now: NOW })!;
    expect(n.tone).toBe('muted');
    expect(n.text).toBe('Undocumented columns from catalog.json · 1d ago');
    expect(n.title).toMatch(/won’t show until/);
  });

  it('warns once the catalog is over a week old', () => {
    const n = catalogNotice('2026-11-20T12:00:00Z', { pro: false, now: NOW })!;
    expect(n.tone).toBe('warn');
    expect(n.text).toMatch(/2w ago$/);
  });

  it('copes with an unparseable timestamp', () => {
    const n = catalogNotice('not a date', { pro: false, now: NOW })!;
    expect(n.tone).toBe('muted');
    expect(n.text).toBe('Undocumented columns from catalog.json');
  });
});

describe('catalog notice dismissal', () => {
  it('is remembered per project until the app reloads', () => {
    expect(isCatalogNoticeDismissed(901)).toBe(false);
    dismissCatalogNotice(901);
    expect(isCatalogNoticeDismissed(901)).toBe(true);
    expect(isCatalogNoticeDismissed(902)).toBe(false);
  });
});
