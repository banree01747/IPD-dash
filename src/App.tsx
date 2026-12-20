import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  BarChart3,
  BedDouble,
  BellRing,
  BookOpen,
  Database,
  Download,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  Tablet,
  X,
} from 'lucide-react';
import { AdminAndBackupView } from './components/AdminAndBackupView';
import { AlertsAndHosxpView } from './components/AlertsAndHosxpView';
import { BedTurnoverView } from './components/BedTurnoverView';
import { ErReferralView } from './components/ErReferralView';
import {
  HourlyAdmissionDischargeChart,
  LosDistributionBars,
  OccupancyTrendChart,
} from './components/ExecutiveCharts';
import { ImplementationGuideView } from './components/ImplementationGuideView';
import { LosWorkloadView } from './components/LosWorkloadView';
import { TabletOperationsView } from './components/TabletOperationsView';
import { WardCapacityView } from './components/WardCapacityView';
import { useOccupancyChangeTracker } from './hooks/useOccupancyChangeTracker';
import type {
  ErPriorityLevel,
  IpdDashboardSnapshot,
  ThresholdSettings,
  TimeWindow,
} from './types/ipd';
import { fetchJsonWithRetry, parseJsonResponse } from './utils/api';

type NavTab =
  | 'overview'
  | 'wards'
  | 'er_referral'
  | 'turnover'
  | 'los'
  | 'alerts'
  | 'hosxp'
  | 'admin'
  | 'guide';

type WorkspaceMode = 'executive' | 'ward_tablet' | 'housekeeping_tablet';

const THEME_STORAGE_KEY = 'donphut_theme_mode';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  sublabel: string;
  icon: typeof Activity;
}> = [
  { id: 'overview', label: 'ภาพรวมผู้บริหาร', sublabel: 'Executive IPD Summary', icon: Activity },
  { id: 'wards', label: 'ความหนาแน่นรายวอร์ด', sublabel: 'Ward & Bed Matrix', icon: BedDouble },
  { id: 'er_referral', label: 'คิวเตียง ER และส่งต่อ', sublabel: 'ER Queue & Referrals', icon: Ambulance },
  { id: 'turnover', label: 'ทำความสะอาดและ TAT เตียง', sublabel: 'Bed Turnover & Housekeeping', icon: Sparkles },
  { id: 'los', label: 'ระยะเวลานอนและภาระงาน', sublabel: 'LOS, AN/HN & Workload', icon: BarChart3 },
  { id: 'alerts', label: 'ระบบแจ้งเตือนเตียงเต็ม', sublabel: 'Bed Capacity Alerts', icon: BellRing },
  { id: 'hosxp', label: 'เชื่อมต่อ HOSxP & PDPA', sublabel: 'Zero-PII Gateway', icon: Database },
  { id: 'admin', label: 'ผู้ดูแลระบบและตั้งค่า', sublabel: 'Admin, HOSxP & Backup', icon: Shield },
  { id: 'guide', label: 'คู่มือในการนำไปใช้', sublabel: 'Deployment & SOP Manual', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('executive');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('realtime');
  const [selectedDoctorToken, setSelectedDoctorToken] = useState<string>('ALL');
  const [flowWardCode, setFlowWardCode] = useState<string>('ALL');
  const [liveStreamEnabled, setLiveStreamEnabled] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [snapshot, setSnapshot] = useState<IpdDashboardSnapshot | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const initialDefaultWindowSynced = useRef<boolean>(false);
  const { hospitalStatusChanged, changedWards } = useOccupancyChangeTracker(
    snapshot?.wards,
    snapshot?.summary.hospitalAlertStatus,
    snapshot?.summary.overallOccupancyPct
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [darkMode]);

  const fetchSnapshot = useCallback(
    async (win: TimeWindow, docToken: string, showSkeleton = false) => {
      if (showSkeleton) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          window: win,
          doctorToken: docToken,
        });
        const data = await fetchJsonWithRetry<IpdDashboardSnapshot>(
          `/api/ipd/overview?${params.toString()}`,
          undefined,
          'ไม่สามารถเชื่อมต่อข้อมูล IPD จากเซิร์ฟเวอร์ได้',
          1
        );
        setSnapshot(data);
        if (!initialDefaultWindowSynced.current && data.systemSettings?.defaultTimeWindow) {
          initialDefaultWindowSynced.current = true;
          if (data.systemSettings.defaultTimeWindow !== win) {
            setTimeWindow(data.systemSettings.defaultTimeWindow);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการโหลดข้อมูล');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchSnapshot(timeWindow, selectedDoctorToken, snapshot === null);
  }, [timeWindow, selectedDoctorToken, fetchSnapshot]);

  // Real-time Server-Sent Events subscription from HOSxP Zero-PII Gateway
  useEffect(() => {
    if (!liveStreamEnabled || timeWindow !== 'realtime') return;

    const params = new URLSearchParams({
      window: 'realtime',
      doctorToken: selectedDoctorToken,
    });
    const es = new EventSource(`/api/ipd/stream?${params.toString()}`);
    const handleSnapshot = (event: MessageEvent) => {
      try {
        const data: IpdDashboardSnapshot = JSON.parse(event.data);
        setSnapshot(data);
        setLoading(false);
        setError(null);
      } catch {
        // Ignore malformed frame
      }
    };
    es.addEventListener('snapshot', handleSnapshot as EventListener);
    return () => {
      es.removeEventListener('snapshot', handleSnapshot as EventListener);
      es.close();
    };
  }, [liveStreamEnabled, timeWindow, selectedDoctorToken]);

  const handleSimulateAdmit = async (wardCode: string, isReadmission: boolean) => {
    setBusyAction(`admit-${wardCode}`);
    setError(null);
    try {
      const res = await fetch('/api/ipd/simulate/admit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wardCode, isReadmission }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถรับผู้ป่วยเข้าได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการจำลอง');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateDischarge = async (wardCode: string) => {
    setBusyAction(`discharge-${wardCode}`);
    setError(null);
    try {
      const res = await fetch('/api/ipd/simulate/discharge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wardCode }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถจำหน่ายผู้ป่วยได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการจำลอง');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    setBusyAction(`ack-${alertId}`);
    try {
      const res = await fetch('/api/ipd/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถรับทราบการแจ้งเตือนได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateSettings = async (newSettings: ThresholdSettings) => {
    setBusyAction('settings');
    setError(null);
    try {
      const res = await fetch('/api/ipd/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถบันทึกเกณฑ์แจ้งเตือนได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetScenario = async () => {
    setBusyAction('reset');
    setError(null);
    try {
      const res = await fetch('/api/ipd/reset', { method: 'POST' });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถรีเซ็ตข้อมูลได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusyAction(null);
    }
  };

  const handleHousekeepingAction = async (
    taskId: string,
    action: 'start_clean' | 'complete_clean' | 'renotify'
  ) => {
    setBusyAction(`hk-${taskId}`);
    setError(null);
    try {
      const res = await fetch('/api/ipd/housekeeping/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, action }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถอัปเดตงานทำความสะอาดเตียงได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateErRequest = async (payload: {
    triageLevel: ErPriorityLevel;
    targetWardCode: string;
    acuityLevel: number;
    diagnosticGroup: string;
  }) => {
    setBusyAction('er-create');
    setError(null);
    try {
      const res = await fetch('/api/ipd/er-queue/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถส่งคำขอเตียงจาก ER ได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเพิ่มคิว ER');
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleErAction = async (
    requestId: string,
    payload: {
      action: 'assign_bed' | 'refer_out';
      wardCode?: string;
      destinationHospital?: string;
      reason?: string;
    }
  ) => {
    setBusyAction(`er-${requestId}`);
    setError(null);
    try {
      const res = await fetch('/api/ipd/er-queue/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, ...payload }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถดำเนินการคิว ER ได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการจัดการคิว ER');
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleReferralAction = async (
    referralId: string,
    status: 'in_transit' | 'completed'
  ) => {
    setBusyAction(`ref-${referralId}`);
    setError(null);
    try {
      const res = await fetch('/api/ipd/referrals/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referralId, status }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถอัปเดตสถานะส่งต่อได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการอัปเดตสถานะส่งต่อ');
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualEscalation = async (note: string) => {
    setBusyAction('escalate');
    setError(null);
    try {
      const res = await fetch('/api/ipd/alerts/escalate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      });
      const data = await parseJsonResponse<IpdDashboardSnapshot>(res, 'ไม่สามารถส่งแจ้งเตือนยกระดับได้');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการส่งแจ้งเตือนยกระดับ');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams({
      window: timeWindow,
      doctorToken: selectedDoctorToken,
    });
    window.location.assign(`/api/ipd/export-csv?${params.toString()}`);
  };

  if (workspaceMode !== 'executive' && snapshot) {
    return (
      <TabletOperationsView
        mode={workspaceMode}
        snapshot={snapshot}
        darkMode={darkMode}
        busyAction={busyAction}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onSwitchWorkspace={setWorkspaceMode}
        onSimulateAdmit={handleSimulateAdmit}
        onSimulateDischarge={handleSimulateDischarge}
        onHousekeepingAction={handleHousekeepingAction}
        onErAction={handleErAction}
      />
    );
  }

  const selectedPhysician =
    snapshot?.attendingPhysicians.find((d) => d.anonymousDoctorToken === selectedDoctorToken) ?? null;
  const unacknowledgedAlerts = snapshot?.activeAlerts.filter((a) => !a.acknowledged) ?? [];
  const criticalCount = snapshot?.activeAlerts.filter((a) => a.severity === 'critical').length ?? 0;

  const activeFlowSeries = snapshot
    ? flowWardCode === 'ALL'
      ? snapshot.hourlyFlow
      : snapshot.hourlyFlowByWard?.[flowWardCode] ?? snapshot.hourlyFlow
    : [];

  const peakFlowAdmitPt = activeFlowSeries.reduce(
    (best, pt) => (pt.admissionsCount > best.admissionsCount ? pt : best),
    activeFlowSeries[0] ?? {
      hourLabel: '—',
      shiftName: 'เวรเช้า',
      admissionsCount: 0,
      dischargesCount: 0,
    }
  );
  const peakFlowDchPt = activeFlowSeries.reduce(
    (best, pt) => (pt.dischargesCount > best.dischargesCount ? pt : best),
    activeFlowSeries[0] ?? {
      hourLabel: '—',
      shiftName: 'เวรบ่าย',
      admissionsCount: 0,
      dischargesCount: 0,
    }
  );

  const computedPeakAdmitLabel =
    !snapshot
      ? '—'
      : flowWardCode === 'ALL'
      ? snapshot.summary.peakAdmissionHourLabel
      : peakFlowAdmitPt.admissionsCount > 0
      ? peakFlowAdmitPt.hourLabel
      : '—';
  const computedPeakAdmitCount = !snapshot
    ? 0
    : flowWardCode === 'ALL'
    ? snapshot.summary.peakAdmissionCount
    : peakFlowAdmitPt.admissionsCount;
  const computedPeakAdmitShift = !snapshot
    ? 'เวรเช้า'
    : flowWardCode === 'ALL'
    ? snapshot.summary.peakAdmissionShift
    : peakFlowAdmitPt.shiftName;

  const computedPeakDchLabel =
    !snapshot
      ? '—'
      : flowWardCode === 'ALL'
      ? snapshot.summary.peakDischargeHourLabel
      : peakFlowDchPt.dischargesCount > 0
      ? peakFlowDchPt.hourLabel
      : '—';
  const computedPeakDchCount = !snapshot
    ? 0
    : flowWardCode === 'ALL'
    ? snapshot.summary.peakDischargeCount
    : peakFlowDchPt.dischargesCount;
  const computedPeakDchShift = !snapshot
    ? 'เวรบ่าย'
    : flowWardCode === 'ALL'
    ? snapshot.summary.peakDischargeShift
    : peakFlowDchPt.shiftName;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 print:hidden">
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {snapshot?.hospitalName || 'ร.พ.ดอนพุด'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
              {snapshot?.hospitalCode ? `รหัส ${snapshot.hospitalCode} · ` : ''}IPD Executive Ops
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="เมนูหลัก">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-teal-800 dark:bg-teal-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{item.label}</span>
                    <span
                      className={`block text-[11px] truncate ${
                        isActive ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {item.sublabel}
                    </span>
                  </span>
                </span>
                {item.id === 'alerts' && unacknowledgedAlerts.length > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                      isActive ? 'text-white' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {unacknowledgedAlerts.length}
                  </span>
                )}
                {item.id === 'er_referral' && (snapshot?.summary.erWaitingCount ?? 0) > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                      isActive
                        ? 'text-white'
                        : (snapshot?.summary.erSlaBreachedCount ?? 0) > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-teal-700 dark:text-teal-400'
                    }`}
                  >
                    {snapshot?.summary.erWaitingCount}
                  </span>
                )}
                {item.id === 'turnover' && (snapshot?.summary.pendingCleanCount ?? 0) > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-semibold shrink-0 ${
                      isActive
                        ? 'text-white'
                        : (snapshot?.summary.overdueCleanCount ?? 0) > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {snapshot?.summary.pendingCleanCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Tablet Workspace Switcher inside Sidebar */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
            <Tablet className="w-3.5 h-3.5" />
            <span>โหมดแท็บเล็ตหน้างาน</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!snapshot}
              onClick={() => setWorkspaceMode('ward_tablet')}
              className="px-2.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              พยาบาลวอร์ด
            </button>
            <button
              type="button"
              disabled={!snapshot}
              onClick={() => setWorkspaceMode('housekeeping_tablet')}
              className="px-2.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              ทีมแม่บ้าน
            </button>
          </div>
        </div>

        {/* PDPA Guarantee Footer Box inside Sidebar */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>PDPA-by-Design · Zero PII</span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
            รหัส HN และ AN จริงถูกแปลงเป็นรหัสลำดับสมมติฝั่งเซิร์ฟเวอร์ก่อนส่งออกทั้งหมด
          </p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 dark:bg-slate-950/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-full bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                ร.พ.ดอนพุด · IPD Ops
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                aria-label="ปิดเมนู"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-left text-sm font-medium ${
                      isActive
                        ? 'bg-teal-800 dark:bg-teal-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'er_referral' && (snapshot?.summary.erWaitingCount ?? 0) > 0 && (
                      <span className="font-mono-tabular text-xs font-semibold shrink-0">
                        {snapshot?.summary.erWaitingCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!snapshot}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setWorkspaceMode('ward_tablet');
                }}
                className="px-2.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                แท็บเล็ตวอร์ด
              </button>
              <button
                type="button"
                disabled={!snapshot}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setWorkspaceMode('housekeeping_tablet');
                }}
                className="px-2.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                แท็บเล็ตแม่บ้าน
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {snapshot?.hospitalName || 'โรงพยาบาลดอนพุด'}
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 dark:text-slate-400 hidden sm:inline truncate">
                {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Time Window Segmented Control */}
            <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(
                [
                  { id: 'realtime', label: 'เรียลไทม์' },
                  { id: '7d', label: '7 วัน' },
                  { id: '30d', label: '30 วัน' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimeWindow(opt.id)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    timeWindow === opt.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
              title="สลับโหมดกลางคืน (Night Shift Dark Mode)"
              aria-label={darkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดเวรดึก'}
            >
              {darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden xl:inline">โหมดสว่าง</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden xl:inline">โหมดเวรดึก</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLiveStreamEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                liveStreamEnabled && timeWindow === 'realtime'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
              title="เปิด/ปิดการรับข้อมูลสตรีมแบบเรียลไทม์จาก HOSxP"
            >
              <Radio className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {liveStreamEnabled && timeWindow === 'realtime' ? 'ซิงค์สด HOSxP' : 'หยุดซิงค์ชั่วคราว'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Error Banner */}
          {error && (
            <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/70 text-red-800 dark:text-red-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => fetchSnapshot(timeWindow, selectedDoctorToken, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ลองใหม่
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && !snapshot ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                ))}
              </div>
              <div className="h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          ) : snapshot ? (
            <>
              {/* Real-Time Bed Capacity Alert Strip */}
              {snapshot.activeAlerts.length > 0 && activeTab === 'overview' && (
                <div
                  className={`rounded-lg border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    criticalCount > 0
                      ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-200'
                      : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        criticalCount > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold">
                        แจ้งเตือนความหนาแน่นเตียง ({snapshot.activeAlerts.length} วอร์ดเกินเกณฑ์)
                      </div>
                      <p className="text-xs opacity-90">
                        {snapshot.activeAlerts
                          .map((a) => `${a.wardName} (${a.occupancyPct}%)`)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('wards')}
                      className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      จัดการเตียงรายวอร์ด
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('alerts')}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-teal-700 text-white rounded hover:bg-slate-800 dark:hover:bg-teal-600 whitespace-nowrap cursor-pointer"
                    >
                      ดูศูนย์แจ้งเตือน
                    </button>
                  </div>
                </div>
              )}

              {/* Sub-header context line */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 print:hidden">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {snapshot.hosxpStatus.hostLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    อัปเดตล่าสุด {new Date(snapshot.generatedAt).toLocaleTimeString('th-TH')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    เกณฑ์เฝ้าระวัง {snapshot.settings.warningOccupancyPct}% / วิกฤต{' '}
                    {snapshot.settings.criticalOccupancyPct}%
                  </span>
                </div>
                <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(['realtime', '7d', '30d'] as const).map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setTimeWindow(win)}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        timeWindow === win
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {win === 'realtime' ? 'สด' : win}
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB 1: EXECUTIVE OVERVIEW */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Attending Physician (Zero-PII MD-XXXX) Filter Bar */}
                  <section
                    aria-label="ตัวกรองแพทย์ผู้ดูแลแบบไม่ระบุตัวตน"
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        <Stethoscope className="w-4 h-4 text-teal-800 dark:text-teal-400 shrink-0 mt-0.5 sm:mt-0" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              htmlFor="attending-physician-select"
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                            >
                              กรองตามแพทย์ผู้ดูแล (Attending Physician)
                            </label>
                            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                              · Zero-PII (รหัสสมมติ MD-XXXX)
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            ระบบแปลงรหัสแพทย์ HOSxP เป็นรหัสลำดับสมมติฝั่งเซิร์ฟเวอร์ ไม่ส่งชื่อ-สกุลหรือเลขใบประกอบวิชาชีพจริงออกไปยังเบราว์เซอร์
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          id="attending-physician-select"
                          value={selectedDoctorToken}
                          onChange={(e) => setSelectedDoctorToken(e.target.value)}
                          className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700 min-w-[260px]"
                        >
                          <option value="ALL">
                            แพทย์ผู้ดูแลทั้งหมด ({snapshot.attendingPhysicians.length} ท่าน)
                          </option>
                          {snapshot.attendingPhysicians.map((doc) => (
                            <option key={doc.anonymousDoctorToken} value={doc.anonymousDoctorToken}>
                              {doc.anonymousDoctorToken} · {doc.specialtyGroup} (ครองเตียง {doc.activeCasesCount}{' '}
                              เคส)
                            </option>
                          ))}
                        </select>

                        {selectedDoctorToken !== 'ALL' && (
                          <button
                            type="button"
                            onClick={() => setSelectedDoctorToken('ALL')}
                            className="px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            แสดงแพทย์ทุกท่าน
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quick Attending Physician Switcher + Scoped Caseload Summary */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                        <button
                          type="button"
                          onClick={() => setSelectedDoctorToken('ALL')}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedDoctorToken === 'ALL'
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          ทั้งหมด
                        </button>
                        {snapshot.attendingPhysicians.map((doc) => (
                          <button
                            key={doc.anonymousDoctorToken}
                            type="button"
                            onClick={() => setSelectedDoctorToken(doc.anonymousDoctorToken)}
                            className={`px-2.5 py-1 text-xs font-mono-tabular font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              selectedDoctorToken === doc.anonymousDoctorToken
                                ? 'bg-teal-800 dark:bg-teal-700 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                            title={doc.specialtyGroup}
                          >
                            {doc.anonymousDoctorToken} ({doc.activeCasesCount})
                          </button>
                        ))}
                      </div>

                      {selectedPhysician && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-mono-tabular flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-teal-800 dark:text-teal-400">
                            {selectedPhysician.anonymousDoctorToken} · {selectedPhysician.specialtyGroup}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>ครองเตียง {selectedPhysician.activeCasesCount} ราย</span>
                          <span aria-hidden="true">·</span>
                          <span>แอดมิท {selectedPhysician.totalAdmissionsCount} ครั้ง</span>
                          <span aria-hidden="true">·</span>
                          <span>ALOS {selectedPhysician.alosDays} วัน</span>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 5-Column KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                    <div
                      className={`bg-white dark:bg-slate-900 border rounded-lg p-4 space-y-1.5 occupancy-badge-base ${
                        hospitalStatusChanged
                          ? snapshot.summary.hospitalAlertStatus === 'critical'
                            ? 'border-red-300 dark:border-red-800 bg-red-50/30 dark:bg-red-950/20'
                            : snapshot.summary.hospitalAlertStatus === 'warning'
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/20'
                            : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedDoctorToken === 'ALL'
                          ? 'อัตราการครองเตียงรวม (BOR)'
                          : `สัดส่วนครองเตียง (${selectedDoctorToken})`}
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-2xl font-bold font-mono-tabular occupancy-badge-base ${
                            snapshot.summary.hospitalAlertStatus === 'critical'
                              ? 'text-red-700 dark:text-red-400'
                              : snapshot.summary.hospitalAlertStatus === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {snapshot.summary.overallOccupancyPct}%
                        </span>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded border occupancy-badge-base whitespace-nowrap ${
                            selectedDoctorToken !== 'ALL'
                              ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              : snapshot.summary.hospitalAlertStatus === 'critical'
                              ? 'border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                              : snapshot.summary.hospitalAlertStatus === 'warning'
                              ? 'border-amber-200 dark:border-amber-900/80 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'border-emerald-200 dark:border-emerald-900/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          } ${
                            selectedDoctorToken === 'ALL' && hospitalStatusChanged
                              ? snapshot.summary.hospitalAlertStatus === 'critical'
                                ? 'animate-status-change-critical'
                                : snapshot.summary.hospitalAlertStatus === 'warning'
                                ? 'animate-status-change-warning'
                                : 'animate-status-change-normal'
                              : selectedDoctorToken === 'ALL' &&
                                liveStreamEnabled &&
                                timeWindow === 'realtime' &&
                                snapshot.summary.hospitalAlertStatus === 'critical'
                              ? 'animate-live-critical'
                              : selectedDoctorToken === 'ALL' &&
                                liveStreamEnabled &&
                                timeWindow === 'realtime' &&
                                snapshot.summary.hospitalAlertStatus === 'warning'
                              ? 'animate-live-warning'
                              : ''
                          }`}
                        >
                          {selectedDoctorToken !== 'ALL'
                            ? 'สัดส่วนเคสที่ดูแล'
                            : snapshot.summary.hospitalAlertStatus === 'critical'
                            ? 'วิกฤต'
                            : snapshot.summary.hospitalAlertStatus === 'warning'
                            ? 'เฝ้าระวัง'
                            : 'ปกติ'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        ครอง {snapshot.summary.totalOccupiedBeds}/{snapshot.summary.totalStandardBeds} เตียง · ว่าง{' '}
                        {snapshot.summary.totalAvailableBeds}
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">วันนอนเฉลี่ย (ALOS)</div>
                      <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                        {snapshot.summary.alosDays} <span className="text-sm font-normal">วัน</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        นอนนาน ≥{snapshot.settings.longStayThresholdDays} วัน: {snapshot.summary.longStayCount} ราย · จำหน่ายวันนี้{' '}
                        {snapshot.summary.expectedDischargesToday}
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        ผู้ป่วยไม่ซ้ำรายคน (Mapped HN)
                      </div>
                      <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                        {snapshot.summary.uniquePatientsCount}{' '}
                        <span className="text-sm font-normal">คน</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        แอดมิทรวม {snapshot.summary.totalAdmissionsCount} ครั้ง (Zero PII)
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        อัตราการรับเข้าซ้ำ (AN/HN)
                      </div>
                      <div className="text-2xl font-bold font-mono-tabular text-teal-800 dark:text-teal-400">
                        {snapshot.summary.anHnRatio.toFixed(2)}{' '}
                        <span className="text-sm font-normal">เท่า</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        รับซ้ำ ≤28 วัน: {snapshot.summary.readmission28dCount} ราย ({snapshot.summary.readmission28dRatePct}%)
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-1.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        ภาระงานพยาบาลและคิว ER
                      </div>
                      <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                        {snapshot.summary.overallWorkloadPct}%
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        คิว ER รอเตียง {snapshot.summary.erWaitingCount} · พยาบาล {snapshot.summary.totalNursesOnShift} คน/เวร
                      </div>
                    </div>
                  </div>

                  {/* Main Chart + Ward Summary Grid */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                    <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            แนวโน้มอัตราการครองเตียงย้อนหลัง 14 วัน
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            เทียบเส้นเกณฑ์แจ้งเตือนเฝ้าระวังและวิกฤตของโรงพยาบาล
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('alerts')}
                          className="text-xs font-medium text-teal-800 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          ปรับเกณฑ์แจ้งเตือน
                        </button>
                      </div>
                      <OccupancyTrendChart
                        data={snapshot.trend14d}
                        warningPct={snapshot.settings.warningOccupancyPct}
                        criticalPct={snapshot.settings.criticalOccupancyPct}
                      />
                    </section>

                    <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
                      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            ความหนาแน่นรายวอร์ด (Ward Status)
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            เรียงตามหอผู้ป่วยในหลักของ ร.พ.ดอนพุด
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('wards')}
                          className="text-xs font-medium text-teal-800 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          ดูผังเตียง
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                        {snapshot.wards.map((ward) => {
                          const isWardChanged = changedWards.has(ward.wardCode);
                          const barColor =
                            ward.alertStatus === 'critical'
                              ? 'bg-red-600 dark:bg-red-500'
                              : ward.alertStatus === 'warning'
                              ? 'bg-amber-600 dark:bg-amber-500'
                              : 'bg-teal-800 dark:bg-teal-500';
                          const statusText =
                            ward.alertStatus === 'critical'
                              ? 'วิกฤต'
                              : ward.alertStatus === 'warning'
                              ? 'เฝ้าระวัง'
                              : 'ปกติ';
                          const statusClass =
                            ward.alertStatus === 'critical'
                              ? 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900/80'
                              : ward.alertStatus === 'warning'
                              ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/80'
                              : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/80';
                          const pulseClass = isWardChanged
                            ? ward.alertStatus === 'critical'
                              ? 'animate-status-change-critical'
                              : ward.alertStatus === 'warning'
                              ? 'animate-status-change-warning'
                              : 'animate-status-change-normal'
                            : liveStreamEnabled && timeWindow === 'realtime' && ward.alertStatus === 'critical'
                            ? 'animate-live-critical'
                            : liveStreamEnabled && timeWindow === 'realtime' && ward.alertStatus === 'warning'
                            ? 'animate-live-warning'
                            : '';

                          return (
                            <div
                              key={ward.wardCode}
                              className={`p-4 space-y-2 occupancy-badge-base ${
                                isWardChanged ? 'bg-teal-50/40 dark:bg-teal-950/25' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {ward.wardName}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                                    ครอง {ward.occupiedBeds}/{ward.standardBeds} เตียง · ALOS {ward.alosDays} วัน ·
                                    Workload {ward.workloadPct}%
                                  </div>
                                </div>
                                <div className="text-right shrink-0 flex flex-col items-end gap-1">
                                  <div className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {ward.occupancyPct}%
                                  </div>
                                  <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border occupancy-badge-base whitespace-nowrap ${statusClass} ${pulseClass}`}
                                  >
                                    {statusText}
                                  </span>
                                </div>
                              </div>
                              <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                                <div
                                  className={`h-full occupancy-bar-smooth ${barColor}`}
                                  style={{ width: `${Math.min(100, ward.occupancyPct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  </div>

                  {/* 24-Hour Peak Admission & Discharge Flow Section with Ward Filter */}
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          ช่วงเวลาที่มีการรับผู้ป่วยเข้า (Admission) และจำหน่าย (Discharge) หนาแน่นรายวัน
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          วิเคราะห์ปริมาณรับเข้า–จำหน่ายรายชั่วโมง (00:00–23:59) แบ่งตามวอร์ดและเวรพยาบาล
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                          <button
                            type="button"
                            onClick={() => setFlowWardCode('ALL')}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                              flowWardCode === 'ALL'
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            ทุกวอร์ด
                          </button>
                          {snapshot.wards.map((w) => (
                            <button
                              key={w.wardCode}
                              type="button"
                              onClick={() => setFlowWardCode(w.wardCode)}
                              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                                flowWardCode === w.wardCode
                                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                              }`}
                            >
                              {w.wardShortName}
                            </button>
                          ))}
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {timeWindow === '7d' ? 'ฐานข้อมูล 7 วัน' : '30 วัน + สดวันนี้'}
                        </span>
                      </div>
                    </div>
                    <HourlyAdmissionDischargeChart
                      data={activeFlowSeries}
                      peakAdmissionHourLabel={computedPeakAdmitLabel}
                      peakAdmissionCount={computedPeakAdmitCount}
                      peakAdmissionShift={computedPeakAdmitShift}
                      peakDischargeHourLabel={computedPeakDchLabel}
                      peakDischargeCount={computedPeakDchCount}
                      peakDischargeShift={computedPeakDchShift}
                    />
                  </section>

                  {/* ER Bed Queue & Housekeeping TAT Operational Strips */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            คิวขอเตียงจาก ER และส่งต่อแม่ข่าย
                          </h2>
                          {snapshot.summary.erSlaBreachedCount > 0 ? (
                            <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                              · เกิน SLA {snapshot.summary.erSlaBreachedCount} ราย
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              · ไม่มีคิวค้างเกิน SLA
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                          <span>รอจัดสรรเตียง {snapshot.summary.erWaitingCount} ราย</span>
                          <span aria-hidden="true">·</span>
                          <span>รอเฉลี่ย {snapshot.summary.avgErWaitMinutes} นาที</span>
                          <span aria-hidden="true">·</span>
                          <span>ส่งต่อแม่ข่าย {snapshot.summary.activeReferralsCount} ราย</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('er_referral')}
                          className="px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 whitespace-nowrap cursor-pointer"
                        >
                          เปิดคิว ER และส่งต่อ ({snapshot.summary.erWaitingCount})
                        </button>
                      </div>
                    </section>

                    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            ติดตามเวลาทำความสะอาดเตียง (Bed Turnover TAT)
                          </h2>
                          {snapshot.summary.overdueCleanCount > 0 ? (
                            <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                              · เกินเกณฑ์ SLA {snapshot.summary.overdueCleanCount} เตียง
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              · อยู่ในเกณฑ์ SLA
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                          <span>รอทำความสะอาด/ฆ่าเชื้อ {snapshot.summary.pendingCleanCount} เตียง</span>
                          <span aria-hidden="true">·</span>
                          <span>TAT เฉลี่ย {snapshot.summary.avgTurnoverTatMinutes} นาที</span>
                          <span aria-hidden="true">·</span>
                          <span>ผ่านเกณฑ์ SLA {snapshot.summary.slaCompliancePct}%</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('turnover')}
                          className="px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 whitespace-nowrap cursor-pointer"
                        >
                          เปิดคิวแม่บ้านและแจ้งเตือน ({snapshot.summary.pendingCleanCount})
                        </button>
                      </div>
                    </section>
                  </div>

                  {/* Bottom Split: LOS Summary & Quick PDPA / HOSxP Verification */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            สรุประยะเวลานอนพักรักษาตัว (LOS Buckets)
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            ติดตามสัดส่วนผู้ป่วยระยะสั้นเทียบกับผู้ป่วยครองเตียงนาน
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('los')}
                          className="text-xs font-medium text-teal-800 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          วิเคราะห์ภาระงานและ LOS
                        </button>
                      </div>
                      <LosDistributionBars buckets={snapshot.losDistribution} />
                    </section>

                    <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            การเชื่อมต่อ HOSxP และความปลอดภัย Zero PII
                          </h2>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="w-4 h-4" />
                            Verified
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          ระบบประมวลผล Anonymous Sequential Mapping แปลงรหัส HN/AN และรหัสแพทย์จริงจากตาราง{' '}
                          <code className="font-mono-tabular text-slate-800 dark:text-slate-200">hos.ipt</code>{' '}
                          เป็นรหัสลำดับ{' '}
                          <code className="font-mono-tabular text-teal-800 dark:text-teal-400">PT-XXXX</code>,{' '}
                          <code className="font-mono-tabular text-teal-800 dark:text-teal-400">AD-XXXX</code> และ{' '}
                          <code className="font-mono-tabular text-teal-800 dark:text-teal-400">MD-XXXX</code>{' '}
                          ตั้งแต่ฝั่งเซิร์ฟเวอร์ ทำให้กรองตามแพทย์และวิเคราะห์ Unique HN / Readmission (AN/HN) ได้โดยไม่มี PII บนเบราว์เซอร์
                        </p>
                        <div className="grid grid-cols-3 gap-3 pt-1 text-xs border-t border-slate-100 dark:border-slate-800">
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Mapped Patients</div>
                            <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                              {snapshot.hosxpStatus.mappedPatientsInVault} ราย
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">Mapped Doctors</div>
                            <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                              {snapshot.hosxpStatus.mappedDoctorsInVault} ท่าน
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">PII Leaked to Client</div>
                            <div className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                              0 ฟิลด์
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setActiveTab('hosxp')}
                          className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          ตรวจสอบ JSON Payload (Zero-PII Audit)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('wards')}
                          className="px-3.5 py-2 text-xs font-medium rounded-md bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900 dark:hover:bg-teal-600 cursor-pointer"
                        >
                          ทดสอบจำลองรับเข้า-จำหน่าย HOSxP
                        </button>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* TAB 2: WARD CAPACITY */}
              {activeTab === 'wards' && (
                <WardCapacityView
                  hospitalName={snapshot.hospitalName}
                  generatedAt={snapshot.generatedAt}
                  timeWindow={snapshot.timeWindow}
                  selectedDoctorToken={snapshot.selectedDoctorToken}
                  wards={snapshot.wards}
                  settings={snapshot.settings}
                  busyAction={busyAction}
                  onSimulateAdmit={handleSimulateAdmit}
                  onSimulateDischarge={handleSimulateDischarge}
                  onHousekeepingAction={handleHousekeepingAction}
                />
              )}

              {/* TAB 3: ER BED QUEUE & REFERRALS */}
              {activeTab === 'er_referral' && (
                <ErReferralView
                  snapshot={snapshot}
                  busyAction={busyAction}
                  onCreateErRequest={handleCreateErRequest}
                  onErAction={handleErAction}
                  onReferralAction={handleReferralAction}
                />
              )}

              {/* TAB 4: BED TURNOVER TAT & HOUSEKEEPING */}
              {activeTab === 'turnover' && (
                <BedTurnoverView
                  snapshot={snapshot}
                  busyAction={busyAction}
                  onHousekeepingAction={handleHousekeepingAction}
                />
              )}

              {/* TAB 5: LOS & WORKLOAD */}
              {activeTab === 'los' && <LosWorkloadView snapshot={snapshot} />}

              {/* TAB 6: BED ALERTS & WEBHOOK ESCALATION */}
              {activeTab === 'alerts' && (
                <AlertsAndHosxpView
                  mode="alerts"
                  snapshot={snapshot}
                  busyAction={busyAction}
                  onAcknowledgeAlert={handleAcknowledgeAlert}
                  onUpdateSettings={handleUpdateSettings}
                  onResetScenario={handleResetScenario}
                  onManualEscalation={handleManualEscalation}
                />
              )}

              {/* TAB 7: HOSXP & PDPA AUDIT */}
              {activeTab === 'hosxp' && (
                <AlertsAndHosxpView
                  mode="hosxp"
                  snapshot={snapshot}
                  busyAction={busyAction}
                  onAcknowledgeAlert={handleAcknowledgeAlert}
                  onUpdateSettings={handleUpdateSettings}
                  onResetScenario={handleResetScenario}
                  onOpenAdminHosxp={() => setActiveTab('admin')}
                />
              )}

              {/* TAB 8: ADMIN & BACKUP SYSTEM */}
              {activeTab === 'admin' && (
                <AdminAndBackupView
                  adminToken={adminToken}
                  onTokenChange={setAdminToken}
                  onSnapshotUpdated={setSnapshot}
                />
              )}

              {/* TAB 9: IMPLEMENTATION GUIDE */}
              {activeTab === 'guide' && <ImplementationGuideView />}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
