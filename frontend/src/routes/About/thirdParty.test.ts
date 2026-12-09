import { describe, expect, it } from 'vitest';
import type { NoticeComponentDto } from '../../lib/api';
import { filterComponents, groupByEcosystem, licenseCount } from './thirdParty';

const comp = (ecosystem: string, name: string, license: string): NoticeComponentDto => ({
  ecosystem, name, version: '1.0', license, url: '', note: '', texts: [],
});

const COMPONENTS = [
  comp('npm', 'react', 'MIT'),
  comp('cargo', 'serde', 'MIT OR Apache-2.0'),
  comp('python', 'fastapi', 'MIT'),
  comp('native', 'OpenSSL', 'Apache-2.0'),
  comp('npm', 'dompurify', '(MPL-2.0 OR Apache-2.0)'),
];

describe('filterComponents', () => {
  it('returns everything for an empty query', () => {
    expect(filterComponents(COMPONENTS, '  ')).toHaveLength(5);
  });

  it('matches name or license, case-insensitively', () => {
    expect(filterComponents(COMPONENTS, 'REACT').map((c) => c.name)).toEqual(['react']);
    expect(filterComponents(COMPONENTS, 'mpl').map((c) => c.name)).toEqual(['dompurify']);
    expect(filterComponents(COMPONENTS, 'apache').map((c) => c.name)).toEqual(['serde', 'OpenSSL', 'dompurify']);
  });
});

describe('groupByEcosystem', () => {
  it('groups in a fixed order with titles and skips empty groups', () => {
    const groups = groupByEcosystem(filterComponents(COMPONENTS, 'mit'));
    expect(groups.map((g) => [g.ecosystem, g.components.length])).toEqual([
      ['python', 1],
      ['npm', 1],
      ['cargo', 1],
    ]);
    expect(groups[0].title).toBe('Python packages (backend)');
  });

  it('puts unknown ecosystems last under their own name', () => {
    const groups = groupByEcosystem([comp('go', 'x', 'MIT'), comp('npm', 'y', 'MIT')]);
    expect(groups.map((g) => g.title)).toEqual(['JavaScript packages (frontend)', 'go']);
  });
});

describe('licenseCount', () => {
  it('counts distinct license expressions', () => {
    expect(licenseCount(COMPONENTS)).toBe(4);
  });
});
