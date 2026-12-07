import { useId } from 'react';
import { Database } from 'lucide-react';
import { PLATFORM_LOGOS } from './platformLogos';

/** The logo for a dbt adapter type, if wickd has one. */
export function platformLogo(platform: string | null | undefined) {
  return PLATFORM_LOGOS[(platform ?? '').toLowerCase()] ?? null;
}

interface Props {
  platform: string | null | undefined;
  /** Tailwind size classes; defaults to 1em so it matches the surrounding text. */
  className?: string;
}

/** A database's official logo; a generic database icon for unknown adapters. */
export function PlatformIcon({ platform, className = 'w-[1em] h-[1em]' }: Props) {
  // Gradient ids must be unique on the page, or a hidden instance breaks the others.
  const id = useId().replace(/:/g, '');
  const logo = platformLogo(platform);
  if (!logo) {
    return <Database className={`shrink-0 text-gray-500 ${className}`} aria-hidden />;
  }
  return (
    <svg
      viewBox={logo.viewBox}
      className={`shrink-0 inline-block text-gray-200 ${className}`}
      role="img"
      aria-label={logo.title}
      // Static, vendored SVG markup (platformLogos.ts), never user input.
      dangerouslySetInnerHTML={{ __html: `<title>${logo.title}</title>${logo.body.replaceAll('__ID__', `pl${id}`)}` }}
    />
  );
}
