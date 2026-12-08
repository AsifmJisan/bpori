'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Layers,
  Award,
  Bell,
  Globe,
  KeyRound,
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Copy,
  Sparkles,
  Calendar,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { useTenant } from '@/lib/tenant/context';
import {
  DEFAULT_GRADING_RULES,
  tenantApiFetch,
  formatBDT,
  tenantHref,
  type GradingRule,
} from '@/lib/tenant/api';

type SettingsSection = 'classes' | 'subjects' | 'grading' | 'notices' | 'website' | 'security';

interface ClassItem {
  id: string;
  name: string;
  category: string;
  monthlyFee: string;
  capacity: number;
  studentCount: number;
  subjectCount?: number;
  sections: { id: string; name: string; roomNumber: string }[];
}

interface SubjectItem {
  id: string;
  classId: string;
  className: string;
  code: string;
  name: string;
  isCompulsory: boolean;
  maxMarks: number;
  passMarks: number;
  practicalMarks: number;
}

interface AcademicYearItem {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isArchived: boolean;
}

interface NoticeItem {
  id: string;
  title: string;
  content: string;
  category: string;
}

interface MarksheetConfig {
  showPhoto: boolean;
  showPosition: boolean;
  headTeacherTitle: string;
}

const NAV_ITEMS: {
  id: SettingsSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'classes', label: 'Classes & Sections', description: 'Grades, fees & rooms', icon: Layers },
  { id: 'subjects', label: 'Subjects & Curriculum', description: 'Per-class subjects & marks', icon: BookOpen },
  { id: 'grading', label: 'Sessions & Grading', description: 'Academic years & GPA scale', icon: Award },
  { id: 'notices', label: 'Campus Notices', description: 'Announcements & circulars', icon: Bell },
  { id: 'website', label: 'School & Website', description: 'Profile & landing CMS', icon: Globe },
  { id: 'security', label: 'Account Security', description: 'Credentials & password', icon: KeyRound },
];

function SettingsContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const initialSection = (searchParams.get('section') as SettingsSection) || 'classes';
  const initialClassParam = searchParams.get('classId') || '';

  const { school, user, refreshContext } = useTenant();
  const [activeSection, setActiveSection] = useState<SettingsSection>(
    NAV_ITEMS.some((n) => n.id === initialSection) ? initialSection : 'classes'
  );

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>(DEFAULT_GRADING_RULES);
  const [marksheetConfig, setMarksheetConfig] = useState<MarksheetConfig>({
    showPhoto: true,
    showPosition: true,
    headTeacherTitle: 'Principal / Head Teacher',
  });

  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [academicGroups, setAcademicGroups] = useState<string[]>([
    'General',
    'Science',
    'Commerce',
    'Humanities',
  ]);
  const [newGroupName, setNewGroupName] = useState('');

  // Classes & Sections state
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [clsName, setClsName] = useState('');
  const [clsCategory, setClsCategory] = useState<'standard' | 'coaching'>('standard');
  const [clsFee, setClsFee] = useState('1500');
  const [clsCapacity, setClsCapacity] = useState('60');

  const [sectionClass, setSectionClass] = useState<ClassItem | null>(null);
  const [newSectionName, setNewSectionName] = useState('');
  const [newSectionRoom, setNewSectionRoom] = useState('Room 101');

  // Subjects state
  const [selectedSubjectClassId, setSelectedSubjectClassId] = useState(initialClassParam);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectItem | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subCompulsory, setSubCompulsory] = useState(true);
  const [subMaxMarks, setSubMaxMarks] = useState('100');
  const [subPassMarks, setSubPassMarks] = useState('33');
  const [subPracticalMarks, setSubPracticalMarks] = useState('0');
  const [copySourceClassId, setCopySourceClassId] = useState('');

  // Academic Years state
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yrName, setYrName] = useState(String(new Date().getFullYear() + 1));
  const [yrStart, setYrStart] = useState(`${new Date().getFullYear() + 1}-01-01`);
  const [yrEnd, setYrEnd] = useState(`${new Date().getFullYear() + 1}-12-31`);
  const [yrCurrent, setYrCurrent] = useState(false);

  // Notices state
  const [newNoticeTitle, setNewNoticeTitle] = useState('');
  const [newNoticeContent, setNewNoticeContent] = useState('');
  const [newNoticeCategory, setNewNoticeCategory] = useState<
    'general' | 'examination' | 'holiday' | 'admission' | 'fee_reminder' | 'parent_meeting'
  >('general');

  // School & Website state
  const [schoolName, setSchoolName] = useState('');
  const [shortName, setShortName] = useState('');
  const [tagline, setTagline] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [establishedYear, setEstablishedYear] = useState('');
  const [currentSession, setCurrentSession] = useState('');
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [principalMessage, setPrincipalMessage] = useState('');
  const [admissionOpen, setAdmissionOpen] = useState(true);

  const flashSaved = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(''), 3500);
  };

  useEffect(() => {
    if (!school) return;
    setSchoolName(school.schoolName);
    setShortName(school.shortName);
    setTagline(school.tagline);
    setPhone(school.phone);
    setEmail(school.email);
    setWebsite(school.website);
    setAddress(school.address);
    setEstablishedYear(school.establishedYear);
    setCurrentSession(school.currentSession);
    setHeroTitle(school.heroTitle);
    setHeroSubtitle(school.heroSubtitle);
    setPrincipalName(school.principalName);
    setPrincipalMessage(school.principalMessage);
    setAdmissionOpen(school.admissionOpen);
  }, [school]);

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setErrorMsg('');
    try {
      const [clsRes, subRes, yrRes, gradeRes, noticeRes, grpRes] = await Promise.all([
        tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes'),
        tenantApiFetch<{ subjects: SubjectItem[] }>(schoolSlug, '/academics/subjects'),
        tenantApiFetch<{ years: AcademicYearItem[] }>(schoolSlug, '/academics/years'),
        tenantApiFetch<{ scale: { rules: GradingRule[] }; marksheetConfig: MarksheetConfig }>(
          schoolSlug,
          '/academics/grading'
        ),
        tenantApiFetch<{ notices: NoticeItem[] }>(schoolSlug, '/public/notices'),
        tenantApiFetch<{ groups: string[] }>(schoolSlug, '/academics/groups').catch(() => ({
          groups: ['General', 'Science', 'Commerce', 'Humanities'],
        })),
      ]);
      setClasses(clsRes.classes);
      setSubjects(subRes.subjects);
      setYears(yrRes.years);
      if (gradeRes.scale?.rules?.length) setGradingRules(gradeRes.scale.rules);
      if (gradeRes.marksheetConfig) setMarksheetConfig(gradeRes.marksheetConfig);
      setNotices(noticeRes.notices);
      if (Array.isArray(grpRes.groups) && grpRes.groups.length > 0) {
        setAcademicGroups(grpRes.groups);
      }

      if (clsRes.classes.length > 0) {
        setSelectedSubjectClassId((prev) =>
          prev && clsRes.classes.some((c) => c.id === prev) ? prev : clsRes.classes[0]!.id
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load settings data.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Class handlers
  function openCreateClass() {
    setEditingClass(null);
    setClsName('');
    setClsCategory('standard');
    setClsFee('1500');
    setClsCapacity('60');
    setClassModalOpen(true);
  }

  function openEditClass(c: ClassItem) {
    setEditingClass(c);
    setClsName(c.name);
    setClsCategory((c.category as 'standard' | 'coaching') || 'standard');
    setClsFee(c.monthlyFee);
    setClsCapacity(String(c.capacity || 60));
    setClassModalOpen(true);
  }

  async function handleSaveClass(e: React.FormEvent) {
    e.preventDefault();
    if (!clsName.trim()) return;
    setErrorMsg('');
    try {
      const payload = {
        name: clsName.trim(),
        category: clsCategory,
        monthlyFee: Number(clsFee) || 0,
        capacity: Number(clsCapacity) || 60,
      };
      if (editingClass) {
        await tenantApiFetch(schoolSlug, `/academics/classes/${editingClass.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        flashSaved('Class updated.');
      } else {
        await tenantApiFetch(schoolSlug, '/academics/classes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        flashSaved('Class created.');
      }
      setClassModalOpen(false);
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save class.');
    }
  }

  async function deleteClass(id: string, name: string) {
    if (!window.confirm(`Delete class "${name}"? Classes with enrolled students cannot be deleted.`)) {
      return;
    }
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/classes/${id}`, { method: 'DELETE' });
      flashSaved('Class deleted.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete class.');
    }
  }

  async function handleAddSection(e: React.FormEvent) {
    e.preventDefault();
    if (!sectionClass || !newSectionName.trim()) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/sections', {
        method: 'POST',
        body: JSON.stringify({
          classId: sectionClass.id,
          name: newSectionName.trim(),
          roomNumber: newSectionRoom.trim() || 'Room 101',
        }),
      });
      setNewSectionName('');
      setSectionClass(null);
      flashSaved('Section added.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add section.');
    }
  }

  async function deleteSection(secId: string, secName: string) {
    if (!window.confirm(`Delete section "${secName}"?`)) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/sections/${secId}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete section.');
    }
  }

  // Subject handlers
  function openCreateSubject() {
    setEditingSubject(null);
    setSubName('');
    setSubCode('');
    setSubCompulsory(true);
    setSubMaxMarks('100');
    setSubPassMarks('33');
    setSubPracticalMarks('0');
    setSubjectModalOpen(true);
  }

  function openEditSubject(sub: SubjectItem) {
    setEditingSubject(sub);
    setSubName(sub.name);
    setSubCode(sub.code);
    setSubCompulsory(sub.isCompulsory);
    setSubMaxMarks(String(sub.maxMarks));
    setSubPassMarks(String(sub.passMarks));
    setSubPracticalMarks(String(sub.practicalMarks));
    setSubjectModalOpen(true);
  }

  async function handleSaveSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSubjectClassId || !subName.trim()) return;
    setErrorMsg('');
    try {
      const payload = {
        classId: selectedSubjectClassId,
        name: subName.trim(),
        code: subCode.trim(),
        isCompulsory: subCompulsory,
        maxMarks: Number(subMaxMarks) || 100,
        passMarks: Number(subPassMarks) || 33,
        practicalMarks: Number(subPracticalMarks) || 0,
      };
      if (editingSubject) {
        await tenantApiFetch(schoolSlug, `/academics/subjects/${editingSubject.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        flashSaved('Subject updated.');
      } else {
        await tenantApiFetch(schoolSlug, '/academics/subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        flashSaved('Subject added.');
      }
      setSubjectModalOpen(false);
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save subject.');
    }
  }

  async function handleDeleteSubject(id: string, name: string) {
    if (!window.confirm(`Delete subject "${name}"? Linked exam marks for this subject will be removed.`)) {
      return;
    }
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/subjects/${id}`, { method: 'DELETE' });
      flashSaved('Subject removed.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete subject.');
    }
  }

  async function handleSeedSubjects(sourceClassId?: string) {
    if (!selectedSubjectClassId) return;
    setErrorMsg('');
    try {
      const res = await tenantApiFetch<{ createdCount: number; skippedCount: number }>(
        schoolSlug,
        '/academics/subjects/seed',
        {
          method: 'POST',
          body: JSON.stringify({
            targetClassId: selectedSubjectClassId,
            sourceClassId: sourceClassId || undefined,
          }),
        }
      );
      flashSaved(
        `Added ${res.createdCount} subject(s)${
          res.skippedCount > 0 ? ` (${res.skippedCount} already existed)` : ''
        }.`
      );
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to populate subjects.');
    }
  }

  // Academic Year handlers
  async function handleAddYear(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/years', {
        method: 'POST',
        body: JSON.stringify({
          name: yrName.trim(),
          startDate: yrStart,
          endDate: yrEnd,
          isCurrent: yrCurrent,
        }),
      });
      setYearModalOpen(false);
      if (yrCurrent) await refreshContext(true);
      flashSaved('Academic session added.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add session.');
    }
  }

  async function handleSetCurrentYear(id: string) {
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/years/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isCurrent: true }),
      });
      await refreshContext(true);
      flashSaved('Active academic session updated.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update active session.');
    }
  }

  async function handleDeleteYear(id: string, name: string) {
    if (!window.confirm(`Delete academic session "${name}"?`)) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/years/${id}`, { method: 'DELETE' });
      flashSaved('Session deleted.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete session.');
    }
  }

  // Grading handlers
  function updateGradingRule(idx: number, field: keyof GradingRule, val: string) {
    setGradingRules((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              [field]: field === 'grade' ? val : Number(val),
            }
          : r
      )
    );
  }

  async function handleSaveGrading(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/grading', {
        method: 'PATCH',
        body: JSON.stringify({ rules: gradingRules, marksheetConfig }),
      });
      flashSaved('Grading scale & marksheet settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save grading settings.');
    }
  }

  // Notices handlers
  async function handleAddNotice(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/public/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: newNoticeTitle,
          content: newNoticeContent,
          category: newNoticeCategory,
        }),
      });
      setNewNoticeTitle('');
      setNewNoticeContent('');
      flashSaved('Notice published.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish notice.');
    }
  }

  async function deleteNotice(id: string) {
    if (!window.confirm('Delete this notice?')) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/public/notices/${id}`, { method: 'DELETE' });
      flashSaved('Notice deleted.');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete notice.');
    }
  }

  // Website settings handler
  async function saveSchoolSettings(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/public/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          schoolName,
          shortName,
          tagline,
          phone,
          email,
          website,
          address,
          establishedYear,
          currentSession,
          heroTitle,
          heroSubtitle,
          principalName,
          principalMessage,
          admissionOpen,
        }),
      });
      await refreshContext(true);
      flashSaved('Institution & website settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save institution settings.');
    }
  }

  const classSubjects = subjects.filter((s) => s.classId === selectedSubjectClassId);
  const selectedClassObj = classes.find((c) => c.id === selectedSubjectClassId);
  const otherClassesWithSubjects = classes.filter(
    (c) => c.id !== selectedSubjectClassId && subjects.some((s) => s.classId === c.id)
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Academic Settings
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Configure classes, class-wise subjects, grading rules, notices, and your public school portal
            </p>
          </div>
          <Link
            href={tenantHref(schoolSlug, '/school')}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            <Globe className="h-4 w-4" />
            <span>Preview Public Website</span>
          </Link>
        </div>

        {savedMsg && (
          <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
            {savedMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Mobile horizontal tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* Desktop Left Settings Navigation */}
          <aside className="hidden w-64 shrink-0 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-2xs lg:block">
            <div className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{item.label}</div>
                      <div
                        className={`truncate text-[10px] ${
                          active ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {item.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main Subsection Content */}
          <div className="min-w-0 flex-1 space-y-5">
            {activeSection === 'classes' && (
              <>
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <div className="mb-5 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Classes &amp; Sections ({classes.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Define grade levels, monthly tuition fees, room sections, and link to each class&apos;s subjects
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateClass}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Class</span>
                  </button>
                </div>

                {classes.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    No classes configured yet. Click &ldquo;Add Class&rdquo; to create your first class.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    {classes.map((c) => {
                      const subCount = c.subjectCount ?? subjects.filter((s) => s.classId === c.id).length;
                      return (
                        <div
                          key={c.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-xs"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-sm font-extrabold text-slate-900">{c.name}</div>
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  <span className="capitalize">{c.category}</span> • Fee:{' '}
                                  <span className="font-mono-num font-bold text-slate-800">
                                    {formatBDT(c.monthlyFee)}/mo
                                  </span>{' '}
                                  • Cap: {c.capacity}
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="rounded-md bg-slate-200/80 px-2 py-0.5 font-mono-num text-[10px] font-bold text-slate-800">
                                  {c.studentCount} stu
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openEditClass(c)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                                  title="Edit class"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteClass(c.id, c.name)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                  title="Delete class"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              {c.sections.map((sec) => (
                                <span
                                  key={sec.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                                >
                                  <span>
                                    Sec {sec.name}
                                    {sec.roomNumber ? ` (${sec.roomNumber})` : ''}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => deleteSection(sec.id, sec.name)}
                                    className="text-slate-400 hover:text-rose-700"
                                    title="Delete section"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setSectionClass(c);
                                  setNewSectionName('');
                                  setNewSectionRoom('Room 101');
                                }}
                                className="inline-flex items-center gap-0.5 rounded-md border border-dashed border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-blue-700 hover:border-blue-400"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Section</span>
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {subCount} subject(s) configured
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSubjectClassId(c.id);
                                setActiveSection('subjects');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                            >
                              <span>Manage Subjects</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Academic Groups / Streams ({academicGroups.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Configure streams like General, Science, Commerce, and Humanities for students &amp; merit lists
                    </p>
                  </div>
                </div>
                <div className="mb-3 flex flex-wrap gap-2">
                  {academicGroups.map((g) => (
                    <span
                      key={g}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800"
                    >
                      <span>{g}</span>
                      {academicGroups.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const next = academicGroups.filter((x) => x !== g);
                            setAcademicGroups(next);
                            await tenantApiFetch(schoolSlug, '/academics/groups', {
                              method: 'PATCH',
                              body: JSON.stringify({ groups: next }),
                            }).catch(() => {});
                            flashSaved('Academic groups updated.');
                          }}
                          className="text-slate-400 hover:text-rose-600"
                          title="Remove group"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmed = newGroupName.trim();
                    if (!trimmed || academicGroups.includes(trimmed)) return;
                    const next = [...academicGroups, trimmed];
                    setAcademicGroups(next);
                    setNewGroupName('');
                    await tenantApiFetch(schoolSlug, '/academics/groups', {
                      method: 'PATCH',
                      body: JSON.stringify({ groups: next }),
                    }).catch(() => {});
                    flashSaved('Academic group added.');
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Add group (e.g., Vocational, Arts)"
                    className="w-64 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-700 focus:bg-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Group</span>
                  </button>
                </form>
              </div>
              </>
            )}

            {activeSection === 'subjects' && (
              <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Subjects &amp; Curriculum
                    </h2>
                    <p className="text-xs text-slate-500">
                      Configure which subjects belong to each class — these automatically power Exam Routines and Bulk Marks Entry
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedSubjectClassId}
                    onClick={openCreateSubject}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Subject</span>
                  </button>
                </div>

                {classes.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Create at least one class first under Classes &amp; Sections.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2.5">
                        <label className="text-xs font-bold text-slate-700">Class:</label>
                        <select
                          value={selectedSubjectClassId}
                          onChange={(e) => setSelectedSubjectClassId(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                        >
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({subjects.filter((s) => s.classId === c.id).length} subjects)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSeedSubjects()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Add Standard Subjects</span>
                        </button>
                        {otherClassesWithSubjects.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={copySourceClassId}
                              onChange={(e) => setCopySourceClassId(e.target.value)}
                              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="">Copy from class...</option>
                              {otherClassesWithSubjects.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!copySourceClassId}
                              onClick={() => {
                                if (copySourceClassId) handleSeedSubjects(copySourceClassId);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {classSubjects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center">
                        <BookOpen className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                        <p className="text-sm font-semibold text-slate-700">
                          No subjects configured for {selectedClassObj?.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Click &ldquo;Add Standard Subjects&rdquo; to populate common subjects in one click, or add subjects manually.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-100 bg-slate-50 font-bold uppercase text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Code</th>
                              <th className="px-4 py-3">Subject Name</th>
                              <th className="px-4 py-3">Type</th>
                              <th className="px-4 py-3">Full Marks</th>
                              <th className="px-4 py-3">Pass Marks</th>
                              <th className="px-4 py-3">Practical</th>
                              <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {classSubjects.map((sub) => (
                              <tr key={sub.id} className="hover:bg-slate-50">
                                <td className="px-4 py-3 font-mono-num font-bold text-slate-600">
                                  {sub.code || '—'}
                                </td>
                                <td className="px-4 py-3 text-sm font-bold text-slate-900">
                                  {sub.name}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      sub.isCompulsory
                                        ? 'bg-blue-50 text-blue-700'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {sub.isCompulsory ? 'Compulsory' : 'Optional'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 font-mono-num font-bold text-slate-800">
                                  {sub.maxMarks}
                                </td>
                                <td className="px-4 py-3 font-mono-num text-slate-700">
                                  {sub.passMarks}
                                </td>
                                <td className="px-4 py-3 font-mono-num text-slate-700">
                                  {sub.practicalMarks > 0 ? sub.practicalMarks : '—'}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openEditSubject(sub)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                      title="Edit subject"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSubject(sub.id, sub.name)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                      title="Delete subject"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeSection === 'grading' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Academic Sessions</h2>
                      <p className="text-xs text-slate-500">
                        Manage yearly academic sessions and mark the active session
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setYearModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>New Session</span>
                    </button>
                  </div>

                  {years.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      No academic sessions configured yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {years.map((y) => (
                        <div
                          key={y.id}
                          className={`flex items-center justify-between rounded-xl border p-3.5 text-xs ${
                            y.isCurrent
                              ? 'border-emerald-300 bg-emerald-50/40'
                              : 'border-slate-200 bg-slate-50/60'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <Calendar className="h-3.5 w-3.5 text-slate-600" />
                              <span className="text-sm font-extrabold text-slate-900">{y.name}</span>
                              {y.isCurrent && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-[11px] text-slate-500">
                              {y.startDate} to {y.endDate}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {!y.isCurrent && (
                              <button
                                type="button"
                                onClick={() => handleSetCurrentYear(y.id)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100"
                              >
                                Set Active
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteYear(y.id, y.name)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              title="Delete session"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleSaveGrading}
                  className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Grading Scale &amp; Marksheet Rules
                      </h2>
                      <p className="text-xs text-slate-500">
                        Automatically converts exam marks into letter grades and GPA
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGradingRules(DEFAULT_GRADING_RULES)}
                      className="self-start rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Reset Default GPA Scale
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 bg-slate-50 font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">Letter Grade</th>
                          <th className="px-3 py-2.5">Min %</th>
                          <th className="px-3 py-2.5">Max %</th>
                          <th className="px-3 py-2.5">GPA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {gradingRules.map((rule, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2">
                              <input
                                value={rule.grade}
                                onChange={(e) => updateGradingRule(idx, 'grade', e.target.value)}
                                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-bold"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                value={rule.min}
                                onChange={(e) => updateGradingRule(idx, 'min', e.target.value)}
                                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono-num"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                value={rule.max}
                                onChange={(e) => updateGradingRule(idx, 'max', e.target.value)}
                                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono-num"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="5"
                                value={rule.gpa}
                                onChange={(e) => updateGradingRule(idx, 'gpa', e.target.value)}
                                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono-num"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(marksheetConfig.showPhoto)}
                        onChange={(e) =>
                          setMarksheetConfig((prev) => ({ ...prev, showPhoto: e.target.checked }))
                        }
                        className="h-4 w-4 rounded text-blue-700"
                      />
                      <span>Show Student Photo on Marksheet</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(marksheetConfig.showPosition)}
                        onChange={(e) =>
                          setMarksheetConfig((prev) => ({
                            ...prev,
                            showPosition: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded text-blue-700"
                      />
                      <span>Show Class Merit Position</span>
                    </label>
                    <input
                      value={marksheetConfig.headTeacherTitle || ''}
                      onChange={(e) =>
                        setMarksheetConfig((prev) => ({
                          ...prev,
                          headTeacherTitle: e.target.value,
                        }))
                      }
                      placeholder="Signature Title (e.g. Principal)"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Save className="h-4 w-4" />
                    <span>Save Grading &amp; Marksheet Rules</span>
                  </button>
                </form>
              </div>
            )}

            {activeSection === 'notices' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <form
                  onSubmit={handleAddNotice}
                  className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-slate-700" />
                    <h2 className="text-base font-bold text-slate-900">Publish New Notice</h2>
                  </div>
                  <input
                    required
                    value={newNoticeTitle}
                    onChange={(e) => setNewNoticeTitle(e.target.value)}
                    placeholder="Notice Headline *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <select
                    value={newNoticeCategory}
                    onChange={(e) =>
                      setNewNoticeCategory(e.target.value as typeof newNoticeCategory)
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <option value="general">General</option>
                    <option value="examination">Examination</option>
                    <option value="admission">Admission</option>
                    <option value="holiday">Holiday</option>
                    <option value="fee_reminder">Fee Reminder</option>
                    <option value="parent_meeting">Parent Meeting</option>
                  </select>
                  <textarea
                    required
                    rows={4}
                    value={newNoticeContent}
                    onChange={(e) => setNewNoticeContent(e.target.value)}
                    placeholder="Notice details..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    Publish to Campus &amp; Public Site
                  </button>
                </form>

                <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs lg:col-span-7">
                  <h2 className="text-base font-bold text-slate-900">
                    Published Notices ({notices.length})
                  </h2>
                  {notices.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      No notices published yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {notices.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{n.title}</span>
                              <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                                {n.category.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600">{n.content}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteNotice(n.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            title="Delete notice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === 'website' && (
              <form
                onSubmit={saveSchoolSettings}
                className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Institution Profile &amp; Public Website CMS
                  </h2>
                  <p className="text-xs text-slate-500">
                    Information shown on your sidebar, admit cards, receipts, and public school landing page
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Institution Name
                    </label>
                    <input
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Short Code
                    </label>
                    <input
                      value={shortName}
                      onChange={(e) => setShortName(e.target.value)}
                      placeholder="e.g. FISC"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Tagline</label>
                  <input
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Address
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Current Session
                    </label>
                    <input
                      value={currentSession}
                      onChange={(e) => setCurrentSession(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Website URL
                    </label>
                    <input
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Founded Year
                    </label>
                    <input
                      value={establishedYear}
                      onChange={(e) => setEstablishedYear(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 border-t border-slate-100 pt-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Public Hero Title
                    </label>
                    <input
                      value={heroTitle}
                      onChange={(e) => setHeroTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Public Hero Subtitle
                    </label>
                    <input
                      value={heroSubtitle}
                      onChange={(e) => setHeroSubtitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Principal Name
                    </label>
                    <input
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Principal Message
                    </label>
                    <input
                      value={principalMessage}
                      onChange={(e) => setPrincipalMessage(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={admissionOpen}
                    onChange={(e) => setAdmissionOpen(e.target.checked)}
                    className="h-4 w-4 rounded text-blue-700"
                  />
                  <span>Admissions Currently Open on Public Website</span>
                </label>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Save className="h-4 w-4" />
                  <span>Save Settings</span>
                </button>
              </form>
            )}

            {activeSection === 'security' && (
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-blue-700" />
                    <h2 className="text-base font-bold text-slate-900">Account Security</h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Signed in as{' '}
                    <span className="font-semibold text-slate-800">
                      {user?.email || user?.name}
                    </span>{' '}
                    ({user?.role?.replace('_', ' ')})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPwModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Change Password</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add/Edit Class Modal */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingClass ? 'Edit Class' : 'Add Class'}
              </h2>
              <button onClick={() => setClassModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveClass} className="space-y-3">
              <input
                required
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="Class Name (e.g. Class 9) *"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={clsCategory}
                  onChange={(e) => setClsCategory(e.target.value as 'standard' | 'coaching')}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="standard">Standard</option>
                  <option value="coaching">Coaching</option>
                </select>
                <input
                  type="number"
                  min="0"
                  value={clsFee}
                  onChange={(e) => setClsFee(e.target.value)}
                  placeholder="Monthly Fee"
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <input
                type="number"
                min="1"
                value={clsCapacity}
                onChange={(e) => setClsCapacity(e.target.value)}
                placeholder="Capacity (e.g. 60)"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                {editingClass ? 'Save Class' : 'Create Class'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Section Modal */}
      {sectionClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Add Section to {sectionClass.name}
              </h2>
              <button onClick={() => setSectionClass(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddSection} className="space-y-3">
              <input
                required
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                placeholder="Section Name (e.g. B, Morning) *"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <input
                value={newSectionRoom}
                onChange={(e) => setNewSectionRoom(e.target.value)}
                placeholder="Room Number (e.g. Room 102)"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Add Section
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Subject Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingSubject ? 'Edit Subject' : `Add Subject (${selectedClassObj?.name || ''})`}
              </h2>
              <button onClick={() => setSubjectModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSubject} className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <input
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Subject Name *"
                  className="col-span-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  value={subCode}
                  onChange={(e) => setSubCode(e.target.value)}
                  placeholder="Code (MAT)"
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Full Marks
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={subMaxMarks}
                    onChange={(e) => setSubMaxMarks(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Pass Marks
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={subPassMarks}
                    onChange={(e) => setSubPassMarks(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Practical
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={subPracticalMarks}
                    onChange={(e) => setSubPracticalMarks(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={subCompulsory}
                  onChange={(e) => setSubCompulsory(e.target.checked)}
                  className="h-4 w-4 rounded text-blue-700"
                />
                <span>Compulsory Subject</span>
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                {editingSubject ? 'Save Subject' : 'Add Subject'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Session Modal */}
      {yearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">New Academic Session</h2>
              <button onClick={() => setYearModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddYear} className="space-y-3">
              <input
                required
                value={yrName}
                onChange={(e) => setYrName(e.target.value)}
                placeholder="Session Name (e.g. 2027) *"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  value={yrStart}
                  onChange={(e) => setYrStart(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  value={yrEnd}
                  onChange={(e) => setYrEnd(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={yrCurrent}
                  onChange={(e) => setYrCurrent(e.target.checked)}
                  className="h-4 w-4 rounded text-blue-700"
                />
                <span>Set as Active Session</span>
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                Save Session
              </button>
            </form>
          </div>
        </div>
      )}

      <ChangePasswordModal open={pwModalOpen} onClose={() => setPwModalOpen(false)} />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <AppShellFallback>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading settings...</div>}>
        <SettingsContent />
      </Suspense>
    </AppShellFallback>
  );
}

function AppShellFallback({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
