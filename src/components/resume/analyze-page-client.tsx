'use client';

import { useRouter } from 'next/navigation';
import { AtsPanel } from '@/components/resume/ats-panel';
import type { ResumeContent } from '@/features/resume/schema';

export function AnalyzePageClient({ resumeId, content, templateClass }: { resumeId: string; content: ResumeContent; templateClass: 'ATS' | 'Visual' }) {
  const router = useRouter();
  return (
    <AtsPanel
      resumeId={resumeId}
      content={content}
      templateClass={templateClass}
      showHistory
      onFixSection={(sectionKey) => router.push(`/app/resumes/${encodeURIComponent(resumeId)}/edit?tab=content&section=${encodeURIComponent(sectionKey)}`)}
    />
  );
}
