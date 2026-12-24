'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Undo2, Redo2, Save, Download, History, Upload, WifiOff, CloudCheck, Loader2, Sparkles, Menu, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { CreditMeter } from '@/components/credit-meter';
import { ResumePreview } from '@/components/resume/resume-preview';
import { ExportModal, ExportControls } from '@/components/resume/export-modal';
import { AtsPanel } from '@/components/resume/ats-panel';
import { buildResumeBlocks } from '@/features/resume/blocks';
import { paginateResume } from '@/features/resume/pagination';
import { getTemplateBySlug, createDefaultDesign } from '@/features/templates/catalog';
import type { ResumeWithMeta } from '@/features/templates/types';
import type { ResumeContent, ResumeDesign, ResumeFlow } from '@/features/resume/schema';
import { applySuggestionToContent, addConfirmedSkill } from '@/features/resume/facts';
import { createEmptyResumeContent as schemaCreateEmpty } from '@/features/resume/schema';
import { saveLocalDraft, getLocalDraft } from '@/features/resume/local-store';
import { apiFetch, ClientApiError } from '@/lib/client-api';
import {
  PersonalEditor, SummaryEditor, ExperienceEditor, InternshipsEditor, VolunteerEditor,
  EducationEditor, ProjectsEditor, SkillsEditor, CertificationsEditor, AchievementsEditor,
  LanguagesEditor, PublicationsEditor, CustomSectionsEditor,
} from './content-sections';
import { SectionOrganizer } from './section-sorter';
import { DesignPanel, type ActiveTemplateInfo } from './design-panel';
import { VersionsModal } from './versions-modal';
import { TailorPanel } from './tailor-panel';
import { AiHelperModal, type AiModalRequest } from './ai-helper-modal';
import { ImportReviewModal } from '@/components/import/import-review-modal';
import { WizardSteps } from './wizard-steps';
import { PhrasePicker } from './phrase-picker';
import { getSuggestedPackForFlow } from '@/features/resume/phrase-library';
import { guidedCurriculum, type GuidedQuestion } from '@/features/resume/guided-interview';

type TabKey = 'content' | 'design' | 'analyze' | 'tailor' | 'export';
type ContentMode = 'form' | 'wizard' | 'chat';
type SaveState = 'saved_local' | 'dirty' | 'saving' | 'saved_cloud' | 'offline' | 'error';

export function ResumeEditor({
  initialResume,
  templates,
  initialFlow = 'general',
  initialTemplateSlug = 'ats-classic',
  initialTab = 'content',
  initialContentMode = 'form',
  initialSection,
  tailoringEntitled = false,
}: {
  initialResume: ResumeWithMeta | null;
  templates: ActiveTemplateInfo[];
  initialFlow?: ResumeFlow;
  initialTemplateSlug?: string;
  initialTab?: TabKey;
  initialContentMode?: ContentMode;
  initialSection?: string | null;
  tailoringEntitled?: boolean;
}) {
  const router = useRouter();
  const initialContent = useMemo(() => initialResume?.content ?? createInitialContent(initialFlow, initialTemplateSlug), [initialResume, initialFlow, initialTemplateSlug]);
  const initialDesign = useMemo(() => initialResume?.design ?? createDefaultDesign(initialTemplateSlug), [initialResume, initialTemplateSlug]);

  const [content, setContent] = useState<ResumeContent>(initialContent);
  const [design, setDesign] = useState<ResumeDesign>(initialDesign);
  const [title, setTitle] = useState(initialResume?.title ?? defaultTitle(initialFlow));
  const [paper, setPaper] = useState<'A4' | 'Letter'>(initialResume?.paper ?? 'A4');
  const [cloudId, setCloudId] = useState<string | null>(initialResume?.id ?? null);
  const [version, setVersion] = useState<number>(initialResume?.version ?? 0);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved_local');
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('Saved locally on this device');
  const [online, setOnline] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [contentMode, setContentMode] = useState<ContentMode>(initialContentMode);
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [previewZoom, setPreviewZoom] = useState<'fit' | number>('fit');
  const [fittedScale, setFittedScale] = useState<number>(1);
  const [undoStack, setUndoStack] = useState<ResumeContent[]>([]);
  const [redoStack, setRedoStack] = useState<ResumeContent[]>([]);
  const [localDraftId, setLocalDraftId] = useState<string>(() => initialResume ? `cloud:${initialResume.id}` : 'pending-init');
  const [recoveryBanner, setRecoveryBanner] = useState<string | null>(null);

  // Modals & sub-panels
  const [exportOpen, setExportOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aiRequest, setAiRequest] = useState<AiModalRequest | null>(null);
  const [conflictCopy, setConflictCopy] = useState<ResumeWithMeta | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Credits & plan status
  const [credits, setCredits] = useState<{ light: number; deep: number } | null>(null);
  const [tailoringFlag, setTailoringFlag] = useState(tailoringEntitled);
  const [taskCostMap, setTaskCostMap] = useState<Record<string, { pool: 'light' | 'deep'; amount: number }>>({});

  // Fresher guided chat
  const [chatCursor, setChatCursor] = useState(0);
  const [chatAnswer, setChatAnswer] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatReply, setChatReply] = useState<string | null>(null);
  const [pendingChatContent, setPendingChatContent] = useState<ResumeContent | null>(null);

  // Refs for freshest values in timers & keyboard handlers
  const stateRef = useRef({ content, design, title, paper, version, cloudId });
  stateRef.current = { content, design, title, paper, version, cloudId };
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastGroupRef = useRef<string>('');
  const lastEditTsRef = useRef<number>(0);
  const savingBusyRef = useRef(false);

  const tpl = getTemplateBySlug(design.templateSlug) ?? getTemplateBySlug('ats-classic')!;
  const estimatedPages = useMemo(() => {
    try {
      const blocks = buildResumeBlocks(content, tpl, design, { showEmpty: false });
      return Math.max(1, paginateResume(blocks, paper, design).length);
    } catch {
      return 1;
    }
  }, [content, tpl, design, paper]);

  const writeLocalImmediately = useCallback((nextContent: ResumeContent, nextDesign: ResumeDesign, nextTitle: string, isDirty: boolean) => {
    const lid = localDraftId === 'pending-init' ? (stateRef.current.cloudId ? `cloud:${stateRef.current.cloudId}` : 'local-default') : localDraftId;
    void saveLocalDraft({
      localId: lid,
      cloudId: stateRef.current.cloudId,
      title: nextTitle,
      templateSlug: nextDesign.templateSlug || 'ats-classic',
      flow: initialFlow,
      content: nextContent,
      design: nextDesign,
      paper: stateRef.current.paper,
      baseVersion: stateRef.current.version,
      dirty: isDirty,
      updatedAt: new Date().toISOString(),
      remoteUpdatedAt: initialResume?.updatedAt ?? null,
    });
  }, [localDraftId, initialFlow, initialResume]);

  const patchCloudNow = useCallback(async (opts: { overrideVersion?: number; isManual?: boolean } = {}): Promise<boolean> => {
    const st = stateRef.current;
    if (!st.cloudId) return false;
    if (!navigator.onLine) {
      setSaveState('offline');
      setLastSavedLabel('Offline — saved on this device');
      return false;
    }
    if (savingBusyRef.current && !opts.isManual) return false;
    savingBusyRef.current = true;
    setSaveState('saving');
    try {
      const res = await apiFetch<{ version: number; resume: ResumeWithMeta }>(`/api/resumes/${st.cloudId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: st.title,
          content: st.content,
          design: { ...st.design, templateSlug: st.design.templateSlug || 'ats-classic' },
          paper: st.paper,
          version: opts.overrideVersion ?? st.version,
        }),
      });
      const freshVer = res.version ?? res.resume?.version ?? st.version + 1;
      stateRef.current.version = freshVer;
      setVersion(freshVer);
      setDirty(false);
      setSaveState('saved_cloud');
      setLastSavedLabel(`Saved to cloud · v${freshVer}`);
      writeLocalImmediately(st.content, st.design, st.title, false);
      setConflictCopy(null);
      return true;
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'VERSION_CONFLICT') {
        const det = err.details as { serverCopy?: ResumeWithMeta } | undefined;
        if (det?.serverCopy) setConflictCopy(det.serverCopy);
        setSaveState('error');
        setBannerError('This resume was updated in another tab or device. Review both copies — your draft on this page is safe.');
      } else {
        setSaveState('error');
        setBannerError(err instanceof Error ? err.message : 'Cloud save failed. Your work is still saved on this device.');
      }
      writeLocalImmediately(st.content, st.design, st.title, true);
      return false;
    } finally {
      savingBusyRef.current = false;
    }
  }, [writeLocalImmediately]);

  const scheduleServerSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const st = stateRef.current;
      if (st.cloudId) {
        void patchCloudNow();
      } else {
        setSaveState('saved_local');
        setLastSavedLabel('Saved on this device');
      }
    }, 1500); // Exact 1.5s autosave debounce per PRD §11.4
  }, [patchCloudNow]);

  const mutateContent = useCallback((updater: (prev: ResumeContent) => ResumeContent, opts: { groupKey?: string; forceSnapshot?: boolean } = {}) => {
    const prev = stateRef.current.content;
    const next = updater(prev);
    if (next === prev) return;
    const now = Date.now();
    const group = opts.groupKey ?? 'typing';
    const shouldSnapshot = opts.forceSnapshot || group !== lastGroupRef.current || now - lastEditTsRef.current > 1500;
    lastGroupRef.current = group;
    lastEditTsRef.current = now;
    if (shouldSnapshot) {
      setUndoStack((u) => [...u.slice(-99), structuredClone(prev)]); // Max 100 undo steps
      setRedoStack([]);
    }
    stateRef.current.content = next;
    setContent(next);
    setDirty(true);
    setSaveState('dirty');
    writeLocalImmediately(next, stateRef.current.design, stateRef.current.title, true);
    scheduleServerSave();
  }, [scheduleServerSave, writeLocalImmediately]);

  const mutateDesign = useCallback((next: ResumeDesign, extra?: { paper?: 'A4' | 'Letter'; sectionOrder?: string[] }) => {
    stateRef.current.design = next;
    setDesign(next);
    if (extra?.paper) {
      stateRef.current.paper = extra.paper;
      setPaper(extra.paper);
    }
    setDirty(true);
    writeLocalImmediately(stateRef.current.content, next, stateRef.current.title, true);
    scheduleServerSave();
  }, [scheduleServerSave, writeLocalImmediately]);

  const doUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1]!;
      const current = stateRef.current.content;
      setRedoStack((r) => [...r.slice(-99), current]);
      stateRef.current.content = previous;
      setContent(previous);
      writeLocalImmediately(previous, stateRef.current.design, stateRef.current.title, true);
      scheduleServerSave();
      return u.slice(0, -1);
    });
  }, [scheduleServerSave, writeLocalImmediately]);

  const doRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const nextC = r[r.length - 1]!;
      const current = stateRef.current.content;
      setUndoStack((u) => [...u.slice(-99), current]);
      stateRef.current.content = nextC;
      setContent(nextC);
      writeLocalImmediately(nextC, stateRef.current.design, stateRef.current.title, true);
      scheduleServerSave();
      return r.slice(0, -1);
    });
  }, [scheduleServerSave, writeLocalImmediately]);

  // Initial client-only hydration: assign local draft key and recover unsaved local edits if newer.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        if (initialResume) {
          const lid = `cloud:${initialResume.id}`;
          if (active) setLocalDraftId(lid);
          const saved = await getLocalDraft(lid).catch(() => null);
          if (active && saved && saved.dirty && Date.parse(saved.updatedAt) > Date.parse(initialResume.updatedAt)) {
            stateRef.current.content = saved.content;
            stateRef.current.design = saved.design;
            setContent(saved.content);
            setDesign(saved.design);
            setRecoveryBanner('We restored unsynced edits from this browser that were newer than the last cloud save.');
          }
        } else {
          const sp = new URLSearchParams(window.location.search);
          let did = sp.get('draftId');
          if (!did) {
            did = window.localStorage.getItem('qg_active_local_draft_id') || crypto.randomUUID();
            window.localStorage.setItem('qg_active_local_draft_id', did);
            const url = new URL(window.location.href);
            url.searchParams.set('draftId', did);
            window.history.replaceState(window.history.state, '', url.toString());
          }
          const lid = `local:${did}`;
          if (active) setLocalDraftId(lid);
          const saved = await getLocalDraft(lid).catch(() => null);
          if (active && saved && saved.cloudId === null) {
            stateRef.current.content = saved.content;
            stateRef.current.design = saved.design;
            stateRef.current.title = saved.title;
            setContent(saved.content);
            setDesign(saved.design);
            setTitle(saved.title);
            setPaper(saved.paper);
          }
        }
      })();
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [initialResume]);

  // Online/offline listeners & keyboard undo/redo
  useEffect(() => {
    const goOffline = () => { setOnline(false); setSaveState('offline'); setLastSavedLabel('Offline — editing continues locally'); };
    const goOnline = () => {
      setOnline(true);
      if (stateRef.current.cloudId) setTimeout(() => { void patchCloudNow(); }, 300);
      else setSaveState('saved_local');
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); }
      else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
      else if (e.key.toLowerCase() === 's') { e.preventDefault(); void saveNow(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doUndo, doRedo, patchCloudNow]);

  // Refresh credits/entitlements
  useEffect(() => {
    if (localDraftId === 'pending-init' && !initialResume) return;
    const cid = cloudId ?? '';
    let active = true;
    apiFetch<{
      entitlements: { tailoring: boolean };
      credits: { light: number; deep: number };
      ai: { taskCosts: Record<string, { pool: 'light' | 'deep'; amount: number }> };
    }>(`/api/account/status${cid ? `?resumeId=${encodeURIComponent(cid)}` : ''}`)
      .then((s) => {
        if (!active) return;
        setCredits({ light: s.credits.light, deep: s.credits.deep });
        setTailoringFlag(s.entitlements.tailoring);
        setTaskCostMap(s.ai.taskCosts || {});
      })
      .catch(() => { /* guest without session yet — credits appear once synced */ });
    return () => { active = false; };
  }, [cloudId, localDraftId, initialResume]);

  useEffect(() => {
    if (!initialSection) return;
    const t = setTimeout(() => {
      document.getElementById(`section-${initialSection}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 400);
    return () => clearTimeout(t);
  }, [initialSection]);

  async function saveNow() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (cloudId) {
      await patchCloudNow({ isManual: true });
    } else {
      await ensureCloudResume();
    }
  }

  // Saves to cloud (starting a free guest session automatically if needed so refresh/signup retain everything).
  async function ensureCloudResume(): Promise<string | null> {
    const st = stateRef.current;
    if (st.cloudId) {
      const ok = await patchCloudNow({ isManual: true });
      return ok ? st.cloudId : st.cloudId;
    }
    setSaveState('saving');
    try {
      await apiFetch('/api/session/guest', { method: 'POST' });
      const created = await apiFetch<{ resume: ResumeWithMeta }>('/api/resumes', {
        method: 'POST',
        body: JSON.stringify({
          title: st.title,
          content: st.content,
          design: { ...st.design, templateSlug: st.design.templateSlug },
          paper: st.paper,
        }),
      });
      const newId = created.resume.id;
      stateRef.current.cloudId = newId;
      stateRef.current.version = created.resume.version;
      setCloudId(newId);
      setVersion(created.resume.version);
      setDirty(false);
      setSaveState('saved_cloud');
      setLastSavedLabel(`Saved to cloud · v${created.resume.version}`);
      // Migrate local draft mapping to cloud key without losing edits.
      const lid = `cloud:${newId}`;
      setLocalDraftId(lid);
      await saveLocalDraft({
        localId: lid,
        cloudId: newId,
        title: st.title,
        templateSlug: st.design.templateSlug,
        flow: initialFlow,
        content: st.content,
        design: st.design,
        paper: st.paper,
        baseVersion: created.resume.version,
        dirty: false,
        updatedAt: new Date().toISOString(),
        remoteUpdatedAt: created.resume.updatedAt,
      });
      window.history.replaceState(window.history.state, '', `/app/resumes/${newId}/edit`);
      void apiFetch<{ credits: { light: number; deep: number }; entitlements: { tailoring: boolean } }>('/api/account/status')
        .then((s) => { setCredits({ light: s.credits.light, deep: s.credits.deep }); setTailoringFlag(s.entitlements.tailoring); })
        .catch(() => undefined);
      return newId;
    } catch (err) {
      setSaveState('error');
      setBannerError(err instanceof Error ? err.message : 'Could not sync to cloud — your work is still saved on this device.');
      return null;
    }
  }

  function handleFixSection(secKey: string) {
    setContentMode('form');
    setActiveTab('content');
    setMobilePane('edit');
    if (content.hiddenSections.includes(secKey)) {
      mutateContent((c) => ({ ...c, hiddenSections: c.hiddenSections.filter((k) => k !== secKey) }), { groupKey: `unhide-${Date.now()}`, forceSnapshot: true });
    }
    setTimeout(() => {
      (document.getElementById(`section-${secKey}`) || document.getElementById('section-personal'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }

  async function sendChatAnswer(answerText: string) {
    if (!answerText.trim()) return;
    setChatBusy(true);
    try {
      const curriculum = guidedCurriculum(initialFlow);
      const curQ: GuidedQuestion | undefined = curriculum[chatCursor];
      const res = await apiFetch<{
        proposedContent: ResumeContent;
        nextQuestion: { id: string; question: string; hint: string } | null;
        questionNumber: number;
        done: boolean;
        appliedFactSummary: string | null;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ flow: initialFlow, cursor: chatCursor, answer: answerText, currentQuestionId: curQ?.id ?? null, content: stateRef.current.content }),
      });
      setPendingChatContent(res.proposedContent);
      setChatCursor(res.questionNumber);
      setChatReply(res.appliedFactSummary || res.nextQuestion?.question || 'Interview complete!');
      setChatAnswer('');
    } catch (err) {
      setChatReply(err instanceof Error ? err.message : 'Chat could not respond. You can always type in Form mode.');
    } finally {
      setChatBusy(false);
    }
  }

  function renderSectionEditor(key: string): React.ReactNode {
    switch (key) {
      case 'summary':
        return <SummaryEditor value={content.summary} onChange={(v) => mutateContent((c) => ({ ...c, summary: v }), { groupKey: 'summary' })} onAiClick={() => setAiRequest({ task: 'summary', fieldId: 'summary' })} />;
      case 'experience':
        return <ExperienceEditor items={content.experience} onChange={(items) => mutateContent((c) => ({ ...c, experience: items }), { groupKey: 'exp-items', forceSnapshot: true })} onAiBullet={(itemId, bi) => setAiRequest({ task: 'bullets', fieldId: `exp:${itemId}:b:${bi}` })} />;
      case 'internships':
        return <InternshipsEditor items={content.internships} onChange={(items) => mutateContent((c) => ({ ...c, internships: items }), { groupKey: 'intern-items', forceSnapshot: true })} onAiBullet={(itemId, bi) => setAiRequest({ task: 'bullets', fieldId: `intern:${itemId}:b:${bi}` })} />;
      case 'volunteer':
        return <VolunteerEditor items={content.volunteer} onChange={(items) => mutateContent((c) => ({ ...c, volunteer: items }), { groupKey: 'vol-items', forceSnapshot: true })} onAiBullet={(itemId, bi) => setAiRequest({ task: 'bullets', fieldId: `vol:${itemId}:b:${bi}` })} />;
      case 'education':
        return <EducationEditor items={content.education} onChange={(items) => mutateContent((c) => ({ ...c, education: items }), { groupKey: 'edu-items', forceSnapshot: true })} />;
      case 'projects':
        return <ProjectsEditor items={content.projects} onChange={(items) => mutateContent((c) => ({ ...c, projects: items }), { groupKey: 'proj-items', forceSnapshot: true })} onAiBullet={(itemId, bi) => setAiRequest({ task: 'bullets', fieldId: `proj:${itemId}:b:${bi}` })} />;
      case 'technicalSkills':
        return <SkillsEditor label="Technical skills" skills={content.technicalSkills} onChange={(s) => mutateContent((c) => ({ ...c, technicalSkills: s }), { groupKey: 'tech-skills', forceSnapshot: true })} />;
      case 'softSkills':
        return <SkillsEditor label="Soft skills" skills={content.softSkills} onChange={(s) => mutateContent((c) => ({ ...c, softSkills: s }), { groupKey: 'soft-skills', forceSnapshot: true })} />;
      case 'certifications':
        return <CertificationsEditor items={content.certifications} onChange={(items) => mutateContent((c) => ({ ...c, certifications: items }), { groupKey: 'certs', forceSnapshot: true })} />;
      case 'achievements':
        return <AchievementsEditor items={content.achievements} onChange={(items) => mutateContent((c) => ({ ...c, achievements: items }), { groupKey: 'ach', forceSnapshot: true })} />;
      case 'languages':
        return <LanguagesEditor items={content.languages} onChange={(items) => mutateContent((c) => ({ ...c, languages: items }), { groupKey: 'langs', forceSnapshot: true })} />;
      case 'publications':
        return <PublicationsEditor items={content.publications} onChange={(items) => mutateContent((c) => ({ ...c, publications: items }), { groupKey: 'pubs', forceSnapshot: true })} />;
      default: {
        if (key.startsWith('custom:')) {
          const cid = key.slice('custom:'.length);
          const sec = content.customSections.find((s) => s.id === cid);
          if (!sec) return null;
          return <CustomSectionsEditor sections={[sec]} onChange={(arr) => { if (arr[0]) mutateContent((c) => ({ ...c, customSections: c.customSections.map((x) => x.id === sec.id ? arr[0]! : x) }), { groupKey: `cus-${cid}`, forceSnapshot: true }); }} />;
        }
        return null;
      }
    }
  }

  function sectionTitle(key: string): string {
    if (key.startsWith('custom:')) return content.customSections.find((c) => c.id === key.slice(7))?.title || 'Custom section';
    const map: Record<string, string> = {
      summary: 'Professional summary',
      experience: 'Work experience',
      projects: 'Projects',
      education: 'Education',
      internships: 'Internships',
      technicalSkills: 'Technical skills',
      softSkills: 'Soft skills',
      certifications: 'Certifications',
      achievements: 'Achievements',
      languages: 'Languages',
      publications: 'Publications',
      volunteer: 'Volunteer experience',
    };
    return map[key] ?? key;
  }

  const curriculum = guidedCurriculum(initialFlow);
  const currentQ = curriculum[Math.min(chatCursor, Math.max(0, curriculum.length - 1))]!;
  const chatComplete = chatCursor >= curriculum.length;

  const costLabelFor = (taskKey: string) => {
    const s = taskCostMap[taskKey];
    return s ? `${s.amount} ${s.pool} credit${s.amount === 1 ? '' : 's'} per run` : undefined;
  };

  return (
    <div id="editor-workspace" className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Top editor toolbar */}
      <div className="sticky top-0 z-30 rounded-t-lg border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Link href="/app" className="inline-flex h-11 items-center rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">← Dashboard</Link>
            <div className="min-w-[130px] max-w-xs flex-1">
              <label htmlFor="editor-title" className="sr-only">Resume title</label>
              <Input
                id="editor-title"
                value={title}
                maxLength={120}
                onChange={(e) => {
                  setTitle(e.target.value);
                  stateRef.current.title = e.target.value;
                  setDirty(true);
                  writeLocalImmediately(stateRef.current.content, stateRef.current.design, e.target.value, true);
                  scheduleServerSave();
                }}
                className="h-10 min-h-11 font-semibold"
              />
            </div>
            <div className="hidden items-center gap-1.5 text-xs text-slate-500 md:flex" role="status" aria-live="polite">
              {!online ? <WifiOff className="h-3.5 w-3.5 text-[#B45309]" /> : saveState === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudCheck className="h-3.5 w-3.5 text-[#15803D]" />}
              <span>{lastSavedLabel}{dirty ? ' · unsaved changes' : ''}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Button type="button" variant="outline" size="icon" aria-label="Undo last change" title="Undo (Ctrl/Cmd+Z)" disabled={undoStack.length === 0} onClick={doUndo}><Undo2 className="h-4 w-4" /></Button>
            <Button type="button" variant="outline" size="icon" aria-label="Redo change" title="Redo (Ctrl+Shift+Z)" disabled={redoStack.length === 0} onClick={doRedo}><Redo2 className="h-4 w-4" /></Button>
            <Button type="button" variant="outline" size="md" className="hidden md:inline-flex" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" /> Import</Button>
            {cloudId ? (
              <Button type="button" variant="outline" size="md" className="hidden sm:inline-flex" onClick={() => setVersionsOpen(true)}><History className="h-4 w-4" /> Versions</Button>
            ) : null}
            <Button type="button" variant="outline" size="md" onClick={saveNow}><Save className="h-4 w-4" /> {cloudId ? 'Save' : 'Save to cloud'}</Button>
            <Button type="button" size="md" onClick={() => { setExportOpen(true); }}><Download className="h-4 w-4" /> Export</Button>
          </div>
        </div>
        {!online ? (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            You’re offline. Keep typing — your work saves on this device and will sync automatically when you reconnect.
          </div>
        ) : null}
      </div>

      <div className="mx-auto max-w-[1600px] space-y-4 px-3 pt-3 sm:px-4">
        {bannerError ? <Alert variant={conflictCopy ? 'warning' : 'danger'}>{bannerError} {cloudId ? <button type="button" className="ml-3 font-semibold underline" onClick={() => void patchCloudNow({ isManual: true })}>Try saving again</button> : null}</Alert> : null}
        {recoveryBanner ? (
          <Alert variant="info">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{recoveryBanner}</span>
              <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => {
                writeLocalImmediately(stateRef.current.content, stateRef.current.design, stateRef.current.title, false);
                setRecoveryBanner(null);
              }}>Keep these edits</Button>
            </div>
          </Alert>
        ) : null}
        {!cloudId ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <span>Your draft is saved automatically in this browser (refresh-safe). Sync to a free guest cloud session to download files and keep it on any device — no email required.</span>
            <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={ensureCloudResume}>Sync to free cloud (1 click)</Button>
          </div>
        ) : null}
      </div>

      {/* Mobile Edit / Preview switch */}
      <div className="mx-auto max-w-[1600px] px-3 pt-3 lg:hidden sm:px-4">
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-200 p-1 dark:bg-slate-800" role="group" aria-label="Mobile editor view">
          <button type="button" onClick={() => setMobilePane('edit')} className={`flex min-h-11 items-center justify-center rounded-md text-sm font-semibold ${mobilePane === 'edit' ? 'bg-white text-[#1D4ED8] shadow-sm dark:bg-slate-950' : 'text-slate-700 dark:text-slate-200'}`}>
            <Menu className="mr-1.5 h-4 w-4" /> Edit
          </button>
          <button type="button" onClick={() => setMobilePane('preview')} className={`flex min-h-11 items-center justify-center rounded-md text-sm font-semibold ${mobilePane === 'preview' ? 'bg-white text-[#1D4ED8] shadow-sm dark:bg-slate-950' : 'text-slate-700 dark:text-slate-200'}`}>
            Live preview ({estimatedPages} page{estimatedPages === 1 ? '' : 's'})
          </button>
        </div>
      </div>

      <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-[1600px] gap-5 px-3 py-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:grid-cols-[minmax(0,1fr)_minmax(480px,620px)] sm:px-4">
        {/* Left editing column */}
        <div className={`min-w-0 space-y-4 ${mobilePane === 'edit' ? 'block' : 'hidden lg:block'}`}>
          <div className="flex w-full flex-wrap min-h-11 items-center gap-1 rounded-lg bg-slate-100 p-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200" role="group" aria-label="Editor sections">
            {([['content', 'Content'], ['design', 'Design'], ['analyze', 'Analyze'], ['tailor', 'Tailor'], ['export', 'Export']] as Array<[TabKey, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-2 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${activeTab === key ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white' : 'text-slate-700 dark:text-slate-200'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={activeTab === 'content' ? 'block space-y-4' : 'hidden'}>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 dark:bg-slate-900">
              <div className="flex flex-wrap gap-1">
                <button type="button" onClick={() => setContentMode('wizard')} className={`min-h-11 rounded-md px-3 text-sm font-medium ${contentMode === 'wizard' ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200' : 'text-slate-600 dark:text-slate-300'}`}>Step-by-step wizard</button>
                <button type="button" onClick={() => setContentMode('form')} className={`min-h-11 rounded-md px-3 text-sm font-medium ${contentMode === 'form' ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200' : 'text-slate-600 dark:text-slate-300'}`}>Form editor</button>
                <button type="button" onClick={() => setContentMode('chat')} className={`flex min-h-11 items-center gap-1 rounded-md px-3 text-sm font-medium ${contentMode === 'chat' ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200' : 'text-slate-600 dark:text-slate-300'}`}><Sparkles className="h-3.5 w-3.5" /> Guided questions</button>
              </div>
              {contentMode === 'form' ? (
                <p className="px-2 text-xs text-slate-500">Free templates: 3 · Pro templates preview freely</p>
              ) : null}
            </div>

            {contentMode === 'wizard' ? (
              <WizardSteps
                content={content}
                flow={initialFlow}
                onMutateContent={mutateContent}
                onAiRequest={setAiRequest}
                onJumpTab={(t) => setActiveTab(t)}
              />
            ) : contentMode === 'chat' ? (
              <div className="space-y-4 rounded-lg border border-blue-200 bg-white p-4 dark:border-blue-900 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Fresher / role builder · Question {Math.min(chatCursor + 1, curriculum.length)} of {curriculum.length}</span>
                  <Badge variant="free">0 credits · fact-locked</Badge>
                </div>
                {!chatComplete ? (
                  <>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{currentQ?.question}</h3>
                      <p className="mt-1 text-xs text-slate-500">{currentQ?.hint}</p>
                    </div>
                    <div>
                      <label htmlFor="guided-answer" className="sr-only">Your answer</label>
                      <textarea id="guided-answer" rows={3} value={chatAnswer} onChange={(e) => setChatAnswer(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-600 dark:bg-slate-950" placeholder="Type your real answer here…" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" className="min-h-11" disabled={chatBusy || !chatAnswer.trim()} onClick={() => sendChatAnswer(chatAnswer)}>
                        {chatBusy ? 'Reading…' : 'Add my answer & next question'}
                      </Button>
                      <Button type="button" variant="outline" className="min-h-11" disabled={chatBusy} onClick={() => sendChatAnswer('skip')}>Skip</Button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Interview complete! Review the suggested details below and apply them when ready.</p>
                )}
                {pendingChatContent ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Ready from your answers (not in resume until you confirm)</p>
                    {chatReply ? <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">{chatReply}</p> : null}
                    <Button type="button" size="sm" variant="success" className="mt-2 min-h-11" onClick={() => {
                      mutateContent(() => pendingChatContent, { groupKey: `chat-${Date.now()}`, forceSnapshot: true });
                      setPendingChatContent(null);
                      setChatReply('Added! Review it in Form editor or the live preview.');
                    }}>
                      Confirm &amp; put in my resume
                    </Button>
                  </div>
                ) : null}
                {chatReply && !pendingChatContent ? <p className="text-xs text-slate-600 dark:text-slate-300">{chatReply}</p> : null}
                <p className="text-xs text-slate-500">We never add fake companies, never change your real dates to hide gaps, and projects sit right next to education for freshers.</p>
              </div>
            ) : (
              <>
                <section id="section-personal" className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Personal details</h3>
                  <PersonalEditor value={content.personal} onChange={(p) => mutateContent((c) => ({ ...c, personal: p }), { groupKey: 'personal' })} />
                </section>

                <SectionOrganizer
                  content={content}
                  onChange={(next) => mutateContent(() => next, { groupKey: `organize-${Date.now()}`, forceSnapshot: true })}
                  onSnapshotNow={() => setUndoStack((u) => [...u.slice(-99), structuredClone(stateRef.current.content)])}
                />


                {content.sectionOrder.map((key) => {
                  const hidden = content.hiddenSections.includes(key);
                  const body = renderSectionEditor(key);
                  if (!body) return null;
                  return (
                    <section key={key} id={`section-${key}`} className={`rounded-lg border bg-white p-4 dark:bg-slate-900 ${hidden ? 'border-dashed border-slate-300 opacity-80 dark:border-slate-700' : 'border-slate-200 dark:border-slate-700'}`}>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{sectionTitle(key)} {hidden ? <span className="ml-2 text-xs font-normal text-slate-500">(hidden from preview)</span> : null}</h3>
                        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={!hidden}
                            onChange={() => mutateContent((c) => ({ ...c, hiddenSections: hidden ? c.hiddenSections.filter((h) => h !== key) : [...c.hiddenSections, key] }), { groupKey: `toggle-${key}-${Date.now()}`, forceSnapshot: true })}
                            className="h-4 w-4 accent-blue-700"
                          />
                          Show
                        </label>
                      </div>
                      {body}
                      {(key === 'experience' || key === 'technicalSkills' || key === 'summary') ? (
                        <details className="mt-3">
                          <summary className="cursor-pointer select-none text-xs font-semibold text-[#1D4ED8] hover:underline">
                            {key === 'experience' ? '+ Browse pre-written bullet starters' : key === 'technicalSkills' ? '+ Browse suggested role skills' : '+ Browse ready-made summary starters'}
                          </summary>
                          <div className="mt-2">
                            <PhrasePicker
                              kind={key === 'experience' ? 'bullets' : key === 'technicalSkills' ? 'skills' : 'summaries'}
                              defaultRoleId={getSuggestedPackForFlow(initialFlow)}
                              existingItems={key === 'technicalSkills' ? content.technicalSkills : []}
                              onSelect={(text) => {
                                if (key === 'summary') {
                                  mutateContent((c) => ({ ...c, summary: text }), { groupKey: `phrase-sum-${Date.now()}`, forceSnapshot: true });
                                } else if (key === 'technicalSkills') {
                                  mutateContent((c) => c.technicalSkills.some((x) => x.toLowerCase() === text.toLowerCase()) ? c : ({ ...c, technicalSkills: [...c.technicalSkills, text] }), { groupKey: `phrase-skill-${text}`, forceSnapshot: true });
                                } else {
                                  mutateContent((c) => {
                                    if (c.experience.length === 0) return c;
                                    const first = c.experience[0]!;
                                    return {
                                      ...c,
                                      experience: [{ ...first, bullets: [...first.bullets.filter((b) => b.trim().length > 0), text] }, ...c.experience.slice(1)],
                                    };
                                  }, { groupKey: `phrase-exp-${Date.now()}`, forceSnapshot: true });
                                }
                              }}
                            />
                          </div>
                        </details>
                      ) : null}
                    </section>
                  );
                })}
              </>
            )}
          </div>

          <div className={activeTab === 'design' ? 'block rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900' : 'hidden'}>
            <DesignPanel
              design={design}
              onChange={(d) => mutateDesign(d)}
              templates={templates}
              onSwitchTemplate={(slug) => {
                const nextDesign = { ...design, templateSlug: slug };
                mutateDesign(nextDesign);
                // Also update section ordering to match template default order while keeping items!
                const tplObj = getTemplateBySlug(slug);
                if (tplObj) {
                  const ordered = [...content.sectionOrder];
                  for (const k of tplObj.config.defaultOrder) if (!ordered.includes(k)) ordered.push(k);
                  mutateContent((c) => ({ ...c, sectionOrder: ordered }), { groupKey: `tplorder-${Date.now()}`, forceSnapshot: true });
                }
              }}
            />
          </div>

          <div className={activeTab === 'analyze' ? 'block' : 'hidden'}>
            <AtsPanel
              resumeId={cloudId}
              content={content}
              templateClass={tpl.class}
              onFixSection={handleFixSection}
              showHistory
            />
          </div>

          <div className={activeTab === 'tailor' ? 'block' : 'hidden'}>
            <TailorPanel
              content={content}
              resumeId={cloudId}
              tailoringEntitled={tailoringFlag}
              draftStorageKey={cloudId || localDraftId}
              onApply={(targetId, text) => mutateContent((c) => applySuggestionToContent(c, targetId, text), { groupKey: `ai-${Date.now()}`, forceSnapshot: true })}
              onConfirmSkill={(skill) => mutateContent((c) => addConfirmedSkill(c, skill, 'technicalSkills'), { groupKey: `skill-${Date.now()}`, forceSnapshot: true })}
            />
          </div>

          <div className={activeTab === 'export' ? 'block rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900' : 'hidden'}>
            <h3 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">Download your real PDF or DOCX</h3>
            <ExportControls
              kind="resume"
              resumeId={cloudId}
              title={title}
              content={content}
              design={design}
              templateSlug={design.templateSlug || 'ats-classic'}
              templateTier={(templates.find((t) => t.slug === design.templateSlug)?.tier) || 'free'}
              templateActive={Boolean(templates.find((t) => t.slug === design.templateSlug)?.active ?? true)}
              paper={paper}
              onPaperChange={(p) => { stateRef.current.paper = p; setPaper(p); scheduleServerSave(); }}
              ensureCloudResume={ensureCloudResume}
              allowAutoGuestSession
              compactPreview
            />
          </div>
        </div>

        {/* Right live preview column */}
        <div className={`min-w-0 ${mobilePane === 'preview' ? 'block' : 'hidden lg:block'}`}>
          <div className="lg:sticky lg:top-20 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Paper: {paper}</Badge>
                <span className="text-slate-600 dark:text-slate-300">Estimated pages: {estimatedPages}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-md border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950" role="group" aria-label="Preview zoom controls">
                  <button
                    type="button"
                    aria-label="Zoom out preview"
                    title="Zoom out"
                    disabled={(previewZoom === 'fit' ? fittedScale : previewZoom) <= 0.3}
                    onClick={() => {
                      const current = previewZoom === 'fit' ? fittedScale : previewZoom;
                      setPreviewZoom(Math.max(0.3, Math.round((current - 0.1) * 10) / 10));
                    }}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-l-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 lg:min-h-9 lg:min-w-9 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      previewZoom === 'fit'
                        ? `Fit (${Math.round(fittedScale * 100)}%) — preview fitted to width`
                        : `${Math.round(previewZoom * 100)}% — reset preview zoom to fit width`
                    }
                    aria-pressed={previewZoom === 'fit'}
                    title="Fit page to preview width"
                    onClick={() => setPreviewZoom('fit')}
                    className={`inline-flex min-h-11 items-center justify-center border-x border-slate-300 px-2.5 text-xs font-medium lg:min-h-9 dark:border-slate-600 ${previewZoom === 'fit' ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'}`}
                  >
                    {previewZoom === 'fit' ? `Fit (${Math.round(fittedScale * 100)}%)` : `${Math.round(previewZoom * 100)}%`}
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in preview"
                    title="Zoom in"
                    disabled={(previewZoom === 'fit' ? fittedScale : previewZoom) >= 1.4}
                    onClick={() => {
                      const current = previewZoom === 'fit' ? fittedScale : previewZoom;
                      setPreviewZoom(Math.min(1.4, Math.round((current + 0.1) * 10) / 10));
                    }}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 lg:min-h-9 lg:min-w-9 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
                <select aria-label="Preview paper size" value={paper} onChange={(e) => { const nextPaper = e.target.value as 'A4' | 'Letter'; setPaper(nextPaper); stateRef.current.paper = nextPaper; scheduleServerSave(); }} className="min-h-11 rounded-md border border-slate-300 bg-white px-2 text-xs lg:min-h-9 dark:border-slate-600 dark:bg-slate-950">
                  <option value="A4">A4</option>
                  <option value="Letter">Letter</option>
                </select>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-200 shadow-inner dark:border-slate-700 dark:bg-slate-800">
              <ResumePreview
                content={content}
                design={design}
                template={tpl}
                paper={paper}
                fitToWidth={previewZoom === 'fit'}
                zoom={previewZoom === 'fit' ? 1 : previewZoom}
                onScaleChange={setFittedScale}
                className="lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto"
              />
            </div>
            {credits ? (
              <div className="grid grid-cols-2 gap-2">
                <CreditMeter label="Light AI credits" remaining={credits.light} hint="For bullets & summary" className="p-3 text-xs" />
                <CreditMeter label="Deep credits" remaining={credits.deep} hint="For JD tailoring runs" className="p-3 text-xs" />
              </div>
            ) : null}
          </div>
        </div>
      </div>


      {/* Version restore modal */}
      {cloudId ? (
        <VersionsModal
          open={versionsOpen}
          onOpenChange={setVersionsOpen}
          resumeId={cloudId}
          currentVersion={version}
          onRestored={(res) => {
            setContent(res.content);
            setDesign(res.design);
            setTitle(res.title);
            stateRef.current = { ...stateRef.current, content: res.content, design: res.design, title: res.title, version: res.version };
            setVersion(res.version);
            setDirty(false);
            setSaveState('saved_cloud');
            setLastSavedLabel(`Restored v${res.version} (new snapshot)`);
          }}
        />
      ) : null}

      {/* Export modal */}
      <ExportModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        kind="resume"
        resumeId={cloudId}
        title={title}
        content={content}
        design={design}
        templateSlug={design.templateSlug || 'ats-classic'}
        templateTier={(templates.find((t) => t.slug === design.templateSlug)?.tier) || 'free'}
        templateActive={Boolean(templates.find((t) => t.slug === design.templateSlug)?.active ?? true)}
        paper={paper}
        ensureCloudResume={ensureCloudResume}
        allowAutoGuestSession
      />

      {/* AI diff modal */}
      {aiRequest ? (
        <AiHelperModal
          open={Boolean(aiRequest)}
          onOpenChange={(o) => { if (!o) setAiRequest(null); }}
          request={aiRequest}
          content={content}
          resumeId={cloudId}
          taskCostLabel={costLabelFor(aiRequest.task)}
          onApply={(targetId, suggestedText) => mutateContent((c) => applySuggestionToContent(c, targetId, suggestedText), { groupKey: `aidiff-${Date.now()}`, forceSnapshot: true })}
          onConfirmSkill={(skill) => mutateContent((c) => addConfirmedSkill(c, skill, 'technicalSkills'), { groupKey: `confskill-${Date.now()}`, forceSnapshot: true })}
        />
      ) : null}

      {/* Import review modal */}
      <ImportReviewModal
        open={importOpen}
        onOpenChange={setImportOpen}
        currentContent={content}
        onApplyToCurrent={(merged) => {
          mutateContent(() => merged, { groupKey: `import-${Date.now()}`, forceSnapshot: true });
          setActiveTab('content');
          setContentMode('form');
        }}
        onCreateNewFromImport={async (draft) => {
          try {
            await ensureCloudResumeOrGuestOnly();
            const created = await apiFetch<{ resume: { id: string } }>('/api/resumes', {
              method: 'POST',
              body: JSON.stringify({ title: `${draft.personal.fullName || 'Imported'} resume`, content: draft, templateSlug: design.templateSlug || 'ats-classic', design: { ...createDefaultDesign(design.templateSlug || 'ats-classic'), templateSlug: design.templateSlug || 'ats-classic' } }),
            });
            router.push(`/app/resumes/${created.resume.id}/edit`);
          } catch (err) {
            setBannerError(err instanceof Error ? err.message : 'Could not create new resume from import (you may have reached your plan’s resume limit).');
          }
        }}
      />

      {/* 409 conflict resolution dialog — shows BOTH copies */}
      <Dialog open={Boolean(conflictCopy)} onOpenChange={(o) => { if (!o) setConflictCopy(null); }}>
        <DialogContent
          title="Two versions exist — choose which to keep"
          description="Someone (or another tab/device) saved a newer version while you were editing. Both versions are below and nothing is lost."
          className="max-w-3xl"
          hideClose
        >
          {conflictCopy ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border-2 border-[#1D4ED8] bg-blue-50/50 p-3 dark:bg-blue-950/30">
                  <p className="text-xs font-bold uppercase text-[#1D4ED8]">Your copy on this screen</p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Draft in editor now (unsaved to cloud)</p>
                  <p className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">{content.summary || content.experience[0]?.bullets.join('\n') || '(Summary and bullets from your open editor)'}</p>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                  <p className="text-xs font-bold uppercase text-slate-700 dark:text-slate-200">Cloud version {conflictCopy.version}</p>
                  <p className="mt-2 text-xs text-slate-500">Last saved {new Date(conflictCopy.updatedAt).toLocaleString('en-IN')}</p>
                  <p className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">{conflictCopy.content.summary || conflictCopy.content.experience[0]?.bullets.join('\n') || '(Saved summary and bullets)'}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="min-h-11" disabled={saveState === 'saving'} onClick={async () => {
                  const ok = await patchCloudNow({ overrideVersion: conflictCopy.version, isManual: true });
                  if (ok) setConflictCopy(null);
                }}>Keep mine &amp; save over cloud</Button>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => {
                  setUndoStack((u) => [...u.slice(-99), structuredClone(content)]); // Pushing my copy to undo so I can get it back!
                  setContent(conflictCopy.content);
                  setDesign(conflictCopy.design);
                  stateRef.current.content = conflictCopy.content;
                  stateRef.current.design = conflictCopy.design;
                  stateRef.current.version = conflictCopy.version;
                  setVersion(conflictCopy.version);
                  setDirty(false);
                  setConflictCopy(null);
                  setBannerError(null);
                  setSaveState('saved_cloud');
                }}>Load cloud copy (mine goes to Undo)</Button>
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => {
                  // Duplicate my local copy into a separate branch resume so neither is lost
                  setConflictCopy(null);
                  void (async () => {
                    try {
                      const dup = await apiFetch<{ resume: ResumeWithMeta }>(`/api/resumes/${conflictCopy.id}/duplicate`, {
                        method: 'POST',
                        body: JSON.stringify({ title: `${title} (my edits)` }),
                      });
                      const patched = await apiFetch<{ resume: ResumeWithMeta }>(`/api/resumes/${dup.resume.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ content, design, title: `${title} (my edits)`, version: dup.resume.version }),
                      });
                      setBannerError(null);
                      router.push(`/app/resumes/${patched.resume.id}/edit`);
                    } catch (e) {
                      setBannerError(e instanceof Error ? e.message : 'Could not branch a copy.');
                    }
                  })();
                }}>Keep both (save mine as a new copy)</Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );

  async function ensureCloudResumeOrGuestOnly(): Promise<void> {
    await apiFetch('/api/session/guest', { method: 'POST' });
  }
}

function createInitialContent(flow: ResumeFlow, templateSlug: string): ResumeContent {
  return schemaCreateEmpty(templateSlug === 'fresher' ? 'fresher' : flow);
}

function defaultTitle(flow: ResumeFlow): string {
  if (flow === 'fresher') return 'Fresher resume';
  if (flow === 'experienced') return 'Experienced resume';
  if (flow === 'career_switch') return 'Career switch resume';
  return 'My resume';
}
