import type { NoticeComponentDto } from '../../lib/api';

/** Display order and titles, matching THIRD_PARTY_NOTICES.txt. */
const ECOSYSTEMS: [string, string][] = [
  ['native', 'Runtime and native libraries'],
  ['python', 'Python packages (backend)'],
  ['npm', 'JavaScript packages (frontend)'],
  ['cargo', 'Rust crates (desktop shell)'],
];

export interface EcosystemGroup {
  ecosystem: string;
  title: string;
  components: NoticeComponentDto[];
}

export function filterComponents(components: NoticeComponentDto[], query: string): NoticeComponentDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return components;
  return components.filter((c) => c.name.toLowerCase().includes(q) || c.license.toLowerCase().includes(q));
}

export function groupByEcosystem(components: NoticeComponentDto[]): EcosystemGroup[] {
  const known = new Map(ECOSYSTEMS);
  const order = [...ECOSYSTEMS.map(([id]) => id)];
  for (const c of components) if (!order.includes(c.ecosystem)) order.push(c.ecosystem);
  return order
    .map((ecosystem) => ({
      ecosystem,
      title: known.get(ecosystem) ?? ecosystem,
      components: components.filter((c) => c.ecosystem === ecosystem),
    }))
    .filter((g) => g.components.length > 0);
}

export function licenseCount(components: NoticeComponentDto[]): number {
  return new Set(components.map((c) => c.license)).size;
}
