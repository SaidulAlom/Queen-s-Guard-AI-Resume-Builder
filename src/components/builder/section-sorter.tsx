'use client';

import { useId, useState } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ArrowUp, ArrowDown, Eye, EyeOff, Plus, Layers } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { BUILTIN_SECTION_LABELS, BUILTIN_SECTION_KEYS, newCustomSection, type BuiltinSectionKey, type ResumeContent, type ResumeFlow } from '@/features/resume/schema';

export function sectionLabelFor(content: ResumeContent, key: string): string {
  if (key.startsWith('custom:')) {
    const id = key.slice('custom:'.length);
    return content.customSections.find((c) => c.id === id)?.title || 'Custom section';
  }
  if ((BUILTIN_SECTION_KEYS as readonly string[]).includes(key)) {
    return BUILTIN_SECTION_LABELS[key as BuiltinSectionKey];
  }
  return key;
}

function SortableRow({
  id,
  content,
  onToggle,
  canMoveUp,
  canMoveDown,
  onUp,
  onDown,
}: {
  id: string;
  content: ResumeContent;
  index: number;
  onToggle: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const hidden = content.hiddenSections.includes(id);
  const label = sectionLabelFor(content, id);
  return (
    <li ref={setNodeRef} style={style} className={`flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-900 ${isDragging ? 'z-10 shadow-md' : ''}`}>
      <button type="button" {...attributes} {...listeners} aria-label={`Drag to reorder ${label}`} title={`Drag ${label} or use arrow buttons`} className="inline-flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded text-slate-500 hover:bg-slate-100 active:cursor-grabbing dark:hover:bg-slate-800">
        <GripVertical className="h-4 w-4" />
      </button>
      <span className={`min-w-0 flex-1 truncate text-xs font-medium ${hidden ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>{label}</span>
      <button type="button" aria-label={`Move ${label} up`} disabled={!canMoveUp} onClick={onUp} className="inline-flex h-11 w-9 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800">
        <ArrowUp className="h-3.5 w-3.5" />
      </button>
      <button type="button" aria-label={`Move ${label} down`} disabled={!canMoveDown} onClick={onDown} className="inline-flex h-11 w-9 items-center justify-center rounded text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800">
        <ArrowDown className="h-3.5 w-3.5" />
      </button>
      <button type="button" role="switch" aria-checked={!hidden} aria-label={`${hidden ? 'Show' : 'Hide'} ${label} on resume`} onClick={onToggle} className={`inline-flex h-11 w-11 items-center justify-center rounded-md ${hidden ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-[#15803D] hover:bg-emerald-50 dark:hover:bg-emerald-950/30'}`}>
        {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </li>
  );
}

export function SectionOrganizer({
  content,
  onChange,
  onSnapshotNow,
}: {
  content: ResumeContent;
  onChange: (next: ResumeContent) => void;
  onSnapshotNow?: () => void;
}) {
  const dndId = useId();
  const [customTitle, setCustomTitle] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const keys = content.sectionOrder;

  const commitOrder = (nextOrder: string[]) => {
    onSnapshotNow?.();
    onChange({ ...content, sectionOrder: nextOrder });
  };

  const moveBy = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= keys.length) return;
    commitOrder(arrayMove(keys, index, to));
  };

  const toggleVisible = (key: string) => {
    onSnapshotNow?.();
    const hidden = content.hiddenSections.includes(key);
    onChange({
      ...content,
      hiddenSections: hidden ? content.hiddenSections.filter((k) => k !== key) : [...content.hiddenSections, key],
    });
  };

  const applyFlowPreset = (flow: ResumeFlow) => {
    onSnapshotNow?.();
    const orders: Record<ResumeFlow, string[]> = {
      fresher: ['summary', 'education', 'projects', 'technicalSkills', 'internships', 'achievements', 'certifications', 'languages', 'volunteer', 'softSkills', 'publications', 'experience'],
      experienced: ['summary', 'experience', 'projects', 'achievements', 'technicalSkills', 'education', 'certifications', 'softSkills', 'languages', 'publications', 'volunteer', 'internships'],
      career_switch: ['summary', 'technicalSkills', 'experience', 'projects', 'achievements', 'education', 'certifications', 'internships', 'softSkills', 'languages', 'publications', 'volunteer'],
      general: ['summary', 'experience', 'education', 'projects', 'internships', 'technicalSkills', 'softSkills', 'certifications', 'achievements', 'languages', 'publications', 'volunteer'],
    };
    const desired = orders[flow];
    const customKeys = content.sectionOrder.filter((k) => k.startsWith('custom:'));
    const merged = [...desired, ...customKeys];
    for (const k of keys) if (!merged.includes(k)) merged.push(k);
    let hidden = content.hiddenSections;
    if (flow === 'fresher') hidden = hidden.includes('experience') ? hidden : [...hidden, 'experience'];
    onChange({ ...content, sectionOrder: merged, hiddenSections: hidden });
  };

  const addCustom = () => {
    const sec = newCustomSection(customTitle.trim() || 'Additional information');
    onSnapshotNow?.();
    const nextCustom = [...content.customSections, sec];
    onChange({
      ...content,
      customSections: nextCustom,
      sectionOrder: [...content.sectionOrder, `custom:${sec.id}`],
      hiddenSections: content.hiddenSections.filter((h) => h !== `custom:${sec.id}`),
    });
    setCustomTitle('');
    setAddOpen(false);
  };

  void Switch;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white"><Layers className="h-4 w-4 text-[#1D4ED8]" /> Sections &amp; order</h3>
        <div className="flex flex-wrap gap-1 text-[11px] text-slate-600 dark:text-slate-300">
          <button type="button" onClick={() => applyFlowPreset('fresher')} className="min-h-9 rounded border border-slate-200 bg-white px-2 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800">Fresher order</button>
          <button type="button" onClick={() => applyFlowPreset('experienced')} className="min-h-9 rounded border border-slate-200 bg-white px-2 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800">Experienced</button>
          <button type="button" onClick={() => applyFlowPreset('career_switch')} className="min-h-9 rounded border border-slate-200 bg-white px-2 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800">Career switch</button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Drag the handle or use ↑ ↓ buttons. Use the eye to hide sections you don’t need.</p>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={(event: DragEndEvent) => {
          const { active, over } = event;
          if (!over || active.id === over.id) return;
          const from = keys.indexOf(String(active.id));
          const to = keys.indexOf(String(over.id));
          if (from >= 0 && to >= 0) commitOrder(arrayMove(keys, from, to));
        }}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ul className="mt-2 space-y-1.5">
            {keys.map((key, idx) => (
              <SortableRow
                key={key}
                id={key}
                index={idx}
                content={content}
                onToggle={() => toggleVisible(key)}
                canMoveUp={idx > 0}
                canMoveDown={idx < keys.length - 1}
                onUp={() => moveBy(idx, -1)}
                onDown={() => moveBy(idx, 1)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {addOpen ? (
        <div className="mt-3 space-y-2 rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
          <label htmlFor="new-custom-sec-title" className="block text-xs font-medium">New custom section title</label>
          <input id="new-custom-sec-title" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} maxLength={100} placeholder="Example: Leadership, Freelance, Coursework" className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
          <div className="flex gap-2">
            <Button type="button" size="sm" className="min-h-11" onClick={addCustom}>Add section</Button>
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setAddOpen(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" className="mt-3 w-full min-h-11" onClick={() => setAddOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add custom section
        </Button>
      )}
    </div>
  );
}
