import { resolveStorageUrl } from '../auth';
import { decodeAdmissionMeta, encodeAdmissionMeta, getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, auth, instId } = ctx;
  const { pathname, method, options, body: b } = req;
  const inst = auth.institution;

  if (pathname === '/academics/admissions/photo' && method === 'POST') {
    const formData = options.body instanceof FormData ? options.body : null;
    const file = formData?.get('file');
    if (!(file instanceof File)) throw new Error('Please attach an image file under field "file"');

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const key = `${instId}/admissions/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('institution-assets')
      .upload(key, file, { contentType: file.type, upsert: true });
    if (upErr) throw new Error(upErr.message);
    return { key, photoUrl: await resolveStorageUrl(key) };
  }

  if (pathname === '/academics/admissions' && method === 'GET') {
    const { data, error } = await supabase
      .from('admissions')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const admissions = await Promise.all(
      (data ?? []).map(async (a: Record<string, unknown>) => {
        const cls = (Array.isArray(a.classes) ? a.classes[0] : a.classes) as Record<string, unknown> | null;
        const meta = decodeAdmissionMeta(a.notes);
        return {
          id: a.id,
          applicantName: a.applicant_name,
          applyingClassId: a.applying_class_id,
          className: cls?.name ?? '',
          preferredSection: a.preferred_section,
          guardianName: a.guardian_name,
          motherName: meta.motherName ?? '',
          guardianRelation: meta.guardianRelation ?? 'Father',
          guardianPhone: a.guardian_phone,
          studentPhone: meta.studentPhone ?? '',
          email: a.email,
          previousSchool: a.previous_school,
          dateOfBirth: a.date_of_birth,
          gender: a.gender,
          academicGroup: meta.academicGroup ?? 'General',
          bloodGroup: meta.bloodGroup ?? '',
          religion: meta.religion ?? '',
          birthRegNo: meta.birthRegNo ?? '',
          address: a.address,
          photoPath: meta.photoPath ?? '',
          photoUrl: await resolveStorageUrl(meta.photoPath),
          status: a.status,
          notes: meta.notes ?? '',
          createdAt: a.created_at,
        };
      })
    );
    return { admissions };
  }

  if (pathname === '/academics/admissions' && method === 'POST') {
    const encodedNotes = encodeAdmissionMeta({
      notes: String(b.notes ?? '').trim(),
      photoPath: String(b.photoPath ?? '').trim(),
      motherName: String(b.motherName ?? '').trim(),
      studentPhone: String(b.studentPhone ?? '').trim(),
      academicGroup: String(b.academicGroup ?? '').trim(),
      bloodGroup: String(b.bloodGroup ?? '').trim(),
      religion: String(b.religion ?? '').trim(),
      birthRegNo: String(b.birthRegNo ?? '').trim(),
      guardianRelation: String(b.guardianRelation ?? '').trim(),
    });
    const { data, error } = await supabase
      .from('admissions')
      .insert({
        institution_id: instId,
        applicant_name: String(b.applicantName ?? ''),
        applying_class_id: String(b.applyingClassId ?? ''),
        preferred_section: String(b.preferredSection ?? 'A'),
        guardian_name: String(b.guardianName ?? ''),
        guardian_phone: String(b.guardianPhone ?? ''),
        email: String(b.email ?? ''),
        previous_school: String(b.previousSchool ?? ''),
        date_of_birth: String(b.dateOfBirth ?? ''),
        gender: String(b.gender ?? 'Male'),
        address: String(b.address ?? ''),
        notes: encodedNotes,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { admission: data };
  }

  if (pathname.match(/^\/academics\/admissions\/[^/]+\/status$/) && method === 'PATCH') {
    const id = pathname.split('/')[3];
    const newStatus = String(b.status ?? 'pending');

    const { data: existing, error: exErr } = await supabase
      .from('admissions')
      .select('*')
      .eq('id', id)
      .eq('institution_id', instId)
      .single();
    if (exErr || !existing) throw new Error('Application not found');

    const { data: updated, error } = await supabase
      .from('admissions')
      .update({ status: newStatus as Tables['admissions']['Row']['status'] })
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    let enrolledStudent = null;
    if (newStatus === 'enrolled' && existing.status !== 'enrolled') {
      const meta = decodeAdmissionMeta(existing.notes);
      const targetClassId = String(b.classId || existing.applying_class_id);
      const [{ data: secs }, { data: cls }] = await Promise.all([
        supabase.from('sections').select('id, name').eq('institution_id', instId).eq('class_id', targetClassId),
        supabase.from('classes').select('monthly_fee').eq('institution_id', instId).eq('id', targetClassId).maybeSingle(),
      ]);
      const preferred = String(existing.preferred_section ?? '').trim().toLowerCase();
      const matchedSec = b.sectionId
        ? (secs ?? []).find((s) => String(s.id) === String(b.sectionId)) ?? null
        : (secs ?? []).find((s) => s.name.trim().toLowerCase() === preferred) ?? secs?.[0] ?? null;

      let rollNumber = b.roll !== undefined ? String(b.roll).trim() : '';
      if (!rollNumber && b.autoRoll !== false) {
        let rollReq = supabase
          .from('students')
          .select('roll_number')
          .eq('institution_id', instId)
          .eq('class_id', targetClassId)
          .eq('status', 'active');
        if (matchedSec?.id) rollReq = rollReq.eq('section_id', matchedSec.id);
        const { data: rollRows } = await rollReq;
        let maxRoll = 0;
        for (const r of rollRows ?? []) {
          const n = parseInt(String(r.roll_number ?? ''), 10);
          if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
        }
        rollNumber = String(maxRoll + 1);
      }

      const code =
        (typeof b.studentCode === 'string' && b.studentCode.trim()) ||
        `${inst.shortName || 'STU'}-${new Date().getFullYear()}-${Math.floor(2000 + Math.random() * 7999)}`;

      const dobValid = /^\d{4}-\d{2}-\d{2}$/.test(String(existing.date_of_birth ?? ''))
        ? String(existing.date_of_birth)
        : null;

      const extraFields: Record<string, string> = {};
      if (meta.bloodGroup) extraFields.bloodGroup = meta.bloodGroup;
      if (meta.religion) extraFields.religion = meta.religion;
      if (meta.birthRegNo) extraFields.birthRegNo = meta.birthRegNo;
      if (meta.guardianRelation) extraFields.guardianRelation = meta.guardianRelation;

      const { data: createdSt, error: stErr } = await supabase
        .from('students')
        .insert({
          institution_id: instId,
          student_code: code,
          full_name: existing.applicant_name,
          roll_number: rollNumber,
          class_id: targetClassId,
          section_id: matchedSec?.id ?? null,
          academic_group: String(b.department || meta.academicGroup || 'General'),
          gender: (existing.gender || 'Male') as Tables['students']['Row']['gender'],
          date_of_birth: dobValid,
          phone: meta.studentPhone || existing.guardian_phone,
          father_name: existing.guardian_name,
          mother_name: meta.motherName ?? '',
          guardian_phone: existing.guardian_phone,
          address: existing.address,
          photo_path: meta.photoPath ?? '',
          extra_fields: extraFields,
          status: 'active',
        })
        .select('*')
        .single();
      if (stErr) throw new Error(stErr.message);
      enrolledStudent = createdSt;

      const feeAmt =
        b.admissionFee !== undefined ? Number(b.admissionFee) : Number(cls?.monthly_fee ?? 0);
      if (Number.isFinite(feeAmt) && feeAmt > 0) {
        await supabase.from('fee_records').insert({
          institution_id: instId,
          student_id: createdSt.id,
          title: 'Admission & First Month Tuition Fee',
          category: 'admission',
          billing_month: getLocalTodayIso().slice(0, 7),
          amount: feeAmt,
          paid_amount: 0,
          status: 'unpaid',
        } as unknown as Tables['fee_records']['Insert']);
      }
    }

    return { admission: updated, enrolledStudent };
  }

  if (pathname.startsWith('/academics/admissions/') && method === 'DELETE') {
    const id = pathname.replace('/academics/admissions/', '');
    const { error } = await supabase.from('admissions').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
