import { useState } from 'react';
import {
  Ambulance,
  ArrowRightLeft,
  BedDouble,
  CheckCircle2,
  Clock,
  Plus,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import type { ErPriorityLevel, IpdDashboardSnapshot } from '../types/ipd';

interface ErReferralViewProps {
  snapshot: IpdDashboardSnapshot;
  busyAction: string | null;
  onCreateErRequest: (payload: {
    triageLevel: ErPriorityLevel;
    targetWardCode: string;
    acuityLevel: number;
    diagnosticGroup: string;
  }) => Promise<void>;
  onErAction: (
    requestId: string,
    payload: {
      action: 'assign_bed' | 'refer_out';
      wardCode?: string;
      destinationHospital?: string;
      reason?: string;
    }
  ) => Promise<void>;
  onReferralAction: (referralId: string, status: 'in_transit' | 'completed') => Promise<void>;
}

const HUB_HOSPITALS = [
  'โรงพยาบาลสระบุรี (รพศ.)',
  'โรงพยาบาลพระพุทธบาท (รพท.)',
  'โรงพยาบาลพระนครศรีอยุธยา (รพศ.)',
  'โรงพยาบาลเสาไห้เฉลิมพระเกียรติ ๘๐ พรรษา',
];

const DIAGNOSTIC_PRESETS = [
  'กลุ่มโรคระบบทางเดินหายใจ (CAP/COPD)',
  'กลุ่มโรคหัวใจและหลอดเลือด (CHF/HTN)',
  'กลุ่มโรคติดเชื้อไข้เลือดออก/ไข้เฉียบพลัน',
  'กลุ่มโรคเบาหวานและเมตาบอลิก (DM/DKA)',
  'กลุ่มเฝ้าระวังหลังอุบัติเหตุ/ศัลยกรรมทั่วไป',
];

export function ErReferralView({
  snapshot,
  busyAction,
  onCreateErRequest,
  onErAction,
  onReferralAction,
}: ErReferralViewProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [triageLevel, setTriageLevel] = useState<ErPriorityLevel>('emergent');
  const [targetWardCode, setTargetWardCode] = useState('01');
  const [acuityLevel, setAcuityLevel] = useState(3);
  const [diagnosticGroup, setDiagnosticGroup] = useState(DIAGNOSTIC_PRESETS[0]);

  const [selectedWardByReq, setSelectedWardByReq] = useState<Record<string, string>>({});
  const [referModalReqId, setReferModalReqId] = useState<string | null>(null);
  const [referHospital, setReferHospital] = useState(HUB_HOSPITALS[0]);
  const [referReason, setReferReason] = useState(
    'เตียงหอผู้ป่วยในเป้าหมายเต็มขีดความสามารถ ประสานส่งต่อ รพ.แม่ข่ายตามเกณฑ์ MoPH'
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const waitingQueue = snapshot.erBedQueue.filter((e) => e.status === 'waiting_bed');
  const processedQueue = snapshot.erBedQueue.filter((e) => e.status !== 'waiting_bed');

  const getReadyBedsCount = (wardCode: string): number => {
    const ward = snapshot.wards.find((w) => w.wardCode === wardCode);
    if (!ward) return 0;
    const readyStd = ward.beds.filter(
      (b) => !b.occupied && !b.isSurgeBed && b.housekeepingStatus === 'ready'
    ).length;
    const openSurge = Math.max(0, ward.surgeCapacity - ward.surgeBedsInUse);
    return readyStd + openSurge;
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    try {
      await onCreateErRequest({ triageLevel, targetWardCode, acuityLevel, diagnosticGroup });
      setShowCreateForm(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ไม่สามารถสร้างคำขอจองเตียงจาก ER ได้');
    }
  };

  const handleAssignBed = async (reqId: string, defaultWardCode: string) => {
    setLocalError(null);
    const chosenWard = selectedWardByReq[reqId] || defaultWardCode;
    try {
      await onErAction(reqId, { action: 'assign_bed', wardCode: chosenWard });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ไม่สามารถจัดสรรเตียงให้ผู้ป่วย ER ได้');
    }
  };

  const handleConfirmRefer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referModalReqId) return;
    setLocalError(null);
    try {
      await onErAction(referModalReqId, {
        action: 'refer_out',
        destinationHospital: referHospital,
        reason: referReason,
      });
      setReferModalReqId(null);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการส่งต่อได้');
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-Column ER & Referral KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">ผู้ป่วย ER รอจัดสรรเตียง IPD</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
            {snapshot.summary.erWaitingCount} <span className="text-sm font-normal">ราย</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ประเมินคิวแบบ Zero-PII (PT-XXXX)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">เกิน SLA เวลารอเตียง</div>
          <div
            className={`text-2xl font-bold font-mono-tabular ${
              snapshot.summary.erSlaBreachedCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {snapshot.summary.erSlaBreachedCount} <span className="text-sm font-normal">ราย</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            วิกฤต 15น. / เร่งด่วนมาก 30น. / เร่งด่วน 60น.
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">เวลารอเตียงเฉลี่ยใน ER</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
            {snapshot.summary.avgErWaitMinutes} <span className="text-sm font-normal">นาที</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            อัปเดตเวลาสะสมเรียลไทม์
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">ส่งต่อ รพ.แม่ข่าย (Active Refer)</div>
          <div className="text-2xl font-bold font-mono-tabular text-amber-700 dark:text-amber-400">
            {snapshot.summary.activeReferralsCount} <span className="text-sm font-normal">เคส</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ประสานงานส่งต่อ รพ.สระบุรี / รพ.พระพุทธบาท
          </div>
        </div>
      </div>

      {localError && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 rounded-lg px-4 py-3 text-sm">
          {localError}
        </div>
      )}

      {/* ER Bed Request Queue Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Siren className="w-4 h-4 text-teal-800 dark:text-teal-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                คิวผู้ป่วย ER รอจัดสรรเตียงผู้ป่วยใน (ER-to-IPD Bed Queue)
              </h2>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Zero-PII
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              เชื่อมต่อความพร้อมเตียงจริงรายวอร์ด (ไม่ส่งเข้าเตียงที่ยังรอทำความสะอาด) หรือส่งต่อ รพ.แม่ข่ายเมื่อวอร์ดเต็ม
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCreateForm ? 'ปิดฟอร์มเพิ่มคิว ER' : 'จำลองคิว ER ขอเตียงใหม่'}</span>
          </button>
        </div>

        {showCreateForm && (
          <form
            onSubmit={handleSubmitCreate}
            className="p-5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ระดับคัดแยก (Triage SLA)
              </label>
              <select
                value={triageLevel}
                onChange={(e) => setTriageLevel(e.target.value as ErPriorityLevel)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
              >
                <option value="resuscitation">แดง · Resuscitation (15น.)</option>
                <option value="emergent">ส้ม · Emergent (30น.)</option>
                <option value="urgent">เหลือง · Urgent (60น.)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                วอร์ดเป้าหมาย
              </label>
              <select
                value={targetWardCode}
                onChange={(e) => setTargetWardCode(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
              >
                {snapshot.wards.map((w) => (
                  <option key={w.wardCode} value={w.wardCode}>
                    {w.wardShortName} (ว่างพร้อมรับ {getReadyBedsCount(w.wardCode)} เตียง)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ระดับการดูแล (Acuity)
              </label>
              <select
                value={acuityLevel}
                onChange={(e) => setAcuityLevel(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
              >
                <option value={1}>ระดับ 1 · ทั่วไป</option>
                <option value={2}>ระดับ 2 · ปานกลาง</option>
                <option value={3}>ระดับ 3 · เฝ้าระวังใกล้ชิด</option>
                <option value={4}>ระดับ 4 · วิกฤต/แยกโรค</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                กลุ่มอาการทางคลินิก (Zero-PII)
              </label>
              <select
                value={diagnosticGroup}
                onChange={(e) => setDiagnosticGroup(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
              >
                {DIAGNOSTIC_PRESETS.map((dx) => (
                  <option key={dx} value={dx}>
                    {dx}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={busyAction === 'er-create'}
              className="px-4 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {busyAction === 'er-create' ? 'กำลังบันทึก...' : 'ส่งคำขอจองเตียงจาก ER'}
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {waitingQueue.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              ไม่มีผู้ป่วย ER ค้างรอเตียงในขณะนี้
            </div>
          ) : (
            waitingQueue.map((req) => {
              const selectedWard = selectedWardByReq[req.id] || req.targetWardCode;
              const readyCount = getReadyBedsCount(selectedWard);
              const progressPct = Math.min(100, Math.round((req.waitingMinutes / req.slaTargetMinutes) * 100));
              const triageColor =
                req.triageLevel === 'resuscitation'
                  ? 'text-red-700 dark:text-red-400'
                  : req.triageLevel === 'emergent'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-teal-800 dark:text-teal-400';

              return (
                <div
                  key={req.id}
                  className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                        {req.id}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular font-semibold text-teal-800 dark:text-teal-400">
                        {req.anonymousPatientToken}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                        แพทย์เวร {req.anonymousDoctorToken}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className={`text-xs font-semibold ${triageColor}`}>{req.triageLabel}</span>
                      {req.isSlaBreached && (
                        <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                          · เกิน SLA ({req.waitingMinutes}/{req.slaTargetMinutes} น.)
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
                      <span>{req.diagnosticGroup}</span>
                      <span aria-hidden="true">·</span>
                      <span>Acuity ระดับ {req.acuityLevel}</span>
                      <span aria-hidden="true">·</span>
                      <span>วอร์ดเป้าหมาย: {req.targetWardShortName}</span>
                    </div>

                    <div className="max-w-md space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          รอแล้ว {req.waitingMinutes} นาที
                        </span>
                        <span>SLA เป้าหมาย ≤{req.slaTargetMinutes} นาที</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className={`h-full ${
                            req.isSlaBreached
                              ? 'bg-red-600'
                              : progressPct >= 75
                              ? 'bg-amber-600'
                              : 'bg-teal-700'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`เลือกวอร์ดรับเข้าสำหรับ ${req.id}`}
                      value={selectedWard}
                      onChange={(e) =>
                        setSelectedWardByReq((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    >
                      {snapshot.wards.map((w) => {
                        const ready = getReadyBedsCount(w.wardCode);
                        return (
                          <option key={w.wardCode} value={w.wardCode}>
                            {w.wardShortName} (พร้อมรับ {ready} เตียง)
                          </option>
                        );
                      })}
                    </select>

                    <button
                      type="button"
                      disabled={busyAction === `er-${req.id}`}
                      onClick={() => handleAssignBed(req.id, req.targetWardCode)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                        readyCount > 0
                          ? 'bg-teal-800 text-white hover:bg-teal-900'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      <BedDouble className="w-3.5 h-3.5" />
                      <span>รับเข้าเตียงว่าง</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction === `er-${req.id}`}
                      onClick={() => {
                        setReferModalReqId(req.id);
                        setLocalError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Ambulance className="w-3.5 h-3.5" />
                      <span>ส่งต่อ รพ.แม่ข่าย</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {processedQueue.length > 0 && (
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              ประวัติการจัดสรรคิว ER ล่าสุด
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono-tabular">
              {processedQueue.slice(0, 6).map((item) => (
                <div key={item.id} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>{item.id}</span>
                  <span>({item.anonymousPatientToken})</span>
                  <span>→</span>
                  <span>
                    {item.status === 'admitted'
                      ? `รับเข้า ${item.assignedBedCode}`
                      : `ส่งต่อ ${item.referralDestination}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Referral Modal */}
      {referModalReqId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ประสานส่งต่อผู้ป่วยนอกโรงพยาบาล ({referModalReqId})
            </h3>
            <form onSubmit={handleConfirmRefer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  โรงพยาบาลปลายทาง (เครือข่าย MoPH)
                </label>
                <select
                  value={referHospital}
                  onChange={(e) => setReferHospital(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                >
                  {HUB_HOSPITALS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เหตุผลทางคลินิกและการบริหารเตียง (Zero-PII)
                </label>
                <textarea
                  rows={3}
                  value={referReason}
                  onChange={(e) => setReferReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReferModalReqId(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={busyAction === `er-${referModalReqId}`}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 cursor-pointer"
                >
                  ยืนยันส่งต่อและแจ้ง Webhook
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hospital Referrals Tracker */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-teal-800 dark:text-teal-400" />
              <span>ติดตามสถานะการส่งต่อผู้ป่วย (Hospital Referral Tracker)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ติดตามตั้งแต่ประสานขอเตียง → รถพยาบาลกำลังนำส่ง → ปลายทางรับตัวเรียบร้อย (ไม่มี PII)
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 font-semibold">รหัสส่งต่อ / ผู้ป่วย</th>
                <th className="py-3 px-4 font-semibold">ต้นทาง</th>
                <th className="py-3 px-4 font-semibold">รพ.ปลายทาง</th>
                <th className="py-3 px-4 font-semibold">เหตุผลการส่งต่อ</th>
                <th className="py-3 px-4 font-semibold">ระยะเวลา / สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">อัปเดตสถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.referrals.map((rf) => (
                <tr key={rf.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono-tabular">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{rf.id}</div>
                    <div className="text-teal-800 dark:text-teal-400">{rf.anonymousPatientToken}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{rf.fromUnit}</td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {rf.destinationHospital}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-xs">{rf.reason}</td>
                  <td className="py-3 px-4 font-mono-tabular">
                    <div
                      className={`font-semibold ${
                        rf.status === 'completed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rf.status === 'in_transit'
                          ? 'text-teal-800 dark:text-teal-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {rf.status === 'coordinating'
                        ? 'กำลังประสานปลายทาง'
                        : rf.status === 'in_transit'
                        ? 'รถพยาบาลกำลังนำส่ง'
                        : 'ปลายทางรับตัวแล้ว'}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">{rf.elapsedMinutes} นาที</div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {rf.status === 'coordinating' && (
                      <button
                        type="button"
                        disabled={busyAction === `rf-${rf.id}`}
                        onClick={() => onReferralAction(rf.id, 'in_transit')}
                        className="px-3 py-1.5 text-xs font-medium rounded bg-teal-800 text-white hover:bg-teal-900 cursor-pointer"
                      >
                        รถออกนำส่งแล้ว
                      </button>
                    )}
                    {rf.status === 'in_transit' && (
                      <button
                        type="button"
                        disabled={busyAction === `rf-${rf.id}`}
                        onClick={() => onReferralAction(rf.id, 'completed')}
                        className="px-3 py-1.5 text-xs font-medium rounded bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                      >
                        ยืนยันส่งมอบสำเร็จ
                      </button>
                    )}
                    {rf.status === 'completed' && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">เสร็จสิ้น</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
