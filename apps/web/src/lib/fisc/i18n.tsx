'use client';

import React, { createContext, useContext, useState } from 'react';

export type Lang = 'en' | 'bn';

const DICT = {
  en: {
    schoolPortal: 'School Portal',
    dashboard: 'Dashboard',
    students: 'Students',
    admission: 'Admission',
    admitCard: 'Admit Card',
    teachers: 'Teachers',
    staffManage: 'Staff Manage',
    assignments: 'Assignments',
    exams: 'Exams',
    finance: 'Finance',
    payment: 'Payment',
    transactions: 'Transactions',
    accounting: 'Accounting',
    attendance: 'Attendance',
    academicSettings: 'Academic Settings',
    landingPage: 'Landing Page',
    totalStudents: 'Total Students',
    totalClasses: 'Total Classes',
    totalDue: 'Total Due',
    thisMonthPaid: 'This Month Paid',
    quickActions: 'Quick Actions',
    dueList: 'Due List',
    addPreviousDue: 'Add Previous Due',
    recentPayments: 'Recent Payments',
    classStatistics: 'Class Statistics',
    noRecentPayments: 'No recent payments yet',
    searchStudents: 'Search Students',
    bulkPrintAdmit: 'Bulk Print Admit Cards',
    signOut: 'Sign Out',
  },
  bn: {
    schoolPortal: 'স্কুল পোর্টাল',
    dashboard: 'ড্যাশবোর্ড',
    students: 'শিক্ষার্থী',
    admission: 'ভর্তি',
    admitCard: 'প্রবেশপত্র',
    teachers: 'শিক্ষকবৃন্দ',
    staffManage: 'স্টাফ ব্যবস্থাপনা',
    assignments: 'অ্যাসাইনমেন্ট',
    exams: 'পরীক্ষা',
    finance: 'অর্থ ও হিসাব',
    payment: 'পেমেন্ট',
    transactions: 'লেনদেন',
    accounting: 'হিসাবরক্ষণ',
    attendance: 'উপস্থিতি',
    academicSettings: 'একাডেমিক সেটিংস',
    landingPage: 'ওয়েবসাইট',
    totalStudents: 'মোট শিক্ষার্থী',
    totalClasses: 'মোট শ্রেণি',
    totalDue: 'মোট বকেয়া',
    thisMonthPaid: 'চলতি মাসে আদায়',
    quickActions: 'দ্রুত কার্যক্রম',
    dueList: 'বকেয়া তালিকা',
    addPreviousDue: 'পূর্বের বকেয়া যুক্ত করা',
    recentPayments: 'সাম্প্রতিক পেমেন্ট',
    classStatistics: 'শ্রেণিভিত্তিক পরিসংখ্যান',
    noRecentPayments: 'এখনও কোনো পেমেন্ট পাওয়া যায়নি',
    searchStudents: 'শিক্ষার্থী খুঁজুন',
    bulkPrintAdmit: 'একসাথে প্রবেশপত্র প্রিন্ট',
    signOut: 'লগ আউট',
  },
} as const;

type DictKey = keyof typeof DICT.en;

interface LangContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: DictKey) => string;
}

const LangContext = createContext<LangContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (k) => DICT.en[k],
});

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>('en');
  const t = (key: DictKey) => DICT[lang][key];
  return (
    <LangContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LangContext.Provider>
  );
}

export function useLang() {
  return useContext(LangContext);
}
