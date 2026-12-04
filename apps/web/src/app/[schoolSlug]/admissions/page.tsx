'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  UserPlus,
  CheckCircle2,
  Clock,
  XCircle,
  GraduationCap,
  X,
  Trash2,
  Search,
  Camera,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatDateShort, tenantHref } from '@/lib/tenant/api';

interface AdmissionItem {
  id: string;
  applicantName: string;
  applyingClassId: string;
  className: string;
  preferredSection: string;
  guardianName: string;
  motherName: string;
  guardianRelation: string;
  guardianPhone: string;
  studentPhone: string;
  email: string;
  previousSchool: string;
  dateOfBirth: string;
  gender: string;
  academicGroup: string;
  bloodGroup: string;
  religion: string;
  birthRegNo: string;
  address: string;
  photoPath: string;
  photoUrl: string;
  status: 'pending' | 'approved' | 'enrolled' | 'rejected';
  notes: string;
  createdAt: string;
}

interface ClassItem {
  id: string;
  name: string;
  monthlyFee: string;
  sections: { id: string; name: string }[];
}

export default function AdmissionsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [list, setList] = useState<AdmissionItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'enrolled' | 'rejected'
  >('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // New Admission Form fields
  const [applicantName, setApplicantName] = useState('');
  const [applyingClassId, setApplyingClassId] = useState('');
  const [preferredSection, setPreferredSection] = useState('A');
  const [academicGroup, setAcademicGroup] = useState('General');
  const [gender, setGender] = useState('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [religion, setReligion] = useState('');
  const [birthRegNo, setBirthRegNo] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [email, setEmail] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('Father');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [address, setAddress] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [notes, setNotes] = useState('');
  const [photoPath, setPhotoPath] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  // Enroll & Assign Roll modal state
  const [enrollTarget, setEnrollTarget] = useState<AdmissionItem | null>(null);
  const [enrollClassId, setEnrollClassId] = useState('');
  const [enrollSectionId, setEnrollSectionId] = useState('');
  const [enrollRoll, setEnrollRoll] = useState('');
  const [enrollDepartment, setEnrollDepartment] = useState('General');
  const [enrollStudentCode, setEnrollStudentCode] = useState('');
  const [enrollFee, setEnrollFee] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  const [toast, setToast] = useState('');
  const [enrolledStudentId, setEnrolledStudentId] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ admissions: AdmissionItem[] }>(
        schoolSlug,
        '/academics/admissions'
      );
      setList(res.admissions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admissions.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    if (!schoolSlug) return;
    loadAll();
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes[0]) {
          setApplyingClassId((prev) => prev || String(res.classes[0]!.id));
          setPreferredSection(res.classes[0]!.sections[0]?.name ?? 'A');
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
  }, [schoolSlug, loadAll]);

  const fetchNextRoll = useCallback(
    async (cId: string, sId: string) => {
      if (!schoolSlug || !cId) return;
      try {
        const params = new URLSearchParams({ classId: cId });
        if (sId) params.set('sectionId', sId);
        const res = await tenantApiFetch<{ nextRoll: string }>(
          schoolSlug,
          `/students/next-roll?${params.toString()}`
        );
        setEnrollRoll(res.nextRoll);
      } catch {
        setEnrollRoll('1');
      }
    },
    [schoolSlug]
  );

  function openEnrollModal(item: AdmissionItem) {
    const cls = classes.find((c) => String(c.id) === String(item.applyingClassId)) ?? classes[0];
    const cId = cls ? String(cls.id) : item.applyingClassId;
    const pref = (item.preferredSection || '').trim().toLowerCase();
    const matchedSec =
      cls?.sections.find((s) => s.name.trim().toLowerCase() === pref) ?? cls?.sections[0];
    const sId = matchedSec ? String(matchedSec.id) : '';

    setEnrollTarget(item);
    setEnrollClassId(cId);
    setEnrollSectionId(sId);
    setEnrollDepartment(item.academicGroup || 'General');
    setEnrollStudentCode('');
    setEnrollFee(cls?.monthlyFee ? String(Number(cls.monthlyFee)) : '0');
    setEnrollRoll('');
    fetchNextRoll(cId, sId);
  }

  async function handleEnrollSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollTarget) return;
    setEnrolling(true);
    setError('');
    try {
      const res = await tenantApiFetch<{ enrolledStudent?: { id: string; full_name?: string; roll_number?: string } }>(
        schoolSlug,
        `/academics/admissions/${enrollTarget.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'enrolled',
            classId: enrollClassId,
            sectionId: enrollSectionId || null,
            roll: enrollRoll.trim(),
            department: enrollDepartment,
            studentCode: enrollStudentCode.trim() || undefined,
            admissionFee: enrollFee === '' ? 0 : Number(enrollFee),
          }),
        }
      );
      setEnrollTarget(null);
      setEnrolledStudentId(res.enrolledStudent?.id ?? '');
      setToast(
        `Enrolled ${enrollTarget.applicantName} with Roll ${enrollRoll.trim() || 'Auto'}.`
      );
      setTimeout(() => {
        setToast('');
        setEnrolledStudentId('');
      }, 6000);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enroll student.');
    } finally {
      setEnrolling(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/admissions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update admission status.');
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!window.confirm(`Delete admission application for "${name}"?`)) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/admissions/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete application.');
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await tenantApiFetch<{ key: string; photoUrl: string }>(
        schoolSlug,
        '/academics/admissions/photo',
        { method: 'POST', body: formData }
      );
      setPhotoPath(res.key);
      setPhotoPreviewUrl(res.photoUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  }

  function resetNewForm() {
    setApplicantName('');
    setAcademicGroup('General');
    setGender('Male');
    setDateOfBirth('');
    setBloodGroup('');
    setReligion('');
    setBirthRegNo('');
    setStudentPhone('');
    setEmail('');
    setGuardianName('');
    setMotherName('');
    setGuardianRelation('Father');
    setGuardianPhone('');
    setAddress('');
    setPreviousSchool('');
    setNotes('');
    setPhotoPath('');
    setPhotoPreviewUrl('');
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!applyingClassId) return;
    setSaving(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/admissions', {
        method: 'POST',
        body: JSON.stringify({
          applicantName,
          applyingClassId,
          preferredSection,
          academicGroup,
          gender,
          dateOfBirth,
          bloodGroup,
          religion,
          birthRegNo,
          studentPhone,
          email,
          guardianName,
          motherName,
          guardianRelation,
          guardianPhone,
          previousSchool,
          address,
          notes,
          photoPath,
        }),
      });
      setModalOpen(false);
      resetNewForm();
      setToast('Admission application submitted.');
      setTimeout(() => setToast(''), 4000);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create admission application.');
    } finally {
      setSaving(false);
    }
  }

  const filteredList = list.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.applicantName.toLowerCase().includes(q) ||
      item.guardianName.toLowerCase().includes(q) ||
      item.guardianPhone.toLowerCase().includes(q) ||
      item.className.toLowerCase().includes(q)
    );
  });

  const formClassObj = classes.find((c) => String(c.id) === String(applyingClassId));
  const enrollClassObj = classes.find((c) => String(c.id) === String(enrollClassId));

  return (
    <AppShell>
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        {toast && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
            <span>{toast}</span>
            {enrolledStudentId && (
              <Link
                href={tenantHref(schoolSlug, `/students/${enrolledStudentId}`)}
                className="underline"
              >
                View Student Profile →
              </Link>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Admission Management
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Collect complete applicant records, approve candidates, and enroll with section &amp; roll assignment
            </p>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            <span>New Application</span>
          </button>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'enrolled', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search applicant or phone..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
            />
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <UserPlus className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No admission applications match</p>
            <p className="mt-1 text-xs text-slate-500">
              Applications submitted from the admin desk or public site appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filteredList.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {item.photoUrl ? (
                      <img
                        src={item.photoUrl}
                        alt={item.applicantName}
                        className="h-14 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                        {item.applicantName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-slate-900">
                        {item.applicantName}
                      </h3>
                      <p className="text-xs font-semibold text-blue-700">
                        {item.className} (Sec {item.preferredSection || 'A'}) •{' '}
                        {item.academicGroup || 'General'} • {item.gender}
                      </p>
                      <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                        <div>
                          {item.guardianRelation || 'Guardian'}: {item.guardianName} (
                          {item.guardianPhone})
                        </div>
                        {item.motherName && <div>Mother: {item.motherName}</div>}
                        {(item.dateOfBirth || item.bloodGroup || item.religion) && (
                          <div>
                            {[
                              item.dateOfBirth ? `DOB: ${item.dateOfBirth}` : '',
                              item.bloodGroup ? `Blood: ${item.bloodGroup}` : '',
                              item.religion ? item.religion : '',
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        )}
                        {item.birthRegNo && <div>Birth Reg / NID: {item.birthRegNo}</div>}
                        <div>Previous School: {item.previousSchool || 'N/A'}</div>
                        {item.address && <div>Address: {item.address}</div>}
                        {item.notes && <div>Notes: {item.notes}</div>}
                        <div>Applied: {formatDateShort(item.createdAt)}</div>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-bold uppercase ${
                        item.status === 'enrolled'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.status === 'approved'
                          ? 'bg-blue-50 text-blue-700'
                          : item.status === 'rejected'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {item.status === 'enrolled' && <GraduationCap className="h-3 w-3" />}
                      {item.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                      {item.status === 'pending' && <Clock className="h-3 w-3" />}
                      {item.status === 'rejected' && <XCircle className="h-3 w-3" />}
                      {item.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id, item.applicantName)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Delete application"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {item.status !== 'enrolled' && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {item.status === 'pending' && (
                      <button
                        onClick={() => updateStatus(item.id, 'approved')}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      onClick={() => openEnrollModal(item)}
                      className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      Enroll &amp; Assign Roll
                    </button>
                    {item.status !== 'rejected' && (
                      <button
                        onClick={() => updateStatus(item.id, 'rejected')}
                        className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* New Admission Form Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">New Admission Form</h2>
                  <p className="text-xs text-slate-500">
                    Complete student, parent, photo, and academic background information
                  </p>
                </div>
                <button
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {classes.length === 0 ? (
                <div className="space-y-3 py-4 text-center">
                  <p className="text-xs text-slate-600">
                    Configure classes in Academic Settings before adding admission applications.
                  </p>
                  <Link
                    href={tenantHref(schoolSlug, '/settings')}
                    className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    Go to Academic Settings
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleCreate} className="space-y-4">
                  {/* Photo + Core Identity */}
                  <div className="flex flex-col gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                    <div className="flex shrink-0 flex-col items-center gap-2">
                      {photoPreviewUrl ? (
                        <img
                          src={photoPreviewUrl}
                          alt="Applicant preview"
                          className="h-24 w-20 rounded-xl border border-slate-300 object-cover"
                        />
                      ) : (
                        <div className="flex h-24 w-20 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center text-[10px] font-semibold text-slate-400">
                          <Camera className="mb-1 h-5 w-5" />
                          <span>Photo</span>
                        </div>
                      )}
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100">
                        <Camera className="h-3 w-3" />
                        <span>{uploadingPhoto ? 'Uploading...' : photoPreviewUrl ? 'Change' : 'Upload Photo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingPhoto}
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Applicant Full Name *
                        </label>
                        <input
                          required
                          value={applicantName}
                          onChange={(e) => setApplicantName(e.target.value)}
                          placeholder="Student full name"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Applying Class *
                        </label>
                        <select
                          value={applyingClassId}
                          onChange={(e) => {
                            setApplyingClassId(e.target.value);
                            const cl = classes.find((c) => String(c.id) === e.target.value);
                            setPreferredSection(cl?.sections[0]?.name ?? 'A');
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          {classes.map((c) => (
                            <option key={c.id} value={String(c.id)}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                          Preferred Section
                        </label>
                        <select
                          value={preferredSection}
                          onChange={(e) => setPreferredSection(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          {(formClassObj?.sections ?? []).length === 0 ? (
                            <option value="A">Section A</option>
                          ) : (
                            formClassObj!.sections.map((s) => (
                              <option key={s.id} value={s.name}>
                                Section {s.name}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Personal Details */}
                  <div>
                    <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Student Details
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Date of Birth
                        </label>
                        <input
                          type="date"
                          value={dateOfBirth}
                          onChange={(e) => setDateOfBirth(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Gender
                        </label>
                        <select
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Academic Group
                        </label>
                        <select
                          value={academicGroup}
                          onChange={(e) => setAcademicGroup(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        >
                          <option value="General">General</option>
                          <option value="Science">Science</option>
                          <option value="Commerce">Commerce</option>
                          <option value="Humanities">Humanities</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Blood Group
                        </label>
                        <select
                          value={bloodGroup}
                          onChange={(e) => setBloodGroup(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        >
                          <option value="">Select (optional)</option>
                          {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Religion
                        </label>
                        <select
                          value={religion}
                          onChange={(e) => setReligion(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        >
                          <option value="">Select (optional)</option>
                          <option value="Islam">Islam</option>
                          <option value="Hinduism">Hinduism</option>
                          <option value="Christianity">Christianity</option>
                          <option value="Buddhism">Buddhism</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Birth Reg / NID No.
                        </label>
                        <input
                          value={birthRegNo}
                          onChange={(e) => setBirthRegNo(e.target.value)}
                          placeholder="17-digit / NID"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Parents & Contact */}
                  <div>
                    <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Parents / Guardian &amp; Contact
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        placeholder="Father's / Guardian's Name *"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                      />
                      <input
                        value={motherName}
                        onChange={(e) => setMotherName(e.target.value)}
                        placeholder="Mother's Name"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={guardianRelation}
                          onChange={(e) => setGuardianRelation(e.target.value)}
                          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        >
                          <option value="Father">Father</option>
                          <option value="Mother">Mother</option>
                          <option value="Uncle">Uncle</option>
                          <option value="Brother">Brother</option>
                          <option value="Legal Guardian">Legal Guardian</option>
                        </select>
                        <input
                          required
                          value={guardianPhone}
                          onChange={(e) => setGuardianPhone(e.target.value)}
                          placeholder="Guardian Phone *"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-700"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={studentPhone}
                          onChange={(e) => setStudentPhone(e.target.value)}
                          placeholder="Student Phone"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-700"
                        />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Email (optional)"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-700"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Address & Academic Background */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Present Address"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                    />
                    <input
                      value={previousSchool}
                      onChange={(e) => setPreviousSchool(e.target.value)}
                      placeholder="Previous School (optional)"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Admission remarks / notes (optional)"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-700"
                  />

                  <button
                    type="submit"
                    disabled={saving || uploadingPhoto}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {saving ? 'Submitting...' : 'Submit Admission Application'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Enroll & Assign Roll Modal */}
        {enrollTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Enroll Student &amp; Assign Roll
                  </h2>
                  <p className="text-xs text-slate-500">
                    Enrolling <span className="font-bold text-slate-800">{enrollTarget.applicantName}</span>
                  </p>
                </div>
                <button onClick={() => setEnrollTarget(null)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleEnrollSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Assigned Class *
                    </label>
                    <select
                      value={enrollClassId}
                      onChange={(e) => {
                        const cId = e.target.value;
                        setEnrollClassId(cId);
                        const cl = classes.find((c) => String(c.id) === cId);
                        const sId = cl?.sections[0] ? String(cl.sections[0].id) : '';
                        setEnrollSectionId(sId);
                        if (cl) setEnrollFee(String(Number(cl.monthlyFee)));
                        fetchNextRoll(cId, sId);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Section
                    </label>
                    <select
                      value={enrollSectionId}
                      onChange={(e) => {
                        setEnrollSectionId(e.target.value);
                        fetchNextRoll(enrollClassId, e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="">Main / None</option>
                      {(enrollClassObj?.sections ?? []).map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          Section {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Class Roll Number *
                    </label>
                    <input
                      required
                      value={enrollRoll}
                      onChange={(e) => setEnrollRoll(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono-num text-sm font-bold outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Academic Group
                    </label>
                    <select
                      value={enrollDepartment}
                      onChange={(e) => setEnrollDepartment(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="General">General</option>
                      <option value="Science">Science</option>
                      <option value="Commerce">Commerce</option>
                      <option value="Humanities">Humanities</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Student ID (optional)
                    </label>
                    <input
                      value={enrollStudentCode}
                      onChange={(e) => setEnrollStudentCode(e.target.value)}
                      placeholder="Auto-generated"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Admission / 1st Fee (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={enrollFee}
                      onChange={(e) => setEnrollFee(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono-num text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={enrolling}
                  className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {enrolling ? 'Enrolling...' : 'Confirm Enrollment & Assign Roll'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
