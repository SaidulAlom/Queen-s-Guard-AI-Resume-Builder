import type { ResumeContent, CustomSection } from './schema';
import { ensureSectionOrder } from './schema';

/**
 * Safe import merge: never overwrites existing personal contact info or summary with blanks,
 * deduplicates skills, appends imported items with fresh unique IDs, and reveals non-empty sections.
 */
export function mergeImportedContent(current: ResumeContent, imported: ResumeContent): ResumeContent {
  const next: ResumeContent = structuredClone(current);
  const cloneWithFreshId = <T extends { id: string }>(item: T): T => ({
    ...structuredClone(item),
    id: `${item.id}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 80),
  });

  for (const k of Object.keys(next.personal) as Array<keyof ResumeContent['personal']>) {
    if (!next.personal[k].trim() && imported.personal[k].trim()) next.personal[k] = imported.personal[k];
  }

  if (!next.summary.trim() && imported.summary.trim()) next.summary = imported.summary;

  next.experience = [...next.experience, ...imported.experience.map(cloneWithFreshId)];
  next.internships = [...next.internships, ...imported.internships.map(cloneWithFreshId)];
  next.volunteer = [...next.volunteer, ...imported.volunteer.map(cloneWithFreshId)];
  next.education = [...next.education, ...imported.education.map(cloneWithFreshId)];
  next.projects = [...next.projects, ...imported.projects.map(cloneWithFreshId)];
  next.certifications = [...next.certifications, ...imported.certifications.map(cloneWithFreshId)];
  next.achievements = [...next.achievements, ...imported.achievements.map(cloneWithFreshId)];
  next.languages = [...next.languages, ...imported.languages.map(cloneWithFreshId)];
  next.publications = [...next.publications, ...imported.publications.map(cloneWithFreshId)];

  const mergeStrings = (a: string[], b: string[]) => {
    const out = [...a];
    for (const s of b) if (s.trim() && !out.some((x) => x.toLowerCase() === s.trim().toLowerCase())) out.push(s.trim());
    return out.slice(0, 100);
  };
  next.technicalSkills = mergeStrings(next.technicalSkills, imported.technicalSkills);
  next.softSkills = mergeStrings(next.softSkills, imported.softSkills);

  const importedCustom: CustomSection[] = imported.customSections.map((cs) => ({
    ...cloneWithFreshId(cs),
    items: cs.items.map(cloneWithFreshId),
  }));
  next.customSections = [...next.customSections, ...importedCustom];

  const order = [...next.sectionOrder];
  for (const k of imported.sectionOrder) if (!order.includes(k)) order.push(k);
  for (const cs of importedCustom) {
    const k = `custom:${cs.id}`;
    if (!order.includes(k)) order.push(k);
  }
  next.sectionOrder = order;

  const reveal = (key: string, nonEmpty: boolean) => {
    if (nonEmpty) next.hiddenSections = next.hiddenSections.filter((h) => h !== key);
  };
  reveal('summary', Boolean(next.summary.trim()));
  reveal('experience', next.experience.length > 0);
  reveal('internships', next.internships.length > 0);
  reveal('projects', next.projects.length > 0);
  reveal('education', next.education.length > 0);
  reveal('technicalSkills', next.technicalSkills.length > 0);
  reveal('softSkills', next.softSkills.length > 0);
  reveal('certifications', next.certifications.length > 0);
  reveal('achievements', next.achievements.length > 0);
  reveal('languages', next.languages.length > 0);
  reveal('publications', next.publications.length > 0);
  reveal('volunteer', next.volunteer.length > 0);

  return ensureSectionOrder(next);
}
