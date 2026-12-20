export type TimeWindow = 'realtime' | '7d' | '30d';

export type AlertSeverity = 'nominal' | 'warning' | 'critical';

export type AcuityLevel = 1 | 2 | 3 | 4;

export type HousekeepingStatus = 'awaiting_clean' | 'cleaning' | 'ready';

export type ErPriorityLevel = 'resuscitation' | 'emergent' | 'urgent';

export type ErRequestStatus = 'waiting_bed' | 'bed_assigned' | 'admitted' | 'referred_out';

export type ReferralStatus = 'coordinating' | 'in_transit' | 'completed';

export type EscalationTriggerType =
  | 'ward_capacity_critical'
  | 'ward_capacity_warning'
  | 'housekeeping_sla_breach'
  | 'er_bed_wait_sla_breach'
  | 'manual_escalation'
  | 'webhook_test';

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

export interface ErBedRequest {
  id: string;
  anonymousPatientToken: string;
  anonymousDoctorToken: string;
  triageLevel: ErPriorityLevel;
  triageLabel: string;
  targetWardCode: string;
  targetWardShortName: string;
  acuityLevel: AcuityLevel;
  diagnosticGroup: string;
  requestedAt: string;
  waitingMinutes: number;
  slaTargetMinutes: number;
  isSlaBreached: boolean;
  status: ErRequestStatus;
  assignedBedCode: string | null;
  referralDestination: string | null;
  referralReason: string | null;
  updatedAt: string;
}

export interface HospitalReferralRecord {
  id: string;
  erRequestId: string | null;
  anonymousPatientToken: string;
  fromUnit: string;
  destinationHospital: string;
  reason: string;
  status: ReferralStatus;
  createdAt: string;
  elapsedMinutes: number;
}

export interface EscalationLogEntry {
  id: string;
  timestamp: string;
  triggerType: EscalationTriggerType;
  severity: 'warning' | 'critical' | 'info';
  title: string;
  detail: string;
  channel: 'webhook_https' | 'in_app_escalation';
  deliveryStatus: 'delivered' | 'logged_in_app' | 'failed';
  httpStatus: number | null;
}

export interface WebhookConfigSummary {
  configured: boolean;
  source: 'env' | 'admin_config' | 'none';
  maskedDestination: string | null;
  hasSigningSecret: boolean;
  totalDelivered: number;
  totalFailed: number;
  lastTriggeredAt: string | null;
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

export interface HosxpConnectionAdminConfig {
  mode: 'live_mysql' | 'hosxp_simulator';
  source: 'env' | 'admin_config' | 'none';
  host: string;
  port: number;
  database: string;
  user: string;
  hasPassword: boolean;
  sslEnabled: boolean;
  syncIntervalSeconds: number;
  queryTimeoutMs: number;
  lastTestStatus: 'untested' | 'connected' | 'failed';
  lastTestedAt: string | null;
  lastTestMessage: string | null;
  lastTestLatencyMs: number | null;
}

export interface SystemOperationsSettings {
  hospitalName: string;
  hospitalCode: string;
  standardCleanSlaMinutes: number;
  isolationCleanSlaMinutes: number;
  erResuscitationSlaMinutes: number;
  erEmergentSlaMinutes: number;
  erUrgentSlaMinutes: number;
  defaultTimeWindow: TimeWindow;
  enableAutoWebhookEscalation: boolean;
}

export interface IpdDashboardSnapshot {
  hospitalName: string;
  hospitalCode: string;
  timeWindow: TimeWindow;
  selectedDoctorToken: string;
  generatedAt: string;
  settings: ThresholdSettings;
  systemSettings: SystemOperationsSettings;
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
    erWaitingCount: number;
    erSlaBreachedCount: number;
    activeReferralsCount: number;
    avgErWaitMinutes: number;
  };
  wards: WardSummary[];
  attendingPhysicians: AttendingPhysicianSummary[];
  trend14d: DailyTrendPoint[];
  hourlyFlow: HourlyFlowPoint[];
  hourlyFlowByWard: Record<string, HourlyFlowPoint[]>;
  losDistribution: LosDistributionBucket[];
  turnoverTasks: BedTurnoverTask[];
  erBedQueue: ErBedRequest[];
  referrals: HospitalReferralRecord[];
  activeAlerts: BedAlertEvent[];
  alertHistory: BedAlertEvent[];
  escalationLogs: EscalationLogEntry[];
  webhookStatus: WebhookConfigSummary;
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
  hosxpConfig: HosxpConnectionAdminConfig;
  systemSettings: SystemOperationsSettings;
  wardConfigs: WardAdminConfig[];
  settings: ThresholdSettings;
  webhookStatus: WebhookConfigSummary;
  backups: BackupRecordMeta[];
  auditLogs: AdminAuditEntry[];
}

