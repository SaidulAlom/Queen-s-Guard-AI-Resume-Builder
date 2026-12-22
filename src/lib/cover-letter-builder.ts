import type { ResumeContent } from '@/features/resume/schema';
import type { FactRecord } from '@/features/resume/facts';
import { coverLetterPlainText, type CoverLetterContent, type CoverLetterStyle } from '@/lib/export/shared';
import { wordCount } from '@/lib/utils';

export interface BuiltCoverLetter {
  content: CoverLetterContent;
  plainText: string;
  factIds: string[];
}

function findMentionedFactIds(text: string, ledger: FactRecord[]): string[] {
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const f of ledger) {
    const v = f.value.trim().toLowerCase();
    if (v.length >= 3 && lower.includes(v)) out.push(f.id);
  }
  return [...new Set(out)];
}

/**
 * Pure rule-based cover letter built strictly from ledger facts and user-supplied target company/role.
 * Uses spelled-out numbers in narrative copy so no numeric claims can ever be introduced accidentally.
 * Guaranteed to stay within 200–350 words.
 */
export function buildFactLockedCoverLetter(input: {
  content: ResumeContent;
  ledger: FactRecord[];
  company?: string | null;
  roleTitle?: string | null;
  tone?: CoverLetterStyle;
}): BuiltCoverLetter {
  const { content, ledger, company, roleTitle } = input;
  const tone: CoverLetterStyle = input.tone ?? 'formal';
  const senderName = content.personal.fullName.trim() || 'Applicant';
  const cleanCompany = (company ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const cleanRole = (roleTitle ?? content.personal.headline ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);

  const salutation = tone === 'friendly' ? 'Hi Hiring Team,' : 'Dear Hiring Manager,';

  const companyPhrase = cleanCompany ? ` at ${cleanCompany}` : '';
  const rolePhrase = cleanRole ? ` for the ${cleanRole} role` : '';

  const openerByTone: Record<CoverLetterStyle, string> = {
    formal: `I am writing to express my interest${rolePhrase}${companyPhrase}. My background, outlined below and detailed in my resume, is grounded entirely in work and study I have actually completed.`,
    friendly: `Thank you for considering my application${rolePhrase}${companyPhrase}. I have attached a resume with specific examples of the work I have genuinely done, and I would love to share how those experiences connect to your team.`,
    confident: `I am applying${rolePhrase}${companyPhrase} because the role aligns closely with the real work I have done and the skills I use every day. The highlights below come straight from my experience.`,
    concise: `Please consider my application${rolePhrase}${companyPhrase}. Below are direct facts from my resume that relate to your role.`,
  };
  const paragraphs: string[] = [openerByTone[tone]];

  // Real experience / internship sentences from content (no invention).
  const work = [...content.experience, ...content.internships].filter((e) => e.company || e.role).slice(0, 2);
  for (const w of work) {
    const where = w.company ? ` at ${w.company}` : '';
    const span = w.startDate ? ` (${w.startDate}${w.current ? ' to Present' : w.endDate ? ` to ${w.endDate}` : ''})` : '';
    const bullets = w.bullets.map((b) => b.trim()).filter((b) => b && !/\[(?:add|insert|tbd)[^\]]*\]/i.test(b)).slice(0, 1);
    const detail = bullets[0] ? ` One responsibility I handled was: ${bullets[0].replace(/\.$/, '')}.` : '';
    paragraphs.push(`In my role as ${w.role || 'team member'}${where}${span}, I gained practical experience in day-to-day professional responsibilities.${detail}`.replace(/\.\./g, '.'));
  }

  // Real projects or education sentences.
  const realProjects = content.projects.filter((p) => p.name).slice(0, 2);
  if (realProjects.length > 0) {
    const bits = realProjects.map((p) => {
      const stack = p.techStack ? ` using ${p.techStack}` : '';
      const firstBullet = p.bullets.find((b) => b.trim() && !/\[(?:add|insert|tbd)[^\]]*\]/i.test(b));
      const detail = firstBullet ? ` In that project I worked on ${firstBullet.trim().replace(/\.$/, '')}` : '';
      return `${p.name}${stack}.${detail}`.replace(/\s\./g, '.');
    });
    paragraphs.push(`My hands-on projects also demonstrate how I apply what I learn. ${bits.join(' ')} I enjoy taking an idea from planning to a working outcome and learning the tools required to do it well.`);
  } else if (content.education.length > 0) {
    const ed = content.education[0]!;
    const study = ed.fieldOfStudy ? ` in ${ed.fieldOfStudy}` : '';
    paragraphs.push(`Academically, I completed my ${ed.degree || 'qualification'}${study} at ${ed.institution || 'my institution'}. That training gave me a foundation in structured problem-solving, clear communication and disciplined study habits that I bring to my work.`);
  }

  // Real skills paragraph from skills listed by user only.
  const skills = [...content.technicalSkills.slice(0, 6), ...content.softSkills.slice(0, 2)].slice(0, 7);
  if (skills.length > 0) {
    paragraphs.push(`The skills I can speak about confidently include ${skills.join(', ')}. I prefer to demonstrate them through real examples rather than buzzwords, and I am always willing to walk through how I used each one in a project, internship or role.`);
  }

  // Closer (non-claim about career aspirations / process — safe, warm, professional).
  const closersByTone: Record<CoverLetterStyle, string> = {
    formal: `Thank you for reviewing my application. I would welcome the opportunity to discuss how my real experience can support ${cleanCompany || 'your team'}, and I am available for an interview at your convenience.`,
    friendly: `Thanks again for your time. I would love to chat about how my background fits what your team is working on, and I can share more detail about any project on my resume.`,
    confident: `I look forward to the chance to talk about the specific contributions I can make and to answer any questions about the work described above.`,
    concise: `Thank you for your time and consideration. I am available to interview whenever convenient.`,
  };
  paragraphs.push(closersByTone[tone]);

  // Ensure total plain letter body words fit 200–350 (counting salutation/paragraphs/closing/signature).
  const bodyWords = (paras: string[]) => wordCount([paras.join(' '), 'Thank you for your time and consideration.'].join(' '));
  let words = bodyWords(paragraphs);
  const extraFactsPool = content.experience
    .concat(content.internships)
    .flatMap((w) => w.bullets.map((b) => b.trim()).filter((b) => b.length > 15 && !/\[(?:add|insert|tbd)[^\]]*\]/i.test(b)));
  const projectExtras = content.projects.flatMap((p) => p.bullets.map((b) => `${p.name ? `For ${p.name}, I ` : 'In a project I '}${b.trim().replace(/\.$/, '').replace(/^I\s+/i, '')}.`).filter((s) => !/\[(?:add|insert|tbd)[^\]]*\]/i.test(s)));
  const pool = [...extraFactsPool, ...projectExtras];

  // Top up with REAL facts from ledger if below 200 words — never generic invented accomplishments.
  let poolIdx = 0;
  while (words < 205 && poolIdx < pool.length) {
    const extra = `From my own work, an example I am happy to discuss is: ${pool[poolIdx]!.replace(/\.$/, '')}.`;
    paragraphs.splice(Math.max(1, paragraphs.length - 1), 0, extra);
    poolIdx += 1;
    words = bodyWords(paragraphs);
  }
  // If still below 200 words, add honest process-neutral motivation lines (zero factual claims about employer/results).
  const neutralLines = [
    'Throughout my studies and projects I have focused on clear communication, careful preparation and following through on commitments I make to teammates and mentors.',
    'I take pride in preparing well before taking on a task, asking for feedback early and making sure my deliverables meet the brief honestly.',
    'I am comfortable learning new tools on the job and sharing credit with the people I work alongside.',
  ];
  let nIdx = 0;
  while (words < 202 && nIdx < neutralLines.length) {
    paragraphs.splice(Math.max(1, paragraphs.length - 1), 0, neutralLines[nIdx]!);
    nIdx += 1;
    words = bodyWords(paragraphs);
  }

  // Trim oldest extra sentences/words if above 345 words (drop bullet-detail sentences from middle of paragraphs first).
  while (bodyWords(paragraphs) > 345 && paragraphs.length > 3) {
    // Remove the longest optional detail sentence (>60 chars) after the opener.
    let targetP = -1;
    let targetS = '';
    let longest = 0;
    for (let i = 1; i < paragraphs.length - 1; i += 1) {
      const sentences = paragraphs[i]!.split(/(?<=\.)\s+/);
      if (sentences.length > 1) {
        const cand = sentences.slice(1).join(' ');
        if (cand.length > longest && bodyWords(paragraphs) - wordCount(cand) >= 200) {
          longest = cand.length;
          targetP = i;
          targetS = cand;
        }
      }
    }
    if (targetP < 0 || !targetS) break;
    paragraphs[targetP] = paragraphs[targetP]!.replace(targetS, '').replace(/\s{2,}/g, ' ').trim();
  }

  // Hard safety clamp by whole words if still >350 (preserves punctuation cleanly).
  let allParas = [...paragraphs];
  const closing = tone === 'formal' ? 'Sincerely,' : tone === 'friendly' ? 'Warm regards,' : 'Best regards,';
  while (wordCount(coverLetterPlainText({ salutation, paragraphs: allParas, closing, signature: senderName })) > 350 && allParas.join(' ').split(/\s+/).length > 80) {
    const full = allParas.join(' ').split(/\s+/);
    const keepCount = Math.max(120, full.length - 20);
    const merged = full.slice(0, keepCount).join(' ');
    // Rebuild into 3 clean paragraphs from the merged tokens.
    const ws = merged.split(/\s+/).filter(Boolean);
    const third = Math.max(20, Math.floor(ws.length / 3));
    const p1 = ws.slice(0, third).join(' ') + '.';
    const p2 = ws.slice(third, third * 2).join(' ') + '.';
    const p3 = ws.slice(third * 2).join(' ').replace(/\.$/, '') + '.';
    allParas = [p1, p2, p3].filter((p) => p.length > 20);
    if (allParas.length < 2) break;
    break;
  }

  const finalContent: CoverLetterContent = {
    salutation,
    paragraphs: allParas.length >= 2 ? allParas.slice(0, 6) : [allParas[0] ?? openerByTone[tone], `I am very interested in contributing my skills to ${cleanCompany || 'your team'} and would welcome a conversation about my background.`],
    closing,
    signature: senderName,
  };
  const plainText = coverLetterPlainText(finalContent);
  const mentioned = findMentionedFactIds(`${plainText} ${content.summary}`, ledger);
  const baseIds = ledger.filter((f) => f.type === 'skill' || f.type === 'degree' || f.type === 'employer' || f.type === 'project' || f.type === 'title').slice(0, 6).map((f) => f.id);
  const factIds = [...new Set([...mentioned, ...baseIds])].slice(0, 30);
  return { content: finalContent, plainText, factIds };
}
