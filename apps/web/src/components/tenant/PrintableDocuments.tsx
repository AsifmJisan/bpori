'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { SchoolCrest } from './SchoolCrest';
import { formatBDT, formatDateShort } from '@/lib/tenant/api';

export interface PrintableSchool {
  schoolName?: string;
  address?: string;
  phone?: string;
  website?: string;
  establishedYear?: string;
}

export interface PrintableStudent {
  id?: string | number;
  studentCode: string;
  name: string;
  roll: string;
  classId?: string | number;
  className: string;
  sectionName: string | null;
  session?: string;
  department?: string;
  guardianName?: string;
  photoUrl?: string;
}

export interface PrintableExam {
  id: string | number;
  title: string;
  term?: string;
  startDate?: string;
  endDate?: string;
}

export interface PrintableSchedule {
  id: string | number;
  classId: string | number;
  subject: string;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
}

export interface PrintableReceipt {
  id?: string | number;
  receiptNo: string;
  amount: string;
  method: string;
  paidAt: string;
  studentName: string;
  studentCode: string;
  roll?: string;
  className: string;
  sectionName?: string | null;
  collectedBy?: string;
  notes?: string;
}

export function useAppOrigin() {
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return origin;
}

export function getAdmitVerifyPath(schoolSlug: string, studentCode: string, examId?: string | number) {
  const params = new URLSearchParams({ studentCode });
  if (examId) params.set('examId', String(examId));
  return `/${schoolSlug}/verify/admit-card?${params.toString()}`;
}

export function getReceiptVerifyPath(schoolSlug: string, receiptNo: string) {
  return `/${schoolSlug}/verify/receipt/${encodeURIComponent(receiptNo)}`;
}

/* ============================================================================
   UNIFIED ADMIT CARD TEMPLATE (100% identical content & proportions)
============================================================================ */
function AdmitCardTemplate({
  student,
  exam,
  school,
  schedules = [],
  fullPage = false,
}: {
  student: PrintableStudent;
  exam: PrintableExam | null;
  school: PrintableSchool | null;
  schedules?: PrintableSchedule[];
  fullPage?: boolean;
}) {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = params?.schoolSlug ?? 'fisc';
  const origin = useAppOrigin();
  const verifyPath = getAdmitVerifyPath(schoolSlug, student.studentCode, exam?.id);
  const qrValue = origin ? `${origin}${verifyPath}` : verifyPath;
  const studentSchedules = schedules.filter(
    (s) => !student.classId || String(s.classId) === String(student.classId)
  );

  const metaPill = [
    school?.establishedYear ? `Since ${school.establishedYear}` : '',
    school?.phone ?? '',
    school?.website ?? '',
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <div
      className={
        fullPage
          ? 'a4-single-sheet mx-auto flex w-full max-w-[210mm] flex-col justify-between border border-slate-800 bg-white p-6 text-slate-900 shadow-sm sm:p-8 print:p-6'
          : 'admit-card-box flex flex-col justify-between border border-slate-800 bg-white p-2.5 text-slate-900'
      }
    >
      <div>
        {/* 1. Top Header: Crest Left | Centered School Info | QR Right */}
        <div
          className={
            fullPage
              ? 'flex items-start justify-between gap-4 border-b border-slate-300 pb-3.5'
              : 'flex items-start justify-between gap-2 border-b border-slate-300 pb-1.5'
          }
        >
          <SchoolCrest className={fullPage ? 'h-20 w-20 shrink-0' : 'h-10 w-10 shrink-0'} />

          <div className="min-w-0 flex-1 text-center leading-tight">
            <div
              className={
                fullPage
                  ? 'text-xl font-extrabold text-blue-900 sm:text-2xl'
                  : 'text-[11px] font-extrabold text-blue-900'
              }
            >
              {school?.schoolName || 'Future International School & College'}
            </div>
            {school?.address && (
              <div
                className={
                  fullPage
                    ? 'mt-1 text-xs font-medium text-slate-600 sm:text-sm'
                    : 'text-[8.5px] font-medium text-slate-600'
                }
              >
                {school.address}
              </div>
            )}
            {metaPill && (
              <div
                className={
                  fullPage
                    ? 'mt-2 inline-block rounded bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white'
                    : 'mt-0.5 inline-block rounded bg-emerald-700 px-1.5 py-0.5 text-[7.5px] font-semibold text-white'
                }
              >
                {metaPill}
              </div>
            )}
          </div>

          <div
            className={
              fullPage
                ? 'shrink-0 border border-slate-300 bg-white p-1.5'
                : 'shrink-0 border border-slate-200 bg-white p-0.5'
            }
          >
            <QRCodeSVG value={qrValue} size={fullPage ? 80 : 40} level="M" />
          </div>
        </div>

        {/* 2. Centered Red/Blue Title */}
        <div className={fullPage ? 'my-4 text-center leading-tight' : 'my-1.5 text-center leading-tight'}>
          <div
            className={
              fullPage
                ? 'text-xl font-black tracking-widest text-rose-700 uppercase sm:text-2xl'
                : 'text-[11px] font-black tracking-wider text-rose-700 uppercase'
            }
          >
            ADMIT CARD
          </div>
          <div
            className={
              fullPage
                ? 'mt-1 text-base font-bold text-blue-700 sm:text-lg'
                : 'text-[10px] font-bold text-blue-700'
            }
          >
            {exam?.title || 'Examination'}
          </div>
        </div>

        {/* 3. Body: Info Left + Photo Right */}
        <div
          className={
            fullPage
              ? 'flex items-center justify-between gap-6 py-2'
              : 'flex items-center justify-between gap-2.5'
          }
        >
          <div
            className={
              fullPage
                ? 'min-w-0 flex-1 space-y-2 text-sm leading-snug sm:text-base'
                : 'min-w-0 flex-1 space-y-0.5 text-[9.5px] leading-snug'
            }
          >
            <div className={fullPage ? 'flex gap-3' : 'flex gap-1.5'}>
              <span className={fullPage ? 'w-24 shrink-0 font-bold text-slate-700' : 'w-12 shrink-0 font-bold text-slate-700'}>
                Name:
              </span>
              <span className="font-bold text-slate-900">{student.name}</span>
            </div>
            <div className={fullPage ? 'flex gap-3' : 'flex gap-1.5'}>
              <span className={fullPage ? 'w-24 shrink-0 font-bold text-slate-700' : 'w-12 shrink-0 font-bold text-slate-700'}>
                ID:
              </span>
              <span className="font-mono-num font-semibold text-slate-800">
                {student.studentCode}
              </span>
            </div>
            <div className={fullPage ? 'flex gap-3' : 'flex gap-1.5'}>
              <span className={fullPage ? 'w-24 shrink-0 font-bold text-slate-700' : 'w-12 shrink-0 font-bold text-slate-700'}>
                Roll:
              </span>
              <span className="font-mono-num font-bold text-slate-900">
                {student.roll || '—'}
              </span>
            </div>
            <div className={fullPage ? 'flex gap-3' : 'flex gap-1.5'}>
              <span className={fullPage ? 'w-24 shrink-0 font-bold text-slate-700' : 'w-12 shrink-0 font-bold text-slate-700'}>
                Class:
              </span>
              <span className="font-semibold text-slate-800">{student.className}</span>
            </div>
            <div className={fullPage ? 'flex gap-3' : 'flex gap-1.5'}>
              <span className={fullPage ? 'w-24 shrink-0 font-bold text-slate-700' : 'w-12 shrink-0 font-bold text-slate-700'}>
                Section:
              </span>
              <span className="font-semibold text-slate-800">
                {student.sectionName ?? 'Main'}
              </span>
            </div>
          </div>

          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={student.name}
              className={
                fullPage
                  ? 'h-32 w-24 shrink-0 border border-slate-400 object-cover'
                  : 'h-[64px] w-[52px] shrink-0 border border-slate-400 object-cover'
              }
            />
          ) : (
            <div
              className={
                fullPage
                  ? 'flex h-32 w-24 shrink-0 items-center justify-center border border-slate-400 bg-slate-50 text-center text-xs font-semibold text-slate-400'
                  : 'flex h-[64px] w-[52px] shrink-0 items-center justify-center border border-slate-400 bg-slate-50 text-center text-[8px] font-semibold text-slate-400'
              }
            >
              No Photo
            </div>
          )}
        </div>

        {fullPage && studentSchedules.length > 0 && (
          <div className="mt-5">
            <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              Examination Routine &amp; Hall Schedule
            </div>
            <table className="w-full border-collapse border border-slate-300 text-left text-xs">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-700">
                <tr>
                  <th className="border border-slate-300 px-2.5 py-1.5">Date</th>
                  <th className="border border-slate-300 px-2.5 py-1.5">Subject</th>
                  <th className="border border-slate-300 px-2.5 py-1.5">Time</th>
                  <th className="border border-slate-300 px-2.5 py-1.5">Room / Hall</th>
                </tr>
              </thead>
              <tbody>
                {studentSchedules.map((sc) => (
                  <tr key={sc.id}>
                    <td className="border border-slate-300 px-2.5 py-1 font-mono-num">
                      {sc.examDate}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1 font-semibold text-slate-900">
                      {sc.subject}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1">
                      {sc.startTime} - {sc.endTime}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1">{sc.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Footer Strip */}
      <div
        className={
          fullPage
            ? 'mt-5 flex items-end justify-between border-t border-dashed border-slate-300 pt-4 text-xs text-slate-500'
            : 'mt-2 flex items-end justify-between border-t border-dashed border-slate-300 pt-1 text-[8px] text-slate-500'
        }
      >
        <span>Bring admit card to exam hall.</span>
        <div className="text-right">
          <span
            className={
              fullPage
                ? 'inline-block w-36 border-t border-slate-600 pt-1 text-center font-bold text-slate-700'
                : 'inline-block w-18 border-t border-slate-600 pt-0.5 text-center font-bold text-slate-700'
            }
          >
            Principal
          </span>
        </div>
      </div>
    </div>
  );
}

export function AdmitCardSingularSheet(props: {
  student: PrintableStudent;
  exam: PrintableExam | null;
  school: PrintableSchool | null;
  schedules?: PrintableSchedule[];
}) {
  return <AdmitCardTemplate {...props} fullPage />;
}

export function AdmitCardCompact(props: {
  student: PrintableStudent;
  exam: PrintableExam | null;
  school: PrintableSchool | null;
}) {
  return <AdmitCardTemplate {...props} fullPage={false} />;
}

/* ============================================================================
   UNIFIED FEE RECEIPT TEMPLATE (100% identical content & proportions)
============================================================================ */
function ReceiptTemplate({
  receipt,
  school,
  fullPage = false,
}: {
  receipt: PrintableReceipt;
  school: PrintableSchool | null;
  fullPage?: boolean;
}) {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = params?.schoolSlug ?? 'fisc';
  const origin = useAppOrigin();
  const verifyPath = getReceiptVerifyPath(schoolSlug, receipt.receiptNo);
  const qrValue = origin ? `${origin}${verifyPath}` : verifyPath;

  return (
    <div
      className={
        fullPage
          ? 'a4-single-sheet mx-auto flex w-full max-w-[210mm] flex-col justify-between border border-slate-800 bg-white p-6 text-slate-900 shadow-sm sm:p-8 print:p-6'
          : 'receipt-card-box flex flex-col justify-between border border-slate-800 bg-white p-3 text-slate-900'
      }
    >
      <div>
        <div
          className={
            fullPage
              ? 'flex items-start justify-between gap-4 border-b border-slate-300 pb-4'
              : 'flex items-start justify-between gap-2 border-b border-slate-300 pb-2'
          }
        >
          <SchoolCrest className={fullPage ? 'h-16 w-16 shrink-0' : 'h-9 w-9 shrink-0'} />
          <div className="min-w-0 flex-1 text-center leading-tight">
            <div
              className={
                fullPage
                  ? 'text-lg font-extrabold text-blue-900 sm:text-2xl'
                  : 'text-[11px] font-extrabold text-blue-900'
              }
            >
              {school?.schoolName || 'Future International School & College'}
            </div>
            {school?.address && (
              <div
                className={
                  fullPage
                    ? 'mt-0.5 text-xs font-medium text-slate-600 sm:text-sm'
                    : 'text-[8.5px] font-medium text-slate-600'
                }
              >
                {school.address}
              </div>
            )}
            <div
              className={
                fullPage
                  ? 'mt-2 inline-block rounded bg-slate-900 px-3 py-1 text-[11px] font-bold tracking-wider text-white uppercase'
                  : 'mt-1 inline-block rounded bg-slate-900 px-1.5 py-0.5 text-[8px] font-bold tracking-wider text-white uppercase'
              }
            >
              FEE RECEIPT • {receipt.receiptNo}
            </div>
          </div>
          <div
            className={
              fullPage
                ? 'shrink-0 border border-slate-300 bg-white p-1.5'
                : 'shrink-0 border border-slate-200 bg-white p-0.5'
            }
          >
            <QRCodeSVG value={qrValue} size={fullPage ? 78 : 38} level="M" />
          </div>
        </div>

        <div
          className={
            fullPage
              ? 'my-5 space-y-2.5 rounded border border-slate-200 p-4 text-sm'
              : 'my-2 space-y-0.5 text-[10px]'
          }
        >
          <div className="flex justify-between">
            <span className="font-semibold text-slate-500">Student:</span>
            <span className="font-bold text-slate-900">{receipt.studentName}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-semibold text-slate-500">ID / Class:</span>
            <span>
              {receipt.studentCode} • {receipt.className}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="font-semibold text-slate-500">Date / Method:</span>
            <span>
              {formatDateShort(receipt.paidAt)} • {receipt.method.toUpperCase()}
            </span>
          </div>
        </div>

        <div
          className={
            fullPage
              ? 'flex items-center justify-between border-t border-slate-300 pt-3 text-base'
              : 'flex items-center justify-between border-t border-slate-300 pt-1.5 text-xs'
          }
        >
          <span className="font-bold text-slate-700">Paid:</span>
          <span className="font-mono-num font-extrabold text-emerald-700">
            {formatBDT(receipt.amount)}
          </span>
        </div>
      </div>

      <div
        className={
          fullPage
            ? 'mt-5 flex items-end justify-between border-t border-dashed border-slate-300 pt-4 text-xs text-slate-500'
            : 'mt-2 flex items-end justify-between border-t border-dashed border-slate-300 pt-1 text-[8px] text-slate-500'
        }
      >
        <span>Status: PAID</span>
        <span
          className={
            fullPage
              ? 'inline-block w-36 border-t border-slate-600 pt-1 text-center font-bold text-slate-700'
              : 'inline-block w-18 border-t border-slate-600 pt-0.5 text-center font-bold text-slate-700'
          }
        >
          Accounts
        </span>
      </div>
    </div>
  );
}

export function ReceiptSingularSheet(props: {
  receipt: PrintableReceipt;
  school: PrintableSchool | null;
}) {
  return <ReceiptTemplate {...props} fullPage />;
}

export function ReceiptCompact(props: {
  receipt: PrintableReceipt;
  school: PrintableSchool | null;
}) {
  return <ReceiptTemplate {...props} fullPage={false} />;
}
