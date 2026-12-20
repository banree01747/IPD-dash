import { useState } from 'react';
import {
  Ambulance,
  BedDouble,
  Bell,
  CheckCircle2,
  LayoutDashboard,
  Moon,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
  UserMinus,
} from 'lucide-react';
import { useOccupancyChangeTracker } from '../hooks/useOccupancyChangeTracker';
import type { IpdDashboardSnapshot } from '../types/ipd';

interface TabletOperationsViewProps {
  mode: 'ward_tablet' | 'housekeeping_tablet';
  snapshot: IpdDashboardSnapshot;
  darkMode: boolean;
  busyAction: string | null;
  onToggleDarkMode: () => void;
  onSwitchWorkspace: (mode: 'executive' | 'ward_tablet' | 'housekeeping_tablet') => void;
  onSimulateAdmit: (wardCode: string, isReadmission: boolean) => Promise<void>;
  onSimulateDischarge: (wardCode: string) => Promise<void>;
  onHousekeepingAction: (
    taskId: string,
    action: 'start_clean' | 'complete_clean' | 'renotify'
  ) => Promise<void>;
  onErAction: (
    requestId: string,
    payload: { action: 'assign_bed' | 'refer_out'; wardCode?: string; destinationHospital?: string; reason?: string }
  ) => Promise<void>;
}

export function TabletOperationsView({
  mode,
  snapshot,
  darkMode,
  busyAction,
  onToggleDarkMode,
  onSwitchWorkspace,
  onSimulateAdmit,
  onSimulateDischarge,
  onHousekeepingAction,
  onErAction,
}: TabletOperationsViewProps) {
  const [selectedWardCode, setSelectedWardCode] = useState<string>('ALL');
  const [tabletError, setTabletError] = useState<string | null>(null);
  const { changedWards, changedBeds } = useOccupancyChangeTracker(
    snapshot.wards,
    snapshot.summary.hospitalAlertStatus,
    snapshot.summary.overallOccupancyPct
  );

  const activeWard =
    selectedWardCode === 'ALL'
      ? snapshot.wards[0]
      : snapshot.wards.find((w) => w.wardCode === selectedWardCode) ?? snapshot.wards[0];

  const sortedTasks = [...snapshot.turnoverTasks]
    .filter((t) => selectedWardCode === 'ALL' || t.wardCode === selectedWardCode)
    .sort((a, b) => {
      const rank = (s: string) => (s === 'awaiting_clean' ? 0 : s === 'cleaning' ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      if (a.isSlaBreached !== b.isSlaBreached) return a.isSlaBreached ? -1 : 1;
      return b.elapsedMinutes - a.elapsedMinutes;
    });

  const activeQueueTasks = sortedTasks.filter((t) => t.status !== 'ready');
  const readyTasks = sortedTasks.filter((t) => t.status === 'ready').slice(0, 6);

  const waitingErForWard = snapshot.erBedQueue.filter(
    (er) =>
      er.status === 'waiting_bed' &&
      (selectedWardCode === 'ALL' || er.targetWardCode === selectedWardCode)
  );

  const runSafe = async (fn: () => Promise<void>) => {
    setTabletError(null);
    try {
      await fn();
    } catch (err) {
      setTabletError(err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Focused Tablet Header Bar (Large 44px+ Tap Targets) */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                ร.พ.ดอนพุด · {mode === 'ward_tablet' ? 'หน้าจอพยาบาลวอร์ด' : 'หน้าจอทีมแม่บ้านและพนักงานเปล'}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                Zero-PII
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              อัปเดตสด {new Date(snapshot.generatedAt).toLocaleTimeString('th-TH')} · ครองเตียงรวม{' '}
              {snapshot.summary.overallOccupancyPct}%
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => onSwitchWorkspace('ward_tablet')}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                mode === 'ward_tablet'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              โหมดพยาบาลวอร์ด
            </button>
            <button
              type="button"
              onClick={() => onSwitchWorkspace('housekeeping_tablet')}
              className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                mode === 'housekeeping_tablet'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              โหมดแม่บ้าน
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
            aria-label="สลับโหมดกลางวัน/เวรดึก"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            <span className="hidden md:inline">{darkMode ? 'โหมดสว่าง' : 'โหมดเวรดึก'}</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchWorkspace('executive')}
            className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>กลับหน้าหลักผู้บริหาร</span>
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-5">
        {/* Large Ward Selector Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedWardCode('ALL')}
            className={`min-h-[46px] px-4 py-2 text-sm font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
              selectedWardCode === 'ALL'
                ? 'bg-teal-800 border-teal-800 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            ทุกวอร์ด ({snapshot.wards.length})
          </button>
          {snapshot.wards.map((w) => {
            const isWardChanged = changedWards.has(w.wardCode);
            const wardPulse = isWardChanged
              ? w.alertStatus === 'critical'
                ? 'animate-status-change-critical'
                : w.alertStatus === 'warning'
                ? 'animate-status-change-warning'
                : 'animate-status-change-normal'
              : '';
            return (
              <button
                key={w.wardCode}
                type="button"
                onClick={() => setSelectedWardCode(w.wardCode)}
                className={`min-h-[46px] px-4 py-2 text-sm font-semibold rounded-lg border occupancy-badge-base cursor-pointer whitespace-nowrap font-mono-tabular ${wardPulse} ${
                  selectedWardCode === w.wardCode
                    ? 'bg-teal-800 border-teal-800 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {w.wardShortName} ({w.occupiedBeds}/{w.standardBeds})
              </button>
            );
          })}
        </div>

        {tabletError && (
          <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 rounded-lg px-4 py-3 text-sm font-medium">
            {tabletError}
          </div>
        )}

        {/* HOUSEKEEPING & PORTER TABLET MODE */}
        {mode === 'housekeeping_tablet' && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">งานค้างทำความสะอาด</div>
                <div className="text-3xl font-bold font-mono-tabular text-amber-700 dark:text-amber-400 mt-1">
                  {activeQueueTasks.length}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">เกินกำหนด SLA</div>
                <div
                  className={`text-3xl font-bold font-mono-tabular mt-1 ${
                    activeQueueTasks.some((t) => t.isSlaBreached)
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {activeQueueTasks.filter((t) => t.isSlaBreached).length}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">TAT เฉลี่ยวันนี้</div>
                <div className="text-3xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
                  {snapshot.summary.avgTurnoverTatMinutes} <span className="text-sm font-normal">น.</span>
                </div>
              </div>
            </div>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <span>รายการเตียงรอทำความสะอาด / ฆ่าเชื้อ (กดปุ่มเดียวอัปเดตสถานะทันที)</span>
              </h2>

              {activeQueueTasks.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-base font-medium text-emerald-700 dark:text-emerald-400">
                  เตียงทุกเตียงทำความสะอาดเรียบร้อย พร้อมรับผู้ป่วยใหม่แล้ว
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeQueueTasks.map((task) => (
                    <div
                      key={task.id}
                      className={`bg-white dark:bg-slate-900 rounded-xl border p-5 space-y-4 ${
                        task.isSlaBreached
                          ? 'border-red-300 dark:border-red-800'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                              {task.bedCode}
                            </span>
                            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                              · {task.wardShortName}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {task.assignedTeam} {task.isIsolationClean ? '· ฆ่าเชื้อห้องแยกโรค IC' : ''}
                          </div>
                        </div>

                        <div className="text-right font-mono-tabular">
                          <div
                            className={`text-xl font-bold ${
                              task.isSlaBreached
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {task.elapsedMinutes} น.
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            SLA ≤ {task.slaTargetMinutes} น.
                          </div>
                        </div>
                      </div>

                      <div className="text-sm font-semibold">
                        สถานะ:{' '}
                        <span
                          className={
                            task.status === 'cleaning'
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {task.status === 'awaiting_clean'
                            ? 'รอแม่บ้านเข้าทำความสะอาด'
                            : 'กำลังทำความสะอาด / ฆ่าเชื้อ'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {task.status === 'awaiting_clean' && (
                          <button
                            type="button"
                            disabled={busyAction === `hk-${task.id}`}
                            onClick={() => runSafe(() => onHousekeepingAction(task.id, 'start_clean'))}
                            className="min-h-[48px] px-4 py-3 text-sm font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 inline-flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Play className="w-4 h-4" />
                            <span>เริ่มทำความสะอาด</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction === `hk-${task.id}`}
                          onClick={() => runSafe(() => onHousekeepingAction(task.id, 'complete_clean'))}
                          className={`min-h-[48px] px-4 py-3 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 inline-flex items-center justify-center gap-2 cursor-pointer ${
                            task.status === 'cleaning' ? 'sm:col-span-1' : ''
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>ยืนยันเตียงพร้อมใช้งาน</span>
                        </button>
                        {task.status === 'cleaning' && (
                          <button
                            type="button"
                            disabled={busyAction === `hk-${task.id}`}
                            onClick={() => runSafe(() => onHousekeepingAction(task.id, 'renotify'))}
                            className="min-h-[48px] px-4 py-3 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Bell className="w-4 h-4" />
                            <span>แจ้งเตือนซ้ำ ({task.notificationCount})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {readyTasks.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  เตียงที่เพิ่งทำความสะอาดเสร็จล่าสุด
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono-tabular">
                  {readyTasks.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-300 flex items-center justify-between"
                    >
                      <span className="font-bold">
                        {t.wardShortName} · {t.bedCode}
                      </span>
                      <span>{t.elapsedMinutes} น.</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* WARD NURSE TABLET MODE */}
        {mode === 'ward_tablet' && (
          <div className="space-y-5">
            {/* Incoming ER Queue Waiting for Bed */}
            {waitingErForWard.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-5 space-y-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ผู้ป่วยจาก ER รอเตียงเข้าวอร์ด ({waitingErForWard.length} ราย)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {waitingErForWard.map((er) => (
                    <div
                      key={er.id}
                      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-slate-100">
                          {er.id} · {er.anonymousPatientToken} → {er.targetWardShortName}
                        </div>
                        <span
                          className={`font-mono-tabular text-xs font-bold ${
                            er.isSlaBreached
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          รอ {er.waitingMinutes}/{er.slaTargetMinutes} น.
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {er.triageLabel} · {er.diagnosticGroup}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyAction === `er-${er.id}`}
                          onClick={() =>
                            runSafe(() =>
                              onErAction(er.id, { action: 'assign_bed', wardCode: er.targetWardCode })
                            )
                          }
                          className="min-h-[46px] flex-1 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-800 text-white hover:bg-teal-900 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <BedDouble className="w-4 h-4" />
                          <span>รับเข้าเตียงว่าง</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `er-${er.id}`}
                          onClick={() =>
                            runSafe(() =>
                              onErAction(er.id, {
                                action: 'refer_out',
                                destinationHospital: 'โรงพยาบาลสระบุรี (รพศ.)',
                                reason: 'ส่งต่อจากหน้าจอพยาบาลวอร์ดเนื่องจากเตียงเต็ม',
                              })
                            )
                          }
                          className="min-h-[46px] px-4 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Ambulance className="w-4 h-4" />
                          <span>ส่งต่อ</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Quick Ward Action Bar */}
            {activeWard && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {activeWard.wardName}
                      </h2>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded border occupancy-badge-base font-mono-tabular ${
                          activeWard.alertStatus === 'critical'
                            ? 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900'
                            : activeWard.alertStatus === 'warning'
                            ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900'
                        } ${
                          changedWards.has(activeWard.wardCode)
                            ? activeWard.alertStatus === 'critical'
                              ? 'animate-status-change-critical'
                              : activeWard.alertStatus === 'warning'
                              ? 'animate-status-change-warning'
                              : 'animate-status-change-normal'
                            : activeWard.alertStatus === 'critical'
                            ? 'animate-live-critical'
                            : activeWard.alertStatus === 'warning'
                            ? 'animate-live-warning'
                            : ''
                        }`}
                      >
                        {activeWard.occupancyPct}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                      ครองเตียง {activeWard.occupiedBeds}/{activeWard.standardBeds} ({activeWard.occupancyPct}%)
                      · พยาบาล/เวร {activeWard.nursesOnShift} คน · ภาระงาน {activeWard.workloadPct}%
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction === `admit-${activeWard.wardCode}`}
                      onClick={() => runSafe(() => onSimulateAdmit(activeWard.wardCode, false))}
                      className="min-h-[46px] px-4 py-2.5 text-xs font-semibold rounded-lg bg-teal-800 text-white hover:bg-teal-900 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>รับผู้ป่วยเข้าวอร์ด</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === `discharge-${activeWard.wardCode}`}
                      onClick={() => runSafe(() => onSimulateDischarge(activeWard.wardCode))}
                      className="min-h-[46px] px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserMinus className="w-4 h-4" />
                      <span>จำหน่ายผู้ป่วยและแจ้งแม่บ้าน</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {activeWard.beds.map((bed) => (
                    <div
                      key={bed.bedCode}
                      className={`rounded-lg border p-3.5 space-y-1.5 bed-tile-smooth ${
                        changedBeds.has(`${activeWard.wardCode}:${bed.bedCode}`)
                          ? 'animate-bed-change '
                          : ''
                      }${
                        bed.occupied
                          ? bed.expectedDischargeToday
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                          : bed.housekeepingStatus === 'ready'
                          ? 'bg-white dark:bg-slate-900 border-dashed border-emerald-400 dark:border-emerald-700'
                          : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-slate-100">
                          {bed.bedCode}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {bed.occupied
                            ? `Acuity ${bed.acuityLevel}`
                            : bed.housekeepingStatus === 'ready'
                            ? 'พร้อมรับ'
                            : bed.housekeepingStatus === 'cleaning'
                            ? 'กำลังล้าง'
                            : 'รอล้าง'}
                        </span>
                      </div>
                      {bed.occupied ? (
                        <>
                          <div className="font-mono-tabular text-xs font-semibold text-teal-800 dark:text-teal-400">
                            {bed.anonymousPatientToken} · {bed.anonymousDoctorToken}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                            นอน {bed.losDays} วัน {bed.expectedDischargeToday ? '· วางแผนกลับวันนี้' : ''}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {bed.housekeepingStatus === 'ready'
                            ? 'เตียงสะอาดพร้อมใช้งาน'
                            : `แม่บ้านค้าง ${bed.turnoverElapsedMinutes ?? 1} นาที`}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
