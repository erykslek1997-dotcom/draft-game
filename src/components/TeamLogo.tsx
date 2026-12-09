import { useId } from 'react';
import { franchiseByName, type FranchiseLogo } from '../data/franchises';
import { logoMarkup } from './teamLogoKit';

/** A franchise's logo (data/franchises.ts), drawn from code. Decorative: the name is always shown
 * next to it, so it is hidden from screen readers. Renders nothing for a name outside the pool.
 * 2026-12-09: `logo` draws a given crest instead (the crest editor's previews); `code` is what an
 * "initials" symbol prints. */
export function TeamLogo({ name, size = 24, className, logo, code }: { name: string; size?: number; className?: string; logo?: FranchiseLogo; code?: string }) {
  const clipId = `tl${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const franchise = logo ? undefined : franchiseByName(name);
  const crest = logo ?? franchise?.logo;
  if (!crest) return null;
  return (
    <svg
      className={`team-logo${className ? ` ${className}` : ''}`}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden
      focusable="false"
      dangerouslySetInnerHTML={{ __html: logoMarkup(crest, clipId, code ?? franchise?.code ?? '') }}
    />
  );
}
