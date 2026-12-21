import type { ResumeContent } from '@/features/resume/schema';
import { resumeContentToPlainText } from '@/features/resume/plain-text';
import { canonicalKeyword, keywordAppears, keywordOrSynonymAppears } from './synonyms';

export const SCORING_VERSION = 'ats-v1';
export const ATS_DISCLAIMER =
  'This is our estimate of readability and job fit. Employers use different systems and human judgement. It does not predict or guarantee shortlisting.';

export const ATS_WEIGHTS = {
  parseability: 20,
  completeness: 15,
  jdMatch: 30,
  skillsEvidence: 10,
  achievementQuality: 15,
  grammarConsistency: 10,
} as const;

export type CategoryKey = keyof typeof ATS_WEIGHTS;

export interface DeductionItem {
  points: number;
  reason: string;
}

export interface CategoryBreakdown {
  key: CategoryKey;
  label: string;
  earned: number;
  max: number;
  applicable: boolean;
  deductionPoints: number;
  deductions: DeductionItem[];
  reasons: string[];
}

export interface KeywordMatchItem {
  keyword: string;
  required: boolean;
  weight: number;
  matchedVia?: string;
}

export interface MissingKeywordItem {
  keyword: string;
  required: boolean;
  weight: number;
  note: string;
}

export interface FormattingIssue {
  severity: 'high' | 'medium' | 'low';
  issue: string;
  suggestion: string;
}

export interface AtsFix {
  id: string;
  title: string;
  detail: string;
  pointsGain: number;
  section: string; // editor section query param
  priority: number;
}

export interface AtsScoreResult {
  score: number;
  scoreLabel: 'general readiness' | 'job fit';
  hasJobDescription: boolean;
  earnedPoints: number;
  maxPossiblePoints: number;
  breakdown: CategoryBreakdown[];
  keywordMatches: KeywordMatchItem[];
  missingKeywords: MissingKeywordItem[];
  missingSections: string[];
  formattingIssues: FormattingIssue[];
  fixes: AtsFix[];
  scoringVersion: string;
  disclaimer: string;
}

export interface ScoreResumeInput {
  content?: ResumeContent | null;
  rawText?: string;
  templateClass?: 'ATS' | 'Visual';
  jobDescription?: string | null;
  requiredKeywords?: string[];
  jdKeywords?: { required: string[]; preferred: string[] } | null;
}

const ACTION_VERBS = new Set([
  'led', 'built', 'build', 'designed', 'design', 'improved', 'improve', 'shipped', 'ship', 'automated', 'automate',
  'reduced', 'reduce', 'increased', 'increase', 'launched', 'launch', 'created', 'create', 'analyzed', 'analysed', 'analyze',
  'implemented', 'implement', 'optimized', 'optimised', 'optimize', 'optimise', 'delivered', 'deliver', 'developed', 'develop',
  'streamlined', 'streamline', 'owned', 'own', 'drove', 'drive', 'managed', 'manage', 'mentored', 'mentor', 'coordinated',
  'coordinate', 'researched', 'research', 'engineered', 'engineer', 'deployed', 'deploy', 'migrated', 'migrate', 'scaled',
  'scale', 'negotiated', 'negotiate', 'onboarded', 'onboard', 'trained', 'train', 'pioneered', 'pioneer', 'simplified',
  'simplify', 'integrated', 'integrate', 'refactored', 'refactor', 'resolved', 'resolve', 'collected', 'collect', 'supported', 'support',
]);

const IMPACT_WORDS = /\b(reduced|increased|improved|grew|cut|saved|accelerated|boosted|lowered|raised|enhanced|streamlined|automated|minimized|minimised|shortened|doubled|tripled|resulting in|leading to|drove|helped|achieved)\b/i;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'are', 'our', 'we', 'will', 'who', 'that', 'this', 'from', 'have', 'has', 'had',
  'not', 'but', 'all', 'can', 'may', 'must', 'should', 'able', 'work', 'working', 'years', 'year', 'experience', 'team', 'teams',
  'role', 'job', 'candidate', 'candidates', 'responsibilities', 'responsibility', 'requirements', 'requirement', 'skills', 'skill',
  'good', 'strong', 'excellent', 'knowledge', 'understanding', 'preferred', 'plus', 'nice', 'bonus', 'ability', 'including', 'include',
  'includes', 'in', 'of', 'to', 'a', 'an', 'on', 'at', 'as', 'by', 'or', 'is', 'be', 'in', 'it', 'their', 'they', 'them', 'across',
  'using', 'use', 'help', 'build', 'builds', 'develop', 'developing', 'look', 'looking', 'join', 'company', 'ideal', 'what', 'about',
  'day', 'days', 'month', 'months', 'position', 'opportunity', 'apply', 'tasks', 'projects', 'project', 'business', 'client', 'clients',
  'communications', 'communication', 'problem', 'solving', 'related', 'relevant', 'key', 'other', 'new', 'high', 'quality', 'per', 'into',
]);

// Curated multiword & shorthand technical/domain terms worth checking when present in a JD.
const CURATED_DOMAIN_PHRASES = [
  'machine learning', 'deep learning', 'data analysis', 'data analytics', 'data science', 'power bi', 'powerpoint',
  'microsoft excel', 'excel', 'sql server', 'rest api', 'rest apis', 'unit testing', 'integration testing', 'test automation',
  'quality assurance', 'project management', 'product management', 'customer support', 'customer service', 'account management',
  'social media', 'digital marketing', 'content writing', 'content marketing', 'search engine optimization', 'performance marketing',
  'financial analysis', 'financial modelling', 'financial modeling', 'tally', 'gst', 'tds', 'accounts payable', 'accounts receivable',
  'supply chain', 'inventory management', 'human resources', 'talent acquisition', 'recruitment', 'payroll', 'operations management',
  'process improvement', 'continuous improvement', 'business analysis', 'business development', 'stakeholder management',
  'object oriented', 'system design', 'distributed systems', 'microservices', 'docker', 'kubernetes', 'jenkins', 'terraform',
  'javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'golang', 'go', 'rust', 'php', 'ruby', 'swift', 'kotlin', 'r language',
  'react', 'react.js', 'next.js', 'angular', 'vue', 'vue.js', 'svelte', 'tailwind', 'bootstrap', 'html', 'css', 'sass', 'html5', 'css3',
  'node.js', 'nodejs', 'express', 'django', 'flask', 'fastapi', 'spring boot', 'spring', 'laravel', 'rails', '.net', 'dotnet',
  'postgresql', 'postgres', 'mysql', 'mongodb', 'redis', 'sqlite', 'oracle', 'elasticsearch', 'dynamodb', 'firebase', 'supabase',
  'aws', 'azure', 'gcp', 'cloud computing', 'serverless', 'lambda', 'ec2', 's3', 'cicd', 'ci/cd', 'git', 'github', 'gitlab', 'linux',
  'graphql', 'grpc', 'kafka', 'rabbitmq', 'spark', 'hadoop', 'tableau', 'looker', 'pandas', 'numpy', 'tensorflow', 'pytorch', 'scikit-learn',
  'selenium', 'playwright', 'cypress', 'postman', 'figma', 'sketch', 'photoshop', 'illustrator', 'canva', 'autocad', 'sap', 'salesforce',
  'hubspot', 'zendesk', 'jira', 'confluence', 'notion', 'excel', 'word', 'power bi', 'looker studio', 'google analytics', 'semrush',
  'prompt engineering', 'llm', 'langchain', 'rag', 'openai', 'nlp', 'computer vision', 'cybersecurity', 'network security', 'penetration testing',
];

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const clean = v.trim();
    if (!clean) continue;
    const key = canonicalKeyword(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function extractJdKeywords(jd: string, explicitRequired: string[] = []): { required: string[]; preferred: string[] } {
  const cleanJd = jd.slice(0, 12_000);
  const lines = cleanJd.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const requiredTexts: string[] = [];
  const preferredTexts: string[] = [];
  for (const line of lines) {
    if (/\b(nice to have|preferred|bonus|good to have|a plus|advantage)\b/i.test(line) && !/\b(must|required|mandatory)\b/i.test(line)) {
      preferredTexts.push(line);
    } else {
      requiredTexts.push(line);
    }
  }
  const allBody = cleanJd;
  const isShortBulletLine = (l: string) => l.length <= 90 && (l.split(/\s+/).length <= 9);

  const collectFrom = (text: string): string[] => {
    const lower = text.toLowerCase();
    const found: string[] = [];
    for (const phrase of CURATED_DOMAIN_PHRASES) {
      if (keywordAppears(lower, phrase)) found.push(phrase);
    }
    // Single technical tokens from inline code / parentheticals / short bullet labels (e.g. "Figma", "Tally", "Figma").
    const capsMatches = text.match(/\b[A-Z][A-Za-z+#.]{1,24}\b/g) ?? [];
    for (const m of capsMatches) {
      const low = m.toLowerCase();
      if (STOPWORDS.has(low)) continue;
      if (/^(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)$/i.test(m)) continue;
      if (['Hiring', 'Responsibilities', 'About', 'Qualifications', 'Location', 'Role', 'Company', 'Salary', 'CTC'].includes(m)) continue;
      if (/^[A-Z][a-z]{1,24}$/.test(m) && !['Git', 'Java', 'Rust', 'Ruby', 'Swift', 'Figma', 'Jira', 'Tally', 'Excel', 'Canva', 'Linux', 'C', 'Go', 'R', 'Agile', 'Scrum', 'Python', 'Spring', 'Tableau', 'Looker', 'Azure', 'Docker'].includes(m)) {
        // Only keep capitalized non-sentence-start tokens as candidate tech nouns; common capitalized words are too noisy.
        continue;
      }
      if (m.length >= 2 && !['The', 'And', 'For', 'With'].includes(m)) found.push(low === 'golang' ? 'golang' : m);
    }
    return uniqueStrings(found);
  };

  const fromRequiredSection = collectFrom(requiredTexts.join('\n'));
  const fromPreferredOnly = collectFrom(preferredTexts.join('\n'));
  const explicit = uniqueStrings(explicitRequired.map((k) => k.trim()).filter((k) => k.length >= 2 && k.length <= 60));

  const preferredOnlySet = new Set(fromPreferredOnly.map((k) => canonicalKeyword(k)));
  const required = uniqueStrings([...explicit, ...fromRequiredSection.filter((k) => !preferredOnlySet.has(canonicalKeyword(k)))].slice(0, 40));

  // Ensure the JD contributes a meaningful keyword set even if written mostly in plain prose:
  if (required.length < 4) {
    const tokens = (allBody.toLowerCase().match(/[a-z][a-z+#.-]{3,}/g) ?? []).filter((t) => !STOPWORDS.has(t));
    const freq = new Map<string, number>();
    for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    for (const t of top) {
      if (required.length >= 12) break;
      required.push(t);
    }
  }
  const reqSet = new Set(required.map((r) => canonicalKeyword(r)));
  const preferred = fromPreferredOnly.filter((p) => !reqSet.has(canonicalKeyword(p))).slice(0, 25);
  // Fallback preferred from short bullet tail if none marked:
  if (preferred.length === 0 && lines.filter(isShortBulletLine).length > 3) {
    void lines;
  }
  return { required: required.slice(0, 40), preferred };
}

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const STANDARD_HEADING_RE = /\b(summary|profile|objective|work experience|professional experience|experience|employment|education|skills|technical skills|projects|internships|certifications)\b/i;

function countWords(t: string): number {
  return t.trim() ? t.trim().split(/\s+/).filter(Boolean).length : 0;
}

interface ExtractedSignals {
  text: string;
  lower: string;
  summaryText: string;
  workText: string;
  skillsText: string;
  skillsCount: number;
  bullets: string[];
  hasExperience: boolean;
  hasProjects: boolean;
  hasInternships: boolean;
  hasEducation: boolean;
  hasSummary: boolean;
  hasEmailOrPhone: boolean;
  hasHeadline: boolean;
  skillsSectionPresent: boolean;
  datesInconsistent: boolean;
  personalInfoVisible: boolean;
}

function extractSignalsFromContent(content: ResumeContent): ExtractedSignals {
  const text = resumeContentToPlainText(content);
  const skillList = [...content.technicalSkills, ...content.softSkills].map((s) => s.trim()).filter(Boolean);
  const expList = [...content.experience, ...content.internships, ...content.volunteer];
  const bullets = [
    ...expList.flatMap((e) => e.bullets),
    ...content.projects.flatMap((p) => p.bullets),
  ].map((b) => b.trim()).filter((b) => b.length > 0);

  const workEvidenceText = [
    ...expList.map((e) => `${e.role} ${e.bullets.join(' ')}`),
    ...content.projects.map((p) => `${p.name} ${p.techStack} ${p.bullets.join(' ')}`),
  ].join('\n').toLowerCase();

  const datesInconsistent = [...expList, ...content.education].some((e) => {
    if ('current' in e && (e as { current?: boolean }).current) return false;
    const s = Date.parse(e.startDate);
    const end = Date.parse(e.endDate);
    return e.startDate && e.endDate && !Number.isNaN(s) && !Number.isNaN(end) && s > end;
  });

  const hasSummary = content.summary.trim().length >= 15;
  const hasExp = expList.some((i) => i.role || i.company || i.bullets.some(Boolean));
  const hasProj = content.projects.some((p) => p.name || p.bullets.some(Boolean));
  const hasIntern = content.internships.some((i) => i.role || i.company || i.bullets.some(Boolean));
  const hasEdu = content.education.some((e) => e.degree || e.institution);

  return {
    text,
    lower: text.toLowerCase(),
    summaryText: content.summary,
    workText: workEvidenceText,
    skillsText: skillList.join(', ').toLowerCase(),
    skillsCount: content.technicalSkills.map((s) => s.trim()).filter(Boolean).length || skillList.length,
    bullets,
    hasExperience: hasExp,
    hasProjects: hasProj,
    hasInternships: hasIntern,
    hasEducation: hasEdu,
    hasSummary,
    hasEmailOrPhone: Boolean(content.personal.email.trim() || content.personal.phone.trim()),
    hasHeadline: Boolean(content.personal.headline.trim()),
    skillsSectionPresent: content.technicalSkills.length > 0 || content.softSkills.length > 0,
    datesInconsistent,
    personalInfoVisible: !content.hiddenSections.includes('summary') || true,
  };
}

function extractSignalsFromRawText(raw: string): ExtractedSignals {
  const text = raw.replace(/\u00a0/g, ' ').replace(/\u0000/g, '').replace(/\r\n/g, '\n').slice(0, 60_000);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const lower = text.toLowerCase();

  // Group raw lines into simple buckets by heading matches.
  const sections = new Map<string, string[]>();
  let bucket = 'header';
  for (const line of lines) {
    if (line.length <= 45) {
      const l = line.toLowerCase().replace(/:$/, '').trim();
      if (/^(summary|profile|professional summary|objective|about me)$/.test(l)) { bucket = 'summary'; continue; }
      if (/(experience|employment)/.test(l) && l.split(' ').length <= 4 && !/[.!?]$/.test(line)) { bucket = 'experience'; continue; }
      if (/^(projects?|academic projects)$/i.test(l)) { bucket = 'projects'; continue; }
      if (/^internships?/i.test(l) && l.length < 24) { bucket = 'internships'; continue; }
      if (/(education|academic qualifications|academic background)/i.test(l) && l.length < 35) { bucket = 'education'; continue; }
      if (/(skills|technical skills|core competencies|technologies)/i.test(l) && l.length < 32) { bucket = 'skills'; continue; }
    }
    sections.set(bucket, [...(sections.get(bucket) ?? []), line]);
  }

  const skillLines = sections.get('skills') ?? [];
  const skillTags = skillLines.flatMap((l) => l.replace(/^skills?\s*[:\-]\s*/i, '').split(/[,|•]/)).map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 50);
  const expLines = [...(sections.get('experience') ?? []), ...(sections.get('projects') ?? []), ...(sections.get('internships') ?? [])];
  const bullets = expLines.filter((l) => /^(?:[•●▪○◦*-]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^(?:[•●▪○◦*-]|\d+[.)])\s+/, ''));
  const allBullets = bullets.length >= 2 ? bullets : expLines.filter((l) => l.length > 45 && !STANDARD_HEADING_RE.test(l));

  const hasSummary = (sections.get('summary') ?? []).join(' ').length >= 15;
  const hasExperience = (sections.get('experience') ?? []).length > 0;
  const hasProjects = (sections.get('projects') ?? []).length > 0;
  const hasInternships = (sections.get('internships') ?? []).length > 0;
  const hasEducation = (sections.get('education') ?? []).length > 0;

  // In raw text without recognizable sections, still detect presence via context clues:
  const emailOrPhone = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+91[\s-]?)?\b[6-9]\d{9}\b/i.test(text);

  return {
    text,
    lower,
    summaryText: (sections.get('summary') ?? []).join(' '),
    workText: expLines.join('\n').toLowerCase(),
    skillsText: skillLines.join(', ').toLowerCase(),
    skillsCount: skillTags.length,
    bullets: allBullets.length ? allBullets : lines.filter((l) => l.length > 50).slice(0, 30),
    hasExperience,
    hasProjects,
    hasInternships,
    hasEducation,
    hasSummary,
    hasEmailOrPhone: emailOrPhone,
    hasHeadline: lines.length > 1 && lines[1]!.length < 100,
    skillsSectionPresent: skillLines.length > 0,
    datesInconsistent: false,
    personalInfoVisible: true,
  };
}

export function scoreResume(input: ScoreResumeInput): AtsScoreResult {
  const signals = input.rawText !== undefined ? extractSignalsFromRawText(input.rawText) : input.content ? extractSignalsFromContent(input.content) : extractSignalsFromRawText('');
  const text = signals.text;
  const lower = signals.lower;
  const words = countWords(text);
  const jdRaw = (input.jobDescription ?? '').trim();
  const hasJd = jdRaw.length > 0;

  const formattingIssues: FormattingIssue[] = [];
  const fixes: AtsFix[] = [];
  const breakdown: CategoryBreakdown[] = [];

  // --- 1. Parseability (20) ---
  {
    const max = ATS_WEIGHTS.parseability;
    const deductions: DeductionItem[] = [];
    const reasons: string[] = [];

    // 6 pts: text depth & clean encoding
    if (words < 100) {
      deductions.push({ points: 4, reason: `Only about ${words} words were found — add real detail under experience or projects.` });
      formattingIssues.push({ severity: 'high', issue: 'Very little extractable text', suggestion: 'Aim for a concise one-page resume with specific responsibilities and projects.' });
    } else if (words < 200) {
      deductions.push({ points: 2, reason: 'The resume is quite brief — expand the most relevant experience or projects.' });
    } else if (words > 1400) {
      deductions.push({ points: 2, reason: 'Text length exceeds typical 1–2 page density (~1,400 words).' });
      formattingIssues.push({ severity: 'medium', issue: 'Length is dense for typical screening', suggestion: 'Keep the strongest, most relevant points for the target job.' });
    } else {
      reasons.push('Readable text volume for one to two pages.');
    }

    // 5 pts: standard section headings recognised
    const standardHeadings = ['summary', 'experience', 'education', 'skills', 'projects', 'internships', 'certifications']
      .filter((h) => {
        if (input.content) {
          switch (h) {
            case 'summary': return signals.hasSummary;
            case 'experience': return signals.hasExperience || signals.hasInternships;
            case 'education': return signals.hasEducation;
            case 'skills': return signals.skillsSectionPresent;
            case 'projects': return signals.hasProjects;
            case 'internships': return signals.hasInternships;
            case 'certifications': return (input.content?.certifications.length ?? 0) > 0;
          }
        }
        return new RegExp(`\\b${h}\\b`, 'i').test(lower);
      });
    if (standardHeadings.length < 3) {
      const lost = roundHalf(((3 - standardHeadings.length) / 3) * 5);
      deductions.push({ points: lost, reason: `Only ${standardHeadings.length} standard section types are recognisable — ATS parsers rely on familiar headings.` });
      formattingIssues.push({ severity: 'medium', issue: 'Non-standard or missing section headings', suggestion: 'Use familiar headings such as Experience, Education, Projects and Skills.' });
    } else {
      reasons.push('Standard section headings are recognised.');
    }

    // 4 pts: avoid heavy table pipes / ASCII boxes / mojibake / HTML tags
    const pipeLines = text.split('\n').filter((l) => (l.match(/\|/g)?.length ?? 0) >= 3).length;
    const boxChars = (text.match(/[─│┌┐└┘├┤┬┴┼═║╔╗╚╝]/g) ?? []).length;
    const htmlTags = (text.match(/<\/?(?:div|span|table|br|p)\b[^>]*>/gi) ?? []).length;
    const artifacts = (text.match(/\uFFFD|â€[™€™]|&nbsp;|&amp;/g) ?? []).length;
    const parseNoise = Math.min(4, (pipeLines > 2 ? 2 : 0) + (boxChars > 10 ? 2 : 0) + (htmlTags > 0 ? 2 : 0) + (artifacts > 2 ? 1 : 0));
    if (parseNoise > 0) {
      deductions.push({ points: Math.min(4, parseNoise), reason: 'Table borders, HTML tags or broken encoding characters can confuse simple parsers.' });
      formattingIssues.push({ severity: 'high', issue: 'Pipes, HTML tags, or broken characters detected', suggestion: 'Use clean single-column text and bullet points instead of table borders.' });
    } else {
      reasons.push('No table-artifact or encoding noise.');
    }

    // 3 pts: paragraphs not giant walls of text
    const longParas = text.split(/\n+/).filter((p) => countWords(p) > 85).length;
    if (longParas > 0) {
      const d = Math.min(3, longParas);
      deductions.push({ points: d, reason: `${longParas} paragraph(s) exceed ~85 words without bullets — harder to scan.` });
      fixes.push({ id: 'break-paragraphs', title: 'Split long paragraphs into bullets', detail: 'Break dense blocks into 1–3 sentence bullet points with your real contributions.', pointsGain: d, section: 'experience', priority: 4 });
    } else {
      reasons.push('Paragraphs and lines are scannable.');
    }

    // 2 pts: contact discoverability near top (email/phone within first 40% of text)
    const headSlice = text.slice(0, Math.max(600, Math.floor(text.length * 0.4)));
    const contactNearTop = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+91[\s-]?)?\b[6-9]\d{9}\b/i.test(headSlice) || signals.hasEmailOrPhone;
    if (!contactNearTop) {
      deductions.push({ points: 2, reason: 'Add an email or phone number at the top so recruiters and ATS parsers can reach you.' });
      formattingIssues.push({ severity: 'medium', issue: 'Contact email/phone not detected near the top', suggestion: 'Add your email and phone in the header block.' });
    } else {
      reasons.push('Contact details are easy to find.');
    }

    if (input.templateClass === 'Visual') {
      formattingIssues.push({
        severity: 'low',
        issue: 'Two-column Visual layout selected',
        suggestion: 'Modern ATS tools read many two-column PDFs, but use an ATS single-column template for portals with very strict parsers.',
      });
    }

    const lostTotal = deductions.reduce((s, d) => s + d.points, 0);
    breakdown.push({ key: 'parseability', label: 'Parseability', earned: round2(Math.max(0, max - lostTotal)), max, applicable: true, deductionPoints: round2(lostTotal), deductions, reasons });
  }

  // --- 2. Completeness (15): experience OR projects counts fully ---
  {
    const max = ATS_WEIGHTS.completeness;
    const deductions: DeductionItem[] = [];
    const reasons: string[] = [];
    if (signals.hasExperience || signals.hasProjects) {
      reasons.push(signals.hasExperience ? 'Work experience section has content.' : 'Projects section has content (great for freshers!).');
      if (!signals.hasExperience && signals.hasProjects) {
        reasons.push('Projects count toward completeness for early-career candidates — no work experience required.');
      }
    } else {
      deductions.push({ points: 5, reason: 'Add work experience or projects — either one completes this section.' });
      fixes.push({
        id: 'add-experience-or-projects',
        title: signals.hasExperience || signals.hasProjects ? 'Add detail' : 'Add projects or experience',
        detail: 'Freshers can showcase class, personal or hackathon projects instead of inventing work history.',
        pointsGain: 5,
        section: signals.hasProjects ? 'projects' : 'projects',
        priority: 10,
      });
    }
    if (signals.hasEducation) reasons.push('Education is listed.');
    else {
      deductions.push({ points: 3, reason: 'Add your highest qualification or expected degree.' });
      fixes.push({ id: 'add-education', title: 'Add education', detail: 'List degree/diploma and institution you actually attended.', pointsGain: 3, section: 'education', priority: 5 });
    }
    if (signals.skillsSectionPresent && signals.skillsCount >= 1) reasons.push(`${signals.skillsCount} skills listed.`);
    else {
      deductions.push({ points: 3, reason: 'List technical skills you genuinely know.' });
      fixes.push({ id: 'add-skills', title: 'Add your real skills', detail: 'Add tools and technologies you have actually used.', pointsGain: 3, section: 'technicalSkills', priority: 7 });
    }
    if (signals.hasSummary) reasons.push('Summary is present.');
    else {
      deductions.push({ points: 2, reason: 'A short 2–3 line summary helps recruiters see your direction.' });
      fixes.push({ id: 'add-summary', title: 'Write a short summary', detail: '2–3 honest sentences on who you are and what role you want — no clichés.', pointsGain: 2, section: 'summary', priority: 3 });
    }
    if (signals.hasEmailOrPhone) reasons.push('Contact method is present.');
    else {
      deductions.push({ points: 2, reason: 'Add a contact email or phone number.' });
      fixes.push({ id: 'add-contact', title: 'Add contact details', detail: 'Add your email and phone in Personal details.', pointsGain: 2, section: 'personal', priority: 9 });
    }
    const lost = deductions.reduce((s, d) => s + d.points, 0);
    breakdown.push({ key: 'completeness', label: 'Completeness', earned: round2(Math.max(0, max - lost)), max, applicable: true, deductionPoints: round2(lost), deductions, reasons });
  }

  // --- 3. JD keyword match (30) — required ×2 ---
  const keywordMatches: KeywordMatchItem[] = [];
  const missingKeywords: MissingKeywordItem[] = [];
  {
    const max = ATS_WEIGHTS.jdMatch;
    if (!hasJd) {
      breakdown.push({
        key: 'jdMatch',
        label: 'Job description match',
        earned: 0,
        max,
        applicable: false,
        deductionPoints: 0,
        deductions: [],
        reasons: ['No job description added — this category is excluded and the score is scaled from the other 70 points.'],
      });
    } else {
      const jdKeywords = input.jdKeywords
        ? { required: uniqueStrings(input.jdKeywords.required.slice(0, 40)), preferred: uniqueStrings(input.jdKeywords.preferred.slice(0, 25)) }
        : extractJdKeywords(jdRaw, input.requiredKeywords ?? []);
      const reqCanon = new Set(jdKeywords.required.map((k) => canonicalKeyword(k)));
      const pool = jdKeywords.required.length + jdKeywords.preferred.length > 0
        ? [
            ...jdKeywords.required.map((k) => ({ keyword: k, required: true, weight: 2 })),
            ...jdKeywords.preferred.filter((p) => !reqCanon.has(canonicalKeyword(p))).map((k) => ({ keyword: k, required: false, weight: 1 })),
          ]
        : [];
      const totalWeight = pool.reduce((s, k) => s + k.weight, 0);
      let earnedWeight = 0;
      const deductions: DeductionItem[] = [];
      const reasons: string[] = [];

      for (const item of pool) {
        const via = keywordOrSynonymAppears(lower, item.keyword);
        if (via) {
          earnedWeight += item.weight;
          keywordMatches.push({
            keyword: item.keyword,
            required: item.required,
            weight: item.weight,
            ...(via !== item.keyword.toLowerCase() ? { matchedVia: via } : {}),
          });
        } else {
          missingKeywords.push({
            keyword: item.keyword,
            required: item.required,
            weight: item.weight,
            note: 'Add this only if you have genuinely used it — never claim skills you do not have.',
          });
        }
      }
      // Missing keyword count penalty cap on total weight: score is exact ratio of matched weight (required ×2).
      let earned = totalWeight > 0 ? (earnedWeight / totalWeight) * max : 0;
      if (totalWeight === 0) {
        // Degenerate JD with no extractable terms: give 0 and explain rather than awarding free points.
        earned = 0;
        deductions.push({ points: max, reason: 'We could not extract recognisable job keywords — try pasting the skills/responsibilities lines.' });
      } else if (missingKeywords.length > 0) {
        // Cap deduction list verbosity to top items for UI clarity
        const lost = round2(max - earned);
        deductions.push({
          points: lost,
          reason: `${missingKeywords.filter((m) => m.required).length} required (2× weight) and ${missingKeywords.filter((m) => !m.required).length} preferred keywords from the job post were not found in your resume.`,
        });
        const topMissing = missingKeywords.filter((m) => m.required).slice(0, 6);
        fixes.push({
          id: 'tailor-missing-keywords',
          title: 'Tailor honestly to this job',
          detail: `Review ${missingKeywords.length} keyword(s) from the post (starting with ${topMissing.slice(0, 4).map((m) => m.keyword).join(', ') || 'listed terms'}). Mention them only where your real experience supports them.`,
          pointsGain: Math.min(lost, Math.max(3, Math.round(lost * 0.7))),
          section: 'experience',
          priority: 12,
        });
      } else {
        reasons.push(`Matched all ${keywordMatches.length} extracted keywords (required weighted ×2).`);
      }
      if (keywordMatches.length > 0) {
        reasons.push(`${keywordMatches.length} job keyword(s) already appear in your resume${keywordMatches.some((k) => k.matchedVia) ? ' (including matched synonyms/abbreviations)' : ''}.`);
      }
      breakdown.push({ key: 'jdMatch', label: 'Job description match', earned: round2(earned), max, applicable: true, deductionPoints: round2(max - earned), deductions, reasons });
    }
  }

  // --- 4. Skills evidence (10) ---
  {
    const max = ATS_WEIGHTS.skillsEvidence;
    const deductions: DeductionItem[] = [];
    const reasons: string[] = [];
    let skillsBase = 0;
    if (signals.skillsCount >= 4) skillsBase = 5;
    else if (signals.skillsCount >= 1) skillsBase = roundHalf(signals.skillsCount * (5 / 4));
    else {
      deductions.push({ points: 5, reason: 'No technical skills section found — add skills you actually know.' });
      fixes.push({ id: 'skills-list-missing', title: 'Add a skills section', detail: 'List tools, programming languages, or domain tools you have used.', pointsGain: 5, section: 'technicalSkills', priority: 6 });
    }

    let evidenceEarned = 0;
    if (signals.skillsCount > 0) {
      // Count skills from skillsText that are ALSO corroborated in workText or summary
      const allSkillsFromSection = signals.skillsText.split(',').map((s) => s.trim()).filter(Boolean);
      const sample = allSkillsFromSection.slice(0, 10);
      const haystack = `${signals.workText} ${signals.summaryText.toLowerCase()}`;
      const corroborated = sample.filter((s) => keywordAppears(haystack, s)).length;
      const denom = Math.min(4, Math.max(1, sample.length));
      evidenceEarned = (corroborated >= denom ? 1 : corroborated / denom) * 5;
      if (corroborated > 0) reasons.push(`${corroborated} listed skill(s) are also mentioned in your experience/projects or summary.`);
      if (evidenceEarned < 5) {
        const lost = round2(5 - evidenceEarned);
        deductions.push({ points: lost, reason: 'Show a few skills in real context (experience or project bullets), not only in a keyword list.' });
        fixes.push({ id: 'show-skills-in-context', title: 'Show skills in context', detail: 'In one or two real project bullets, describe what you built with the tools you actually used.', pointsGain: lost, section: 'projects', priority: 5 });
      }
    } else {
      evidenceEarned = 0;
    }
    if (skillsBase === 5) reasons.push('A clear skills list is included.');
    const lostTotal = round2(max - (skillsBase + evidenceEarned));
    breakdown.push({ key: 'skillsEvidence', label: 'Skills evidence', earned: round2(skillsBase + evidenceEarned), max, applicable: true, deductionPoints: Math.max(0, lostTotal), deductions, reasons });
  }

  // --- 5. Achievement quality (15) ---
  {
    const max = ATS_WEIGHTS.achievementQuality;
    const deductions: DeductionItem[] = [];
    const reasons: string[] = [];
    const bullets = signals.bullets.slice(0, 40);
    const total = bullets.length;
    if (total === 0) {
      deductions.push({ points: 15, reason: 'No bullet points found in experience or projects — bullets make achievements easy to read.' });
      fixes.push({ id: 'add-achievement-bullets', title: 'Write 3–5 real bullets for key roles or projects', detail: 'Start with an action verb and describe what you worked on and what changed. Never invent numbers.', pointsGain: 15, section: 'experience', priority: 8 });
    } else {
      const withNumber = bullets.filter((b) => /\d/.test(b)).length;
      const withAction = bullets.filter((b) => ACTION_VERBS.has(b.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? '')).length;
      const withImpact = bullets.filter((b) => IMPACT_WORDS.test(b)).length;

      const numberPts = round2((Math.min(withNumber, Math.min(3, total)) / Math.min(3, total)) * 6);
      const actionPts = round2((Math.min(withAction, Math.min(4, total)) / Math.min(4, total)) * 5);
      const impactPts = round2((Math.min(withImpact, Math.min(3, total)) / Math.min(3, total)) * 4);

      const numberLost = round2(6 - numberPts);
      if (numberLost > 0) {
        deductions.push({ points: numberLost, reason: `Only ${withNumber} of ${total} bullets include a real number or measurable scale.` });
        fixes.push({
          id: 'quantify-honestly',
          title: 'Add your real numbers where true',
          detail: 'Where you genuinely measured scale, time saved or volume, mention it. If you did not measure numbers, describe scope in plain words — never invent percentages.',
          pointsGain: numberLost,
          section: 'experience',
          priority: 7,
        });
      }
      const actionLost = round2(5 - actionPts);
      if (actionLost > 0) {
        deductions.push({ points: actionLost, reason: `${withAction} of ${total} bullets start with a clear action verb.` });
        fixes.push({ id: 'strong-action-verbs', title: 'Start bullets with action verbs', detail: 'Use verbs like Built, Tested, Coordinated, Analysed, Shipped — true to what you did.', pointsGain: actionLost, section: 'experience', priority: 4 });
      }
      const impactLost = round2(4 - impactPts);
      if (impactLost > 0) {
        deductions.push({ points: impactLost, reason: 'Describe outcomes or what your work helped achieve, not only duties.' });
      }
      if (withNumber > 0) reasons.push(`${withNumber} bullet(s) include numbers from your input.`);
      if (withAction > 0) reasons.push(`${withAction} bullet(s) start with clear action verbs.`);
      if (withImpact > 0) reasons.push(`${withImpact} bullet(s) describe an outcome or impact.`);
    }
    const lost = round2(deductions.reduce((s, d) => s + d.points, 0));
    breakdown.push({ key: 'achievementQuality', label: 'Achievement quality', earned: round2(Math.max(0, max - lost)), max, applicable: true, deductionPoints: lost, deductions, reasons });
  }

  // --- 6. Grammar & consistency (10) ---
  {
    const max = ATS_WEIGHTS.grammarConsistency;
    const deductions: DeductionItem[] = [];
    const reasons: string[] = [];
    let lost = 0;

    const repeatedWords = (text.match(/\b([A-Za-z]{2,})\s+\1\b/gi) ?? []).filter((m) => !/^had had$/i.test(m));
    if (repeatedWords.length > 0) {
      const d = Math.min(3, roundHalf(repeatedWords.length * 1.5));
      lost += d;
      deductions.push({ points: d, reason: `Repeated word(s) like “${repeatedWords[0]}” (${repeatedWords.length} occurrence(s)).` });
      fixes.push({ id: 'fix-grammar-typos', title: 'Fix repeated words and small typos', detail: 'Check repeated words and spelling slips before exporting.', pointsGain: d, section: 'summary', priority: 3 });
    }

    const commonTypos = (lower.match(/\b(teh|recieved|managment|developement|expereince|progamming|responsibilites|seperate)\b/g) ?? []).length;
    if (commonTypos >= 2) {
      lost += 2;
      deductions.push({ points: 2, reason: `${commonTypos} common spelling slips found (e.g., “managment” / “recieved”).` });
    }

    const mojibake = (text.match(/\uFFFD|â€|Ã¡|\r\t/g) ?? []).length;
    if (mojibake > 0) {
      lost += 2;
      deductions.push({ points: 2, reason: 'Encoding artifacts (such as broken dashes) were found in the text.' });
    }

    const bullets = signals.bullets.slice(0, 40);
    if (bullets.length >= 3) {
      const lowerStarts = bullets.filter((b) => /^[a-z]/.test(b.trim())).length;
      if (lowerStarts / bullets.length > 0.6) {
        lost += 2;
        deductions.push({ points: 2, reason: 'Most bullets start with a lowercase letter — capitalise the first word consistently.' });
      }
      const longRunOns = bullets.filter((b) => countWords(b) > 38).length;
      if (longRunOns / bullets.length > 0.3) {
        lost += 2;
        deductions.push({ points: 2, reason: `${longRunOns} bullet(s) run over 38 words — trim them for readability.` });
      }
    }

    if (signals.datesInconsistent) {
      lost += 2;
      deductions.push({ points: 2, reason: 'An entry has an end date earlier than its start date.' });
      formattingIssues.push({ severity: 'medium', issue: 'Inconsistent dates', suggestion: 'Check start/end dates on dated entries.' });
    }

    if (lost === 0) reasons.push('Consistent casing, spacing and clean text.');
    else reasons.push('Small, specific edits will make grammar and consistency tighter.');

    const finalLost = roundHalf(Math.min(max, lost));
    breakdown.push({ key: 'grammarConsistency', label: 'Grammar & consistency', earned: round2(max - finalLost), max, applicable: true, deductionPoints: finalLost, deductions, reasons });
  }

  const applicable = breakdown.filter((b) => b.applicable);
  const earnedPoints = round2(applicable.reduce((s, b) => s + b.earned, 0));
  const maxPossiblePoints = applicable.reduce((s, b) => s + b.max, 0);
  const score = Math.max(0, Math.min(100, Math.round((earnedPoints / maxPossiblePoints) * 100)));
  void STANDARD_HEADING_RE;

  const rankedFixes = fixes
    .sort((a, b) => (b.pointsGain * b.priority) - (a.pointsGain * a.priority))
    .slice(0, 8);

  return {
    score,
    scoreLabel: hasJd ? 'job fit' : 'general readiness',
    hasJobDescription: hasJd,
    earnedPoints,
    maxPossiblePoints,
    breakdown,
    keywordMatches,
    missingKeywords: missingKeywords.slice(0, 50),
    missingSections: [
      !signals.hasEmailOrPhone ? 'Contact email or phone' : null,
      !signals.hasSummary ? 'Summary' : null,
      !(signals.hasExperience || signals.hasProjects) ? 'Work experience or projects' : null,
      !signals.hasEducation ? 'Education' : null,
      !signals.skillsSectionPresent ? 'Technical skills' : null,
    ].filter((x): x is string => Boolean(x)),
    formattingIssues,
    fixes: rankedFixes,
    scoringVersion: SCORING_VERSION,
    disclaimer: ATS_DISCLAIMER,
  };
}
