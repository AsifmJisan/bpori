'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, Printer, AlertTriangle, ArrowLeft } from 'lucide-react';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';
import {
  AdmitCardSingularSheet,
  type PrintableExam,
  type PrintableSchedule,
  type PrintableSchool,
  type PrintableStudent,
} from '@/components/tenant/PrintableDocuments';

interface VerifyAdmitResponse {
  verified: boolean;
  student: PrintableStudent;
  exam: PrintableExam | null;
  schedules: PrintableSchedule[];
  school: PrintableSchool | null;
}

function VerifyAdmitCardContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const studentCode = searchParams.get('studentCode') ?? '';
  const examId = searchParams.get('examId') ?? '';

  const [data, setData] = useState<VerifyAdmitResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!studentCode) {
      setError('Missing student verification code.');
      setLoading(false);
      return;
    }
    const params = new URLSearchParams({ studentCode });
    if (examId) params.set('examId', examId);

    tenantApiFetch<VerifyAdmitResponse>(schoolSlug, `/public/verify/admit-card?${params.toString()}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to verify document'))
      .finally(() => setLoading(false));
  }, [schoolSlug, studentCode, examId]);

  return (
    <div className="min-h-screen bg-[#f1f5f9] px-3 py-6 sm:px-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-[210mm] space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-2.5">
            {data?.verified ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
                Verified Official Admit Card
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                Document Verification
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={tenantHref(schoolSlug, '/school')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>School Site</span>
            </Link>
            {data && (
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Verifying official admit card...
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl border border-rose-200 bg-white p-10 text-center">
            <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-rose-600" />
            <h1 className="text-base font-bold text-slate-900">Document Not Found</h1>
            <p className="mt-1 text-xs text-slate-500">{error}</p>
          </div>
        ) : (
          <AdmitCardSingularSheet
            student={data.student}
            exam={data.exam}
            school={data.school}
            schedules={data.schedules}
          />
        )}
      </div>
    </div>
  );
}

export default function VerifyAdmitCardPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-400">Loading verification...</div>
      }
    >
      <VerifyAdmitCardContent />
    </Suspense>
  );
}
