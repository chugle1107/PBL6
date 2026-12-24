/** Shapes of the admin APIs (AdminDashboardResponse, UserResponse, AdminAnalysisResponse). */

export interface DashboardMetrics {
  totalUsers: number;
  activeUsers: number;
  lockedUsers: number;
  totalMatches: number;
  publishedMatches: number;
  analyzedMatches: number;
  /** analyzedMatches without the matches of test accounts. */
  analyzedMatchesOfRealUsers: number;
  draftMatches: number;
  deletedMatches: number;
  totalAiAnalyses: number;
  completedAiAnalyses: number;
  failedAiAnalyses: number;
  /** Matches whose latest analysis failed; failedAiAnalyses also counts runs replaced since. */
  failedCurrentAnalyses: number;
  processingAiAnalyses: number;
  aiSuccessRate: number;
  matchStatusBreakdown?: Record<string, number>;
  aiStatusBreakdown?: Record<string, number>;
  /** Scouting reports open to anyone with the link. */
  sharedReports?: number;
  /** Match notes open to anyone with the link. */
  sharedNotes?: number;
  highlightReels?: number;
}

/** A scouting report anyone with its link can open (AdminSharedReportResponse). */
export interface AdminSharedReport {
  id: number;
  title: string;
  opponentName: string;
  ownPlayerName: string | null;
  ownerEmail: string;
  ownerName: string | null;
  shareToken: string;
  updatedAt: string;
}

/** One user's notes on a match, open to anyone with the link (AdminSharedNotesResponse). */
export interface AdminSharedNotes {
  id: number;
  matchId: number;
  playerAName: string;
  playerBName: string;
  authorEmail: string;
  authorName: string | null;
  shareToken: string;
  createdAt: string;
}

/** A highlight reel of any user (HighlightReelResponse plus ownerEmail). */
export interface AdminHighlight {
  id: number;
  matchId: number;
  playerAName: string;
  playerBName: string;
  title: string;
  status: 'QUEUED' | 'RENDERING' | 'COMPLETED' | 'FAILED' | string;
  progressPercent: number;
  clipCount: number;
  durationSeconds: number | null;
  fileSize: number | null;
  errorMessage: string | null;
  videoUrl: string | null;
  ownerEmail: string;
  createdAt: string;
  completedAt: string | null;
}

export interface UserAccount {
  id: number;
  email: string;
  role: 'ROLE_USER' | 'ROLE_ADMIN' | string;
  /** The role's display name, e.g. "Kiểm duyệt viên". */
  roleName?: string;
  /** What the role allows: names from the permission catalog. */
  permissions?: string[];
  fullName: string;
  avatarUrl?: string | null;
  age?: number | null;
  gender?: string | null;
  badmintonLevel?: string | null;
  status: 'ACTIVE' | 'LOCKED' | string;
  createdAt: string;
}

export interface AdminAnalysis {
  id: number;
  matchId: number | null;
  matchTitle: string | null;
  playerAName: string | null;
  playerBName: string | null;
  ownerEmail: string | null;
  videoId: number | null;
  status: string;
  modelName: string | null;
  modelVersion: string | null;
  progressPercent: number;
  currentStage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  isCurrent: boolean;
  createdAt: string;
}

/** Whether analyses can run right now (SystemHealthResponse). */
export interface QueueState {
  name: string;
  messages: number;
  consumers: number;
}

export interface SystemHealth {
  brokerReachable: boolean;
  brokerError: string | null;
  aiQueue: QueueState | null;
  mediaQueue: QueueState | null;
  runningAnalyses: number;
  queuedAnalyses: number;
  oldestQueuedAt: string | null;
  lastWorkerActivityAt: string | null;
  medianAnalysisSeconds: number | null;
  medianSecondsPerVideoMinute: number | null;
  timedAnalyses: number;
  storage: {
    uploadedVideos: number;
    uploadedVideoBytes: number;
    youtubeVideos: number;
    highlightReels: number;
    highlightBytes: number;
  };
  checkedAt: string;
}

/** One Vietnamese day of activity (AdminTrendsResponse.Day). */
export interface TrendDay {
  date: string;
  newUsers: number;
  newMatches: number;
  completedAnalyses: number;
  failedAnalyses: number;
  coachQuestions: number;
}

export interface AdminTrends {
  days: number;
  timeZone: string;
  series: TrendDay[];
}

/** One line of the admin log (AdminAuditEntryResponse). */
export interface AuditEntry {
  id: number;
  adminEmail: string;
  action: string;
  targetType: 'MATCH' | 'USER' | 'ANALYSIS' | 'REPORT' | 'HIGHLIGHT' | string;
  targetId: number | null;
  targetLabel: string | null;
  detail: string | null;
  createdAt: string;
}

export interface UserOverview {
  user: UserAccount;
  matches: number;
  publishedMatches: number;
  completedAnalyses: number;
  failedAnalyses: number;
  highlightReels: number;
  sharedReports: number;
  coachQuestions: number;
  lastActiveAt: string | null;
  recentMatches: import('./match').Match[];
  adminHistory: AuditEntry[];
}

export interface MatchActivity {
  analyses: AdminAnalysis[];
  adminHistory: AuditEntry[];
}

/** One switch in the permission list. requires is turned on with it. */
export interface PermissionInfo {
  code: string;
  group: 'USER' | 'ADMIN' | string;
  label: string;
  description: string;
  requires: string | null;
}

/** A role. editable is false for ROLE_ADMIN, which always has every permission. */
export interface RoleInfo {
  code: string;
  name: string;
  description: string | null;
  builtIn: boolean;
  editable: boolean;
  permissions: string[];
  userCount: number;
}
