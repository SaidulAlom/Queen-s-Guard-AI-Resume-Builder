import { createEmptyResumeContent, newEducationItem, newExperienceItem, newProjectItem, type ResumeContent, type ResumeFlow } from '@/features/resume/schema';

export interface GuidedQuestion {
  id: string;
  question: string;
  hint: string;
  target: 'name' | 'headline' | 'contact' | 'education' | 'project' | 'skills' | 'summary' | 'internship' | 'experience' | 'achievement';
}

export interface InterviewStepResult {
  question: GuidedQuestion | null;
  proposedContent: ResumeContent;
  appliedFactSummary: string | null;
  nextCursor: number;
  done: boolean;
}

export function guidedCurriculum(flow: ResumeFlow): GuidedQuestion[] {
  if (flow === 'fresher') {
    return [
      { id: 'name', question: 'What is your full name as you want it on your resume?', hint: 'Use the name on your certificates or professional profiles.', target: 'name' },
      { id: 'headline', question: 'What job role are you applying for (for example, Graduate Software Engineer or Marketing Executive)?', hint: 'One clear target role is stronger than a list of five unrelated jobs.', target: 'headline' },
      { id: 'contact', question: 'What email address and phone number should employers use to contact you?', hint: 'You can write them together — just like “priya@email.com and 98765 43210”.', target: 'contact' },
      { id: 'education', question: 'Tell me about your degree or highest qualification: course name, college/university, years attended and CGPA if you want to include it.', hint: 'Example: B.Tech Computer Science, Assam Engineering College, 2022–2026, CGPA 8.1.', target: 'education' },
      { id: 'project', question: 'Tell me about ONE project you actually built or contributed to. What was it, what tools did you use, and what did YOU do?', hint: 'Freshers’ projects carry real weight — share your own project, not a borrowed idea. If you have no project yet, type “skip”.', target: 'project' },
      { id: 'skills', question: 'Which tools, programming languages or software have you genuinely used? List a few.', hint: 'Only list skills you can demonstrate or talk about honestly in an interview.', target: 'skills' },
      { id: 'internship', question: 'Have you done any internship, part-time job, volunteering or campus role? If yes, share the organisation, role and dates — or type “skip”.', hint: 'Never invent a company. Leave real gaps alone; we never change dates to hide them.', target: 'internship' },
      { id: 'achievement', question: 'Anything else you are genuinely proud of — a competition, certification you actually earned, or leadership at college? Or type “skip”.', hint: 'Real, small and specific beats exaggerated.', target: 'achievement' },
      { id: 'summary', question: 'In one or two plain sentences, describe yourself and what you are looking for — I can use your real details below to draft a clean summary for your approval.', hint: 'Say “draft for me” and I will compose a summary using ONLY facts you already typed.', target: 'summary' },
    ];
  }
  return [
    { id: 'name', question: 'What is your full name for the resume header?', hint: 'Exactly as it should appear on your resume.', target: 'name' },
    { id: 'headline', question: 'What role are you applying for next?', hint: 'Example: Operations Manager, Data Analyst, CA Article Assistant.', target: 'headline' },
    { id: 'contact', question: 'Which email and phone number should employers use?', hint: 'Use a professional email address you check regularly.', target: 'contact' },
    { id: 'experience', question: 'Tell me about your most recent real job: title, employer, dates (and say if it is current), and 2 things you actually did.', hint: 'Write what is true — never inflate titles or dates.', target: 'experience' },
    { id: 'skills', question: 'Which professional skills and tools do you use regularly?', hint: 'Separate them with commas.', target: 'skills' },
    { id: 'education', question: 'Share your highest degree, institution and graduation year.', hint: 'Example: B.Com, Gauhati University, 2019.', target: 'education' },
    { id: 'summary', question: 'Want a 2–3 sentence summary built strictly from the facts you have given so far? Say “draft for me”, or write your own summary below.', hint: 'Nothing gets added without your click.', target: 'summary' },
  ];
}

function parseEmailPhone(text: string, prev: { email: string; phone: string }) {
  const emailM = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneM = text.match(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/);
  return {
    email: emailM ? emailM[0] : prev.email,
    phone: phoneM ? phoneM[0] : prev.phone,
  };
}

export function isSkipAnswer(answer: string): boolean {
  return /^(skip|none|no|n\/a|not yet|nothing|no thanks)\.?$/i.test(answer.trim());
}

export function applyInterviewAnswer(content: ResumeContent, q: GuidedQuestion, rawAnswer: string): { next: ResumeContent; summary: string | null } {
  const answer = rawAnswer.trim();
  const next: ResumeContent = structuredClone(content);
  if (!answer) return { next, summary: null };
  if (isSkipAnswer(answer) && q.target !== 'name' && q.target !== 'summary') {
    return { next, summary: 'Skipped — nothing added. We never invent details to fill blanks.' };
  }

  switch (q.target) {
    case 'name': {
      next.personal.fullName = answer.split('\n')[0]!.slice(0, 120);
      return { next, summary: `Added name: ${next.personal.fullName}` };
    }
    case 'headline': {
      next.personal.headline = answer.split('\n')[0]!.slice(0, 160);
      return { next, summary: `Set target headline: ${next.personal.headline}` };
    }
    case 'contact': {
      const parsed = parseEmailPhone(answer, { email: next.personal.email, phone: next.personal.phone });
      next.personal.email = parsed.email;
      next.personal.phone = parsed.phone;
      return { next, summary: `Updated contact details ${parsed.email ? `(${parsed.email})` : ''}` };
    }
    case 'education': {
      const lines = answer.split(/\n|\s-\s|\s\|\s/).map((l) => l.trim()).filter(Boolean);
      const flat = answer.replace(/\s+/g, ' ').trim();
      const item = newEducationItem();
      item.degree = lines[0]?.slice(0, 120) ?? '';
      item.institution = (lines[1] || '').slice(0, 180);
      const yearMatches = flat.match(/\b(?:19|20)\d{2}\b/g) ?? [];
      item.startDate = yearMatches[0] ?? '';
      item.endDate = yearMatches[1] ?? '';
      const cgpa = flat.match(/\b(?:cgpa|gpa)?\s*:?\s*(\d\.\d{1,2})\s*(?:\/\s*10)?/i);
      if (cgpa && cgpa[1] && Number(cgpa[1]) <= 10) item.grade = cgpa[0].trim();
      // Unhide education for fresher if hidden and still empty otherwise fine (education default visible).
      next.education = [...next.education, item].slice(0, 40);
      return { next, summary: 'Added education entry for your review (you can edit every word in Content).' };
    }
    case 'project': {
      const lines = answer.split(/\n/).map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
      const first = lines[0] ?? answer.slice(0, 120);
      const item = newProjectItem();
      const parts = first.split(/\s[-–—:]\s/);
      item.name = (parts[0] || first).slice(0, 180);
      item.bullets = lines.length > 1 ? lines.slice(1).map((l) => l.slice(0, 500)) : [first.slice(0, 500)];
      next.projects = [...next.projects, item].slice(0, 60);
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'projects');
      return { next, summary: 'Added your project with the details you shared — review wording before keeping.' };
    }
    case 'skills': {
      const parts = answer.split(/[,;\n]+/).map((s) => s.replace(/^and\s+/i, '').trim()).filter((s) => s.length > 0 && s.length <= 70);
      const merged = [...next.technicalSkills];
      for (const p of parts) if (!merged.some((m) => m.toLowerCase() === p.toLowerCase())) merged.push(p);
      next.technicalSkills = merged.slice(0, 100);
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'technicalSkills');
      return { next, summary: `Added ${parts.length} skill${parts.length === 1 ? '' : 's'} you listed.` };
    }
    case 'internship': {
      const lines = answer.split(/\n/).map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
      const first = lines[0] ?? answer;
      const parts = first.split(/\s(?:at|@|,|[-–—])\s/i);
      const item = newExperienceItem();
      item.role = (parts[0] || '').slice(0, 160);
      item.company = (parts[1] || '').slice(0, 180);
      item.bullets = lines.slice(1).map((l) => l.slice(0, 500));
      next.internships = [...next.internships, item].slice(0, 40);
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'internships');
      return { next, summary: 'Added your internship/role to review (edit company and role names in Content to be exact).' };
    }
    case 'experience': {
      const lines = answer.split(/\n/).map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
      const first = lines[0] ?? '';
      const parts = first.split(/\s(?:at|@|,|[-–—])\s/i);
      const item = newExperienceItem();
      item.role = (parts[0] || '').slice(0, 160);
      item.company = (parts[1] || '').slice(0, 180);
      item.bullets = lines.slice(1).map((l) => l.slice(0, 500));
      if (item.bullets.length === 0 && lines.length === 0) item.bullets = [];
      next.experience = [...next.experience, item].slice(0, 60);
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'experience');
      return { next, summary: 'Added this work experience exactly from what you shared — edit bullets/titles below.' };
    }
    case 'achievement': {
      const item = { id: `ach-${Math.random().toString(36).slice(2, 10)}`, title: answer.slice(0, 200), date: '', description: '' };
      next.achievements = [...next.achievements, item].slice(0, 50);
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'achievements');
      return { next, summary: 'Added your achievement for review.' };
    }
    case 'summary': {
      // Build summary only from facts already present in content — never from invented claims.
      const draft = buildFactOnlySummary(next);
      next.summary = draft;
      next.hiddenSections = next.hiddenSections.filter((s) => s !== 'summary');
      return { next, summary: draft ? 'Drafted a summary using only facts already in your resume.' : null };
    }
    default:
      return { next, summary: null };
  }
}

export function buildFactOnlySummary(content: ResumeContent): string {
  const skills = content.technicalSkills.slice(0, 4);
  const role = content.personal.headline || content.experience[0]?.role || content.internships[0]?.role || content.projects[0]?.name || '';
  const degree = content.education[0]?.degree || '';
  const inst = content.education[0]?.institution || '';
  const company = content.experience[0]?.company || content.internships[0]?.company || '';
  const s: string[] = [];
  if (degree && inst) s.push(`${degree} graduate from ${inst}${role ? ` seeking opportunities as a ${role}` : ' seeking entry-level opportunities'}.`);
  else if (role && company) s.push(`${role} with real experience at ${company}.`);
  else if (role) s.push(`Motivated ${role} with hands-on academic and project experience.`);
  if (content.projects.length) s.push(`Built projects including ${content.projects.slice(0, 2).map((p) => p.name || '').filter(Boolean).join(' and ')}.`);
  if (skills.length) s.push(`Practical skills in ${skills.join(', ')}.`);
  return s.join(' ').slice(0, 600);
}

export function emptyResumeForFlow(flow: ResumeFlow): ResumeContent {
  return createEmptyResumeContent(flow);
}
