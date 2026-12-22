/**
 * Hand-written, role-specific advice for each of the 20 profession example pages.
 * Reviewed one by one — never boilerplate shared across pages (PRD §26: "never mass-generated").
 */
export const EXAMPLE_INDUSTRY_ADVICE: Record<string, { context: string; hiringTip: string }> = {
  'software-engineer-fresher': {
    context: 'Campus and entry-level software hiring in Indian IT companies and startups typically screens 1-page resumes for fundamentals over buzzword lists. Recruiters look at whether your projects run, use a database or real data model, and have a GitHub link they can actually open.',
    hiringTip: 'Keep 2–3 repositories public with short READMEs explaining how to run them, and only list languages you can write a live coding round in without assistance.',
  },
  'data-analyst': {
    context: 'Data analyst interviews in India mix resume screening with a live SQL or Excel test. Hiring managers quickly discard resumes that say “Power BI expert” without showing what report, dataset or business decision the dashboard supported.',
    hiringTip: 'If your bullets mention a dashboard or report, be ready to open a sample (non-confidential!) screenshot in interviews showing the charts and filters you built.',
  },
  'marketing-executive': {
    context: 'Small businesses and D2C brands in India hire digital marketing executives who can produce content regularly and read basic analytics, not just “run campaigns”. Showing channel names, content cadence and tools (Canva, Meta Ads Manager, email software) helps more than generic buzzwords like “growth hacker”.',
    hiringTip: 'Include 1–2 links to public posts or campaign landing pages you personally wrote, and describe what you did on a team where results were shared.',
  },
  'staff-nurse': {
    context: 'Indian hospitals verify nursing council registration and shift experience first. Whether applying to a multi-speciality hospital in Guwahati or relocating to Delhi, Bengaluru or the Gulf later, exact ward types (ICU, general ward, labour room) and clinical procedures matter most.',
    hiringTip: 'Have a clean digital copy of your council registration certificate and experience letter ready as PDFs; add your council registration status line accurately.',
  },
  'accountant': {
    context: 'Accounts and bookkeeping roles in Indian SMEs care heavily about TallyPrime (or Tally ERP), GST data preparation accuracy and bank reconciliation habits. Employers often ask basic voucher-entry or balance-matching questions in interviews.',
    hiringTip: 'Mention which GST returns or activities you assisted with (data compilation vs. actual filing on GST portal — do not claim filing authority if you only prepared Excel sheets).',
  },
  'school-teacher': {
    context: 'School principals shortlisting teachers want to see board familiarity (CBSE/SEBA/ICSE), the exact classes you have taught and your subject competence. Classroom management, parent communication and extra-curricular supervision make a real difference for school-age levels.',
    hiringTip: 'List your B.Ed. or D.El.Ed. qualification prominently if you have completed it (only list as completed when you hold the degree/diploma, not while still pursuing it — write “Pursuing” if asked for form fields, though best on CV to list under Education with expected date).',
  },
  'mechanical-engineer-fresher': {
    context: 'Manufacturing and design workshops in industrial hubs like Pune, Chennai, Hosur and Guwahati Industrial areas value hands-on CAD drafting accuracy and workshop understanding. Employers look for GD&T, drawing tolerances and assembly knowledge where genuinely studied.',
    hiringTip: 'Bring one clean engineering drawing you made during a project (ideally your own design drawing, without proprietary company data) to technical interviews.',
  },
  'customer-support-to-qa-switch': {
    context: 'Many successful QA testers started in customer support because they already know how to reproduce user bugs, write clear steps and think from a frustrated customer’s perspective. That bridge is honest and compelling — far better than claiming “2 years of Automation QA” when your job was ticket handling.',
    hiringTip: 'Learn basic test-case design (positive, negative, boundary values) and practice filing bug reports on open-source apps; include a link to a small GitHub repository of test cases.',
  },
  'summer-internship-btech-bsc': {
    context: 'Summer internship recruiters at Indian tech companies, research labs and local software firms rarely expect internship experience — they look at semesters completed, core subjects, projects and learning speed. Backlogs or modest CGPA matter less when you show working code or a thoughtful project.',
    hiringTip: 'Add 2 lines about your availability window (exact summer month range your college gives) in the cover letter so HR knows when you can join.',
  },
  'customer-support-bpo': {
    context: 'BPO and customer experience hubs in Guwahati and other Tier-2 cities screen on language comfort, typing accuracy, patience on live interactions and willingness for rostered shifts. Employers frequently run a short spoken English or typing test at the interview itself.',
    hiringTip: 'List exact shift systems you have already worked (day shift only vs. rotational including night shifts) honestly — mismatched shift expectations are the top reason new hires leave early.',
  },
  'hotel-front-office': {
    context: 'Hotels, eco-resorts around Kaziranga, hospitality lodges and city business hotels in Assam value warm guest manners, billing accuracy and the ability to coordinate smoothly with housekeeping and kitchen teams during rush hours.',
    hiringTip: 'Mention front-office software or PMS names ONLY if you actually used them (many small Assam properties still use reliable spreadsheets and booking registers — both are fine to state truthfully).',
  },
  'field-sales-executive': {
    context: 'FMCG distribution, building-materials sales and retail wholesale jobs in Assam and North-East towns rely on route knowledge, retailer relationships and consistent collection follow-up. Being able to explain territory covered (districts or specific town markets) is concrete proof.',
    hiringTip: 'If you own a two-wheeler and have a valid driving licence (which most field sales ads ask for), you can mention “Own two-wheeler & valid licence” in one clean line under Additional info if relevant to the role.',
  },
  'graphic-designer': {
    context: 'Agencies and brands shortlisting designers spend 80% of the scan on a portfolio link and 20% on your resume. Your resume’s role is to say what tools you used, what kinds of deliverables you made, and what results or projects you worked on — while your portfolio shows the visuals.',
    hiringTip: 'Put a clean Behance link (or a single shareable PDF portfolio link) in your header and make sure it opens without asking recruiters to log in.',
  },
  'hr-recruitment-coordinator': {
    context: 'HR and recruitment agencies in Guwahati and metro cities handle large candidate volumes. Employers value tidy trackers, polite candidate communication, confidentiality about salary details and organised joining documentation.',
    hiringTip: 'Mention industries you sourced candidates for (e.g. retail, IT support, logistics) — sector context helps recruiters picture your sourcing comfort.',
  },
  'electrician-maintenance-technician': {
    context: 'Industrial plants, tea factories, commercial complexes and electrical contractors assess technical hands-on ability via practical trade tests. Specific vocabulary like contactors, overload relays, earthing pits, multimeter testing and MCC panels signals genuine trade familiarity.',
    hiringTip: 'Write your ITI trade clearly along with whether your certificate is NCVT or SCVT if you know it, plus year completed and pass percentage only if good.',
  },
  'backend-developer-nodejs': {
    context: 'Mid-level backend interviews in India focus on systems you shipped, database schema decisions you made, how you handled failures (retries, idempotency, timeouts) and why you chose a tool — not how many frameworks you can list.',
    hiringTip: 'Include metrics only when measured (like latency reduction or query speedup on a staging benchmark you ran) and be ready to explain how you measured it.',
  },
  'operations-coordinator-switch': {
    context: 'Moving from retail supervision to operations/logistics coordination is one of the most natural lateral switches in Indian SMEs — stock movement, vendor calls, delivery follow-ups and team rosters already overlap by 60–70%. Frame that overlap openly.',
    hiringTip: 'Highlight any Excel tracking or reporting you did on a daily/weekly cadence — small operations teams love reliable spreadsheet trackers.',
  },
  'data-scientist-analytics': {
    context: 'Employers hiring data scientists in India are sceptical of resumes full of LLM/agent buzzwords without fundamentals in statistics, data cleaning and model evaluation. Showing that you understand baseline models and errors makes you stand out.',
    hiringTip: 'Put business problem and baseline comparison in bullets — “compared baseline with regression model and deployed only when stable” reads stronger than “implemented advanced AI”.',
  },
  'civil-engineering-fresher': {
    context: 'Civil site trainee roles value practical site exposure (summer internships, estimation work, survey camps), AutoCAD ability and basic drawing comprehension. Mentioning specific subjects and site instruments used in labs is credible and verifiable.',
    hiringTip: 'Be explicit if your site training was observational vs. supervised practical work — honesty about what you observed protects you in technical interviews.',
  },
  'legal-paralegal-assistant': {
    context: 'Advocates, chambers and corporate legal teams hire legal assistants who are meticulous with case files, cause-list dates and document chronologies. Discretion and attention to detail outweigh flowery adjectives.',
    hiringTip: 'Mention familiarity with court filing rules or specific tribunal/district court procedural terms only if you have genuinely worked on files in those courts.',
  },
};
