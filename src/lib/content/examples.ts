import type { FictionalExample } from './examples-base';
import { BASE_EXAMPLES } from './examples-base';
import { EXTRA_EXAMPLES } from './examples-extra';

export type { FictionalExample } from './examples-base';

export const FICTIONAL_EXAMPLES: FictionalExample[] = [...BASE_EXAMPLES, ...EXTRA_EXAMPLES];

export function getExampleBySlug(slug: string): FictionalExample | undefined {
  return FICTIONAL_EXAMPLES.find((e) => e.slug === slug);
}
