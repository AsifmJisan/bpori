import { resolveStorageUrl } from '../auth';
import { decodeAdmissionMeta, encodeAdmissionMeta } from '../format';
import type { RouteContext, RouteRequest } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, instId } = ctx;
  const { pathname, method, options, body: b } = req;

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

    if (newStatus === 'enrolled') {
      const { data, error } = await supabase.rpc('enroll_admission', {
        p_institution_id: instId,
        p_admission_id: id,
        p_class_id: b.classId ? String(b.classId) : null,
        p_section_id: b.sectionId ? String(b.sectionId) : null,
        p_roll: b.roll !== undefined ? String(b.roll).trim() : null,
        p_department: b.department ? String(b.department) : null,
        p_student_code: typeof b.studentCode === 'string' && b.studentCode.trim() ? b.studentCode.trim() : null,
        p_admission_fee: b.admissionFee !== undefined ? Number(b.admissionFee) : null,
      });
      if (error) throw new Error(error.message);
      return data;
    }

    const { data: updated, error } = await supabase
      .from('admissions')
      .update({ status: newStatus })
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { admission: updated, enrolledStudent: null };
  }

  if (pathname.startsWith('/academics/admissions/') && method === 'DELETE') {
    const id = pathname.replace('/academics/admissions/', '');
    const { error } = await supabase.from('admissions').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
