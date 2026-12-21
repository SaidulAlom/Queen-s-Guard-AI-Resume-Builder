// Curated synonym groups: only true equivalents (abbreviations, alternate spellings, or exact full names).
// Never expand broad categories (e.g., do NOT equate SQL with PostgreSQL or Kubernetes with Docker).

export const CURATED_SYNONYM_GROUPS: string[][] = [
  ['javascript', 'js'],
  ['typescript', 'ts'],
  ['python', 'py'],
  ['nodejs', 'node.js', 'node js', 'node'],
  ['react.js', 'reactjs', 'react'],
  ['next.js', 'nextjs', 'next js'],
  ['postgresql', 'postgres'],
  ['aws', 'amazon web services'],
  ['gcp', 'google cloud platform', 'google cloud'],
  ['ci/cd', 'ci cd', 'continuous integration'],
  ['machine learning', 'ml'],
  ['k8s', 'kubernetes'],
  ['c++', 'cpp'],
  ['c#', 'csharp'],
  ['.net', 'dotnet', 'dot net'],
  ['ui', 'user interface'],
  ['ux', 'user experience'],
  ['html5', 'html'],
  ['css3', 'css'],
  ['rest api', 'restful api', 'rest apis', 'restful apis', 'restful'],
  ['excel', 'microsoft excel'],
  ['qa', 'quality assurance'],
  ['crm', 'customer relationship management'],
  ['erp', 'enterprise resource planning'],
  ['hr', 'human resources'],
  ['seo', 'search engine optimization', 'search engine optimisation'],
  ['mongodb', 'mongo db'],
  ['nosql', 'no sql'],
  ['tdd', 'test-driven development', 'test driven development'],
  ['oop', 'object-oriented programming', 'object oriented programming'],
  ['orm', 'object relational mapping', 'object-relational mapping'],
  ['llm', 'llms', 'large language model', 'large language models'],
  ['nlp', 'natural language processing'],
  ['sre', 'site reliability engineering'],
  ['pmo', 'project management office'],
  ['ui/ux', 'ui and ux', 'ui & ux'],
  ['accounting', 'financial accounting'],
  ['gst', 'goods and services tax'],
  ['tds', 'tax deducted at source'],
];

const ALIAS_TO_CANONICAL = new Map<string, string>();
const CANONICAL_TO_ALIASES = new Map<string, string[]>();

for (const group of CURATED_SYNONYM_GROUPS) {
  const canonical = group[0]!;
  const cleaned = group.map((g) => normalizeKeyword(g));
  for (const alias of cleaned) {
    if (!ALIAS_TO_CANONICAL.has(alias)) ALIAS_TO_CANONICAL.set(alias, canonical);
  }
  CANONICAL_TO_ALIASES.set(canonical, cleaned);
}

export function normalizeKeyword(k: string): string {
  return k
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:/|()\[\]]+|[\s.,;:/|()\[\]]+$/g, '')
    .trim();
}

export function canonicalKeyword(k: string): string {
  const n = normalizeKeyword(k);
  return ALIAS_TO_CANONICAL.get(n) ?? n;
}

export function synonymsOf(k: string): string[] {
  const canonical = canonicalKeyword(k);
  return CANONICAL_TO_ALIASES.get(canonical) ?? [normalizeKeyword(k)];
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function keywordAppears(textLower: string, candidate: string): boolean {
  const k = normalizeKeyword(candidate);
  if (!k) return false;
  // Protect special tokens like c++, c#, .net, node.js, ci/cd from losing their symbols.
  const escaped = escapeRegex(k).replace(/\s+/g, '\\s+');
  const leftBoundary = /^[a-z0-9]/.test(k) ? '(?<![a-z0-9])' : '';
  const rightBoundary = /[a-z0-9]$/.test(k) ? '(?![a-z0-9])' : '';
  const re = new RegExp(`${leftBoundary}${escaped}${rightBoundary}`, 'i');
  return re.test(textLower);
}

export function keywordOrSynonymAppears(textLower: string, candidate: string): string | null {
  for (const alias of synonymsOf(candidate)) {
    if (keywordAppears(textLower, alias)) return alias;
  }
  return null;
}
