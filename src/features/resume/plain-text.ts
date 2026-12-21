import type { ResumeContent } from './schema';
import { BUILTIN_SECTION_LABELS, type BuiltinSectionKey } from './schema';

export function resumeContentToPlainText(content: ResumeContent, options: { includeContact?: boolean } = {}): string {
  const includeContact = options.includeContact ?? true;
  const lines: string[] = [];
  if (content.personal.fullName) lines.push(content.personal.fullName);
  if (content.personal.headline) lines.push(content.personal.headline);
  if (includeContact) {
    const c = [content.personal.email, content.personal.phone, content.personal.location, content.personal.linkedin, content.personal.website].map((s) => s.trim()).filter(Boolean);
    if (c.length) lines.push(c.join(' | '));
  }

  const renderWork = (items: ResumeContent['experience'], title: string) => {
    const visible = items.filter((i) => i.role || i.company || i.bullets.some((b) => b.trim()));
    if (!visible.length) return;
    lines.push(title);
    for (const i of visible) {
      const meta = [i.company, [i.startDate, i.current ? 'Present' : i.endDate].filter(Boolean).join(' - '), i.location].filter(Boolean).join(', ');
      lines.push(`${i.role}${meta ? `, ${meta}` : ''}`.trim());
      for (const b of i.bullets.filter(Boolean)) lines.push(`- ${b}`);
    }
    lines.push('');
  };

  const renderSection = (key: string) => {
    switch (key) {
      case 'summary':
        if (content.summary.trim()) lines.push(BUILTIN_SECTION_LABELS.summary.toUpperCase(), content.summary.trim(), '');
        break;
      case 'experience':
        renderWork(content.experience, 'WORK EXPERIENCE');
        break;
      case 'internships':
        renderWork(content.internships, 'INTERNSHIPS');
        break;
      case 'volunteer':
        renderWork(content.volunteer, 'VOLUNTEER EXPERIENCE');
        break;
      case 'projects':
        if (content.projects.some((p) => p.name || p.bullets.some(Boolean))) {
          lines.push('PROJECTS');
          for (const p of content.projects) {
            if (!p.name && !p.bullets.length) continue;
            lines.push(`${p.name}${p.techStack ? ` (${p.techStack})` : ''}`);
            for (const b of p.bullets.filter(Boolean)) lines.push(`- ${b}`);
          }
          lines.push('');
        }
        break;
      case 'education':
        if (content.education.some((e) => e.degree || e.institution)) {
          lines.push('EDUCATION');
          for (const e of content.education) {
            lines.push([e.degree, e.fieldOfStudy].filter(Boolean).join(' in ') + (e.institution ? ` — ${e.institution}` : '') + (e.endDate || e.startDate ? ` (${[e.startDate, e.endDate].filter(Boolean).join('–')})` : '') + (e.grade ? ` · ${e.grade}` : ''));
          }
          lines.push('');
        }
        break;
      case 'technicalSkills':
        if (content.technicalSkills.length) lines.push('TECHNICAL SKILLS', content.technicalSkills.join(', '), '');
        break;
      case 'softSkills':
        if (content.softSkills.length) lines.push('SOFT SKILLS', content.softSkills.join(', '), '');
        break;
      case 'certifications':
        if (content.certifications.some((c) => c.name)) {
          lines.push('CERTIFICATIONS');
          for (const c of content.certifications) if (c.name) lines.push(`- ${c.name}${c.issuer ? `, ${c.issuer}` : ''}${c.date ? ` (${c.date})` : ''}`);
          lines.push('');
        }
        break;
      case 'achievements':
        if (content.achievements.some((a) => a.title || a.description)) {
          lines.push('ACHIEVEMENTS');
          for (const a of content.achievements) if (a.title || a.description) lines.push(`- ${[a.title, a.description].filter(Boolean).join(': ')}`);
          lines.push('');
        }
        break;
      case 'languages':
        if (content.languages.some((l) => l.name)) lines.push('LANGUAGES', content.languages.map((l) => `${l.name}${l.proficiency ? ` (${l.proficiency})` : ''}`).join(', '), '');
        break;
      case 'publications':
        if (content.publications.some((p) => p.title)) {
          lines.push('PUBLICATIONS');
          for (const p of content.publications) if (p.title) lines.push(`- ${p.title}${p.publisher ? ` — ${p.publisher}` : ''}`);
          lines.push('');
        }
        break;
      default:
        if (key.startsWith('custom:')) {
          const cs = content.customSections.find((c) => `custom:${c.id}` === key);
          if (cs && cs.items.length) {
            lines.push(cs.title.toUpperCase());
            for (const item of cs.items) {
              if (item.heading) lines.push([item.heading, item.subheading, item.dateRange].filter(Boolean).join(' · '));
              if (item.description) lines.push(item.description);
              for (const b of item.bullets.filter(Boolean)) lines.push(`- ${b}`);
            }
            lines.push('');
          }
        }
    }
  };

  for (const key of content.sectionOrder) {
    if (!content.hiddenSections.includes(key)) renderSection(key);
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function resumeSectionsSummary(content: ResumeContent): Record<string, string> {
  const sections: Record<string, string> = {};
  if (content.summary.trim()) sections.summary = content.summary;
  const dumpExp = (items: ResumeContent['experience']) => items.map((i) => `${i.role} at ${i.company}: ${i.bullets.filter(Boolean).join(' ')}`).join('\n');
  if (content.experience.length) sections.experience = dumpExp(content.experience);
  if (content.projects.length) sections.projects = content.projects.map((p) => `${p.name} (${p.techStack}): ${p.bullets.filter(Boolean).join(' ')}`).join('\n');
  if (content.internships.length) sections.internships = dumpExp(content.internships);
  if (content.education.length) sections.education = content.education.map((e) => `${e.degree} ${e.institution}`).join('; ');
  if (content.technicalSkills.length) sections.skills = content.technicalSkills.join(', ');
  for (const k of Object.keys(BUILTIN_SECTION_LABELS) as BuiltinSectionKey[]) void k;
  return sections;
}
