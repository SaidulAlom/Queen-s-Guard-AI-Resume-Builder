import { describe, expect, it } from 'vitest';
import {
  ATS_DISCLAIMER,
  ATS_WEIGHTS,
  SCORING_VERSION,
  extractJdKeywords,
  scoreResume,
} from '@/features/ats/scoring';
import {
  createEmptyResumeContent,
  type EducationItem,
  type ExperienceItem,
  type ProjectItem,
  type ResumeContent,
} from '@/features/resume/schema';

function exp(partial: Partial<ExperienceItem>): ExperienceItem {
  return {
    id: partial.id ?? 'exp-1',
    role: 'Engineer',
    company: 'Infosys',
    location: 'Pune',
    startDate: '2023-01-01',
    endDate: '2024-01-01',
    current: false,
    bullets: [],
    ...partial,
  };
}

function edu(partial: Partial<EducationItem>): EducationItem {
  return {
    id: partial.id ?? 'edu-1',
    degree: 'B.Tech',
    institution: 'Assam Engineering College',
    fieldOfStudy: 'CS',
    location: 'Guwahati',
    startDate: '2019-08-01',
    endDate: '2023-05-01',
    grade: '',
    bullets: [],
    ...partial,
  };
}

function proj(partial: Partial<ProjectItem>): ProjectItem {
  return {
    id: partial.id ?? 'p-1',
    name: 'Placement Portal',
    techStack: 'React, SQL',
    url: '',
    startDate: '',
    endDate: '',
    bullets: [],
    ...partial,
  };
}

function baseContent(): ResumeContent {
  return createEmptyResumeContent('experienced');
}

describe('ATS constants and weights', () => {
  it('sums weights to 100 and exports honest disclaimer and scoring version', () => {
    expect(Object.values(ATS_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(SCORING_VERSION).toBe('ats-v1');
    expect(ATS_DISCLAIMER).toMatch(/does not predict or guarantee shortlisting/i);
  });
});

describe('extractJdKeywords', () => {
  it('classifies preferred vs required lines, filters months/boilerplate/stopwords, and dedupes canonical keywords', () => {
    const jd = [
      'About the role: We are hiring in January and February for Mumbai office.',
      'Hiring Qualifications Location Role Company Salary CTC Team The And For With',
      'Must know JavaScript, Docker and Kubernetes.',
      'Requirements: Python, AWS, React',
      'Nice to have: Figma and Tally with preferred TypeScript.',
      'Good to have: Redis, GraphQL, Bonus Tooling (preferred line only).',
      'Required: Preferred Svelte but must have Docker',
    ].join('\n');

    const { required, preferred } = extractJdKeywords(jd, ['explicit-skill', 'Go', 'a', 'b'.repeat(61), '  ', 'go']);
    expect(required.length).toBeLessThanOrEqual(40);
    expect(preferred.length).toBeLessThanOrEqual(25);
    const reqLow = required.map((r) => r.toLowerCase());
    const prefLow = preferred.map((p) => p.toLowerCase());
    expect(required).toContain('explicit-skill');
    expect(required.filter((r) => r.toLowerCase() === 'go')).toHaveLength(1);
    expect(required).not.toContain('a');
    expect(required).not.toContain('b'.repeat(61));

    for (const k of ['javascript', 'python', 'docker', 'kubernetes', 'svelte']) {
      expect(reqLow).toContain(k);
    }
    for (const p of ['figma', 'tally', 'redis', 'graphql', 'typescript']) {
      expect(prefLow).toContain(p);
      expect(reqLow).not.toContain(p);
    }
    for (const bad of ['january', 'february', 'mumbai', 'hiring', 'location', 'salary', 'ctc', 'the']) {
      expect(reqLow).not.toContain(bad);
      expect(prefLow).not.toContain(bad);
    }
  });

  it('tops up small required sets from frequent non-stopword prose tokens (and stops at 12)', () => {
    const jd = 'documentation pipeline deployment documentation pipeline observability observability instrumentation metrics monitoring';
    const res = extractJdKeywords(jd, ['kubernetes']);
    expect(res.required).toHaveLength(8); // kubernetes + 7 distinct prose words
    for (const w of ['documentation', 'pipeline', 'observability', 'deployment', 'instrumentation', 'metrics', 'monitoring']) {
      expect(res.required).toContain(w);
    }

    const sixteenWords = 'marigold tangerine elephant dolphin penguin falconer lanterns mountain sapphire turbines umbrellas volcanoes whisperer xylophone yesterday zookeeper';
    const capped = extractJdKeywords(sixteenWords, []);
    expect(capped.required).toHaveLength(12);

    const none = extractJdKeywords('!@# $%^ &* ()');
    expect(none.required).toEqual([]);
    expect(none.preferred).toEqual([]);
  });

  it('caps required at 40 and preferred at 25 and handles >3 short bullet lines', () => {
    const reqWords = 'python java javascript typescript golang rust php ruby swift kotlin docker kubernetes terraform jenkins postgresql mysql mongodb redis sqlite oracle elasticsearch dynamodb firebase supabase aws azure gcp serverless lambda graphql kafka rabbitmq spark hadoop tableau powerpoint excel word linux git github gitlab jira confluence notion figma canva tally sap salesforce hubspot zendesk selenium playwright cypress postman pandas numpy tensorflow pytorch';
    const r1 = extractJdKeywords(reqWords);
    expect(r1.required).toHaveLength(40);

    const prefPhrases = ['machine learning', 'deep learning', 'data analysis', 'data analytics', 'data science', 'power bi', 'microsoft excel', 'sql server', 'rest api', 'unit testing', 'integration testing', 'test automation', 'quality assurance', 'project management', 'product management', 'customer support', 'customer service', 'account management', 'social media', 'digital marketing', 'content writing', 'content marketing', 'search engine optimization', 'performance marketing', 'financial analysis', 'financial modelling', 'accounts payable', 'accounts receivable', 'supply chain'];
    const r2 = extractJdKeywords('Preferred: ' + prefPhrases.join(', '));
    expect(r2.preferred.length).toBe(25);
    expect(r2.required.length).toBeLessThanOrEqual(12);

    // 4 short lines (<=90 chars, <=9 words each), no keywords at all -> hits short-bullet count > 3 branch
    const bulletsJd = extractJdKeywords('we do work\nwe use it\nwe are in\nit is to');
    expect(bulletsJd.required.length).toBeLessThanOrEqual(12);
    expect(bulletsJd.preferred).toEqual([]);
  });
});

describe('scoreResume — empty, raw text structure, word counts, formatting noise', () => {
  it('handles null content and omitted fields with 70-point general readiness scale', () => {
    for (const input of [{}, { content: null }, { content: null, rawText: undefined }]) {
      const res = scoreResume(input);
      expect(res.hasJobDescription).toBe(false);
      expect(res.scoreLabel).toBe('general readiness');
      expect(res.maxPossiblePoints).toBe(70);
      expect(res.score).toBeGreaterThanOrEqual(0);
      expect(res.score).toBeLessThanOrEqual(100);
      expect(res.scoringVersion).toBe('ats-v1');
      expect(res.disclaimer).toBe(ATS_DISCLAIMER);
      expect(res.missingSections).toEqual(expect.arrayContaining(['Contact email or phone', 'Summary', 'Work experience or projects', 'Education', 'Technical skills']));
      expect(res.fixes.length).toBeLessThanOrEqual(8);
      const jdRow = res.breakdown.find((b) => b.key === 'jdMatch');
      expect(jdRow?.applicable).toBe(false);
      expect(jdRow?.earned).toBe(0);
    }
  });

  it('parses raw text headings, non-heading near-misses, skill separators and bullet variants', () => {
    const raw = [
      'Rohit Sharma',
      'Full Stack Developer Guwahati', // lines[1] short -> hasHeadline true
      'rohit.sharma@example.com | +91 9876543210',
      'Summary',
      'Motivated full stack developer with experience in building clean applications for customers.',
      'Professional Summary',
      'Short summary that is definitely more than fifteen characters long.',
      'Work Experience',
      'Software Engineer, Example Org',
      '• Built internal dashboard in React and Python for 200 staff',
      '- Reduced API errors by 40% using PostgreSQL indexes',
      '* Improved deployment speed by 25% with Docker',
      '1. Automated report generation for finance team',
      '2) Supported customer integrations across 5 states',
      'Solid experience in web development today.',
      'Solid experience building useful software for clients.',
      'Projects',
      'Portfolio Tracker using Next.js',
      'Internships',
      'Summer Intern at TCS',
      'Academic Projects',
      'Mini compiler using Python and Flex',
      'Education',
      'B.Tech Computer Science, 2020-2024',
      'Academic Qualifications',
      'Class XII CBSE 2019',
      'Education qualifications and honours obtained here:',
      'Skills',
      'Skills: Python, SQL, C++, | Excel • Git, x, ' + 'z'.repeat(55),
      'React, TypeScript, PostgreSQL',
      'Skills and technologies used in work here:',
      'Certifications',
      'AWS Cloud Practitioner',
      'Experience listed inline with extra words to avoid being a heading.',
    ].join('\n');

    const res = scoreResume({ rawText: raw, jobDescription: '   ' }); // whitespace-only JD -> hasJd false
    expect(res.hasJobDescription).toBe(false);
    expect(res.missingSections).toEqual([]);
    const comp = res.breakdown.find((b) => b.key === 'completeness');
    expect(comp?.deductions).toEqual([]);
    const parse = res.breakdown.find((b) => b.key === 'parseability');
    expect(parse?.deductions.some((d) => d.reason.includes('standard section types'))).toBe(false);
  });

  it('handles raw text with few bullets (<2 markers), fallback long-line bullets, and fallback generic lines >50 chars', () => {
    // Case 1: experience section has long non-bullet lines >45 chars (one matching STANDARD_HEADING_RE, one not) -> allBullets from expLines
    const longNonHeading = 'Implemented caching layer using Redis to improve page load times significantly across mobile devices.';
    const headingContainingLine = 'This sentence mentions experience and education skills projects but is a long descriptive line in work.';
    const raw1 = [
      'Summary', // len < 45, summary heading -> bucket summary; next line <15 chars so hasSummary false? use 30+ char next line:
      'Short bio with fifteen plus chars.',
      'Experience',
      longNonHeading,
      headingContainingLine,
      'Short one',
      'Another line here',
      'Skills',
      'Python',
    ].join('\n');
    const r1 = scoreResume({ rawText: raw1 });
    expect(r1.maxPossiblePoints).toBe(70);
    // Has summary (>15 chars), has experience lines, has skills -> completeness deductions don't include summary/education? (education absent -> deduction present)
    expect(r1.missingSections).toContain('Education');
    expect(r1.missingSections).not.toContain('Summary');

    // Case 2: allBullets empty (<2 marker bullets AND expLines all <=45 or matching headings) -> fallback lines.length > 50 from elsewhere in doc
    const longOutsideLine = 'Today I am writing a very long header line that definitely exceeds fifty characters in total length.';
    const raw2 = [
      longOutsideLine,
      'Experience',
      'Tiny',
      'Skills',
      'Java',
    ].join('\n');
    const r2 = scoreResume({ rawText: raw2 });
    expect(r2.missingSections).toContain('Contact email or phone');
    expect(r2.score).toBeGreaterThanOrEqual(0);
  });

  it('handles non-breaking spaces, NUL bytes, CRLF and 60,000-char rawText cap', () => {
    const raw = 'Summary\u00a0here\u0000\r\nExperience\r\nBuilt 10 things with Python on Windows.\r\nContact: dev@example.com\r\n' + 'x'.repeat(65_000);
    const res = scoreResume({ rawText: raw });
    expect(res.score).toBeGreaterThanOrEqual(0);
    expect(res.score).toBeLessThanOrEqual(100);
  });

  it('applies word-count deductions for <100, 100-199 and >1400 words, plus dense parse noise and Visual layout note', () => {
    const shortText = 'Summary\nshort words only\nExperience\nbuilt things';
    const rShort = scoreResume({ rawText: shortText });
    expect(rShort.formattingIssues.some((f) => f.issue === 'Very little extractable text')).toBe(true);

    const words150 = Array.from({ length: 150 }, () => 'work').join(' ');
    const r150 = scoreResume({ rawText: `Summary\n${words150}` });
    expect(r150.breakdown.find((b) => b.key === 'parseability')?.deductions.some((d) => d.reason.includes('quite brief'))).toBe(true);

    const words1600 = Array.from({ length: 1600 }, (_, i) => `w${i % 17}`).join(' ');
    const r1600 = scoreResume({ rawText: `${words1600}\nanil@example.com`, templateClass: 'Visual' });
    expect(r1600.formattingIssues.some((f) => f.issue === 'Length is dense for typical screening')).toBe(true);
    expect(r1600.formattingIssues.some((f) => f.issue === 'Two-column Visual layout selected')).toBe(true);

    // Only 1 standard heading ("skills") -> fractional deduction + medium issue
    const r1head = scoreResume({ rawText: `skills: python\n${words150}` });
    expect(r1head.breakdown.find((b) => b.key === 'parseability')?.deductions.some((d) => d.reason.includes('standard section types'))).toBe(true);

    // Heavy parse noise on 3 pipe lines + 12 box chars + HTML + 3 artifacts + 4 long paragraphs (>85 words each)
    const para = Array.from({ length: 100 }, () => 'word').join(' ');
    const noisy = [
      'Summary of anil@example.com',
      '| a | b | c | d |',
      '| e | f | g | h |',
      '| i | j | k | l |',
      '─│┌┐└┘├┤┬┴┼═║',
      '<div><table><span>hi</span></table></div>',
      '\uFFFD &nbsp; &amp; â€™ Ã¡',
      'teh recieved managment progamming',
      'bad bad good bad bad nice bad bad fine bad bad',
      'had had had had',
      para,
      para,
      para,
      para,
    ].join('\n');
    const rNoise = scoreResume({ rawText: noisy, templateClass: 'ATS' });
    const parse = rNoise.breakdown.find((b) => b.key === 'parseability');
    const grammar = rNoise.breakdown.find((b) => b.key === 'grammarConsistency');
    expect(parse?.deductions.some((d) => d.reason.includes('Table borders'))).toBe(true);
    expect(parse?.earned).toBe(9.5); // 3.5 headings + 4 noise + 3 long-paragraphs = 10.5 lost from 20
    expect(rNoise.fixes.some((f) => f.id === 'break-paragraphs')).toBe(true);
    expect(rNoise.fixes.some((f) => f.id === 'fix-grammar-typos')).toBe(true);
    expect(grammar?.earned).toBe(0); // lost > 10 capped at 10
    expect(grammar?.reasons.some((r) => r.includes('Small, specific edits'))).toBe(true);

    // Low-level noise below thresholds: 2 pipe lines (<3) + 2 box chars (<10) + 1 artifact (<3) + 1 typo (<2) -> no parseNoise deduction, grammar reasons clean if nothing else
    const mild = [
      'Aman Gupta aman@example.com',
      'Summary\nClear and concise developer profile for testing.',
      'Experience',
      '- Built systems with Python.',
      '- Shipped features using SQL.',
      '- Improved performance steadily.',
      '| a | b | c | d |',
      '| e | f | g | h |',
      '──',
      'Ã¡',
    ].join('\n');
    const rMild = scoreResume({ rawText: mild });
    expect(rMild.breakdown.find((b) => b.key === 'parseability')?.deductions.some((d) => d.reason.includes('Table borders'))).toBe(false);

    // HTML tag only (htmlTags > 0 -> parseNoise = 2 even without pipes or boxes) + 1 long paragraph (d=1 non-cap branch)
    const htmlOnly = scoreResume({ rawText: `Summary\nhi@example.com\n<p>hello</p>\n${Array.from({ length: 95 }, () => 'term').join(' ')}\n──────────` });
    expect(htmlOnly.formattingIssues.some((f) => f.issue.includes('Pipes, HTML tags'))).toBe(true);
    expect(htmlOnly.formattingIssues.some((f) => f.issue === 'Length is dense for typical screening')).toBe(false); // 10 box chars is NOT >10 -> boxChars > 10 false branch
  });

  it('penalizes grammar for >=3 lowercase starts (and not when <=0.6), run-ons >30% (and not when <=0.3), 1 typo vs 2+ typos, single repeat', () => {
    const longBullet = 'built ' + Array.from({ length: 40 }, () => 'module').join(' ');
    const midBullet = 'led ' + Array.from({ length: 40 }, () => 'module').join(' ');
    const base = baseContent();
    base.summary = 'Engineer summary text with enough characters.';
    base.personal.email = 'g@example.com';
    base.technicalSkills = ['Python', 'SQL'];
    base.experience = [
      exp({
        startDate: '2024-01-01',
        endDate: '2023-01-01', // datesInconsistent via s > end
        bullets: [longBullet, midBullet, 'built small thing', 'Led small thing'],
      }),
    ];
    base.education = [edu({ degree: 'BSc', institution: 'College', startDate: 'invalid-date', endDate: '2020-01-01' })];
    base.certifications = [{ id: 'c1', name: 'PMP', issuer: '', date: '', url: '', credentialId: '' }];
    const res = scoreResume({ content: base });
    expect(res.formattingIssues.some((f) => f.issue === 'Inconsistent dates')).toBe(true);
    const g = res.breakdown.find((b) => b.key === 'grammarConsistency');
    expect(g?.deductions.some((d) => d.reason.includes('lowercase letter'))).toBe(true);
    expect(g?.deductions.some((d) => d.reason.includes('run over 38 words'))).toBe(true);

    // <=0.6 lowercase (2 of 4 = 0.5) and <=0.3 run-ons (1 of 4 = 0.25), with current:true ignoring inverted end date and invalid dates on exp/education
    base.experience = [
      exp({
        id: 'e1',
        current: true,
        startDate: '2025-01-01',
        endDate: '2020-01-01',
        bullets: ['built one', 'led two', 'Built three', 'Led four', 'Also tested five'],
      }),
      exp({ id: 'e2', startDate: '', endDate: '2022-01-01', bullets: [] }),
      exp({ id: 'e3', startDate: '2020-01-01', endDate: 'not-a-date', bullets: [] }),
      exp({ id: 'e4', startDate: '2021-01-01', endDate: '2022-01-01', bullets: [] }),
    ];
    base.education = [edu({ degree: 'MCA', startDate: '2020-01-01', endDate: '2020-06-01' }), edu({ id: 'e9', degree: '', institution: 'Only Institute' })];
    const res2 = scoreResume({ content: base });
    const g2 = res2.breakdown.find((b) => b.key === 'grammarConsistency');
    expect(g2?.deductions.some((d) => d.reason.includes('lowercase letter'))).toBe(false);
    expect(g2?.deductions.some((d) => d.reason.includes('run over 38 words'))).toBe(false);
    expect(res2.formattingIssues.some((f) => f.issue === 'Inconsistent dates')).toBe(false);
    expect(res2.missingSections).not.toContain('Contact email or phone'); // email present
    expect(res2.breakdown.find((b) => b.key === 'completeness')?.reasons).toEqual(expect.arrayContaining(['Education is listed.']));
  });
});

describe('scoreResume — completeness, skills evidence, JD match and achievement quality on content', () => {
  it('scores freshers on projects without experience (and internships path when experience flag false? internships add expList so use projects only)', () => {
    const c = baseContent();
    c.projects = [proj({ name: 'College Fest App', techStack: 'React', bullets: ['Built registration page for 300 students'] })];
    c.personal.phone = '9876543210'; // phone only, email empty -> hasEmailOrPhone true via phone
    const res = scoreResume({ content: c });
    const comp = res.breakdown.find((b) => b.key === 'completeness');
    expect(comp?.reasons.some((r) => r.includes('Projects section has content'))).toBe(true);
    expect(comp?.reasons.some((r) => r.includes('early-career candidates'))).toBe(true);
    expect(res.missingSections).not.toContain('Work experience or projects');
    expect(comp?.deductions.some((d) => d.reason.includes('highest qualification'))).toBe(true); // education absent
  });

  it('awards completeness via internships when experience array is empty on content', () => {
    // Note expList includes internships, so hasExperience becomes true too; check internship heading branch (signals.hasInternships true)
    const c = baseContent();
    c.internships = [exp({ id: 'in1', role: 'Design Intern', company: 'Studio', bullets: ['Created wireframes for 3 mobile screens'] })];
    c.certifications = [{ id: 'cert1', name: 'Scrum Master', issuer: 'Scrum Org', date: '2024', url: '', credentialId: '' }];
    c.softSkills = ['Communication', 'Empathy'];
    c.education = [edu({ institution: 'Delhi University' })];
    c.summary = 'A thoughtful product designer with internship experience crafting usable mobile interfaces.';
    c.personal.email = 'des@example.com';
    const res = scoreResume({ content: c });
    expect(res.breakdown.find((b) => b.key === 'completeness')?.deductions).toEqual([]);
    // skillsCount via softSkills fallback = 2 (technicalSkills empty -> trim filter length 0 -> skillList.length = 2)
    expect(res.breakdown.find((b) => b.key === 'completeness')?.reasons.some((r) => r === '2 skills listed.')).toBe(true);
  });

  it('detects hasExperience from bullets-only entry and hasProjects from bullets-only project, plus blank technicalSkills with empty softSkills', () => {
    const c = baseContent();
    c.experience = [exp({ role: '', company: '', bullets: ['Delivered data pipeline handling 2TB daily'] })];
    c.projects = [proj({ name: '', techStack: '', bullets: ['Shipped prototype to 50 beta testers'] })];
    c.technicalSkills = ['   ']; // length > 0 so skillsSectionPresent true, but trimmed count 0 and skillList (trimmed non-empty) length 0 -> skillsCount 0!
    c.softSkills = [];
    const res = scoreResume({ content: c });
    const comp = res.breakdown.find((b) => b.key === 'completeness');
    expect(comp?.reasons).toContain('Work experience section has content.');
    expect(comp?.deductions.some((d) => d.reason.includes('List technical skills'))).toBe(true);
    const sk = res.breakdown.find((b) => b.key === 'skillsEvidence');
    expect(sk?.earned).toBe(0);
    expect(res.missingSections).not.toContain('Technical skills'); // skillsSectionPresent is true!
  });

  it('evaluates skills evidence: >=4 skills base 5, 1-3 partial base, full corroboration, partial corroboration, zero corroboration, >10 skills slice', () => {
    // 1. 4 skills all corroborated in summary/workText
    const c = baseContent();
    c.technicalSkills = ['Python', 'Docker', 'Kubernetes', 'Redis', 'Kafka', 'GraphQL', 'TypeScript', 'PostgreSQL', 'Go', 'Linux', 'Terraform', 'Ansible'];
    c.summary = 'Engineer working daily with Python and Docker in production environments.';
    c.experience = [exp({ bullets: ['Deployed services using Docker and Python'] })]; // some corroborated, many not -> partial
    c.personal.email = 's@example.com';
    const partial = scoreResume({ content: c });
    const skP = partial.breakdown.find((b) => b.key === 'skillsEvidence');
    expect(skP?.earned).toBe(7.5); // base 5 + (2/4)*5 = 2.5 evidence
    expect(skP?.reasons.some((r) => r.includes('listed skill(s) are also mentioned'))).toBe(true);
    expect(skP?.reasons).toContain('A clear skills list is included.');
    expect(partial.fixes.some((f) => f.id === 'show-skills-in-context')).toBe(true);

    // 2. Full corroboration of <=4 skills via summary alone (workText may not mention them)
    const c2 = baseContent();
    c2.technicalSkills = ['Tally', 'GST', 'Excel', 'Payroll'];
    c2.summary = 'Accountant skilled in Tally, GST, Excel and Payroll compliance work.';
    c2.experience = [exp({ bullets: ['Prepared monthly books for 15 small businesses'] })]; // 1 bullet, no number in 3 -> numberLost etc partial
    const fullE = scoreResume({ content: c2 });
    expect(fullE.breakdown.find((b) => b.key === 'skillsEvidence')?.earned).toBe(10);

    // 3. Partial base for 1 skill and 3 skills, zero corroboration
    const c3 = baseContent();
    c3.technicalSkills = ['RareSkillOne'];
    c3.experience = [exp({ role: 'Officer', company: 'Org', bullets: ['Prepared reports in office suite', 'Reviewed applications manually', 'Coordinated daily schedules'] })];
    const r3 = scoreResume({ content: c3 });
    expect(r3.breakdown.find((b) => b.key === 'skillsEvidence')?.earned).toBe(1.5); // roundHalf(1.25) = 1.5

    const c4 = baseContent();
    c4.technicalSkills = ['AlphaSkill', 'BetaSkill', 'GammaSkill'];
    const r4 = scoreResume({ content: c4 });
    expect(r4.breakdown.find((b) => b.key === 'skillsEvidence')?.earned).toBe(4); // roundHalf(3 * 1.25)=roundHalf(3.75)=4 (plus 0 corroboration)

    // Skills listed in experience bullets only when skillsText split has entries — zero corroboration branch covered above (c3, c4).
    expect(r4.breakdown.find((b) => b.key === 'achievementQuality')?.earned).toBe(0); // no bullets -> 15 lost
  });

  it('evaluates achievement quality partial ratios and slice(0,40) cap, plus perfect bullets on 1-3 total', () => {
    const c = baseContent();
    c.experience = [
      exp({
        bullets: [
          'Built 3 microservices in Go', // number + action, no IMPACT_WORDS? 'built' not impact -> partial impact
          'Led migration to AWS', // action (led), no number, no impact
          'The team shipped features slowly', // neither action-start nor number nor impact ('shipped' not first word)
          'Increased retention by 12% in Q3', // impact (increased) + number + action (increased is in ACTION_VERBS!)
          '', // filtered out by b.trim() length > 0 in extractSignalsFromContent!
          '   ',
        ],
      }),
    ];
    const res = scoreResume({ content: c });
    const a = res.breakdown.find((b) => b.key === 'achievementQuality');
    expect(a?.earned).toBeGreaterThan(0);
    expect(a?.earned).toBeLessThan(15);
    expect(res.fixes.some((f) => f.id === 'quantify-honestly')).toBe(true);
    expect(res.fixes.some((f) => f.id === 'strong-action-verbs')).toBe(true);

    // Perfect small set (1 bullet hits Math.min(3, total)=1 and Math.min(4,total)=1 ratios) -> 15/15
    const c2 = baseContent();
    c2.experience = [exp({ bullets: ['Reduced server downtime by 99%'] })]; // reduced = action + impact + number 99
    expect(scoreResume({ content: c2 }).breakdown.find((b) => b.key === 'achievementQuality')?.earned).toBe(15);

    // >40 bullets capped at 40 (40 all action, all numbers, all impact -> 15/15)
    const c3 = baseContent();
    c3.experience = [exp({ bullets: Array.from({ length: 45 }, (_, i) => `Increased output by ${i + 1} percent`) })];
    expect(scoreResume({ content: c3 }).breakdown.find((b) => b.key === 'achievementQuality')?.earned).toBe(15);
  });

  it('scores with explicit jdKeywords: full match without synonym, synonym match with matchedVia, preferred dedup against required, tiny missing loss and large missing loss, degenerate JD', () => {
    const kws40 = Array.from({ length: 40 }, (_, i) => `specialkw${i}`);
    const c = baseContent();
    c.summary = 'Specialist with expertise in ' + kws40.join(' ') + ' and JavaScript and React.';
    const full = scoreResume({
      content: c,
      jobDescription: 'Job post about JavaScript and special keywords',
      jdKeywords: { required: kws40, preferred: ['missingone', kws40[0]!] },
    });
    expect(full.hasJobDescription).toBe(true);
    expect(full.scoreLabel).toBe('job fit');
    expect(full.maxPossiblePoints).toBe(100);
    expect(full.missingKeywords.map((m) => m.keyword)).toEqual(['missingone']);
    const jdFull = full.breakdown.find((b) => b.key === 'jdMatch');
    expect(jdFull?.reasons.some((r) => r.includes('Matched all'))).toBe(false); // missingone missing!
    expect(jdFull?.reasons.some((r) => r.includes('already appear'))).toBe(true);
    // kws40 all matched directly -> matchedVia undefined on them
    expect(full.keywordMatches[0]?.matchedVia).toBeUndefined();
    const tailor = full.fixes.find((f) => f.id === 'tailor-missing-keywords');
    expect(tailor?.detail).toContain('listed terms');
    expect(tailor?.pointsGain).toBeLessThan(1); // tiny lost (<3) -> Math.min(lost, 3) = lost

    // Large missing loss + >6 missing required (topMissing slice) + preferred also missing
    const manyMissing = scoreResume({
      rawText: 'Python developer building APIs with PostgreSQL and REST APIs.',
      jobDescription: 'Looking for cloud engineer',
      jdKeywords: { required: ['Python', 'kubernetes', 'terraform', 'golang', 'rust', 'kotlin', 'azure', 'snowflake', 'dbt'], preferred: ['tableau'] },
    });
    const jdMany = manyMissing.breakdown.find((b) => b.key === 'jdMatch');
    expect(jdMany?.deductions[0]?.reason).toContain('required (2× weight)');
    const tailorMany = manyMissing.fixes.find((f) => f.id === 'tailor-missing-keywords');
    expect(tailorMany?.detail).not.toContain('listed terms');
    expect(tailorMany && tailorMany.pointsGain > 3).toBe(true);

    // Synonym match: resume mentions JS & postgres & k8s only -> matchedVia set for javascript / postgresql
    const syn = scoreResume({
      rawText: 'Frontend engineer working with JS and postgres daily.',
      jobDescription: 'Need JavaScript and PostgreSQL',
      jdKeywords: { required: ['javascript', 'postgresql'], preferred: [] },
    });
    expect(syn.missingKeywords).toEqual([]);
    expect(syn.keywordMatches.every((m) => m.matchedVia !== undefined)).toBe(true);
    expect(syn.breakdown.find((b) => b.key === 'jdMatch')?.reasons.some((r) => r.includes('matched synonyms/abbreviations'))).toBe(true);
    expect(syn.breakdown.find((b) => b.key === 'jdMatch')?.reasons.some((r) => r.startsWith('Matched all 2'))).toBe(true);

    // Mixed keywordMatches where some matched directly and some missing? keywordMatches.some(matchedVia) false branch -> add direct-match-only resume:
    const directOnly = scoreResume({
      rawText: 'Python PostgreSQL engineer',
      jobDescription: 'Python PostgreSQL',
      jdKeywords: { required: ['Python', 'PostgreSQL'], preferred: [] },
    });
    expect(directOnly.keywordMatches.every((k) => k.matchedVia === undefined)).toBe(true);
    expect(directOnly.breakdown.find((b) => b.key === 'jdMatch')?.reasons).toContain('Matched all 2 extracted keywords (required weighted ×2).');

    // Degenerate JD string with zero extractable keywords -> totalWeight 0 branch
    const degen = scoreResume({ rawText: 'Some summary here with Python.', jobDescription: '!!! @@@ ??? ###', requiredKeywords: [] });
    const jdDegen = degen.breakdown.find((b) => b.key === 'jdMatch');
    expect(jdDegen?.applicable).toBe(true);
    expect(jdDegen?.earned).toBe(0);
    expect(jdDegen?.deductions[0]?.reason).toContain('could not extract recognisable job keywords');

    // jobDescription passed to extractJdKeywords via input.requiredKeywords (input.jdKeywords undefined) and missingKeywords.length === 0 when requiredKeywords only
    const fromRequiredOpt = scoreResume({
      rawText: 'Experienced with ZzzUniqueTool and YyyOtherTool plus internal and stack.',
      jobDescription: 'Role using our internal stack.',
      requiredKeywords: ['ZzzUniqueTool', 'YyyOtherTool'],
    });
    expect(fromRequiredOpt.missingKeywords.length).toBe(0);
  });

  it('produces <=8 ranked fixes sorted by pointsGain*priority descending and filters missingSections properly', () => {
    const res = scoreResume({ rawText: 'short text', jobDescription: 'We need Rust, Golang, Kubernetes, Terraform, GraphQL, Snowflake and dbt. Nice to have: Kafka, Redis, ElasticSearch' });
    expect(res.fixes.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < res.fixes.length; i++) {
      expect(res.fixes[i - 1]!.pointsGain * res.fixes[i - 1]!.priority).toBeGreaterThanOrEqual(res.fixes[i]!.pointsGain * res.fixes[i]!.priority);
    }
    expect(res.missingKeywords.length).toBeLessThanOrEqual(50);
  });
});
