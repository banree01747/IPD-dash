import { useState } from 'react';
import { BellRing, CheckCircle2, Clock, Sparkles, AlertTriangle } from 'lucide-react';
import type { BedTurnoverTask, IpdDashboardSnapshot } from '../types/ipd';

interface BedTurnoverViewProps {
  snapshot: IpdDashboardSnapshot;
  busyAction: string | null;
  onHousekeepingAction: (
    taskId: string,
    action: 'start_clean' | 'complete_clean' | 'renotify'
  ) => void;
}

type QueueFilter = 'active' | 'overdue' | 'completed' | 'all';

export function BedTurnoverView({
  snapshot,
  busyAction,
  onHousekeepingAction,
}: BedTurnoverViewProps) {
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('active');
  const [wardFilter, setWardFilter] = useState<string>('ALL');

  const tasks = snapshot.turnoverTasks;
  const activeTasks = tasks.filter((t) => t.status !== 'ready');
  const overdueTasks = activeTasks.filter((t) => t.isSlaBreached);
  const completedTasks = tasks.filter((t) => t.status === 'ready');

  const visibleTasks = tasks.filter((t) => {
    if (wardFilter !== 'ALL' && t.wardCode !== wardFilter) return false;
    if (queueFilter === 'active') return t.status !== 'ready';
    if (queueFilter === 'overdue') return t.status !== 'ready' && t.isSlaBreached;
    if (queueFilter === 'completed') return t.status === 'ready';
    return true;
  });

  const getStatusText = (task: BedTurnoverTask): string => {
    if (task.status === 'ready') return 'ทำความสะอาดเสร็จ · พร้อมใช้งาน';
    if (task.status === 'cleaning') return 'กำลังทำความสะอาดและฆ่าเชื้อ';
    return 'รอแม่บ้านรับงาน (แจ้งเตือนแล้ว)';
  };

  const getStatusTone = (task: BedTurnoverTask): string => {
    if (task.status === 'ready') return 'text-emerald-700 dark:text-emerald-400';
    if (task.isSlaBreached) return 'text-red-700 dark:text-red-400';
    if (task.status === 'cleaning') return 'text-teal-800 dark:text-teal-400';
    return 'text-amber-700 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      {/* 4-Column TAT KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">เตียงรอทำความสะอาด / กำลังทำ</div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {snapshot.summary.pendingCleanCount}{' '}
              <span className="text-sm font-normal">เตียง</span>
            </span>
            {snapshot.summary.overdueCleanCount > 0 ? (
              <span className="text-xs font-semibold text-red-700 dark:text-red-400 font-mono-tabular">
                เกิน SLA {snapshot.summary.overdueCleanCount}
              </span>
            ) : (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">อยู่ในเกณฑ์</span>
            )}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ไม่สามารถรับผู้ป่วยใหม่เข้าเตียงจนกว่าจะยืนยันความสะอาด
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">เวลาหมุนเวียนเตียงเฉลี่ย (Avg TAT)</div>
          <div className="text-2xl font-bold font-mono-tabular text-teal-800 dark:text-teal-400">
            {snapshot.summary.avgTurnoverTatMinutes}{' '}
            <span className="text-sm font-normal">นาที</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            เกณฑ์มาตรฐาน 45 นาที · ห้องแยกโรค 75 นาที
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">อัตราผ่านเกณฑ์ SLA วันนี้</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
            {snapshot.summary.slaCompliancePct}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            ทำความสะอาดเสร็จแล้ววันนี้ {completedTasks.length} เตียง
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">การแจ้งเตือนทีมแม่บ้านและพนักงานเปล</div>
          <div className="text-base font-semibold text-slate-900 dark:text-slate-100 pt-0.5">
            ส่งแจ้งเตือนอัตโนมัติทันทีที่ HOSxP จำหน่าย
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ติดตามตั้งแต่เวลาจำหน่ายจนพร้อมรับผู้ป่วยรายถัดไป
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          {(
            [
              { id: 'active', label: `คิวที่ต้องดำเนินการ (${activeTasks.length})` },
              { id: 'overdue', label: `เกินกำหนด SLA (${overdueTasks.length})` },
              { id: 'completed', label: `เสร็จสิ้นวันนี้ (${completedTasks.length})` },
              { id: 'all', label: `ทั้งหมด (${tasks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQueueFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                queueFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setWardFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              wardFilter === 'ALL'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            ทุกวอร์ด
          </button>
          {snapshot.wards.map((w) => (
            <button
              key={w.wardCode}
              type="button"
              onClick={() => setWardFilter(w.wardCode)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                wardFilter === w.wardCode
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {w.wardShortName}
            </button>
          ))}
        </div>
      </div>

      {/* Active Queue & Notification Cards */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              คิวทำความสะอาดเตียงหลังจำหน่ายและแจ้งเตือนแม่บ้าน (Housekeeping Queue)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              แสดงระยะเวลาตั้งแต่จำหน่าย (TAT) เทียบเกณฑ์ SLA พร้อมปุ่มแจ้งเตือนซ้ำหรือยืนยันเตียงพร้อมใช้งาน
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            แสดง {visibleTasks.length} รายการ
          </span>
        </div>

        {visibleTasks.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              ไม่มีรายการค้างในหมวดหมู่นี้
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              เตียงในวอร์ดที่เลือกทำความสะอาดเรียบร้อยหรืออยู่ในเกณฑ์ปกติทั้งหมด
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleTasks.map((task) => {
              const slaPct = Math.min(100, Math.round((task.elapsedMinutes / task.slaTargetMinutes) * 100));
              const progressColor =
                task.status === 'ready'
                  ? task.isSlaBreached
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                  : task.isSlaBreached
                  ? 'bg-red-600'
                  : slaPct >= 75
                  ? 'bg-amber-500'
                  : 'bg-teal-700';

              return (
                <div
                  key={task.id}
                  className="p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-slate-100">
                        {task.wardShortName} · {task.bedCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className={`text-xs font-semibold ${getStatusTone(task)}`}>
                        {getStatusText(task)}
                      </span>
                      {task.isIsolationClean && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="text-xs font-medium text-red-700 dark:text-red-400">
                            ฆ่าเชื้อมาตรฐานห้องแยกโรค (SLA {task.slaTargetMinutes} นาที)
                          </span>
                        </>
                      )}
                      {task.status !== 'ready' && task.isSlaBreached && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            เกินเวลา SLA (+{task.elapsedMinutes - task.slaTargetMinutes} นาที)
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>ผู้รับผิดชอบ: {task.assignedTeam}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        จำหน่ายเวลา {new Date(task.dischargedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {task.lastAnonymousAdmissionToken && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            เคสเดิม {task.lastAnonymousAdmissionToken}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        แจ้งเตือนแม่บ้านแล้ว {task.notificationCount} ครั้ง (ล่าสุด{' '}
                        {new Date(task.notifiedAt).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        )
                      </span>
                    </div>

                    {/* SLA Progress Bar */}
                    <div className="max-w-xl space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-xs font-mono-tabular">
                        <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium">
                          <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                          {task.status === 'ready'
                            ? `TAT รวม ${task.elapsedMinutes} นาที`
                            : `ผ่านไปแล้ว ${task.elapsedMinutes} นาที`}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">เป้าหมาย SLA {task.slaTargetMinutes} นาที</span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${progressColor}`}
                          style={{ width: `${slaPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  {task.status !== 'ready' ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onHousekeepingAction(task.id, 'renotify')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        แจ้งเตือนซ้ำ
                      </button>

                      {task.status === 'awaiting_clean' && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => onHousekeepingAction(task.id, 'start_clean')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          เริ่มทำความสะอาด
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onHousekeepingAction(task.id, 'complete_clean')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        ยืนยันเตียงพร้อมใช้งาน
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-right shrink-0 font-mono-tabular text-slate-600 dark:text-slate-400">
                      <div>
                        เสร็จสิ้นเวลา{' '}
                        {task.completedAt
                          ? new Date(task.completedAt).toLocaleTimeString('th-TH', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </div>
                      <div
                        className={`font-semibold mt-0.5 ${
                          task.isSlaBreached ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {task.isSlaBreached ? 'เกิน SLA เล็กน้อย' : 'ผ่านเกณฑ์ SLA'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
