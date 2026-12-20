import { useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Clock,
  FileDown,
  Printer,
  ShieldCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useOccupancyChangeTracker } from '../hooks/useOccupancyChangeTracker';
import type { AnonymousBedCase, ThresholdSettings, TimeWindow, WardSummary } from '../types/ipd';
import { generateWardBedMatrixPdf } from '../utils/wardMatrixPdf';

interface WardCapacityViewProps {
  hospitalName: string;
  generatedAt: string;
  timeWindow: TimeWindow;
  selectedDoctorToken: string;
  wards: WardSummary[];
  settings: ThresholdSettings;
  busyAction: string | null;
  onSimulateAdmit: (wardCode: string, isReadmission: boolean) => void;
  onSimulateDischarge: (wardCode: string) => void;
  onHousekeepingAction: (
    taskId: string,
    action: 'start_clean' | 'complete_clean' | 'renotify'
  ) => void;
}

type BedFilter = 'all' | 'occupied' | 'available' | 'longstay' | 'readmission';

const BED_FILTER_OPTIONS: Array<{ id: BedFilter; label: string }> = [
  { id: 'all', label: 'เตียงทั้งหมด' },
  { id: 'occupied', label: 'ครองเตียง' },
  { id: 'available', label: 'เตียงว่าง' },
  { id: 'longstay', label: 'นอนนาน' },
  { id: 'readmission', label: 'รับเข้าซ้ำ 28 วัน' },
];

export function WardCapacityView({
  hospitalName,
  generatedAt,
  timeWindow,
  selectedDoctorToken,
  wards,
  settings,
  busyAction,
  onSimulateAdmit,
  onSimulateDischarge,
  onHousekeepingAction,
}: WardCapacityViewProps) {
  const [selectedWardCode, setSelectedWardCode] = useState<string>('ALL');
  const [bedFilter, setBedFilter] = useState<BedFilter>('all');
  const [inspectedBed, setInspectedBed] = useState<AnonymousBedCase | null>(null);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [pdfFeedback, setPdfFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [showReportPreview, setShowReportPreview] = useState<boolean>(false);
  const { changedWards, changedBeds } = useOccupancyChangeTracker(wards);

  const visibleWards =
    selectedWardCode === 'ALL' ? wards : wards.filter((w) => w.wardCode === selectedWardCode);

  const filterBed = (bed: AnonymousBedCase): boolean => {
    if (bedFilter === 'all') return true;
    if (bedFilter === 'occupied') return bed.occupied;
    if (bedFilter === 'available') return !bed.occupied;
    if (bedFilter === 'longstay') return bed.occupied && bed.losDays >= settings.longStayThresholdDays;
    if (bedFilter === 'readmission') return bed.occupied && bed.isReadmission28d;
    return true;
  };

  const getBedFilterLabel = (filter: BedFilter): string => {
    if (filter === 'longstay') return `นอนนาน ≥${settings.longStayThresholdDays} วัน`;
    return BED_FILTER_OPTIONS.find((o) => o.id === filter)?.label ?? 'เตียงทั้งหมด';
  };

  const getStatusLabel = (status: WardSummary['alertStatus']) => {
    if (status === 'critical') return 'วิกฤตเตียงเต็ม';
    if (status === 'warning') return 'เฝ้าระวังใกล้เต็ม';
    return 'ระดับปกติ';
  };

  const getStatusStyle = (status: WardSummary['alertStatus']) => {
    if (status === 'critical') {
      return 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/70';
    }
    if (status === 'warning') {
      return 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/70';
    }
    return 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/70';
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setPdfFeedback(null);
    try {
      const wardSections = visibleWards.map((ward) => ({
        ward,
        beds: ward.beds.filter(filterBed),
      }));
      const fileName = await generateWardBedMatrixPdf(visibleWards, wardSections, {
        hospitalName,
        generatedAt,
        timeWindow,
        selectedDoctorToken,
        selectedWardCode,
        bedFilterLabel: getBedFilterLabel(bedFilter),
        settings,
      });
      setPdfFeedback({
        type: 'success',
        text: `ส่งออกรายงาน PDF เรียบร้อยแล้ว (${fileName})`,
      });
    } catch (err) {
      setPdfFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์รายงาน PDF ได้',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const totalStdInScope = visibleWards.reduce((s, w) => s + w.standardBeds, 0);
  const totalOccInScope = visibleWards.reduce((s, w) => s + w.occupiedBeds, 0);
  const totalAvailInScope = visibleWards.reduce((s, w) => s + w.availableBeds, 0);
  const scopeBorPct =
    totalStdInScope > 0 ? Number(((totalOccInScope / totalStdInScope) * 100).toFixed(1)) : 0;

  return (
    <div className="space-y-6">
      <div className={showReportPreview ? 'space-y-6 print:hidden' : 'space-y-6'}>
        {/* Report Action & Export Strip */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 print:hidden">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                รายงานความหนาแน่นเตียงและผังเตียงรายวอร์ด (Ward Capacity &amp; Bed Matrix)
              </h1>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                · PDPA Zero-PII
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ส่งออกรายงาน PDF ขนาด A4 แนวนอนตามขอบเขตวอร์ดและตัวกรองที่เลือก พร้อมตารางสรุปและผังเตียงสมมติ (PT / AD / MD)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowReportPreview(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              ตัวอย่างรายงาน / พิมพ์
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingPdf ? 'กำลังสร้างไฟล์ PDF...' : 'ส่งออกรายงาน PDF'}
            </button>
          </div>
        </section>

        {pdfFeedback && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-3 print:hidden ${
              pdfFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/70 text-red-800 dark:text-red-200'
            }`}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              {pdfFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {pdfFeedback.text}
            </span>
            <button
              type="button"
              onClick={() => setPdfFeedback(null)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Filter & Ward Switcher Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 print:hidden">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setSelectedWardCode('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedWardCode === 'ALL'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              ทุกวอร์ด ({wards.length})
            </button>
            {wards.map((w) => (
              <button
                key={w.wardCode}
                type="button"
                onClick={() => setSelectedWardCode(w.wardCode)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedWardCode === w.wardCode
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {w.wardShortName} ({w.occupiedBeds}/{w.standardBeds})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {BED_FILTER_OPTIONS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBedFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  bedFilter === tab.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.id === 'longstay' ? `นอนนาน ≥${settings.longStayThresholdDays} วัน` : tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ward Sections */}
        <div className="space-y-6">
          {visibleWards.map((ward) => {
            const filteredBeds = ward.beds.filter(filterBed);
            const isWardChanged = changedWards.has(ward.wardCode);
            const wardBadgePulse = isWardChanged
              ? ward.alertStatus === 'critical'
                ? 'animate-status-change-critical'
                : ward.alertStatus === 'warning'
                ? 'animate-status-change-warning'
                : 'animate-status-change-normal'
              : ward.alertStatus === 'critical'
              ? 'animate-live-critical'
              : ward.alertStatus === 'warning'
              ? 'animate-live-warning'
              : '';

            return (
              <section
                key={ward.wardCode}
                className={`bg-white dark:bg-slate-900 border rounded-lg overflow-hidden occupancy-badge-base ${
                  isWardChanged
                    ? 'border-teal-400 dark:border-teal-600'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {ward.wardName}
                      </h2>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded border occupancy-badge-base ${getStatusStyle(
                          ward.alertStatus
                        )} ${wardBadgePulse}`}
                      >
                        {getStatusLabel(ward.alertStatus)} · {ward.occupancyPct}%
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{ward.wardType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        ครองเตียง {ward.occupiedBeds}/{ward.standardBeds} เตียง
                      </span>
                      {ward.surgeBedsInUse > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-700 dark:text-red-400 font-medium font-mono-tabular">
                            เปิดเตียงเสริม {ward.surgeBedsInUse} เตียง
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">ALOS {ward.alosDays} วัน</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        ภาระงานพยาบาล {ward.workloadPct}% ({ward.nursesOnShift} คน/เวร)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
                    <button
                      type="button"
                      disabled={
                        busyAction !== null ||
                        ward.occupiedBeds >= ward.standardBeds + ward.surgeCapacity
                      }
                      onClick={() => onSimulateAdmit(ward.wardCode, false)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      รับผู้ป่วยใหม่ (HOSxP)
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyAction !== null ||
                        ward.occupiedBeds >= ward.standardBeds + ward.surgeCapacity
                      }
                      onClick={() => onSimulateAdmit(ward.wardCode, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      รับเข้าซ้ำ 28 วัน
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null || ward.occupiedBeds === 0}
                      onClick={() => onSimulateDischarge(ward.wardCode)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      จำหน่ายผู้ป่วย
                    </button>
                  </div>
                </div>

                {/* Bed Matrix Grid */}
                <div className="p-5">
                  {filteredBeds.length === 0 ? (
                    <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      ไม่พบเตียงที่ตรงกับตัวกรองในวอร์ดนี้
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {filteredBeds.map((bed) => {
                        const isLongStay =
                          bed.occupied && bed.losDays >= settings.longStayThresholdDays;
                        const isSelected =
                          inspectedBed?.bedCode === bed.bedCode &&
                          inspectedBed?.wardCode === bed.wardCode;

                        const isBedChanged = changedBeds.has(`${ward.wardCode}:${bed.bedCode}`);

                        return (
                          <button
                            key={bed.bedCode}
                            type="button"
                            onClick={() => setInspectedBed(bed)}
                            className={`text-left p-3.5 rounded-md border bed-tile-smooth cursor-pointer ${
                              isBedChanged ? 'animate-bed-change ' : ''
                            }${
                              isSelected
                                ? 'border-teal-700 dark:border-teal-500 bg-teal-50/40 dark:bg-teal-950/40'
                                : bed.occupied
                                ? bed.isSurgeBed
                                  ? 'border-red-300 dark:border-red-900 bg-red-50/40 dark:bg-red-950/30 hover:border-red-400 dark:hover:border-red-700'
                                  : isLongStay
                                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/30 hover:border-amber-400 dark:hover:border-amber-700'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                                : 'border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100">
                                <BedDouble className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                {bed.bedCode}
                                {bed.isSurgeBed && (
                                  <span className="text-red-700 dark:text-red-400 font-sans font-medium">
                                    · เตียงเสริม
                                  </span>
                                )}
                              </span>
                              {bed.occupied ? (
                                <span className="font-mono-tabular text-xs font-semibold text-teal-800 dark:text-teal-400">
                                  {bed.anonymousPatientToken}
                                </span>
                              ) : bed.housekeepingStatus === 'awaiting_clean' ? (
                                <span className="text-xs text-amber-700 dark:text-amber-400 font-semibold font-mono-tabular">
                                  รอทำความสะอาด · {bed.turnoverElapsedMinutes ?? 1} น.
                                </span>
                              ) : bed.housekeepingStatus === 'cleaning' ? (
                                <span className="text-xs text-teal-800 dark:text-teal-400 font-semibold font-mono-tabular">
                                  กำลังฆ่าเชื้อ · {bed.turnoverElapsedMinutes ?? 1} น.
                                </span>
                              ) : (
                                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                                  ว่าง · พร้อมรับ
                                </span>
                              )}
                            </div>

                            {bed.occupied ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                                  <span className="font-mono-tabular">
                                    {bed.anonymousAdmissionToken} · {bed.anonymousDoctorToken}
                                  </span>
                                  <span
                                    className={`font-mono-tabular font-medium ${
                                      isLongStay
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    นอน {bed.losDays} วัน
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                  {bed.diagnosticGroup}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>ระดับความรุนแรง {bed.acuityLevel}</span>
                                  {bed.isReadmission28d && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                                        รับซ้ำ ≤28 วัน
                                      </span>
                                    </>
                                  )}
                                  {bed.expectedDischargeToday && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-teal-800 dark:text-teal-400 font-medium">
                                        จำหน่ายวันนี้
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            ) : bed.housekeepingStatus === 'awaiting_clean' ? (
                              <p className="text-xs text-amber-800 dark:text-amber-300">
                                เพิ่งจำหน่ายผู้ป่วย · แจ้งทีมแม่บ้านแล้ว (ยังไม่พร้อมรับเคสใหม่)
                              </p>
                            ) : bed.housekeepingStatus === 'cleaning' ? (
                              <p className="text-xs text-teal-800 dark:text-teal-300">
                                ทีมแม่บ้านกำลังทำความสะอาดและฆ่าเชื้อเตียง
                              </p>
                            ) : (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                พร้อมรับผู้ป่วยใหม่จาก ER / OPD
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Zero-PII Bed Inspector Drawer/Card */}
        {inspectedBed && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 print:hidden">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  รายละเอียดเตียงแบบ Zero-PII (ข้อมูลระบุตัวตนถูกแปลงฝั่งเซิร์ฟเวอร์)
                </p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspectedBed.wardName} · เตียง {inspectedBed.bedCode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedBed(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                ปิดรายละเอียด
              </button>
            </div>

            {inspectedBed.occupied ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    รหัสผู้ป่วยสมมติและแพทย์ผู้ดูแล (Zero PII)
                  </div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    {inspectedBed.anonymousPatientToken}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                    แอดมิท {inspectedBed.anonymousAdmissionToken} · แพทย์ {inspectedBed.anonymousDoctorToken} (
                    {inspectedBed.doctorSpecialty})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    ระยะเวลานอนพักรักษาตัว (LOS)
                  </div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    {inspectedBed.losDays} วัน ({inspectedBed.admittedHoursAgo} ชม.)
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {inspectedBed.expectedDischargeToday
                      ? 'วางแผนจำหน่ายภายในวันนี้'
                      : 'อยู่ระหว่างการรักษาต่อเนื่อง'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    ระดับความรุนแรงและภาระงาน
                  </div>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-1">
                    {inspectedBed.acuityLabel}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {inspectedBed.diagnosticGroup}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    ประวัติการรับเข้าซ้ำ (AN/HN)
                  </div>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                    {inspectedBed.isReadmission28d && (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    )}
                    แอดมิทครั้งที่ {inspectedBed.patientAdmissionSequence} ในรอบ 30 วัน
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {inspectedBed.isReadmission28d
                      ? 'เข้าเกณฑ์ติดตามผู้ป่วยรับซ้ำ ≤28 วัน'
                      : 'การเข้ารับบริการครั้งแรกในรอบเดือน'}
                  </div>
                </div>
              </div>
            ) : inspectedBed.housekeepingStatus !== 'ready' && inspectedBed.turnoverTaskId ? (
              <div className="pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {inspectedBed.housekeepingStatus === 'awaiting_clean'
                      ? 'เตียงอยู่ระหว่างรอทีมแม่บ้านเข้าทำความสะอาด'
                      : 'ทีมแม่บ้านกำลังทำความสะอาดและฆ่าเชื้อเตียง'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    ระยะเวลาหมุนเวียนเตียงปัจจุบัน: {inspectedBed.turnoverElapsedMinutes ?? 1} นาที
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => onHousekeepingAction(inspectedBed.turnoverTaskId!, 'renotify')}
                    className="px-3 py-1.5 text-xs font-medium rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
                  >
                    แจ้งเตือนแม่บ้านซ้ำ
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      onHousekeepingAction(inspectedBed.turnoverTaskId!, 'complete_clean');
                      setInspectedBed(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 cursor-pointer"
                  >
                    ยืนยันทำความสะอาดเสร็จพร้อมใช้งาน
                  </button>
                </div>
              </div>
            ) : (
              <p className="pt-4 text-sm text-slate-600 dark:text-slate-400">
                เตียง {inspectedBed.bedCode} อยู่ในสถานะพร้อมใช้งาน สามารถรับผู้ป่วยเข้าใหม่จากแผนกฉุกเฉินหรือผู้ป่วยนอกได้ทันที
              </p>
            )}
          </div>
        )}
      </div>

      {/* Print-Ready A4 Ward Capacity & Bed Matrix Report Preview Modal */}
      {showReportPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 overflow-y-auto p-4 sm:p-8 print:static print:inset-auto print:bg-white print:p-0 print:overflow-visible"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวอย่างรายงานความหนาแน่นเตียงและผังเตียง"
        >
          <div className="max-w-6xl mx-auto bg-white text-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden shadow-lg print:border-0 print:shadow-none print:max-w-none">
            {/* Modal Toolbar (Hidden when printing) */}
            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ตัวอย่างรายงานความหนาแน่นเตียงและผังเตียง (Ward Capacity &amp; Bed Matrix)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  เอกสารพร้อมส่งออกเป็นไฟล์ PDF ขนาด A4 แนวนอน หรือสั่งพิมพ์โดยไม่มีข้อมูลระบุตัวตนผู้ป่วย (Zero PII)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {exportingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลดไฟล์ PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  สั่งพิมพ์ (Print)
                </button>
                <button
                  type="button"
                  onClick={() => setShowReportPreview(false)}
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded cursor-pointer"
                  aria-label="ปิดหน้าต่างตัวอย่างรายงาน"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Formal Report Content */}
            <div className="p-6 sm:p-8 space-y-6 print:p-0">
              <div className="border-b-2 border-teal-800 pb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-teal-800">
                    PDPA-by-Design · Zero PII (PT-XXXX / AD-XXXX / MD-XXXX)
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-1">
                    {hospitalName} — รายงานความหนาแน่นเตียงและผังเตียงผู้ป่วยใน
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
                    ตัวกรอง: {getBedFilterLabel(bedFilter)} ·{' '}
                    {selectedDoctorToken === 'ALL'
                      ? 'แพทย์ผู้ดูแลทั้งหมด'
                      : `เฉพาะแพทย์ ${selectedDoctorToken}`}{' '}
                    · อัปเดตเมื่อ {new Date(generatedAt).toLocaleString('th-TH')}
                  </p>
                </div>
                <div className="text-right font-mono-tabular">
                  <div className="text-xs text-slate-500">อัตราการครองเตียงรวม (ขอบเขตที่เลือก)</div>
                  <div className="text-2xl font-bold text-slate-900">
                    {scopeBorPct}%{' '}
                    <span className="text-xs font-normal text-slate-600">
                      ({totalOccInScope}/{totalStdInScope} เตียง · ว่าง {totalAvailInScope})
                    </span>
                  </div>
                </div>
              </div>

              {/* Ward Summary Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-50 text-slate-700 font-semibold">
                      <th className="py-2 px-3">หอผู้ป่วยใน (Ward)</th>
                      <th className="py-2 px-3 text-right">เตียง (+เสริม)</th>
                      <th className="py-2 px-3 text-right">ครองเตียง</th>
                      <th className="py-2 px-3 text-right">ว่าง</th>
                      <th className="py-2 px-3 text-right">BOR %</th>
                      <th className="py-2 px-3">สถานะ</th>
                      <th className="py-2 px-3 text-right">ALOS</th>
                      <th className="py-2 px-3 text-right">พยาบาล/เวร</th>
                      <th className="py-2 px-3 text-right">Workload %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleWards.map((w) => (
                      <tr key={w.wardCode}>
                        <td className="py-2 px-3 font-medium text-slate-900">{w.wardName}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">
                          {w.standardBeds}
                          {w.surgeCapacity > 0 ? ` (+${w.surgeCapacity})` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                          {w.occupiedBeds}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{w.availableBeds}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                          {w.occupancyPct}%
                        </td>
                        <td className="py-2 px-3 font-medium">
                          <span
                            className={
                              w.alertStatus === 'critical'
                                ? 'text-red-700'
                                : w.alertStatus === 'warning'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }
                          >
                            {getStatusLabel(w.alertStatus)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{w.alosDays} วัน</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">{w.nursesOnShift} คน</td>
                        <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                          {w.workloadPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bed Matrix per Ward */}
              <div className="space-y-5">
                {visibleWards.map((ward) => {
                  const filteredBeds = ward.beds.filter(filterBed);
                  return (
                    <div key={ward.wardCode} className="space-y-2.5 break-inside-avoid">
                      <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900">{ward.wardName}</span>
                        <span className="font-mono-tabular text-slate-700">
                          ครอง {ward.occupiedBeds}/{ward.standardBeds} เตียง ({ward.occupancyPct}%) ·{' '}
                          {getStatusLabel(ward.alertStatus)}
                        </span>
                      </div>
                      {filteredBeds.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                          ไม่พบเตียงที่ตรงกับเงื่อนไขตัวกรองในวอร์ดนี้
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                          {filteredBeds.map((bed) => (
                            <div
                              key={bed.bedCode}
                              className={`p-2.5 rounded border text-xs ${
                                !bed.occupied
                                  ? 'border-dashed border-slate-300 bg-slate-50'
                                  : bed.isSurgeBed
                                  ? 'border-red-300 bg-red-50/40'
                                  : bed.losDays >= settings.longStayThresholdDays
                                  ? 'border-amber-300 bg-amber-50/30'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between font-mono-tabular font-semibold">
                                <span className="text-slate-900">
                                  {bed.bedCode}
                                  {bed.isSurgeBed ? ' (เสริม)' : ''}
                                </span>
                                <span className={bed.occupied ? 'text-teal-800' : 'text-slate-600'}>
                                  {bed.occupied
                                    ? bed.anonymousPatientToken
                                    : bed.housekeepingStatus === 'awaiting_clean'
                                    ? 'รอทำความสะอาด'
                                    : bed.housekeepingStatus === 'cleaning'
                                    ? 'กำลังฆ่าเชื้อ'
                                    : 'ว่าง'}
                                </span>
                              </div>
                              {bed.occupied ? (
                                <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                                  <div className="flex justify-between font-mono-tabular">
                                    <span>
                                      {bed.anonymousAdmissionToken} · {bed.anonymousDoctorToken}
                                    </span>
                                    <span>{bed.losDays} วัน</span>
                                  </div>
                                  <div className="truncate text-slate-700">{bed.diagnosticGroup}</div>
                                </div>
                              ) : (
                                <div className="mt-1 text-[11px] text-slate-500">
                                  {bed.housekeepingStatus === 'ready'
                                    ? 'พร้อมรับผู้ป่วยใหม่'
                                    : `TAT ปัจจุบัน ${bed.turnoverElapsedMinutes ?? 1} นาที`}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
                <span>
                  เอกสารรายงานภายใน ร.พ.ดอนพุด · ป้องกันข้อมูลส่วนบุคคล PDPA-by-Design (Zero PII)
                </span>
                <span className="font-mono-tabular">
                  เกณฑ์เฝ้าระวัง {settings.warningOccupancyPct}% / วิกฤต {settings.criticalOccupancyPct}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
