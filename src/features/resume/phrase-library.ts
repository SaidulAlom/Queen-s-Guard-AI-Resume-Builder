export interface RolePhrasePack {
  id: string;
  label: string;
  experienceBullets: string[];
  skills: string[];
  summaries: string[];
}

/**
 * Rule-based, zero-credit starter phrase library inspired by guided resume builders.
 * Every phrase uses clear [bracket] prompts where real facts or numbers belong so
 * users never accidentally ship invented metrics.
 */
export const ROLE_PHRASE_PACKS: RolePhrasePack[] = [
  {
    id: 'software-engineer',
    label: 'Software Engineer / Developer',
    experienceBullets: [
      'Built and maintained REST APIs using [Node.js / Python / Java], supporting [add feature or workflow].',
      'Collaborated with frontend and QA teammates to ship [add number] production releases with peer code reviews.',
      'Resolved [add type of bug or bottleneck] in [module name], improving reliability for end users.',
      'Wrote unit and integration tests using [Vitest / Jest / Pytest] to prevent regressions during deployments.',
      'Optimized database queries and indexing in [PostgreSQL / MySQL / MongoDB] for [add screen or report].',
      'Documented API endpoints, setup steps, and deployment checks to speed up team onboarding.',
    ],
    skills: ['JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Python', 'SQL', 'PostgreSQL', 'Git', 'REST APIs', 'Docker', 'Testing'],
    summaries: [
      'Software developer with [X years] of hands-on experience building web applications with [key technologies]. Focused on clean, maintainable code, reliable APIs, and shipping user-facing features on schedule.',
      'Detail-oriented developer experienced in [frontend / backend / full-stack] work using [stack]. Enjoys debugging real production issues, writing clear tests, and collaborating in agile teams.',
    ],
  },
  {
    id: 'fresher-cs',
    label: 'Fresher / CS Graduate',
    experienceBullets: [
      'Built [project name], a [web / mobile / CLI] application using [tech stack] to solve [problem].',
      'Implemented user authentication, form validation, and database storage for [add feature].',
      'Debugged layout and runtime issues across desktop and mobile browsers during college project demos.',
      'Collaborated in a team of [add number] students using Git and GitHub to track tasks and pull requests.',
      'Completed coursework in Data Structures, DBMS, Operating Systems, and Computer Networks.',
      'Presented technical architecture and live demo to faculty evaluators during final-year review.',
    ],
    skills: ['C++', 'Java', 'Python', 'JavaScript', 'HTML', 'CSS', 'React', 'SQL', 'Git', 'GitHub', 'Data Structures', 'Problem Solving'],
    summaries: [
      '[Degree] graduate in [branch] from [college name] with hands-on project experience in [2–3 skills]. Looking for an entry-level software role where I can learn fast and contribute to real products.',
      'Motivated computer science fresher skilled in [languages/frameworks], with academic projects demonstrating end-to-end development and teamwork. Eager to start in a [target role] position.',
    ],
  },
  {
    id: 'data-analyst',
    label: 'Data / Business Analyst',
    experienceBullets: [
      'Cleaned, validated, and merged raw datasets in Excel and SQL to prepare weekly [sales / ops] reports.',
      'Built interactive dashboards in [Power BI / Tableau / Looker Studio] tracking [add KPIs].',
      'Wrote SQL queries using joins, CTEs, and aggregations to answer recurring stakeholder questions.',
      'Identified trends and anomalies in [dataset name] and shared concise summaries with team leads.',
      'Automated repetitive spreadsheet reporting using [Excel formulas / Python / Apps Script], saving [add hours] per week.',
      'Partnered with [operations / marketing / finance] teams to define clear metrics and report definitions.',
    ],
    skills: ['SQL', 'Excel', 'Power BI', 'Tableau', 'Python', 'Pandas', 'Data Cleaning', 'Reporting', 'Pivot Tables', 'Statistics', 'Dashboarding'],
    summaries: [
      'Analytical [target role] skilled in SQL, Excel, and [BI tool], turning raw operational data into clear reports and dashboards that support practical business decisions.',
      'Detail-focused graduate/analyst with experience cleaning datasets, writing SQL queries, and building KPI trackers for [domain]. Strong communicator who explains findings in plain language.',
    ],
  },
  {
    id: 'accountant-finance',
    label: 'Accountant / Finance',
    experienceBullets: [
      'Recorded daily vouchers, invoices, and bank entries accurately in [Tally Prime / Zoho Books / QuickBooks].',
      'Reconciled bank statements, vendor ledgers, and petty cash accounts on a [weekly / monthly] schedule.',
      'Assisted with GST return preparation, TDS tracking, and supporting documentation for audits.',
      'Prepared accounts payable and receivable ageing reports to help follow up on pending payments.',
      'Verified expense claims and purchase bills against approved budgets and POs.',
      'Maintained organized digital and physical filing of tax invoices and compliance records.',
    ],
    skills: ['Tally Prime', 'GST Filing', 'TDS', 'Bank Reconciliation', 'Microsoft Excel', 'Zoho Books', 'Accounts Payable', 'Accounts Receivable', 'Bookkeeping', 'Auditing'],
    summaries: [
      'Reliable accounting professional with [X years] of experience in bookkeeping, bank reconciliation, and GST/TDS compliance using [Tally / Excel]. Committed to accurate records and on-time monthly closings.',
      '[B.Com / M.Com / CA Inter] candidate with practical knowledge of vouchers, ledger reconciliation, and statutory filing support. Known for precision, confidentiality, and timely reporting.',
    ],
  },
  {
    id: 'sales-marketing',
    label: 'Sales & Marketing',
    experienceBullets: [
      'Managed outbound calls, WhatsApp follow-ups, and client demos for [product/service] inquiries.',
      'Maintained accurate lead stages and follow-up reminders inside [CRM name / Google Sheets].',
      'Prepared tailored quotes and pitch presentations addressing customer questions and budgets.',
      'Coordinated social media posts, basic campaign tracking, and promotional offers for [channel].',
      'Gathered customer feedback during onboarding and shared recurring objections with the product team.',
      'Met or tracked monthly targets for [calls / demos / conversions — add real figure].',
    ],
    skills: ['Lead Generation', 'CRM', 'Client Communication', 'Negotiation', 'Social Media Marketing', 'Google Sheets', 'Follow-ups', 'Presentation', 'Customer Onboarding'],
    summaries: [
      'Customer-focused sales and marketing associate experienced in lead follow-ups, client demos, and pipeline tracking. Comfortable working with targets and building clear, honest customer relationships.',
      'Energetic [role] with hands-on exposure to [B2B / B2C / digital] campaigns and customer acquisition. Skilled at communicating product value and keeping CRM records clean.',
    ],
  },
  {
    id: 'customer-support',
    label: 'Customer Support',
    experienceBullets: [
      'Handled [add daily volume] customer queries via [phone / email / chat / WhatsApp] with calm, clear answers.',
      'Logged issues accurately in [Zendesk / Freshdesk / CRM] and escalated technical bugs with repro steps.',
      'Resolved order status, billing, and account-access requests within team response-time targets.',
      'Created concise help replies and FAQ notes to keep answers consistent across shifts.',
      'Followed up with customers after ticket resolution to confirm their issue was completely fixed.',
      'Shared recurring customer pain points during weekly team syncs.',
    ],
    skills: ['Customer Service', 'Ticketing Tools', 'Email Support', 'Chat Support', 'Troubleshooting', 'CRM', 'Active Listening', 'Written Communication', 'Time Management'],
    summaries: [
      'Patient and solution-oriented customer support executive with experience resolving inquiries over [channels]. Focused on clear communication, fast follow-ups, and accurate ticket documentation.',
      'Service-minded communicator skilled in troubleshooting customer issues, managing support queues, and maintaining high accuracy under busy shift volumes.',
    ],
  },
  {
    id: 'hr-operations',
    label: 'HR & Operations',
    experienceBullets: [
      'Screened candidate profiles, scheduled interviews, and coordinated feedback across hiring managers.',
      'Supported employee onboarding by collecting documents, issuing checklists, and scheduling orientation.',
      'Maintained attendance, leave, and vendor coordination sheets accurately in Excel and Google Workspace.',
      'Drafted offer letters, joining reminders, and internal announcements using approved templates.',
      'Tracked daily operational tasks and followed up with internal teams to clear pending blockers.',
      'Handled confidential employee records carefully in line with company policies.',
    ],
    skills: ['Recruitment Coordination', 'Onboarding', 'Excel', 'Google Workspace', 'Vendor Management', 'Scheduling', 'Documentation', 'Process Tracking', 'Communication'],
    summaries: [
      'Organized HR and operations coordinator skilled in interview scheduling, onboarding workflows, and accurate documentation. Enjoys keeping teams aligned and day-to-day processes running smoothly.',
      'Detail-oriented [role] with experience supporting hiring pipelines, attendance tracking, and cross-team coordination using spreadsheets and standard HR tools.',
    ],
  },
  {
    id: 'store-admin',
    label: 'Retail / Store / Admin',
    experienceBullets: [
      'Recorded daily stock updates in Excel and matched store ledger entries with warehouse receipts.',
      'Greeted customers, answered product questions, and assisted with billing and return workflows.',
      'Checked incoming shipments against delivery challans and flagged damaged or short-delivered items.',
      'Maintained neat shelf displays, price tags, and daily opening/closing cash checklists.',
      'Coordinated courier pickups, petty cash vouchers, and office supply reorders.',
      'Supported smooth shift handovers with clear daily summary logs.',
    ],
    skills: ['Inventory Tracking', 'Microsoft Excel', 'Billing / POS', 'Store Operations', 'Cash Handling', 'Documentation', 'Vendor Coordination', 'Customer Assistance', 'Data Entry'],
    summaries: [
      'Dependable [store / admin] executive with hands-on experience in inventory logs, billing support, and daily record reconciliation. Reliable with cash, stock checks, and customer service.',
      'Hardworking operations and admin assistant skilled in accurate data entry, shipment verification, and keeping day-to-day office or store workflows organized.',
    ],
  },
];

export function getSuggestedPackForFlow(flow: string): string {
  if (flow === 'fresher') return 'fresher-cs';
  if (flow === 'experienced') return 'software-engineer';
  return 'software-engineer';
}
