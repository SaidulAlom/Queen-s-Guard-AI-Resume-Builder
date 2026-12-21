import 'server-only';
import zlib from 'node:zlib';
import { getDocumentProxy, extractText } from 'unpdf';
import mammoth from 'mammoth';
import type { ResumeContent } from '@/features/resume/schema';
import { createEmptyResumeContent, newExperienceItem, newEducationItem, newProjectItem } from '@/features/resume/schema';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB = 5,242,880 bytes (DB CHECK limit)
export const MAX_UPLOAD_PAGES = 10;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 60 * 1024 * 1024;

export const MIME_PDF = 'application/pdf';
export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface ZipEntryMeta {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

export interface ZipInspection {
  entries: ZipEntryMeta[];
  hasWordDocument: boolean;
  totalUncompressedBytes: number;
}

// Pure-JS ZIP central directory reader: detects real DOCX archives and zip bombs without extra dependencies.
export function inspectZipArchive(buf: Buffer): ZipInspection {
  const minEocd = 22;
  if (buf.length < minEocd) throw new Error('ZIP_TOO_SMALL');
  const startSearch = Math.max(0, buf.length - 65_557);
  let eocdOffset = -1;
  for (let i = buf.length - minEocd; i >= startSearch; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP_EOCD_NOT_FOUND');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (totalEntries > 10_000) throw new Error('ZIP_TOO_MANY_ENTRIES');
  if (cdOffset + cdSize > buf.length) throw new Error('ZIP_DIRECTORY_OUT_OF_BOUNDS');

  const entries: ZipEntryMeta[] = [];
  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP_BAD_CENTRAL_HEADER');
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);
    if (cursor + 46 + nameLen > buf.length) throw new Error('ZIP_NAME_OUT_OF_BOUNDS');
    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) throw new Error('ZIP_UNCOMPRESSED_TOO_LARGE');
    entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  const hasWordDocument = entries.some((e) => e.name === 'word/document.xml');
  return { entries, hasWordDocument, totalUncompressedBytes };
}

export function readZipTextEntry(buf: Buffer, inspection: ZipInspection, targetName: string): string | null {
  const entry = inspection.entries.find((e) => e.name === targetName);
  if (!entry) return null;
  if (entry.localHeaderOffset + 30 > buf.length) throw new Error('ZIP_LOCAL_HEADER_INVALID');
  if (buf.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) throw new Error('ZIP_LOCAL_SIG_INVALID');
  const nameLen = buf.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLen = buf.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;
  if (dataStart + entry.compressedSize > buf.length) throw new Error('ZIP_DATA_OUT_OF_BOUNDS');
  const raw = buf.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.compressionMethod === 0) return raw.toString('utf8');
  if (entry.compressionMethod === 8) return zlib.inflateRawSync(raw, { maxOutputLength: 40 * 1024 * 1024 }).toString('utf8');
  throw new Error('ZIP_UNSUPPORTED_COMPRESSION');
}

export interface ImportExtractionResult {
  kind: 'pdf' | 'docx';
  mime: string;
  pages: number;
  pagesEstimated: boolean;
  text: string;
  method: string;
}

export function validateUploadBuffer(fileName: string, declaredMime: string, buf: Buffer): { kind: 'pdf' | 'docx'; mime: string } {
  if (buf.byteLength === 0) throw new Error('EMPTY_FILE');
  if (buf.byteLength > MAX_UPLOAD_BYTES) throw new Error('FILE_TOO_LARGE');
  const lowerName = fileName.toLowerCase();
  const isPdfMagic = buf.subarray(0, 5).toString('ascii') === '%PDF-';
  const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07) && (buf[3] === 0x04 || buf[3] === 0x06 || buf[3] === 0x08);

  if (isPdfMagic && lowerName.endsWith('.pdf') && declaredMime === MIME_PDF) {
    return { kind: 'pdf', mime: MIME_PDF };
  }
  if (isZipMagic && lowerName.endsWith('.docx') && (declaredMime === MIME_DOCX || declaredMime === 'application/zip')) {
    const zip = inspectZipArchive(buf);
    if (!zip.hasWordDocument) throw new Error('NOT_REAL_DOCX');
    return { kind: 'docx', mime: MIME_DOCX };
  }
  if (!isPdfMagic && !isZipMagic) throw new Error('BAD_MAGIC_BYTES');
  if (isPdfMagic) throw new Error('MIME_OR_EXTENSION_MISMATCH_PDF');
  throw new Error('MIME_OR_EXTENSION_MISMATCH_DOCX');
}

export async function extractResumeUploadText(fileName: string, declaredMime: string, buf: Buffer): Promise<ImportExtractionResult> {
  const { kind, mime } = validateUploadBuffer(fileName, declaredMime, buf);
  if (kind === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const pages = pdf.numPages;
    if (pages > MAX_UPLOAD_PAGES) {
      await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
      throw new Error('TOO_MANY_PAGES');
    }
    try {
      const extracted = await extractText(pdf, { mergePages: true });
      const text = (Array.isArray(extracted.text) ? extracted.text.join('\n\n') : String(extracted.text ?? '')).trim().slice(0, 120_000);
      return { kind, mime, pages, pagesEstimated: false, text, method: 'unpdf' };
    } finally {
      await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
    }
  }
  const zip = inspectZipArchive(buf);
  const xml = readZipTextEntry(buf, zip, 'word/document.xml') ?? '';
  const renderedBreaks = (xml.match(/<w:lastRenderedPageBreak\b/g) ?? []).length;
  const explicitBreaks = (xml.match(/<w:br\b[^>]*w:type="page"/g) ?? []).length;
  const explicitTotal = Math.max(renderedBreaks, explicitBreaks);
  const raw = await mammoth.extractRawText({ buffer: buf });
  const text = raw.value.replace(/\r\n/g, '\n').trim().slice(0, 120_000);
  const estimatedFromWords = Math.max(1, Math.ceil(text.split(/\s+/).filter(Boolean).length / 480));
  const pages = Math.max(explicitTotal + 1, estimatedFromWords);
  if (explicitTotal + 1 > MAX_UPLOAD_PAGES || estimatedFromWords > MAX_UPLOAD_PAGES + 2) {
    throw new Error('TOO_MANY_PAGES');
  }
  return {
    kind,
    mime,
    pages: Math.min(pages, MAX_UPLOAD_PAGES),
    pagesEstimated: explicitTotal + 1 <= estimatedFromWords,
    text,
    method: 'mammoth',
  };
}

const DATE_LIKE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|20\d{2}|19\d{2})(?:\s+\d{2,4})?\b/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+91[\s-]?)?[6-9]\d{9}\b/;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+|(?:linkedin\.com\/in\/|github\.com\/)[^\s]+/gi;

const SECTION_HEADING_PATTERNS: Array<{ field: string; regex: RegExp }> = [
  { field: 'summary', regex: /^(?:professional\s+|career\s+)?(?:summary|profile|objective|about(?:\s+me)?|overview)\s*:?$/i },
  { field: 'experience', regex: /^(?:work\s+|professional\s+)?(?:experience|employment|work history)\s*:?$/i },
  { field: 'education', regex: /^(?:education(?:al)?(?:\s+qualifications?)?|academic(?:s|\s+background))\s*:?$/i },
  { field: 'projects', regex: /^(?:projects?|academic\s+projects?|personal\s+projects?)\s*:?$/i },
  { field: 'skills', regex: /^(?:technical\s+skills|skills(?:\s*&\s*tools)?|core\s+competenc(?:y|ies)|skills?\s+summary)\s*:?$/i },
  { field: 'softSkills', regex: /^(?:soft\s+skills|interpersonal\s+skills)\s*:?$/i },
  { field: 'internships', regex: /^internships?(?:\s+experience)?\s*:?$/i },
  { field: 'certifications', regex: /^(?:certifications?|courses|training|licen[cs]es)\s*:?$/i },
  { field: 'achievements', regex: /^(?:achievements?|awards?(?:\s*&\s*honou?rs)?|honou?rs)\s*:?$/i },
  { field: 'languages', regex: /^languages?(?:\s+known)?\s*:?$/i },
  { field: 'publications', regex: /^publications?$/i },
  { field: 'volunteer', regex: /^(?:volunteer(?:ing)?(?:\s+experience)?|community\s+service)\s*:?$/i },
];

function looksLikeHeading(line: string): string | null {
  const clean = line.replace(/[|•]+/g, '').trim();
  if (!clean || clean.length > 52) return null;
  const found = SECTION_HEADING_PATTERNS.find((s) => s.regex.test(clean));
  return found ? found.field : null;
}

function isBulletLine(line: string): boolean {
  return /^(?:[•●▪○◦*-]|\d+[.)])\s+/.test(line.trim());
}

function cleanBullet(line: string): string {
  return line.replace(/^(?:[•●▪○◦*-]|\d+[.)])\s+/, '').trim();
}

/**
 * Deterministic, rule-based draft parser. Never invents employers, dates, degrees or metrics:
 * every field it fills comes from lines present in the uploaded document and must be reviewed side-by-side.
 */
export function buildRuleBasedDraft(text: string): { content: ResumeContent; summaryOfFindings: string[] } {
  const content = createEmptyResumeContent('general');
  const lines = text
    .replace(/\u0000/g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const findings: string[] = [];
  const fullText = lines.join('\n');
  const emailMatch = fullText.match(EMAIL_RE);
  if (emailMatch) content.personal.email = emailMatch[0];
  const phoneMatch = fullText.match(PHONE_RE);
  if (phoneMatch) content.personal.phone = phoneMatch[0];
  const urls = fullText.match(URL_RE) ?? [];
  for (const rawUrl of urls) {
    const u = rawUrl.replace(/[),.]+$/g, '');
    if (u.toLowerCase().includes('linkedin.com')) content.personal.linkedin = u.startsWith('http') ? u : `https://${u}`;
    else if (u.toLowerCase().includes('github.com')) content.personal.github = u.startsWith('http') ? u : `https://${u}`;
    else if (!content.personal.website) content.personal.website = u.startsWith('http') ? u : `https://${u}`;
  }

  // Header block: lines before first recognised section heading.
  const buckets: Record<string, string[]> = { header: [] };
  let current = 'header';
  for (const line of lines) {
    const heading = looksLikeHeading(line);
    if (heading) {
      current = heading;
      buckets[current] = buckets[current] ?? [];
      continue;
    }
    (buckets[current] = buckets[current] ?? []).push(line);
  }

  const headerLines = (buckets.header ?? []).filter((l) => !EMAIL_RE.test(l) && !PHONE_RE.test(l) && !URL_RE.test(l));
  const headerFiltered = (buckets.header ?? []).filter((l) => headerLines.includes(l) || !EMAIL_RE.test(l) && !PHONE_RE.test(l) && !URL_RE.test(l));
  // Name: first short non-contact line without digits-only dates.
  const nameCandidate = headerFiltered.find((l) => l.length <= 60 && !DATE_LIKE.test(l));
  if (nameCandidate) content.personal.fullName = nameCandidate.replace(/^Name\s*:\s*/i, '').slice(0, 120);
  const headlineCandidate = headerLines.filter((l) => l !== nameCandidate && l.length < 110 && !/^[•*-]/.test(l))[0];
  if (headlineCandidate && !SECTION_HEADING_PATTERNS.some((s) => s.regex.test(headlineCandidate))) {
    content.personal.headline = headlineCandidate;
  }
  void headerLines;

  if (buckets.summary?.length) {
    content.summary = buckets.summary.join(' ').slice(0, 2400);
  }

  const parseWorkLike = (linesIn: string[], mode: 'experience' | 'internships' | 'volunteer') => {
    const target = content[mode];
    for (const raw of linesIn) {
      if (isBulletLine(raw)) {
        if (target.length === 0) {
          const item = newExperienceItem();
          target.push(item);
        }
        target[target.length - 1]!.bullets.push(cleanBullet(raw));
      } else {
        const parts = raw.split(/\s*[|—–]\s*|\s{2,}/).map((p) => p.trim()).filter(Boolean);
        const item = newExperienceItem();
        item.role = (parts[0] ?? '').slice(0, 160);
        item.company = (parts[1] ?? '').replace(DATE_LIKE.source, '').trim().slice(0, 180);
        const dates = raw.match(new RegExp(`${DATE_LIKE.source}(?:\\s*[-–—to]+\\s*(?:Present|Current|${DATE_LIKE.source}))?`, 'gi'));
        if (dates && dates[0]) {
          const dp = dates[0].split(/\s*[-–—]\s*|\s+to\s+/i);
          item.startDate = (dp[0] ?? '').trim();
          item.endDate = (dp[1] ?? '').trim();
          if (/present|current/i.test(dates[0])) item.current = true;
        }
        // Clean role/company fields from trailing dates captured in the same string
        item.role = item.role.replace(/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{2,4}.*$/i, '').trim().slice(0, 160);
        item.bullets = [];
        target.push(item);
      }
    }
    content[mode] = target.filter((t) => t.role || t.company || t.bullets.some(Boolean));
  };
  parseWorkLike(buckets.experience ?? [], 'experience');
  parseWorkLike(buckets.internships ?? [], 'internships');
  parseWorkLike(buckets.volunteer ?? [], 'volunteer');

  for (const raw of buckets.projects ?? []) {
    if (isBulletLine(raw)) {
      if (!content.projects.length) content.projects.push(newProjectItem());
      content.projects[content.projects.length - 1]!.bullets.push(cleanBullet(raw));
    } else {
      const item = newProjectItem();
      const [namePart, techPart] = raw.split(/\s*[|—–]\s*/);
      item.name = (namePart ?? '').slice(0, 180);
      item.techStack = (techPart ?? '').replace(DATE_LIKE.source, '').trim().slice(0, 220);
      item.bullets = [];
      content.projects.push(item);
    }
  }
  content.projects = content.projects.filter((p) => p.name || p.techStack || p.bullets.some(Boolean));

  for (const raw of buckets.education ?? []) {
    if (isBulletLine(raw)) {
      if (!content.education.length) content.education.push(newEducationItem());
      content.education[content.education.length - 1]!.bullets.push(cleanBullet(raw));
    } else {
      const item = newEducationItem();
      const parts = raw.split(/\s*[|—–]\s*|\s*\/\s*/).map((s) => s.trim());
      item.degree = (parts[0] ?? '').replace(/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s*\d{0,4}.*$/i, '').trim().slice(0, 180);
      if (parts[1]) item.institution = parts[1].slice(0, 200);
      const gradeMatch = raw.match(/(?:CGPA|GPA|Percentage|Score|Grade)?\s*[:]?\s*(\d{1,2}(?:\.\d{1,2})?\s*(?:\/\s*10|\/\s*4|%))/i);
      if (gradeMatch) item.grade = gradeMatch[0].trim();
      const yrs = raw.match(/\b(?:19|20)\d{2}\b/g);
      if (yrs?.length) {
        item.startDate = yrs[0]!;
        item.endDate = yrs[yrs.length - 1]!;
      }
      content.education.push(item);
    }
  }
  content.education = content.education.filter((e) => e.degree || e.institution);

  const extractTags = (linesIn: string[]): string[] => {
    const out: string[] = [];
    for (const line of linesIn) {
      for (const part of line.replace(/^[^:]+:\s*/, '').split(/[,•|;]/)) {
        const v = part.trim().replace(/^-\s*/, '');
        if (v && v.length <= 60 && !looksLikeHeading(v)) out.push(v);
      }
    }
    return [...new Set(out)].slice(0, 80);
  };
  content.technicalSkills = extractTags(buckets.skills ?? []);
  content.softSkills = extractTags(buckets.softSkills ?? []);

  content.certifications = (buckets.certifications ?? []).map((l) => {
    const clean = cleanBullet(l);
    const [name, rest] = clean.split(/\s+by\s+|,\s+(?=[A-Z])/);
    return { id: crypto.randomUUID(), name: (name ?? clean).slice(0, 200), issuer: (rest ?? '').slice(0, 180), date: (clean.match(/\b20\d{2}\b/)?.[0] ?? ''), url: '', credentialId: '' };
  });

  content.achievements = (buckets.achievements ?? []).map((l) => {
    const clean = cleanBullet(l);
    return { id: crypto.randomUUID(), title: clean.slice(0, 200), date: clean.match(/\b20\d{2}\b/)?.[0] ?? '', description: '' };
  });
  content.languages = (buckets.languages ?? []).flatMap((l) => l.split(/[,/]/)).map((l) => l.trim()).filter((l) => l && l.length < 50).map((l) => ({ id: crypto.randomUUID(), name: l.split(' - ')[0] ?? l, proficiency: l.includes(' - ') ? (l.split(' - ')[1] ?? '') : '' }));
  content.publications = (buckets.publications ?? []).map((l) => ({ id: crypto.randomUUID(), title: cleanBullet(l).slice(0, 240), publisher: '', date: '', url: '', summary: '' }));

  // Flow inference — projects-first for freshers with projects and little/no work experience.
  if (content.experience.length === 0 && content.projects.length > 0) {
    content.sectionOrder = ['summary', 'education', 'projects', 'technicalSkills', 'internships', 'certifications', 'achievements', 'languages', 'softSkills', 'publications', 'experience', 'volunteer'];
  }

  if (content.personal.fullName) findings.push('Personal name from the document header');
  if (content.experience.length) findings.push(`${content.experience.length} work experience block(s)`);
  if (content.education.length) findings.push(`${content.education.length} education block(s)`);
  if (content.projects.length) findings.push(`${content.projects.length} project block(s)`);
  if (content.technicalSkills.length) findings.push(`${content.technicalSkills.length} skill tags`);
  findings.push('Rule-based extraction only — compare the original text on the left before applying anything.');

  return { content, summaryOfFindings: findings };
}
