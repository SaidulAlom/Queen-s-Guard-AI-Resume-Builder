import type { Article } from './articles';

/** 12 additional original hand-written articles (total 20) — hand-reviewed topics incl. Assam & North-East careers. */
export const EXTRA_ARTICLES: Article[] = [
  {
    slug: 'guwahati-ites-and-corporate-jobs-resume',
    kind: 'Guide',
    title: 'Applying for corporate, BPO and IT jobs in Guwahati: what to put on your resume',
    description: 'Practical guidance for job seekers in Guwahati applying to IT parks, business process outsourcing centres and corporate offices.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['Guwahati', 'Assam', 'BPO', 'Corporate'],
    sections: [
      {
        heading: 'Write the languages you can actually speak at work',
        paragraphs: [
          'Customer operations, back-office and support roles in Guwahati often serve clients across India and the Northeast. Listing languages with an honest proficiency level (“Assamese — native”, “English — fluent”, “Hindi — conversational”, “Bengali — basic”) is far more credible than just writing “Multilingual”. Only include a language you can comfortably handle a phone call in if it is relevant to customer-facing work.',
          'Mention typing speed or computer proficiency only when you have actually practised it. For data-entry or operations roles, a simple note like “comfortable with spreadsheets, email and Google Docs / MS Office” helps.',
        ],
      },
      {
        heading: 'Be clear on shift timings and notice period',
        paragraphs: [
          'If a job post mentions rotational shifts, weekend shifts or work-from-office location, recruiters screen quickly for availability. You do not need to put shift preferences on your resume headline, but make sure your phone number and email are correct — missed calls from HR desks are a very common reason candidates lose interview slots.',
          'In interviews, answer shift and salary questions honestly. Never claim prior call-centre experience you do not have just because the job mentions “calling”.',
        ],
      },
      {
        heading: 'Local fresher and campus context',
        paragraphs: [
          'If you studied at a college in Assam, write the college name, university affiliation as stated on your marksheet, degree, stream and passing year clearly. Do not abbreviate your degree into something unrecognisable — write both the abbreviation and full form once if helpful (“B.Sc. (Computer Science)”).',
        ],
      },
    ],
    relatedSlugs: ['fresher-resume-india', 'assam-northeast-placement-cv', 'indian-resume-photo-format-dob'],
  },
  {
    slug: 'assam-northeast-placement-cv',
    kind: 'Blog',
    title: 'Campus placements in Assam and the North-East: preparing your one-page placement CV',
    description: 'How to format your placement-cell CV, handle aggregate CGPA and backlog questions honestly, and list summer trainings and mini-projects.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['Assam', 'North-East', 'Campus placement'],
    sections: [
      {
        heading: 'Placement portals and employer shortlists are specific about formats',
        paragraphs: [
          'Many campus placement cells in Guwahati, Jorhat, Tezpur, Silchar, Dibrugarh and Shillong circulate their own CV template or specific instructions (for example, placing CGPA and Class XII/X marks at the top). Follow your placement cell’s template strictly when they supply one — employer shortlists often reject non-standard formats at first filter.',
          'On your personal resume outside campus drives, use the same honesty rules: state CGPA and the scale (out of 10, or percentage if that is how your university marks it) without converting percentage to CGPA on your own unless you know your university’s official conversion formula.',
        ],
      },
      {
        heading: 'Backlogs, gap years and improving scores',
        paragraphs: [
          'Do not hide active backlogs if a form explicitly asks for them — campus verification with university records is routine. Instead, highlight your project work, training completed and skills demonstrated in practical tests.',
        ],
        bullets: [
          'Summer training or industrial training: list where you trained, for how many weeks/dates, and one specific thing you did there.',
          'Mini-projects and final-year project: explain your personal contribution if it was a group project.',
          'Soft skills: skip self-ratings like “Communication: 9/10”. Show evidence instead — presenting a project, anchoring a college event, or leading a survey team.',
        ],
      },
    ],
    relatedSlugs: ['guwahati-ites-and-corporate-jobs-resume', 'fresher-resume-india', 'resume-email-and-application-etiquette'],
  },
  {
    slug: 'government-vs-private-job-biodata',
    kind: 'Guide',
    title: 'Biodata, CV and resume in India: knowing what a form wants',
    description: 'Why a government exam biodata or public-sector application looks different from a private IT resume — and why you should keep two formats.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Biodata', 'Government jobs', 'Format'],
    sections: [
      {
        heading: 'A resume, a CV and a biodata are not always interchangeable',
        paragraphs: [
          'In India, “resume” and “CV” are used interchangeably for most private-sector jobs: a crisp 1-page summary focused on skills and work. “Biodata” is still requested in specific marriage and government/PSU contexts, and often includes personal fields like father’s name, date of birth or permanent address on the prescribed form.',
          'When a recruitment notification provides a prescribed application form, fill that exact form — do not attach your Canva-style resume in place of a prescribed government form.',
        ],
      },
      {
        heading: 'Public sector and PSU applications',
        paragraphs: [
          'Central and state public sector recruitment applications frequently ask for exact dates of birth as per Class X certificate, category certificates, passport-size photographs and specific experience certificates. Keep those details in your application pack, but keep your general private-job resume free of ID numbers and sensitive personal data.',
          'Upload scans of certificates with legible text when a notification asks for them — check file size limits and format (PDF/JPEG) on the official portal before the last day.',
        ],
      },
    ],
    relatedSlugs: ['indian-resume-photo-format-dob', 'psu-and-engineering-certificate-list', 'resume-email-and-application-etiquette'],
  },
  {
    slug: 'tea-hospitality-and-tourism-jobs-assam',
    kind: 'Guide',
    title: 'Hospitality, tea-tourism and travel roles in Assam: resumes built on guest care',
    description: 'How front-desk, housekeeping coordination, food & beverage and homestay/hospitality applicants in Assam can present service experience truthfully.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Hospitality', 'Assam', 'Tourism', 'Service'],
    sections: [
      {
        heading: 'Guests remember how you solved a problem calmly',
        paragraphs: [
          'Hotels, resorts, tea-estate guest houses and homestays around Kaziranga, Jorhat, Tezpur and Guwahati value reliability, punctuality and guest communication. Describe where you worked, which shifts or seasons you covered, and what tasks you handled: check-ins, booking register entries, billing software, housekeeping coordination or breakfast service.',
          'If you helped with guest housekeeping management or food & beverage service during peak festival seasons, mention the season (for example, peak winter wildlife-tourism season) rather than inventing occupancy percentages.',
        ],
      },
      {
        heading: 'Practical details employers ask for',
        bullets: [
          'Service skills: guest check-in/out, room allocation coordination, POS billing software (name the one you actually used), food safety hygiene practice.',
          'Languages: Assamese, English, Hindi, Bengali or local languages at truthful fluency levels — hospitality teams in Assam frequently host guests from across India and abroad.',
          'Training or short certificates: food handler safety course, basic first-aid training or hospitality diploma — list institute and year.',
          'Availability for shifts: mention willingness in your cover letter, never lie about late-night availability on paper.',
        ],
      },
    ],
    relatedSlugs: ['guwahati-ites-and-corporate-jobs-resume', 'fresher-resume-india', 'indian-resume-photo-format-dob'],
  },
  {
    slug: 'psu-and-engineering-certificate-list',
    kind: 'Guide',
    title: 'Applying to PSU and industrial jobs in and around Assam: get your documents right',
    description: 'Refinery, oil, power, railway and engineering plant roles — what to highlight on your technical resume and which certificates interviews usually verify.',
    publishedOn: '2026-12-21',
    readMinutes: 6,
    tags: ['PSU', 'Engineering', 'Diploma', 'Assam'],
    sections: [
      {
        heading: 'Technical skill terms and trade certifications first',
        paragraphs: [
          'When applying for technician, ITI, diploma engineer or plant operator positions in industrial hubs of Upper Assam or elsewhere, the HR screen is heavily keyword-based on your specific trade and equipment. Write your exact trade — Fitter, Electrician, Welder, Instrumentation, Mechanical, Electronics — and name the machines or measuring tools you have genuinely operated.',
          'Never claim experience on high-pressure or hazardous machinery you have only watched someone else operate. Safety-critical background checks verify trade skill levels during trade tests.',
        ],
      },
      {
        heading: 'Documents to keep ready (never listed as ID numbers on your CV)',
        bullets: [
          'ITI / Diploma / B.Tech marksheets and provisional certificate.',
          'Valid trade licence or government-recognised skill certificate where relevant.',
          'Relieving / experience letters from previous employers (keep originals safe).',
          'Medical fitness or safety training certificates if asked by the employer.',
        ],
      },
    ],
    relatedSlugs: ['government-vs-private-job-biodata', 'skilled-trades-and-technician-resume', 'fresher-resume-india'],
  },
  {
    slug: 'skilled-trades-and-technician-resume',
    kind: 'Guide',
    title: 'Resumes for electricians, fitters, welders, drivers and technicians: simple beats fancy',
    description: 'What trade employers actually read — specific equipment, tools, safety habits and employment dates on one clean page.',
    publishedOn: '2026-12-21',
    readMinutes: 4,
    tags: ['Skilled trades', 'Technician', 'ITI'],
    sections: [
      {
        heading: 'Skip long summaries; show your trade, tools and years',
        paragraphs: [
          'A site supervisor hiring electricians or fitters wants three answers fast: what trade are you in, what machines/tools have you used, and which companies or contractors did you work for and when. One clean A4 page with three headings — Work Experience, Skills & Tools, Education/ITI Training — is enough.',
          'Never list tools you only know by name. If you have worked with wiring diagrams, distribution boards (DB wiring), conduit bending, multimeter fault-finding and earthing checks, write those exact tasks.',
        ],
      },
      {
        heading: 'Factual metrics for trades',
        paragraphs: [
          'Useful scope details are concrete and honest: number of residential flats wired, kilometres of internal cabling maintained, equipment serviced monthly, or team size supervised. Estimate only within a range you are sure of, or simply describe the duty clearly.',
        ],
      },
    ],
    relatedSlugs: ['psu-and-engineering-certificate-list', 'how-to-write-resume-bullets-without-lying', 'indian-resume-photo-format-dob'],
  },
  {
    slug: 'banking-and-finance-jobs-resume-india',
    kind: 'Guide',
    title: 'Resumes for banking, NBFC and finance jobs in India: trust and numbers',
    description: 'How to present accuracy, compliance and customer handling on resumes for bank clerks, credit assistants and finance associates.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Banking', 'Finance', 'Accounts'],
    sections: [
      {
        heading: 'Accuracy and process matter more than hype',
        paragraphs: [
          'Banking and NBFC hiring managers look for trustworthiness, careful handling of numbers, customer documentation discipline and regulatory awareness. On a branch banking resume, list the banking tasks you genuinely performed — cash handling limits, KYC document verification assistance, demand draft / cheque clearing support, loan file documentation, or Tally/bookkeeping in NBFC back offices.',
          'Never list fake sales targets or invent loan disbursal amounts. If you handled accounts, state the process clearly.',
        ],
      },
      {
        heading: 'Qualifications and exams you have actually passed',
        bullets: [
          'Degree and university clearly listed.',
          'Banking exams: only mention an exam as “Qualified” if you have passed it and have the scorecard — writing “preparing for IBPS” in your skills section is not a qualification.',
          'Tools: Tally, MS Excel (lookup formulas, pivot tables), MS Word, Core Banking Solution (CBS) modules ONLY if you used them in a real role.',
        ],
      },
    ],
    relatedSlugs: ['how-to-write-resume-bullets-without-lying', 'indian-resume-photo-format-dob', 'career-change-resume-india'],
  },
  {
    slug: 'nursing-and-paramedical-careers-northeast',
    kind: 'Guide',
    title: 'Nursing and paramedical resumes: registration numbers, wards and shift care',
    description: 'Practical resume advice for GNM, B.Sc. Nursing and allied health graduates applying to hospitals and clinics in North-East India and beyond.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Healthcare', 'Nursing', 'North-East'],
    sections: [
      {
        heading: 'Your registration and training are the primary proof',
        paragraphs: [
          'Hospitals verify nursing council registration and clinical experience letters before anything else. Include your qualification (GNM or B.Sc. Nursing), the year you completed it, the institution, and your state nursing council registration status (registered year or status) — you can write your registration number on formal application forms, or mention “Registered with Assam Nurses’ Midwives’ & Health Visitors’ Council” (only if that is true for your registration).',
          'Always be specific about clinical departments you actually worked in: medical-surgical ward, NICU, labour room, OT assistance or OPD.',
        ],
      },
      {
        heading: 'Bullet examples of true clinical duties (adapt to your real ward)',
        bullets: [
          'Monitored and recorded patient vital signs and reported abnormal readings to the duty doctor.',
          'Assisted with sterile dressing changes and infection-control procedures following hospital protocols.',
          'Maintained bedside nursing notes and handed over patient status clearly during shift change.',
        ],
      },
    ],
    relatedSlugs: ['indian-resume-photo-format-dob', 'how-to-write-resume-bullets-without-lying', 'assam-northeast-placement-cv'],
  },
  {
    slug: 'ncc-sports-and-community-achievements',
    kind: 'Blog',
    title: 'Should NCC, NSS, sports or volunteering go on an Indian resume?',
    description: 'When leadership activities genuinely strengthen a resume, how to give them a clean home, and when to trim them for senior roles.',
    publishedOn: '2026-12-21',
    readMinutes: 4,
    tags: ['NCC', 'Leadership', 'Students'],
    sections: [
      {
        heading: 'Yes for freshers — with real facts, not slogans',
        paragraphs: [
          'For students and fresh graduates with limited formal job experience, NCC camps, NSS volunteering, sports tournaments, blood-donation coordination or student-council responsibilities show initiative and discipline. Give them a tidy section called “Leadership & Activities” or “Achievements” near the bottom.',
          'Write specifics: what certificate grade (e.g. NCC ‘B’ or ‘C’ certificate — only if you earned it), how many volunteers you helped coordinate, or what tournament level you represented. “Participated in 15-day NCC annual training camp in 2025” beats “True leader with patriotism”.',
        ],
      },
      {
        heading: 'When to cut it down',
        paragraphs: [
          'Once you have 5+ years of professional work experience, keep activities to one or two short lines at most unless directly relevant to the role. Space on page one belongs to your professional achievements.',
        ],
      },
    ],
    relatedSlugs: ['fresher-resume-india', 'assam-northeast-placement-cv', 'how-to-write-resume-bullets-without-lying'],
  },
  {
    slug: 'moving-from-northeast-to-metro-jobs',
    kind: 'Blog',
    title: 'Moving from Assam or the North-East to Bengaluru, Pune or Delhi NCR for work: resume practicalities',
    description: 'How to write your current city and relocation availability without losing interview calls from metro recruiters.',
    publishedOn: '2026-12-21',
    readMinutes: 5,
    tags: ['Relocation', 'Northeast', 'Bengaluru'],
    sections: [
      {
        heading: 'Current location vs preferred location — never fake an address',
        paragraphs: [
          'Some recruiters filter candidate pools by city to avoid long joining delays. Never write a fake Bengaluru or Gurugram address just to pass a filter. Instead, keep your real current location in your contact line (“Guwahati, Assam”) and state your willingness clearly in one short phrase such as “Open to relocating to Bengaluru, Pune or Hyderabad (immediate to 30 days depending on notice)”.',
          'Be realistic about what you can commit to. If you cannot relocate immediately due to exams or family commitments, do not write “Immediate joiner” on paper.',
        ],
      },
      {
        heading: 'Make interview logistics frictionless for recruiters',
        bullets: [
          'Mention “Available for online interviews via Google Meet / Zoom” in your cover letter or email body.',
          'Use a professional email address you check daily — spam or unmonitored email is a common reason candidates miss call letters.',
          'Include LinkedIn with the city updated once you actually move, not before.',
        ],
      },
    ],
    relatedSlugs: ['resume-email-and-application-etiquette', 'guwahati-ites-and-corporate-jobs-resume', 'career-change-resume-india'],
  },
  {
    slug: 'resume-email-and-application-etiquette',
    kind: 'Guide',
    title: 'Applying by email: subject lines, file names and follow-ups that look professional',
    description: 'Small details that make recruiters trust your application — clean filenames, short cover notes and polite follow-ups.',
    publishedOn: '2026-12-21',
    readMinutes: 4,
    tags: ['Email etiquette', 'Job search', 'PDF'],
    sections: [
      {
        heading: 'Filename and subject line matter more than you think',
        paragraphs: [
          'Sending an attachment named “Document_final_v7(2).pdf” or “resume.docm” is an avoidable mistake. Save your resume as a PDF with a clean filename like FirstName-LastName-Role-Resume.pdf. If an employer specifically asks for .docx, send a .docx — never .docm or macro-enabled files.',
        ],
        bullets: [
          'Email subject formula: Application for [Exact Role Title] – [Your Name] (e.g. Application for Accounts Executive – Riya Sharma).',
          'Body: 5–8 lines — greet the recipient, name the exact role and where you saw it, mention 2 matching strengths from your real experience, and thank them.',
          'Attachment check: open the attachment yourself before hitting Send — candidates frequently attach last year’s CV to a new job application.',
        ],
      },
      {
        heading: 'Following up politely',
        paragraphs: [
          'One short polite follow-up email after 7–10 working days (if the job post did not say “do not follow up” or give a specific deadline) is reasonable. Do not message the same recruiter five times on WhatsApp and email on the same day.',
        ],
      },
    ],
    relatedSlugs: ['cover-letter-200-350-words', 'ats-score-explained-honestly', 'career-change-resume-india'],
  },
  {
    slug: 'psu-govt-exam-syllabus-skill-gap-honesty',
    kind: 'Blog',
    title: 'What to do when a job post asks for skills you have not learned yet',
    description: 'Why honesty beats copying the job description into your skills list — and how to close real skill gaps in 30 days.',
    publishedOn: '2026-12-21',
    readMinutes: 4,
    tags: ['Skill gaps', 'Job search', 'Growth'],
    sections: [
      {
        heading: 'Copy-pasting job descriptions into Skills backfires at test time',
        paragraphs: [
          'It is tempting to paste every requirement from a job ad into the Skills box hoping an automated filter passes you. Two things happen next: if a recruiter asks a simple practical question in the interview, you cannot answer it; and your resume becomes cluttered with contradictory terms (like claiming expert React, Angular, Vue, PHP and COBOL on a fresher resume).',
          'Separate skills into honest buckets on your resume: “Comfortable with” (used in real projects or jobs) and, only when you have genuinely completed training or built a small project with it, mention that project under Projects.',
        ],
      },
      {
        heading: 'Use QueensGuard’s gap view constructively',
        paragraphs: [
          'When you tailor to a job post here, missing job keywords show up in an honest gaps list — never auto-added to your skills. Pick the 1 or 2 missing skills that appear in most job posts you like, learn them properly from real practice, build a small proof project, and add it to your resume truthfully.',
        ],
      },
    ],
    relatedSlugs: ['jd-tailoring-fact-locked', 'ats-score-explained-honestly', 'fresher-resume-india'],
  },
];
