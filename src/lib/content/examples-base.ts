import { createEmptyResumeContent, type ResumeContent, type ResumeFlow } from '@/features/resume/schema';

export interface FictionalExample {
  slug: string;
  professionLabel: string;
  targetRole: string;
  flow: ResumeFlow;
  templateSlug: string;
  intro: string;
  learningPoints: string[];
  content: ResumeContent;
}

function cid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

const softwareFresher = createEmptyResumeContent('fresher');
softwareFresher.personal = {
  ...softwareFresher.personal,
  fullName: 'Ananya Bora (Fictional Sample)',
  email: 'ananya.sample@example.com',
  phone: '+91 90000 00001',
  location: 'Guwahati, Assam',
  headline: 'Computer Science Graduate (2026) — Python & Backend Learner',
  linkedin: 'linkedin.com/in/fictional-sample',
};
softwareFresher.summary = 'Computer Science graduate with hands-on college projects in Python, PostgreSQL and REST APIs. Comfortable writing clean SQL, testing endpoints and working in small student teams.';
softwareFresher.technicalSkills = ['Python', 'JavaScript', 'PostgreSQL', 'FastAPI', 'Git', 'Docker basics', 'HTML & CSS'];
softwareFresher.education = [
  { id: cid(1), degree: 'B.Tech in Computer Science & Engineering', institution: 'Fictional Institute of Technology (Sample)', fieldOfStudy: 'Computer Science', location: 'Assam', startDate: '2022', endDate: '2026', grade: 'CGPA 7.8 / 10 (illustrative)', bullets: [] },
];
softwareFresher.projects = [
  { id: cid(2), name: 'Campus Book Exchange (Role: Backend teammate)', techStack: 'Python, FastAPI, PostgreSQL', url: '', startDate: '2025-07', endDate: '2025-11', bullets: ['Designed 6 REST endpoints for book listings and search filters with a 2-person student team', 'Wrote SQL queries indexing 240 sample catalogue rows imported for testing', 'Added input validation and unit tests covering registration and login flows'] },
  { id: cid(3), name: 'Bus Timetable Tracker (Hackathon Prototype)', techStack: 'JavaScript, HTML, CSS', url: '', startDate: '2025-02', endDate: '2025-03', bullets: ['Created a mobile-first timetable filter in a team project that runs in browser without heavy libraries', 'Presented prototype and demo slides to a panel of 4 faculty judges'] },
];
softwareFresher.internships = [];
softwareFresher.achievements = [{ id: cid(4), title: 'College annual project showcase — short-listed team (fictional sample entry)', date: '2025', description: 'Selected among team submissions at a fictional college showcase.' }];
softwareFresher.hiddenSections = ['experience', 'internships'];

const dataAnalyst = createEmptyResumeContent('experienced');
dataAnalyst.personal = { ...dataAnalyst.personal, fullName: 'Rohan Mehta (Fictional Sample)', email: 'rohan.sample@example.com', phone: '+91 90000 00002', location: 'Pune, Maharashtra', headline: 'Data Analyst — SQL, Excel Dashboards & Reporting' };
dataAnalyst.summary = 'Analyst with 3 years of experience turning store and inventory spreadsheets into weekly reports. Focused on clear metrics, clean SQL queries and dashboards business teams can actually read.';
dataAnalyst.technicalSkills = ['SQL (PostgreSQL, MySQL)', 'Advanced Excel (PivotTables, XLOOKUP)', 'Power BI', 'Python (pandas)', 'Data cleaning'];
dataAnalyst.experience = [
  { id: cid(5), role: 'Data Analyst', company: 'Fictional Retail Traders Pvt. Ltd.', location: 'Pune', startDate: '2023-07', endDate: '2026-10', current: false, bullets: ['Automated a weekly sales summary across 14 store outlets using SQL and Power BI, cutting manual copy-paste work for the operations team', 'Cleaned duplicate customer records in PostgreSQL (sample scenario: 18,000 rows cleaned per monthly cycle) and documented the cleaning steps in plain English', 'Built Excel PivotTable trackers used in Monday store review meetings by a 12-person regional team'] },
  { id: cid(6), role: 'Junior MIS Executive', company: 'Fictional Logistics Services LLP', location: 'Mumbai', startDate: '2022-01', endDate: '2023-06', current: false, bullets: ['Maintained daily dispatch tracking spreadsheets reconciled with warehouse logbooks', 'Prepared monthly on-time delivery summaries shared with 6 branch supervisors'] },
];
dataAnalyst.education = [{ id: cid(7), degree: 'B.Sc. Statistics', institution: 'Fictional State University (Sample)', fieldOfStudy: 'Statistics', location: 'Pune', startDate: '2018', endDate: '2021', grade: '', bullets: [] }];

const marketingExec = createEmptyResumeContent('experienced');
marketingExec.personal = { ...marketingExec.personal, fullName: 'Sana Kapoor (Fictional Sample)', email: 'sana.sample@example.com', phone: '+91 90000 00003', location: 'Jaipur, Rajasthan', headline: 'Digital Marketing Executive — Content & Campaign Coordination' };
marketingExec.summary = 'Marketing executive with 2 years of hands-on experience writing social posts, coordinating email newsletters and tracking campaign reports for local retail brands.';
marketingExec.technicalSkills = ['Copywriting', 'Google Analytics (basics)', 'Meta Ads Manager', 'Mailchimp', 'Canva', 'Keyword research'];
marketingExec.experience = [{ id: cid(8), role: 'Marketing Executive', company: 'Fictional Crafts Collective', location: 'Jaipur', startDate: '2024-06', endDate: '2026-10', current: false, bullets: ['Planned and published a weekly content calendar of 5 social posts alongside a freelance designer', 'Drafted monthly customer email newsletters opened by ~3,000 subscribers in the sample scenario', 'Tracked ad spend reports and flagged campaigns underperforming their weekly budget'] }];
marketingExec.education = [{ id: cid(9), degree: 'BBA', institution: 'Fictional Management College (Sample)', fieldOfStudy: 'Marketing', location: 'Jaipur', startDate: '2020', endDate: '2023', grade: '', bullets: [] }];

const nurseExample = createEmptyResumeContent('experienced');
nurseExample.personal = { ...nurseExample.personal, fullName: 'Meenakshi Das (Fictional Sample)', email: 'meenakshi.sample@example.com', phone: '+91 90000 00004', location: 'Guwahati, Assam', headline: 'Staff Nurse (B.Sc. Nursing, Registered) — Ward Care & Patient Records' };
nurseExample.summary = 'Registered staff nurse with 4 years of ward experience in patient admission checks, medication schedules and careful shift handovers. Focused on calm communication with patients and families.';
nurseExample.technicalSkills = ['Patient admission assessment', 'Vital signs monitoring', 'Medication administration', 'Basic life support (BLS)', 'Hospital electronic medical records (HMIS)'];
nurseExample.experience = [{ id: cid(10), role: 'Staff Nurse', company: 'Fictional Riverside Multispeciality Hospital', location: 'Guwahati', startDate: '2022-08', endDate: '2026-09', current: false, bullets: ['Managed bedside nursing care for 20–25 admitted patients per shift in a general medical ward (illustrative scale)', 'Maintained accurate nursing notes and shift-handover checklists for a 6-nurse team', 'Trained newly joined nursing interns on hospital record procedures during their first week'] }];
nurseExample.education = [{ id: cid(11), degree: 'B.Sc. Nursing', institution: 'Fictional College of Nursing (Sample)', fieldOfStudy: 'Nursing', location: 'Assam', startDate: '2018', endDate: '2022', grade: '', bullets: [] }];

const accountant = createEmptyResumeContent('experienced');
accountant.personal = { ...accountant.personal, fullName: 'Karthik Iyer (Fictional Sample)', email: 'karthik.sample@example.com', phone: '+91 90000 00005', location: 'Coimbatore, Tamil Nadu', headline: 'Accounts Executive — Tally, GST Filing Support & Reconciliation' };
accountant.summary = 'Detail-oriented accounts executive with 3 years of bookkeeping, bank reconciliation and GST data preparation experience for small trading businesses.';
accountant.technicalSkills = ['TallyPrime', 'Bank reconciliation', 'GST return data preparation (GSTR-1 support)', 'Vendor invoice matching', 'MS Excel'];
accountant.experience = [{ id: cid(12), role: 'Accounts Executive', company: 'Fictional Hardware Distributors', location: 'Coimbatore', startDate: '2023-05', endDate: '2026-10', current: false, bullets: ['Recorded ~90 purchase and sales vouchers weekly in TallyPrime with supporting bill numbers', 'Reconciled monthly bank statements across 2 current accounts and followed up on unposted receipts', 'Compiled sales register summaries for the external CA firm before GST filing deadlines'] }];
accountant.education = [{ id: cid(13), degree: 'B.Com', institution: 'Fictional Commerce College (Sample)', fieldOfStudy: 'Accounting', location: 'Coimbatore', startDate: '2019', endDate: '2022', grade: '', bullets: [] }];

const teacher = createEmptyResumeContent('experienced');
teacher.personal = { ...teacher.personal, fullName: 'Priya Chakraborty (Fictional Sample)', email: 'priya.sample@example.com', phone: '+91 90000 00006', location: 'Silchar, Assam', headline: 'Middle School Mathematics Teacher (Classes 6–8)' };
teacher.summary = 'Teacher with 5 years of classroom experience making algebra and geometry approachable for middle-school students through practical exercises and regular low-stakes quizzes.';
teacher.technicalSkills = ['Lesson planning (CBSE pattern)', 'Formative assessment', 'Classroom management', 'Parent-teacher communication', 'Smartboard lesson slides'];
teacher.experience = [{ id: cid(14), role: 'Mathematics Teacher', company: 'Fictional Greenwood School', location: 'Silchar', startDate: '2021-04', endDate: '2026-04', current: false, bullets: ['Taught mathematics to 3 sections of classes 6–8 (average 38 students per section in this sample)', 'Designed weekly practice worksheets and monthly progress notes shared with parents', 'Ran a lunchtime doubt-clearing club twice a week for students needing extra practice'] }];
teacher.education = [{ id: cid(15), degree: 'B.Sc. Mathematics + B.Ed.', institution: 'Fictional Education University (Sample)', fieldOfStudy: 'Mathematics & Education', location: 'Assam', startDate: '2015', endDate: '2020', grade: '', bullets: [] }];

const mechanical = createEmptyResumeContent('fresher');
mechanical.personal = { ...mechanical.personal, fullName: 'Arjun Patil (Fictional Sample)', email: 'arjun.sample@example.com', phone: '+91 90000 00007', location: 'Nashik, Maharashtra', headline: 'Mechanical Engineering Graduate — CAD Drafting & Workshop Practice' };
mechanical.summary = 'Mechanical engineering graduate (sample persona) familiar with SolidWorks part modelling, engineering drawings and machine-shop safety practices.';
mechanical.technicalSkills = ['SolidWorks (3D parts & assemblies)', 'AutoCAD 2D drafting', 'Engineering drawing interpretation', 'Basic GD&T reading', 'MS Excel'];
mechanical.projects = [{ id: cid(16), name: 'Sustainable Pedal-Powered Water Pump (Role: CAD & frame design)', techStack: 'SolidWorks, mild-steel frame assembly', url: '', startDate: '2025-08', endDate: '2026-04', bullets: ['Modelled frame and mounting bracket in SolidWorks and prepared dimensioned drawings for workshop fabrication', 'Tested prototype with 3 other team members and documented alignment adjustments'] }];
mechanical.education = [{ id: cid(17), degree: 'B.E. Mechanical Engineering', institution: 'Fictional Polytechnic & Engineering College (Sample)', fieldOfStudy: 'Mechanical Engineering', location: 'Nashik', startDate: '2022', endDate: '2026', grade: '', bullets: [] }];
mechanical.hiddenSections = ['experience'];

const supportSwitch = createEmptyResumeContent('career_switch');
supportSwitch.personal = { ...supportSwitch.personal, fullName: 'Farhan Ali (Fictional Sample)', email: 'farhan.sample@example.com', phone: '+91 90000 00008', location: 'Bengaluru, Karnataka', headline: 'Customer Support Professional Moving into SaaS Quality Assurance' };
supportSwitch.summary = '3 years of customer support experience resolving billing and app-usage tickets with clear written repro steps. Moving into QA with hands-on practice in manual test cases and bug reporting.';
supportSwitch.technicalSkills = ['Customer ticket triage (Zendesk)', 'Bug reproduction steps', 'Manual test cases', 'Regression checklists', 'SQL basics (SELECT queries)', 'English & Hindi customer communication'];
supportSwitch.experience = [{ id: cid(18), role: 'Customer Support Associate', company: 'Fictional SaaS Helpdesk Services', location: 'Bengaluru', startDate: '2023-01', endDate: '2026-08', current: false, bullets: ['Resolved ~30 support tickets daily across chat and email for subscription and login issues (illustrative sample scope)', 'Documented 40+ recurring software bugs with step-by-step reproduction notes for the engineering team', 'Maintained customer-satisfaction feedback summaries reviewed weekly by team leads'] }];
supportSwitch.projects = [{ id: cid(19), name: 'Manual QA Test Pack for a Demo Shop Website (Self-Study)', techStack: 'Test spreadsheets, GitHub issues', url: '', startDate: '2026-09', endDate: '2026-11', bullets: ['Wrote 60 manual test cases covering cart, checkout and coupon flows on a public practice site', 'Filed 12 practice bug reports with screenshots, expected vs actual behaviour and severity labels'] }];
supportSwitch.education = [{ id: cid(20), degree: 'B.Com', institution: 'Fictional Arts & Commerce College (Sample)', fieldOfStudy: 'Commerce', location: 'Karnataka', startDate: '2019', endDate: '2022', grade: '', bullets: [] }];

export const BASE_EXAMPLES: FictionalExample[] = [
  { slug: 'software-engineer-fresher', professionLabel: 'Fresher Software / CS Graduate', targetRole: 'Junior Software Engineer / Backend Trainee', flow: 'fresher', templateSlug: 'fresher', intro: 'A fresher-friendly layout putting 2–3 real college projects ahead of formal work experience (the sample candidate has none).', learningPoints: ['Education and projects appear near the top where campus recruiters look first.', 'Skills listed are backed by a project bullet in the same resume.', 'Links and contact fields are clean and single-column for ATS parsing.'], content: softwareFresher },
  { slug: 'data-analyst', professionLabel: 'Data Analyst', targetRole: 'Data Analyst (SQL / Power BI)', flow: 'experienced', templateSlug: 'ats-classic', intro: 'Shows tools (SQL, Excel, Power BI) alongside the concrete reporting work those tools were used for.', learningPoints: ['Skills group names the tools an analyst job post searches for.', 'Bullets state business context (14 outlets, store review meetings).', 'Reverse-chronological work history with clear month-year dates.'], content: dataAnalyst },
  { slug: 'marketing-executive', professionLabel: 'Digital Marketing Executive', targetRole: 'Digital Marketing Executive', flow: 'experienced', templateSlug: 'modern', intro: 'Balanced summary and bullet structure for marketing and communications roles.', learningPoints: ['Concise summary focuses on 2 years of real channels worked on.', 'Bullets combine volume/scope and cross-team collaboration.'], content: marketingExec },
  { slug: 'staff-nurse', professionLabel: 'Staff Nurse (Hospital & Clinical)', targetRole: 'Staff Nurse', flow: 'experienced', templateSlug: 'ats-classic', intro: 'Clinical roles care about registration, ward duties and shift reliability — keep it plain and exact.', learningPoints: ['Degree and clinical skill terms use standard hospital wording.', 'Calm focus on patient care and record accuracy, not jargon.'], content: nurseExample },
  { slug: 'accountant', professionLabel: 'Accountant / Accounts Executive', targetRole: 'Accounts Executive (Tally & GST)', flow: 'experienced', templateSlug: 'minimalist', intro: 'Strong fit for Tally, reconciliation and GST support roles at small and medium businesses.', learningPoints: ['Tool keywords (TallyPrime, GSTR-1 data prep) match real tasks listed in bullets.', 'Numbers state voucher volume honestly rather than promising huge savings.'], content: accountant },
  { slug: 'school-teacher', professionLabel: 'School Teacher', targetRole: 'Middle School Mathematics Teacher', flow: 'experienced', templateSlug: 'experienced-professional', intro: 'Structured for school educators showing class levels, curriculum and classroom responsibilities.', learningPoints: ['Curriculum familiarity (CBSE pattern) stated clearly.', 'Specific classroom sizes and assessment work instead of generic adjectives.'], content: teacher },
  { slug: 'mechanical-engineer-fresher', professionLabel: 'Mechanical Engineer (Fresher)', targetRole: 'Junior Design / CAD Engineer', flow: 'fresher', templateSlug: 'fresher', intro: 'Highlights CAD tools and one detailed final-year fabrication project.', learningPoints: ['Software (SolidWorks, AutoCAD) matched directly with project work.', 'Honest project role stated in project title rather than claiming to be project manager.'], content: mechanical },
  { slug: 'customer-support-to-qa-switch', professionLabel: 'Career Switch: Support to QA', targetRole: 'Junior QA / Manual Test Engineer', flow: 'career_switch', templateSlug: 'ats-classic', intro: 'Shows how to bridge from customer support into software QA without changing past job titles.', learningPoints: ['Summary openly states career direction (“Moving into QA”).', 'Bug-reporting and reproduction bullets from support prove relevant habits.', 'Self-study practice pack is labelled self-study under Projects — not fake work experience.'], content: supportSwitch },
];
