export type TimeWindow = 'realtime' | '7d' | '30d';

export type AlertSeverity = 'nominal' | 'warning' | 'critical';

export type AcuityLevel = 1 | 2 | 3 | 4;

export type HousekeepingStatus = 'awaiting_clean' | 'cleaning' | 'ready';

export interface ThresholdSettings {
  warningOccupancyPct: number;
  criticalOccupancyPct: number;
  longStayThresholdDays: number;
  maxWorkloadPct: number;
}

export interface AnonymousBedCase {
  bedCode: string;
  wardCode: string;
  wardName: string;
  isSurgeBed: boolean;
  occupied: boolean;
  /** Server-side Anonymous Sequential Mapping token for HN (e.g. PT-0001). Never real HN. */
  anonymousPatientToken: string | null;
  /** Server-side Anonymous Sequential Mapping token for AN (e.g. AD-0001). Never real AN. */
  anonymousAdmissionToken: string | null;
  /** Server-side Anonymous Sequential Mapping token for attending physician (e.g. MD-0001). Never real name/code. */
  anonymousDoctorToken: string | null;
  doctorSpecialty: string | null;
  /** Number of admissions associated with this anonymous patient token in current window */
  patientAdmissionSequence: number;
  isReadmission28d: boolean;
  losDays: number;
  acuityLevel: AcuityLevel | null;
  acuityLabel: string | null;
  diagnosticGroup: string | null;
  expectedDischargeToday: boolean;
  admittedHoursAgo: number;
  housekeepingStatus: 'occupied' | HousekeepingStatus;
  turnoverElapsedMinutes: number | null;
  turnoverTaskId: string | null;
}

export interface AttendingPhysicianSummary {
  anonymousDoctorToken: string;
  specialtyGroup: string;
  activeCasesCount: number;
  totalAdmissionsCount: number;
  uniquePatientsCount: number;
  readmission28dCount: number;
  alosDays: number;
  longStayCount: number;
}

export interface WardSummary {
  wardCode: string;
  wardName: string;
  wardShortName: string;
  wardType: string;
  standardBeds: number;
  surgeCapacity: number;
  occupiedBeds: number;
  surgeBedsInUse: number;
  availableBeds: number;
  occupancyPct: number;
  alertStatus: AlertSeverity;
  alosDays: number;
  uniquePatientTokensCount: number;
  admissionsCount: number;
  readmissions28dCount: number;
  longStayCount: number;
  expectedDischargeCount: number;
  nursesOnShift: number;
  requiredCareHours: number;
  availableCareHours: number;
  workloadPct: number;
  patientToNurseRatio: number;
  acuityBreakdown: {
    level1: number;
    level2: number;
    level3: number;
    level4: number;
  };
  beds: AnonymousBedCase[];
}

export interface DailyTrendPoint {
  dateLabel: string;
  isoDate: string;
  occupancyPct: number;
  occupiedBeds: number;
  admissionsCount: number;
  dischargesCount: number;
  alosDays: number;
}

export interface LosDistributionBucket {
  label: string;
  rangeKey: string;
  count: number;
  sharePct: number;
}

export interface HourlyFlowPoint {
  hour: number;
  hourLabel: string;
  shiftName: string;
  admissionsCount: number;
  dischargesCount: number;
  netFlow: number;
}

export interface BedAlertEvent {
  id: string;
  timestamp: string;
  severity: 'warning' | 'critical';
  wardCode: string;
  wardName: string;
  occupancyPct: number;
  title: string;
  detail: string;
  recommendedAction: string;
  acknowledged: boolean;
}

export interface BedTurnoverTask {
  id: string;
  wardCode: string;
  wardName: string;
  wardShortName: string;
  bedCode: string;
  isIsolationClean: boolean;
  status: HousekeepingStatus;
  dischargedAt: string;
  notifiedAt: string;
  cleaningStartedAt: string | null;
  completedAt: string | null;
  elapsedMinutes: number;
  slaTargetMinutes: number;
  isSlaBreached: boolean;
  assignedTeam: string;
  lastAnonymousAdmissionToken: string | null;
  notificationCount: number;
}

export interface PdpaMappingAuditSample {
  sourceTable: string;
  anonymizationRule: string;
  rawPiiStripped: string[];
  clientVisibleToken: string;
}

export interface HosxpConnectionStatus {
  mode: 'live_mysql' | 'hosxp_simulator';
  envConfigured: boolean;
  hostLabel: string;
  databaseName: string;
  lastSyncAt: string;
  syncIntervalSeconds: number;
  zeroPiiVerified: boolean;
  forbiddenFieldsBlocked: number;
  mappedPatientsInVault: number;
  mappedAdmissionsInVault: number;
  mappedDoctorsInVault: number;
  queryLatencyMs: number;
}

export interface IpdDashboardSnapshot {
  hospitalName: string;
  timeWindow: TimeWindow;
  selectedDoctorToken: string;
  generatedAt: string;
  settings: ThresholdSettings;
  hosxpStatus: HosxpConnectionStatus;
  summary: {
    totalStandardBeds: number;
    totalSurgeCapacity: number;
    totalOccupiedBeds: number;
    totalAvailableBeds: number;
    totalSurgeBedsInUse: number;
    overallOccupancyPct: number;
    hospitalAlertStatus: AlertSeverity;
    uniquePatientsCount: number;
    totalAdmissionsCount: number;
    anHnRatio: number;
    readmission28dCount: number;
    readmission28dRatePct: number;
    alosDays: number;
    bedTurnoverRate: number;
    bedTurnoverIntervalHours: number;
    longStayCount: number;
    expectedDischargesToday: number;
    totalNursesOnShift: number;
    overallWorkloadPct: number;
    peakAdmissionHourLabel: string;
    peakAdmissionCount: number;
    peakAdmissionShift: string;
    peakDischargeHourLabel: string;
    peakDischargeCount: number;
    peakDischargeShift: string;
    pendingCleanCount: number;
    overdueCleanCount: number;
    avgTurnoverTatMinutes: number;
    slaCompliancePct: number;
  };
  wards: WardSummary[];
  attendingPhysicians: AttendingPhysicianSummary[];
  trend14d: DailyTrendPoint[];
  hourlyFlow: HourlyFlowPoint[];
  losDistribution: LosDistributionBucket[];
  turnoverTasks: BedTurnoverTask[];
  activeAlerts: BedAlertEvent[];
  alertHistory: BedAlertEvent[];
  pdpaAuditSamples: PdpaMappingAuditSample[];
}

export interface WardAdminConfig {
  wardCode: string;
  wardName: string;
  wardShortName: string;
  wardType: string;
  standardBeds: number;
  surgeCapacity: number;
  nursesOnShift: number;
}

export interface BackupRecordMeta {
  backupId: string;
  createdAt: string;
  label: string;
  note: string;
  sizeBytes: number;
  checksumSha256: string;
  zeroPiiVerified: boolean;
  wardCount: number;
  turnoverCount: number;
}

export interface AdminAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface AdminAuthStatus {
  envConfigured: boolean;
  isClaimed: boolean;
  authenticated: boolean;
}

export interface AdminOverviewData {
  authStatus: AdminAuthStatus;
  wardConfigs: WardAdminConfig[];
  settings: ThresholdSettings;
  backups: BackupRecordMeta[];
  auditLogs: AdminAuditEntry[];
}

