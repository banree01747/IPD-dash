import { useState } from 'react';
import { LosDistributionBars } from './ExecutiveCharts';
import type { IpdDashboardSnapshot } from '../types/ipd';

interface LosWorkloadViewProps {
  snapshot: IpdDashboardSnapshot;
}

export function LosWorkloadView({ snapshot }: LosWorkloadViewProps) {
  const [cohortFilter, setCohortFilter] = useState<'all' | 'longstay' | 'readmission'>('all');

  const occupiedCases = snapshot.wards.flatMap((w) =>
    w.beds
      .filter((b) => b.occupied)
      .map((b) => ({
        ...b,
        wardShortName: w.wardShortName,
      }))
  );

  const filteredCases = occupiedCases.filter((c) => {
    if (cohortFilter === 'longstay') {
      return c.losDays >= snapshot.settings.longStayThresholdDays;
    }
    if (cohortFilter === 'readmission') {
      return c.isReadmission28d;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Analytical Split: LOS Distribution + AN/HN Readmission Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                การกระจายระยะเวลานอนพักรักษาตัว (Length of Stay Distribution)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                กลุ่มผู้ป่วยที่ครองเตียงและจำหน่ายในกรอบเวลาที่เลือก · วันนอนเฉลี่ย (ALOS){' '}
                <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {snapshot.summary.alosDays} วัน
                </span>
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
              ผู้ป่วยนอนนาน ≥{snapshot.settings.longStayThresholdDays} วัน:{' '}
              <strong className="text-amber-700 dark:text-amber-400">{snapshot.summary.longStayCount} ราย</strong>
            </span>
          </div>
          <LosDistributionBars buckets={snapshot.losDistribution} />
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ตัวชี้วัดผู้ป่วยไม่ซ้ำรายคนและอัตราการรับซ้ำ (AN/HN)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              คำนวณจาก Anonymous Sequential Mapping บนเซิร์ฟเวอร์โดยไม่ส่ง HN/AN จริง
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800 text-sm">
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">จำนวนผู้ป่วยไม่ซ้ำรายคน (Mapped PT)</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {snapshot.summary.uniquePatientsCount} คน
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">จำนวนครั้งการรับเข้า (Mapped AD)</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {snapshot.summary.totalAdmissionsCount} ครั้ง
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">อัตราส่วนการรับเข้าซ้ำ (AN / HN Ratio)</span>
              <span className="font-mono-tabular font-semibold text-teal-800 dark:text-teal-400">
                {snapshot.summary.anHnRatio.toFixed(2)} เท่า
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">ผู้ป่วยรับเข้าซ้ำภายใน 28 วัน</span>
              <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
                {snapshot.summary.readmission28dCount} ราย ({snapshot.summary.readmission28dRatePct}%)
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">อัตราหมุนเวียนเตียง (Bed Turnover Rate)</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {snapshot.summary.bedTurnoverRate} ครั้ง/เตียง
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Nursing Workload & Acuity Breakdown Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ภาระงานพยาบาลและระดับความรุนแรงผู้ป่วยรายวอร์ด (Nursing Workload)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              เปรียบเทียบชั่วโมงการพยาบาลที่ผู้ป่วยต้องการ (Acuity Level 1–4) กับชั่วโมงอัตรากำลังพยาบาลประจำเวร
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-300">
            ภาพรวมภาระงานทั้งโรงพยาบาล: <strong>{snapshot.summary.overallWorkloadPct}%</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">หอผู้ป่วย (Ward)</th>
                <th className="py-3 px-4 text-right">ครองเตียง</th>
                <th className="py-3 px-4 text-right">ระดับ 1 / 2</th>
                <th className="py-3 px-4 text-right">ระดับ 3 / 4 (วิกฤต)</th>
                <th className="py-3 px-4 text-right">พยาบาล/เวร</th>
                <th className="py-3 px-4 text-right">Pt : Nurse</th>
                <th className="py-3 px-4 text-right">ชม.พยาบาลต้องการ / มี</th>
                <th className="py-3 px-4 text-right">Workload %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.wards.map((w) => {
                const isOverloaded = w.workloadPct > snapshot.settings.maxWorkloadPct;
                return (
                  <tr key={w.wardCode} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {w.wardName}
                      <div className="text-xs font-normal text-slate-500 dark:text-slate-400">{w.wardType}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                      {w.occupiedBeds}/{w.standardBeds}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {w.acuityBreakdown.level1} / {w.acuityBreakdown.level2}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                      {w.acuityBreakdown.level3} /{' '}
                      <span className={w.acuityBreakdown.level4 > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : ''}>
                        {w.acuityBreakdown.level4}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {w.nursesOnShift} คน
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                      {w.patientToNurseRatio} : 1
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {w.requiredCareHours} / {w.availableCareHours} ชม.
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                      <span className={isOverloaded ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-400'}>
                        {w.workloadPct}% {isOverloaded ? '(เกินเกณฑ์)' : '(เหมาะสม)'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Anonymous Active Case Cohort Table (Zero PII) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ทะเบียนติดตามผู้ป่วยครองเตียงปัจจุบันแบบไม่ระบุตัวตน (Zero-PII Census)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              แสดงเฉพาะรหัสลำดับสมมติ PT-XXXX และ AD-XXXX · ไม่มีชื่อ-สกุล เลข HN หรือ AN จริง
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md self-start">
            {(
              [
                { id: 'all', label: `ทั้งหมด (${occupiedCases.length})` },
                { id: 'longstay', label: `นอนนาน ≥${snapshot.settings.longStayThresholdDays} วัน` },
                { id: 'readmission', label: 'รับซ้ำ ≤28 วัน' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCohortFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cohortFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-4">รหัสผู้ป่วยสมมติ</th>
                <th className="py-2.5 px-4">รหัสแอดมิทสมมติ</th>
                <th className="py-2.5 px-4">แพทย์ผู้ดูแล (MD)</th>
                <th className="py-2.5 px-4">วอร์ด / เตียง</th>
                <th className="py-2.5 px-4">กลุ่มโรคทางคลินิก</th>
                <th className="py-2.5 px-4 text-right">ความรุนแรง</th>
                <th className="py-2.5 px-4 text-right">วันนอน (LOS)</th>
                <th className="py-2.5 px-4 text-right">สถานะติดตาม</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    ไม่พบผู้ป่วยที่ตรงกับเงื่อนไขตัวกรองนี้
                  </td>
                </tr>
              ) : (
                filteredCases.map((c) => {
                  const isLongStay = c.losDays >= snapshot.settings.longStayThresholdDays;
                  return (
                    <tr key={`${c.wardCode}-${c.bedCode}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold text-teal-800 dark:text-teal-400">
                        {c.anonymousPatientToken}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 dark:text-slate-400">
                        {c.anonymousAdmissionToken}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-700 dark:text-slate-300">
                        {c.anonymousDoctorToken}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">
                        {c.wardShortName} · <span className="font-mono-tabular">{c.bedCode}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {c.diagnosticGroup}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        ระดับ {c.acuityLevel}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-medium">
                        <span className={isLongStay ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'}>
                          {c.losDays} วัน
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs">
                        {c.isReadmission28d ? (
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            รับซ้ำครั้งที่ {c.patientAdmissionSequence}
                          </span>
                        ) : c.expectedDischargeToday ? (
                          <span className="text-teal-800 dark:text-teal-400 font-medium">วางแผนจำหน่ายวันนี้</span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">รักษาต่อเนื่อง</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
