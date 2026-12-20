import { useEffect, useState, type FormEvent } from 'react';
import { BellRing, CheckCircle2, Database, RotateCcw, Send, ShieldCheck, SlidersHorizontal, Webhook } from 'lucide-react';
import type { IpdDashboardSnapshot, ThresholdSettings } from '../types/ipd';

interface AlertsAndHosxpViewProps {
  mode: 'alerts' | 'hosxp';
  snapshot: IpdDashboardSnapshot;
  busyAction: string | null;
  onAcknowledgeAlert: (alertId: string) => void;
  onUpdateSettings: (settings: ThresholdSettings) => Promise<void>;
  onResetScenario: () => void;
  onManualEscalation?: (note: string) => Promise<void>;
  onOpenAdminHosxp?: () => void;
}

const FORBIDDEN_KEYS_CLIENT_CHECK = [
  '"hn"',
  '"an"',
  '"fname"',
  '"lname"',
  '"pname"',
  '"cid"',
  '"patientName"',
  '"fullName"',
  '"address"',
  '"phone"',
  '"doctorName"',
  '"inchargeDoctor"',
  '"dchDoctor"',
  '"admDoctor"',
  '"rawDoctorCode"',
  '"doctorCode"',
  '"licenseNo"',
];

export function AlertsAndHosxpView({
  mode,
  snapshot,
  busyAction,
  onAcknowledgeAlert,
  onUpdateSettings,
  onResetScenario,
  onManualEscalation,
  onOpenAdminHosxp,
}: AlertsAndHosxpViewProps) {
  const [formState, setFormState] = useState<ThresholdSettings>(snapshot.settings);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [escalationNote, setEscalationNote] = useState<string>('');
  const [scanResult, setScanResult] = useState<{
    checkedAt: string;
    passed: boolean;
    payloadBytes: number;
    findingsCount: number;
  } | null>(null);

  useEffect(() => {
    setFormState(snapshot.settings);
  }, [snapshot.settings]);

  const handleSettingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    await onUpdateSettings(formState);
    setSaveMessage('บันทึกเกณฑ์แจ้งเตือนและอัปเดตสถานะวอร์ดเรียบร้อยแล้ว');
  };

  const runClientZeroPiiScan = () => {
    const serialized = JSON.stringify(snapshot);
    let findingsCount = 0;
    for (const keyPattern of FORBIDDEN_KEYS_CLIENT_CHECK) {
      if (serialized.toLowerCase().includes(keyPattern.toLowerCase())) {
        findingsCount += 1;
      }
    }
    setScanResult({
      checkedAt: new Date().toLocaleTimeString('th-TH'),
      passed: findingsCount === 0,
      payloadBytes: new Blob([serialized]).size,
      findingsCount,
    });
  };

  const handleEscalateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onManualEscalation) return;
    await onManualEscalation(escalationNote);
    setEscalationNote('');
  };

  if (mode === 'alerts') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Active Bed Alerts */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  การแจ้งเตือนเตียงใกล้เต็มและล้นเตียงแบบเรียลไทม์
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ประเมินอัตโนมัติทุกครั้งที่ HOSxP มีการรับผู้ป่วยเข้า-จำหน่าย หรือปรับเกณฑ์
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-slate-700 dark:text-slate-300">
                กำลังแจ้งเตือน {snapshot.activeAlerts.length} วอร์ด
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.activeAlerts.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    ทุกวอร์ดมีความหนาแน่นเตียงอยู่ในเกณฑ์ปกติ
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ไม่มีวอร์ดใดเกินเกณฑ์เฝ้าระวัง {snapshot.settings.warningOccupancyPct}% ในขณะนี้
                  </p>
                </div>
              ) : (
                snapshot.activeAlerts.map((alert) => (
                  <div key={alert.id} className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <BellRing
                            className={`w-4 h-4 ${
                              alert.severity === 'critical' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                            }`}
                          />
                          <span
                            className={`text-xs font-semibold ${
                              alert.severity === 'critical' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {alert.severity === 'critical' ? 'ระดับวิกฤต (Critical)' : 'ระดับเฝ้าระวัง (Warning)'}
                          </span>
                          <span className="text-xs text-slate-400 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-300">{alert.wardName}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{alert.title}</h3>
                      </div>

                      {alert.acknowledged ? (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">รับทราบแล้ว</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => onAcknowledgeAlert(alert.id)}
                          className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          รับทราบแจ้งเตือน
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">{alert.detail}</p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded px-3 py-2">
                      แนวทางบริหารจัดการ: {alert.recommendedAction}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Threshold Configuration */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-teal-800 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                ตั้งค่าเกณฑ์แจ้งเตือนโรงพยาบาล (Thresholds)
              </h2>
            </div>

            <form onSubmit={handleSettingsSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เกณฑ์เฝ้าระวังเตียงใกล้เต็ม (Warning BOR %)
                </label>
                <input
                  type="number"
                  min={50}
                  max={98}
                  value={formState.warningOccupancyPct}
                  onChange={(e) =>
                    setFormState({ ...formState, warningOccupancyPct: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เกณฑ์วิกฤตเตียงเต็ม / เปิดเตียงเสริม (Critical BOR %)
                </label>
                <input
                  type="number"
                  min={60}
                  max={120}
                  value={formState.criticalOccupancyPct}
                  onChange={(e) =>
                    setFormState({ ...formState, criticalOccupancyPct: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เกณฑ์วันนอนนาน (Long-Stay วัน)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={30}
                    value={formState.longStayThresholdDays}
                    onChange={(e) =>
                      setFormState({ ...formState, longStayThresholdDays: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เพดานภาระงานพยาบาล (%)
                  </label>
                  <input
                    type="number"
                    min={70}
                    max={150}
                    value={formState.maxWorkloadPct}
                    onChange={(e) =>
                      setFormState({ ...formState, maxWorkloadPct: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>
              </div>

              {saveMessage && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{saveMessage}</p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
                >
                  บันทึกเกณฑ์แจ้งเตือน
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={onResetScenario}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  คืนค่าเริ่มต้น ร.พ.ดอนพุด
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Server-Side Webhook Escalation & Audit Log */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Webhook className="w-4 h-4 text-teal-800 dark:text-teal-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  บันทึกการยกระดับแจ้งเตือนอัตโนมัติ &amp; HTTPS Webhook (Escalation Log)
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  ·{' '}
                  {snapshot.webhookStatus.configured
                    ? `เชื่อมต่อ ${snapshot.webhookStatus.maskedDestination}`
                    : 'โหมดบันทึกในระบบ (ยังไม่ตั้ง Webhook ภายนอก)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                แจ้งเตือนเมื่อวอร์ดวิกฤต, แม่บ้านเกิน SLA หรือผู้ป่วย ER รอเตียงเกิน SLA โดยส่งเฉพาะค่าตัวเลขและรหัสสมมติ (Zero PII)
              </p>
            </div>

            {onManualEscalation && (
              <form onSubmit={handleEscalateSubmit} className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  type="text"
                  maxLength={160}
                  value={escalationNote}
                  onChange={(e) => setEscalationNote(e.target.value)}
                  placeholder="บันทึกเหตุยกระดับเวร (Zero-PII)..."
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 min-w-[220px]"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'escalate'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{busyAction === 'escalate' ? 'กำลังส่ง...' : 'ส่งแจ้งเตือนยกระดับทันที'}</span>
                </button>
              </form>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 font-medium text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">เวลา</th>
                  <th className="py-2.5 px-4">ประเภทเหตุการณ์</th>
                  <th className="py-2.5 px-4">หัวข้อและรายละเอียด (Zero PII)</th>
                  <th className="py-2.5 px-4">ช่องทางส่ง</th>
                  <th className="py-2.5 px-4 text-right">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {snapshot.escalationLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                      ยังไม่มีประวัติการยกระดับแจ้งเตือน
                    </td>
                  </tr>
                ) : (
                  snapshot.escalationLogs.slice(0, 15).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString('th-TH')}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {log.triggerType}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{log.title}</div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5">{log.detail}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {log.channel === 'webhook_https' ? 'HTTPS Webhook' : 'In-App Log'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold whitespace-nowrap">
                        <span
                          className={
                            log.deliveryStatus === 'delivered'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : log.deliveryStatus === 'failed'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-teal-800 dark:text-teal-400'
                          }
                        >
                          {log.deliveryStatus === 'delivered'
                            ? `Delivered (${log.httpStatus ?? 200})`
                            : log.deliveryStatus === 'failed'
                            ? `Failed (${log.httpStatus ?? 'ERR'})`
                            : 'Recorded'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Alert Audit History */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              บันทึกประวัติการแจ้งเตือน (Alert History Log)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">เวลา</th>
                  <th className="py-2.5 px-4">ระดับ</th>
                  <th className="py-2.5 px-4">หอผู้ป่วย</th>
                  <th className="py-2.5 px-4">เหตุการณ์</th>
                  <th className="py-2.5 px-4 text-right">BOR%</th>
                  <th className="py-2.5 px-4 text-right">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {snapshot.alertHistory.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400">
                      {new Date(item.timestamp).toLocaleTimeString('th-TH')}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-semibold">
                      <span
                        className={
                          item.severity === 'critical' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {item.severity === 'critical' ? 'วิกฤต' : 'เฝ้าระวัง'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{item.wardName}</td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{item.title}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">
                      {item.occupancyPct}%
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs text-slate-600 dark:text-slate-400">
                      {item.acknowledged ? 'รับทราบแล้ว' : 'รอตรวจสอบ'}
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

  // HOSxP Connection & PDPA Zero-PII Audit Mode
  return (
    <div className="space-y-6">
      {/* HOSxP Gateway Status Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Database className="w-4 h-4 text-teal-800 dark:text-teal-400" />
            <span>สถานะการเชื่อมต่อ HOSxP</span>
          </div>
          <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {snapshot.hosxpStatus.hostLabel}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            Schema: {snapshot.hosxpStatus.databaseName} · Latency {snapshot.hosxpStatus.queryLatencyMs} ms
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>Anonymous Sequential Vault</span>
          </div>
          <div className="text-base font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular">
            {snapshot.hosxpStatus.mappedPatientsInVault} PT · {snapshot.hosxpStatus.mappedAdmissionsInVault} AD ·{' '}
            {snapshot.hosxpStatus.mappedDoctorsInVault} MD
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            แปลงรหัส HN, AN และรหัสแพทย์จริงเป็นลำดับสมมติชั่วคราวฝั่งเซิร์ฟเวอร์
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">การคุ้มครองข้อมูลส่วนบุคคล (Zero PII)</div>
          <div className="text-base font-semibold text-emerald-700 dark:text-emerald-400">
            ยืนยัน Zero PII 100% (Blocked: {snapshot.hosxpStatus.forbiddenFieldsBlocked})
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ไม่มีข้อมูล ชื่อ-นามสกุล, เลขบัตร ปชช., HN หรือ AN จริงส่งออกไปยังเบราว์เซอร์
          </p>
        </div>
      </div>

      {/* PDPA Schema Mapping Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            สถาปัตยกรรม PDPA-by-Design: การกรองข้อมูลจาก HOSxP สู่หน้าแดชบอร์ดผู้บริหาร
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            แสดงตารางต้นทางในฐานข้อมูล HOSxP และฟิลด์ระบุตัวตนที่ถูกตัดทิ้งหรือแปลงรหัสตั้งแต่ฝั่ง Server Gateway
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-medium text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">ตาราง HOSxP ต้นทาง</th>
                <th className="py-3 px-4">กลไก Anonymous Sequential Mapping</th>
                <th className="py-3 px-4">ฟิลด์ PII ที่ถูกสกัดกั้นฝั่งเซิร์ฟเวอร์</th>
                <th className="py-3 px-4">ค่าที่ส่งถึงเบราว์เซอร์</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.pdpaAuditSamples.map((row) => (
                <tr key={row.sourceTable}>
                  <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {row.sourceTable}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{row.anonymizationRule}</td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-red-700 dark:text-red-400">
                    {row.rawPiiStripped.join(', ')}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-teal-800 dark:text-teal-400">
                    {row.clientVisibleToken}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Payload Inspector */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              เครื่องมือตรวจสอบ API Payload แบบเรียลไทม์ (Zero-PII Verification)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              กดตรวจสอบเพื่อสแกนข้อมูล JSON จริงที่เบราว์เซอร์ได้รับจาก /api/ipd/overview
            </p>
          </div>
          <button
            type="button"
            onClick={runClientZeroPiiScan}
            className="px-4 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            สแกนตรวจสอบ Zero PII ทันที
          </button>
        </div>

        {scanResult && (
          <div
            className={`p-3 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 ${
              scanResult.passed
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
            }`}
          >
            <span className="font-medium">
              {scanResult.passed
                ? `ผ่านการตรวจสอบ Zero-PII 100% — ไม่พบฟิลด์ HN, AN, ชื่อ-นามสกุล, เลขบัตรประชาชน หรือเบอร์โทรศัพท์ใน JSON Payload`
                : `ตรวจพบฟิลด์ที่ต้องสงสัย ${scanResult.findingsCount} รายการ`}
            </span>
            <span className="font-mono-tabular">
              เวลาตรวจ {scanResult.checkedAt} · ขนาดข้อมูล {(scanResult.payloadBytes / 1024).toFixed(1)} KB
            </span>
          </div>
        )}

        <pre className="bg-slate-900 dark:bg-slate-950 text-slate-100 p-4 rounded-md text-xs font-mono-tabular overflow-x-auto max-h-72 leading-relaxed border border-slate-800">
          {JSON.stringify(
            {
              hospitalName: snapshot.hospitalName,
              hosxpStatus: snapshot.hosxpStatus,
              summary: snapshot.summary,
              sampleWardBed: snapshot.wards[0]?.beds.slice(0, 2),
            },
            null,
            2
          )}
        </pre>

        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              การเชื่อมต่อฐานข้อมูล HOSxP จริง (MySQL Read-Only)
            </div>
            <p>
              ผู้ดูแลระบบสามารถกำหนด Host, Port, Database, Read-Only User, TLS/SSL และทดสอบการเชื่อมต่อกับตาราง{' '}
              <code className="font-mono-tabular text-slate-800 dark:text-slate-100">hos.ipt</code>{' '}
              ได้โดยตรงหลังเข้าสู่ระบบ หรือกำหนดผ่าน Environment Secrets (
              <code className="font-mono-tabular text-slate-800 dark:text-slate-100">HOSXP_DB_*</code>)
            </p>
          </div>
          {onOpenAdminHosxp && (
            <button
              type="button"
              onClick={onOpenAdminHosxp}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              ตั้งค่าเชื่อมระบบ HOSxP (Admin)
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
