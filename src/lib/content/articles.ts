/**
 * Original hand-written guides for job seekers in India.
 * Every example inside these articles is explicitly labelled fictional — no real customer names.
 */

export interface ArticleSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface Article {
  slug: string;
  kind: 'Guide' | 'Blog';
  title: string;
  description: string;
  publishedOn: string; // YYYY-MM-DD — human-written at launch
  readMinutes: number;
  tags: string[];
  sections: ArticleSection[];
  relatedSlugs: string[];
}

export const POLICY_REVIEW_NOTE = 'Written and reviewed for factual accuracy and plain English against PRD policy version 2026-12-21. Examples inside are fictional illustrations, not customer testimonials.';

import { EXTRA_ARTICLES } from './articles-extra';

const BASE_ARTICLES: Article[] = [
  {
    slug: 'fresher-resume-india',
    kind: 'Guide',
    title: 'Fresher resume format for India: what actually matters on page one',
    description: 'A practical, honest layout for final-year students and fresh graduates applying in India — projects, internships, skills, education, and what to leave out.',
    publishedOn: '2026-12-21',
    readMinutes: 7,
    tags: ['Fresher', 'India', 'Format', 'Students'],
    sections: [
      {
        heading: 'One page, clear order, real evidence',
        paragraphs: [
          'When you are applying for your first full-time role, recruiters spend very little time on the first scan. A clean single-column page works better than decorative graphics that an Applicant Tracking System (ATS) struggles to read. Start with your name, city, phone, email and LinkedIn/GitHub links you actually use — then a short 2–3 line summary about what you studied, what you can do, and the kind of role you want.',
          'For a fresher, projects and internships are the proof. Keep education after projects or skills when your academic work is your strongest evidence, or above it when the employer explicitly asks for branch and CGPA first (common in campus placements).',
        ],
        bullets: [
          'Header: full name, phone, professional email (like firstname.lastname@…, not nicknames), city/state, one or two relevant links.',
          'Education: degree, branch, college/university, start and end year (or expected graduation month/year if you have not graduated yet — label it “Expected”).',
          'Projects (2–3 strong ones): what problem it solved, what technology you genuinely used, and what you personally built.',
          'Skills: group them honestly (Languages, Frameworks, Tools). Never list “Advanced” on a skill you only used in one tutorial.',
        ],
      },
      {
        heading: 'Projects and internships: write what you did, not textbook definitions',
        paragraphs: [
          'A weak project bullet describes the topic (“Weather app made using React and API”). A strong bullet describes your own work and its real result (“Built a React weather search that caches city lookups locally and shows 7-day forecasts for Indian pin codes; tested with 40+ users during a college hackathon”). Only write numbers you can explain in an interview.',
          'If you do not have a formal internship, a college project, hackathon, volunteer assignment or a documented open-source contribution is still real experience. Label it under the true heading — “Projects” or “Volunteer work” — never “Professional Experience” for unpaid classroom work.',
        ],
      },
      {
        heading: 'Things you can safely leave off',
        paragraphs: [
          'Modern Indian tech and corporate hiring generally does not need your marital status, religion, caste, Aadhaar number, PAN number or full home address. Unless an employer’s official form specifically asks for a passport photo or date of birth, a clean modern resume leaves them out to save space and reduce bias.',
        ],
        bullets: [
          'No full Aadhaar or ID numbers — ever.',
          'No “Declaration: I hereby declare that the above is true” block eating half the bottom of the page.',
          'No objective statements that promise you everything without saying what role you want.',
        ],
      },
      {
        heading: 'Before you click Download',
        paragraphs: [
          'Export a PDF on A4 paper (the Indian standard) and open it on your own phone to check that text is selectable and lines do not wrap awkwardly. Then check the job description you are applying to and see which of your real skills match its keywords — tailor wording to your real work rather than pasting skills you have never touched.',
        ],
      },
    ],
    relatedSlugs: ['ats-score-explained-honestly', 'how-to-write-resume-bullets-without-lying', 'jd-tailoring-fact-locked'],
  },
  {
    slug: 'ats-score-explained-honestly',
    kind: 'Blog',
    title: 'What an ATS score can and cannot tell you (and why nobody should promise a shortlist)',
    description: 'How deterministic resume scoring works, what “ATS-friendly” really means, and why any tool promising 100% shortlisting is misleading you.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['ATS', 'Resume screening', 'Honesty'],
    sections: [
      {
        heading: 'An ATS is a filing and search system, not a fortune teller',
        paragraphs: [
          'An Applicant Tracking System stores applications, parses text into fields, and lets recruiters search and filter. Different employers configure filters, knock-out questions and human review stages differently. Because of that, no resume tool can guarantee that your application will be shortlisted — and we never claim it can.',
          'Our own scoring engine is deterministic code: the exact same resume text and job description produce the exact same score every single time. When no job description is pasted, keyword-match weight is rescaled so the 0–100 score reflects readiness on structure and content rather than pretending you matched a role you did not paste.',
        ],
      },
      {
        heading: 'The components we actually measure',
        bullets: [
          'Parseability (20 points): standard headings, clean reading order, no graphics-only information.',
          'Completeness (15 points): sections and contact details that real applications expect.',
          'Job-description keyword match (30 points when a JD is provided, weighted for required terms; rescaled to the 70-point non-JD model without one).',
          'Skills with evidence (10 points): whether listed skills are backed by bullets in your experience or projects.',
          'Achievement quality (15 points): bullets with concrete actions and real numbers rather than vague buzzwords.',
          'Grammar and consistency (10 points): consistent date styles, punctuation and readable sentence lengths.',
        ],
      },
      {
        heading: 'Why a high score is still not a job offer',
        paragraphs: [
          'A score is a formatting and alignment estimate — useful for spotting missing sections or unmentioned job requirements. It cannot judge whether your experience genuinely fits a team, and it must never invent skills to chase keywords. If a job asks for Kubernetes and you have never used Kubernetes, a truthful resume leaves it as a skill gap for you to learn, not a lie to paste.',
        ],
      },
    ],
    relatedSlugs: ['fresher-resume-india', 'jd-tailoring-fact-locked', 'how-to-write-resume-bullets-without-lying'],
  },
  {
    slug: 'how-to-write-resume-bullets-without-lying',
    kind: 'Guide',
    title: 'How to write achievement bullets with numbers you can actually prove',
    description: 'A simple method for turning vague duties into concrete, truthful bullets — without inventing revenue or percentages.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['Bullets', 'Experience', 'Truthful AI'],
    sections: [
      {
        heading: 'The “what + how + honest scale” formula',
        paragraphs: [
          'You do not need a huge revenue number to sound impressive. Recruiters trust specific scope — team size, customer count, tickets resolved, inventory items tracked, class size taught, monthly reports prepared — far more than a suspicious “increased revenue by 300%”.',
          'Start from your real day-to-day: what did you start with, what did you personally do with your hands or judgement, and how big was the context? If you truly measured a result, include it. If you did not measure one, describe scope truthfully instead of making up a percentage.',
        ],
        bullets: [
          'Weak and vague: “Responsible for inventory management at shop.”',
          'Fictional demonstration of better structure (illustrative only): “Updated daily stock entries for ~1,200 SKUs in Excel and flagged items below reorder level for the store manager.”',
          'Why the second works: it names the tool (Excel), the task (daily stock entries, reorder flags), and a plausible scale you can describe — only use your own real count.',
        ],
      },
      {
        heading: 'When you do not remember the exact number',
        paragraphs: [
          'Use an honest range or qualifier you can defend in an interview (“roughly 15–20 daily walk-in customers”, “around 8 team members”) only if that range is genuinely true — and never write a fake precision figure like “17.43%”. Our fact-locked editor deliberately blocks suggestions that introduce numbers missing from your own notes and asks you a question instead.',
        ],
      },
    ],
    relatedSlugs: ['career-change-resume-india', 'resume-gaps-and-layoffs', 'ats-score-explained-honestly'],
  },
  {
    slug: 'career-change-resume-india',
    kind: 'Guide',
    title: 'Switching careers in India without inventing job titles or past roles',
    description: 'Move from teaching to operations, support to QA, or hospitality to sales using transferable evidence and honest framing.',
    publishedOn: '2026-12-21',
    readMinutes: 7,
    tags: ['Career switch', 'India', 'Transferable skills'],
    sections: [
      {
        heading: 'Keep your real title, bridge with real tasks',
        paragraphs: [
          'Changing from teaching to training & development, from retail sales to customer success, or from hotel front desk to operations coordination does not mean changing your past job title on paper. Background checks verify titles and employment dates — never falsify either.',
          'Instead, lead your summary with where you are going and bridge your past tasks into the new domain’s language where it is genuinely accurate. “Coordinated daily timetable changes for 14 teachers and parent updates” is a scheduling and stakeholder communication bullet — relevant to operations, without pretending you held a corporate “Operations Manager” title.',
        ],
      },
      {
        heading: 'Add bridge proof at the top of your resume',
        bullets: [
          'A focused 3-line summary naming your target role and 3–4 real skills you already use.',
          'Certifications or short courses you genuinely completed (with institution and year — do not list courses you only enrolled in as “Completed”).',
          'Freelance, internship or self-initiated projects done for the new field, clearly labelled under Projects or Freelance.',
          'Technical or domain skills at the level you can demonstrate in a practical test.',
        ],
      },
    ],
    relatedSlugs: ['how-to-write-resume-bullets-without-lying', 'resume-gaps-and-layoffs', 'cover-letter-200-350-words'],
  },
  {
    slug: 'resume-gaps-and-layoffs',
    kind: 'Blog',
    title: 'Employment gaps, breaks and layoffs: write them calmly and accurately',
    description: 'Practical ways to present career breaks on an Indian resume with accurate dates and zero embarrassment.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Career break', 'Empathy', 'Dates'],
    sections: [
      {
        heading: 'Use honest month-year dates — do not stretch an end date',
        paragraphs: [
          'Many good candidates take six months to care for a parent, prepare for an exam, recover from illness, or find the next role after a team-wide layoff. Lying about employment dates to hide a gap is risky: background verification agencies check joining and relieving dates with employers.',
          'List the accurate month and year of your last role. If you did meaningful things during the break — caregiving, certification, freelancing, learning a tool — you may mention it briefly under a clear “Career Break (Sabbatical)” entry with its real dates, written in one neutral line.',
        ],
      },
      {
        heading: 'Lead with your work, not an apology',
        paragraphs: [
          'Your resume does not need a paragraph apologising for a break. Spend your prime space on what you can do now and what you delivered in your roles. In cover letters and interviews, one calm factual sentence is plenty; you never have to disclose private medical details.',
        ],
      },
    ],
    relatedSlugs: ['career-change-resume-india', 'cover-letter-200-350-words', 'indian-resume-photo-format-dob'],
  },
  {
    slug: 'cover-letter-200-350-words',
    kind: 'Guide',
    title: 'Cover letters that fit on half a page: 200–350 words and zero clichés',
    description: 'Structure a polite, specific cover letter for Indian employers in four short tones without repeating your whole resume.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Cover letter', 'Writing', 'Tone'],
    sections: [
      {
        heading: 'Four blocks are enough',
        paragraphs: [
          'A cover letter’s job is to connect three dots: the specific role you are applying for, two or three facts from your real background that matter to that role, and a simple closing. Around 200–350 words — roughly 25 to 45 lines on A4 at a readable font size — is plenty.',
        ],
        bullets: [
          'Salutation: “Dear Hiring Manager,” works well when you do not know the recruiter’s name (never invent a recruiter’s name).',
          'Opening (2–3 lines): name the exact role and company (which you type yourself) and why your background fits.',
          'Body (2 short paragraphs): point to two real achievements or projects from your own resume that relate to their requirements.',
          'Closing and signature: thank them for their time, state you would welcome an interview, and sign your own name.',
        ],
      },
      {
        heading: 'Pick a tone that matches your own voice',
        paragraphs: [
          'Formal is a safe default for established companies and banking or government-adjacent employers; friendly suits warm, collaborative startups when natural for you; confident highlights ownership without bragging; concise trims every sentence to essentials. Whichever tone you choose, read the letter out loud — if you would never say a phrase out loud, rewrite it simply.',
        ],
      },
    ],
    relatedSlugs: ['fresher-resume-india', 'jd-tailoring-fact-locked', 'career-change-resume-india'],
  },
  {
    slug: 'indian-resume-photo-format-dob',
    kind: 'Blog',
    title: 'Photos, date of birth, marital status: what belongs on a modern Indian resume',
    description: 'A plain, practical guide to personal details — when to skip them, and the narrow cases where employer forms ask for them.',
    publishedOn: '2026-12-21',
    readMinutes: 4,
    tags: ['Personal details', 'Privacy', 'Format'],
    sections: [
      {
        heading: 'For private-sector jobs, keep personal details minimal',
        paragraphs: [
          'For most technology, startup, finance, sales, operations and services jobs in India, your resume needs your name, city/state, phone, email and portfolio/LinkedIn link — nothing more in the personal block. Leaving out photo, full home address, date of birth, gender, marital status and religion keeps the page cleaner and gives an ATS more room for your skills and work.',
          'Never put Aadhaar, PAN, passport numbers or bank details on a resume you email or upload to a portal.',
        ],
      },
      {
        heading: 'Exceptions: when an official form asks',
        paragraphs: [
          'Some government, defence, PSU, campus registration, visa or internal HR onboarding forms explicitly require a photograph, date of birth or a prescribed declaration format. Follow that specific employer’s official form for that purpose — while keeping your standard professional resume clean for everything else.',
        ],
      },
    ],
    relatedSlugs: ['fresher-resume-india', 'resume-gaps-and-layoffs', 'ats-score-explained-honestly'],
  },
  {
    slug: 'jd-tailoring-fact-locked',
    kind: 'Guide',
    title: 'How to tailor your resume to a job description without keyword stuffing',
    description: 'Match the words of a real job post to evidence you already have — and handle skills you have not learned yet honestly.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['Job tailoring', 'Keywords', 'JD'],
    sections: [
      {
        heading: 'Read the JD in three buckets: must-have, nice-to-have, noise',
        paragraphs: [
          'Most job descriptions mix essential requirements, preferences, and standard boilerplate about company culture. Highlight the 5–8 concrete nouns that describe actual work: tools, domain tasks, customer types, deliverables. Then compare each one against your own experience — have you really done it, or learned it in a real project?',
        ],
      },
      {
        heading: 'Tailor by reordering and clarifying, not fabricating',
        bullets: [
          'Move your most relevant bullets to the top of each job’s list so a recruiter sees them first.',
          'Use the job post’s standard name for something you genuinely did (e.g. writing “customer support (client issue resolution)” when that is what your role was).',
          'Mirror formatting and clear section names so both ATS parsers and humans find things fast.',
          'Never paste unearned certificates or tools into your skills section — in an interview or skill test it backfires immediately.',
        ],
      },
      {
        heading: 'What fact-locked suggestions do differently',
        paragraphs: [
          'When a tool edits your resume with AI, the safe behaviour is to propose changes one diff at a time with the before and after text visible, cite which facts from your own ledger it used, and turn unsupported job requirements into questions for you. If you do not have a skill or metric, it stays unadded unless you personally confirm you really did it and add it to your own facts.',
        ],
      },
    ],
    relatedSlugs: ['ats-score-explained-honestly', 'how-to-write-resume-bullets-without-lying', 'cover-letter-200-350-words'],
  },
];

export const ARTICLES: Article[] = [...BASE_ARTICLES, ...EXTRA_ARTICLES];

export function getArticleBySlug(slug: string): Article | undefined {
  return ARTICLES.find((a) => a.slug === slug);
}

export function getArticlesByKind(kind: 'Guide' | 'Blog' | 'all'): Article[] {
  return kind === 'all' ? ARTICLES : ARTICLES.filter((a) => a.kind === kind);
}
