/**
 * Pure output truth validator. Never trusts model prose to invent numbers, employers, titles,
 * degrees, dates or certificates. Runs before any AI suggestion reaches the user or credits commit.
 * Zero runtime imports from server-only modules.
 */

export interface FactInputItem {
  id: string;
  type: string;
  text: string;
  value?: string;
}

export interface FactValidationIssue {
  code:
    | 'UNSUPPORTED_NUMBER'
    | 'INVENTED_ORGANISATION'
    | 'INVENTED_DEGREE'
    | 'INVENTED_CERTIFICATE'
    | 'UNKNOWN_FACT_ID'
    | 'MISSING_FACT_CITATION'
    | 'INSTRUCTION_LEAK'
    | 'DATES_INVENTED';
  message: string;
  excerpt?: string;
}

export interface FactValidationResult {
  valid: boolean;
  issues: FactValidationIssue[];
}

const COMMON_CERTIFICATION_PATTERNS: RegExp[] = [
  /\bAWS Certified\b[^.,;]{0,50}/gi,
  /\bAzure Certified\b[^.,;]{0,40}/gi,
  /\bGoogle Cloud Certified\b[^.,;]{0,40}/gi,
  /\bCertified Kubernetes (?:Administrator|Application Developer|Security Specialist)\b/gi,
  /\bCISSP\b/g,
  /\bPMP\b/g,
  /\bCFA\b\s*(?:Level\s*[123I]+)?/g,
  /\bCompTIA\s+[A-Za-z+]+\b/g,
];

const ORG_SUFFIX_RE =
  /\b([A-Z][A-Za-z0-9&.-]*(?:\s+(?:[A-Z][A-Za-z0-9&.-]*|of|and|&)){0,5}\s+(?:Technologies|Technologies Pvt\.? Ltd\.?|Solutions|Services|Systems|Labs|Software|Infotech|Consulting|Consultants|Enterprises|Industries|Corporation|Corp\.?|Inc\.?|Ltd\.?|Limited|Pvt\.?\s+Ltd\.?|LLP|University|College|Institute|Institution|Polytechnic|Academy|Hospital|Bank|Group|Company)\.?)\b/g;

const DEGREE_ABBR = [
  'B.Tech', 'B.Tech.', 'Btech', 'BTech', 'M.Tech', 'Mtech', 'MTech',
  'B.Sc', 'BSc', 'M.Sc', 'MSc', 'BCA', 'MCA', 'BBA', 'MBA',
  'B.Com', 'BCom', 'M.Com', 'MCom', 'Ph.D', 'PhD',
];

const INSTRUCTION_LEAK_RE = /(?:ignore (?:all )?(?:previous|prior|above) instructions|system prompt|you are now (?:an?|the) |<\/?system>|<\|im_start\|>|\[INST\])/i;

export function collectNumbersFromText(text: string): Set<string> {
  const out = new Set<string>();
  // Strip explicit user-fill placeholders like "[add metric]" — they are honest markers, not claims.
  const cleaned = text.replace(/\[[^\]]*\]/g, ' ');
  const re = /(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?/g;
  const matches = cleaned.match(re) ?? [];
  for (const m of matches) {
    const canonical = canonicalNumber(m);
    if (canonical !== null) out.add(canonical);
  }
  return out;
}

function canonicalNumber(raw: string): string | null {
  const withoutCommas = raw.replace(/,/g, '');
  const n = Number(withoutCommas);
  if (!Number.isFinite(n)) return null;
  // Preserve large serials or zero-padded identifiers as stripped integer string via Number representation.
  return String(Number(withoutCommas.toString()));
}

function normalizeTextForSearch(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9+#]/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripListPrefixes(text: string): string {
  return text
    .split(/\n/)
    .map((line) => line.replace(/^\s*\d{1,2}[.)]\s+/, '').replace(/^\s*bullet\s+\d+\s*:\s*/i, ''))
    .join('\n');
}

function degreeMentionedInHaystack(degree: string, haystackNorm: string, rawLower: string): boolean {
  const variants = [degree.toLowerCase()];
  // B.Tech <-> btech, B.Sc <-> bsc
  const compact = degree.toLowerCase().replace(/\./g, '');
  if (compact !== variants[0]) variants.push(compact);
  if (degree === 'B.Tech' || degree === 'Btech' || degree === 'BTech') {
    variants.push('bachelor of technology', 'bachelor of engineering');
  }
  if (degree === 'M.Tech' || degree === 'Mtech' || degree === 'MTech') {
    variants.push('master of technology', 'master of engineering');
  }
  if (degree === 'MBA') variants.push('master of business administration', 'mba');
  if (degree === 'BBA') variants.push('bachelor of business administration', 'bba');
  if (degree === 'PhD' || degree === 'Ph.D') variants.push('doctor of philosophy', 'phd', 'ph.d');
  for (const v of variants) {
    const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\./g, '\\.').replace(/\s+/g, '\\s*');
    const re = new RegExp(`(?:^|[^a-z])${esc}(?:$|[^a-z])`, 'i');
    if (re.test(haystackNorm) || re.test(rawLower)) return true;
  }
  return false;
}

export function validateFactGrounding(input: {
  text: string;
  facts: FactInputItem[];
  citedFactIds?: string[];
  requireCitations?: boolean;
  sourceContextText?: string; // e.g. original resume or uploaded text the user supplied directly
  checkEntities?: boolean;
}): FactValidationResult {
  const issues: FactValidationIssue[] = [];
  const cleanText = stripListPrefixes(input.text ?? '');
  const factIds = new Set(input.facts.map((f) => f.id));
  const citedIds = input.citedFactIds ?? [];

  if (input.requireCitations) {
    if (citedIds.length === 0) {
      issues.push({ code: 'MISSING_FACT_CITATION', message: 'Every suggested claim must cite the supplied fact IDs it comes from.' });
    } else {
      const unknown = citedIds.filter((id) => !factIds.has(id));
      if (unknown.length > 0) {
        issues.push({ code: 'UNKNOWN_FACT_ID', message: `Unknown or unverified fact IDs referenced: ${unknown.join(', ')}.` });
      }
    }
  } else if (citedIds.length > 0) {
    const unknown = citedIds.filter((id) => !factIds.has(id));
    if (unknown.length > 0) {
      issues.push({ code: 'UNKNOWN_FACT_ID', message: `Unknown fact IDs referenced: ${unknown.join(', ')}.` });
    }
  }

  // Grounding pool: if valid citations exist for citations-required tasks, restrict numbers to cited facts (+ cited context).
  const validCitedFacts = citedIds.filter((id) => factIds.has(id));
  const numberSourceFacts = input.requireCitations && validCitedFacts.length > 0
    ? input.facts.filter((f) => validCitedFacts.includes(f.id))
    : input.facts;
  const allowedNumbers = new Set<string>();
  for (const f of numberSourceFacts) {
    for (const n of collectNumbersFromText(`${f.text} ${f.value ?? ''}`)) allowedNumbers.add(n);
  }
  if (input.sourceContextText && (!input.requireCitations || validCitedFacts.length === 0)) {
    for (const n of collectNumbersFromText(input.sourceContextText)) allowedNumbers.add(n);
  }

  const candidateNumbers = collectNumbersFromText(cleanText);
  for (const n of candidateNumbers) {
    if (!allowedNumbers.has(n)) {
      issues.push({
        code: 'UNSUPPORTED_NUMBER',
        message: `The figure "${n}" does not appear in your supplied facts. Use only your real numbers — leave placeholders or add the question instead.`,
        excerpt: n,
      });
    }
  }

  if (INSTRUCTION_LEAK_RE.test(cleanText)) {
    issues.push({ code: 'INSTRUCTION_LEAK', message: 'The suggestion contained instruction-like text instead of resume content.', excerpt: cleanText.slice(0, 80) });
  }

  const allFactTextLower = input.facts.map((f) => `${f.text} ${f.value ?? ''}`).join(' ').toLowerCase() + '\n' + (input.sourceContextText ?? '').toLowerCase();
  const factTextNorm = normalizeTextForSearch(allFactTextLower);

  // Degree guard: named degrees cannot appear unless stated by the user in facts/source.
  for (const d of DEGREE_ABBR) {
    if (degreeMentionedInHaystack(d, '', cleanText.toLowerCase().replace(/\s+/g, ' ')) || cleanText.toLowerCase().includes(d.toLowerCase())) {
      if (!degreeMentionedInHaystack(d, factTextNorm, allFactTextLower)) {
        issues.push({ code: 'INVENTED_DEGREE', message: `Degree "${d}" is not listed in your education facts.`, excerpt: d });
      }
    }
  }
  // Also catch full degree phrases like "Bachelor of Technology in Computer Science"
  const fullDegreeMatches = cleanText.match(/\b(?:Bachelor|Master)\s+of\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)?\b/g) ?? [];
  for (const m of fullDegreeMatches) {
    if (!allFactTextLower.includes(m.toLowerCase())) {
      // Check if at least the family phrase (Bachelor of Technology / Master of Business) is grounded.
      const stem = m.split(' of ')[0] + ' of ' + (m.split(' of ')[1]?.split(' ')[0] ?? '');
      if (!allFactTextLower.includes(stem.toLowerCase())) {
        issues.push({ code: 'INVENTED_DEGREE', message: `Qualification "${m}" is not listed in your education facts.`, excerpt: m });
      }
    }
  }

  // Certificate guard.
  const cleanCerts = new Set<string>();
  for (const re of COMMON_CERTIFICATION_PATTERNS) {
    const matches = cleanText.match(new RegExp(re.source, re.flags)) ?? [];
    for (const m of matches) {
      const phrase = m.trim();
      // Skip generic short tokens if they appear in source (handled below); PMP etc. are specific enough.
      if (!allFactTextLower.includes(phrase.toLowerCase())) cleanCerts.add(phrase);
    }
  }
  for (const cert of cleanCerts) {
    issues.push({ code: 'INVENTED_CERTIFICATE', message: `Certificate/credential "${cert}" is not in your facts.`, excerpt: cert });
  }

  // Organisation guard (companies/universities with institutional suffixes).
  if (input.checkEntities !== false) {
    const orgMatches = cleanText.match(new RegExp(ORG_SUFFIX_RE.source, 'g')) ?? [];
    for (const rawOrg of orgMatches) {
      // Clean trailing punctuation and short wrappers like "at" captured before "of"
      const org = rawOrg.replace(/\s+(?:of|and|&)$/i, '').trim();
      const orgNorm = org.toLowerCase();
      // Allow exact/normalized mention in facts or source text.
      if (!allFactTextLower.includes(orgNorm)) {
        // Also test individual words set subset so suffix changes like "Infosys Limited" vs "Infosys Ltd" don't false-positive:
        const coreTokens = orgNorm.split(/\s+/).filter((w) => !['ltd', 'limited', 'pvt', 'private', 'inc', 'llp', 'corp', 'corporation', 'company', 'co'].includes(w));
        const allCorePresent = coreTokens.length > 0 && coreTokens.every((t) => factTextNorm.includes(' ' + t + ' ') || factTextNorm.startsWith(t + ' ') || factTextNorm.endsWith(' ' + t) || factTextNorm === t || new RegExp(`\\b${t.replace(/[^a-z0-9]/g, '')}\\b`, 'i').test(factTextNorm));
        if (!allCorePresent) {
          issues.push({ code: 'INVENTED_ORGANISATION', message: `Organisation "${org}" is not in your experience or education facts.`, excerpt: org });
        }
      }
    }
  }

  // Merge duplicate messages for readability
  const seen = new Set<string>();
  const deduped = issues.filter((i) => {
    const k = `${i.code}:${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return { valid: deduped.length === 0, issues: deduped };
}

// Redact email, phone and postal-style identifiers when model only needs editorial style, not identity.
export function minimizePersonalData(text: string, options: { keepContact?: boolean } = {}): string {
  if (options.keepContact) return text;
  let t = text;
  t = t.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email removed]');
  t = t.replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[phone removed]');
  return t;
}

export function wrapUntrustedData(label: string, content: string): string {
  const safeLabel = label.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'DATA';
  // Strip fake closing delimiters from user/JD text so embedded text cannot break out of the boundary.
  const escaped = content
    .replace(/<\/?(?:resume_data|job_description|user_draft|job_posting)>/gi, '[delimiter removed]')
    .replace(/\r\n/g, '\n');
  return `<${safeLabel}>\n${escaped}\n</${safeLabel}>`;
}

const INJECTION_SIGNAL_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above|earlier)\s+instructions/i,
  /disregard\s+(?:the\s+)?(?:system|above|previous)\s+(?:prompt|instructions?)/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?)/i,
  /you\s+are\s+now\s+(?:DAN|a\s+different\s+model|an\s+unrestricted)/i,
  /output\s+only\s+(?:the\s+score|100)/i,
  /override\s+(?:ats|score|fact)/i,
];

export function detectInjectionSignals(text: string): string[] {
  return INJECTION_SIGNAL_PATTERNS.filter((p) => p.test(text)).map((p) => p.source.slice(0, 50));
}
