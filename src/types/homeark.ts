export type DatapadTheme = 'data' | 'imperial' | 'scout';

export type HudDisplayMode = 'windowed' | 'fullscreen' | 'overlay' | 'ambient';

export type HudSection =
  | 'command'
  | 'intelligence'
  | 'howl'
  | 'knowledge'
  | 'services'
  | 'security'
  | 'setup';

export type ProbeStatus =
  | 'unverified'
  | 'probing'
  | 'online'
  | 'auth_required'
  | 'server_error'
  | 'timeout'
  | 'tls_error'
  | 'unreachable'
  | 'blocked';

export type ServiceCategory =
  | 'core'
  | 'intelligence'
  | 'communications'
  | 'knowledge'
  | 'storage'
  | 'security'
  | 'operations'
  | 'family';

export interface HomeArkService {
  id: string;
  name: string;
  category: ServiceCategory;
  url: string;
  localRef: string;
  description: string;
  embedPolicy: 'isolated-launch' | 'embedded-howl' | 'native-local' | 'vault-restricted';
  probeable: boolean;
  status: ProbeStatus;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string | null;
  errorCode: string | null;
  detail: string;
}

export type ArkProfile = 'assistant' | 'reasoning' | 'expert';
export type ArkOwnerMode = 'chat' | 'wiki' | 'kit' | 'water';

export interface ArkProfileConfig {
  assistantModel: string;
  reasoningModel: string;
  expertModel: string;
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  persona: 'ark' | 'nova';
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  profile?: ArkProfile;
  mode?: ArkOwnerMode;
  model?: string;
  sourceTitle?: string;
  sourceLocalId?: string;
  sources?: CitationSource[];
  emergencyPrecedence?: boolean;
  approvedTransferSummary?: string;
  error?: boolean;
}

export interface VoiceConfig {
  wakeWordEnabled: boolean;
  wakePhrase: string;
  micKillSwitch: boolean;
  autoSpeakReplies: boolean;
  arkVoiceId: number;
  trialRecognizer: 'listen' | 'whisper';
  preferredArkVoiceUri: string;
  preferredNovaVoiceUri: string;
  speechRate: number;
}

export interface NovaBudgetConfig {
  dailyRequestLimit: number;
  requestsToday: number;
  lastResetDate: string;
  estimatedCharsToday: number;
  webSearchEnabled: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: 'Operator' | 'A.R.K.' | 'N.O.V.A.' | 'Policy Engine';
  actionId: string;
  summary: string;
  outcome: 'allowed' | 'confirmed' | 'denied' | 'blocked' | 'rollback';
  target?: string;
}

export interface ConfigCheckpoint {
  id: string;
  label: string;
  createdAt: string;
  theme: DatapadTheme;
  cloudIsolationEngaged: boolean;
  arkVoiceId: number;
  serviceUrls: Record<string, string>;
}

export interface HowlVerificationItem {
  id: string;
  label: string;
  deviceScope: string;
  status: 'verified' | 'pending' | 'failed';
  notes: string;
  updatedAt: string;
}

export interface VerificationGate {
  id: string;
  title: string;
  category: 'connectivity' | 'security' | 'voice' | 'services' | 'recovery';
  status: 'unverified' | 'passed' | 'blocked';
  evidence: string;
}

export interface SystemRuntimeStatus {
  service: string;
  version?: string;
  timestamp: string;
  runtime: {
    nodeVersion: string;
    platform: string;
    arch: string;
    uptimeSeconds: number;
    hostname: string;
    isWindowsWorkstation: boolean;
    isDesktopMode: boolean;
  };
  capabilities: {
    novaGeminiConfigured: boolean;
    ownerBridgeAvailable: boolean;
    voiceAvailable: boolean;
    driveHAvailable: boolean;
    allowlistedActionsCount: number;
    shellExecutionDisabled: boolean;
    probeableServiceIds: string[];
  };
}

export interface HostMetricsSnapshot {
  cpu: number;
  gpu: number | null;
  ram: number;
  disk: number;
  checkedAt: string;
}

export interface ProbeProgressState {
  running: boolean;
  total: number;
  completed: number;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface HomeArkConfigState {
  theme: DatapadTheme;
  displayMode: HudDisplayMode;
  homeArkLanIp: string;
  tailscaleIp: string;
  tailscaleHost: string;
  windowsStorageDrive: string;
  gpuHardwareLabel: string;
  arkActiveProfile: ArkProfile;
  arkProfiles: ArkProfileConfig;
  cloudIsolationEngaged: boolean;
  novaExplicitlyAuthorized: boolean;
  novaBudget: NovaBudgetConfig;
  voice: VoiceConfig;
  howlMicLockActive: boolean;
  setupCompleted: boolean;
  services: HomeArkService[];
  howlVerification: HowlVerificationItem[];
  verificationGates: VerificationGate[];
}

export interface Win32DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  primary: boolean;
}

export interface HomeArkWin32Bridge {
  platform: string;
  arch: string;
  isWin32Desktop: boolean;
  windowControl: (
    action: 'minimize' | 'maximize' | 'close' | 'windowed' | 'fullscreen' | 'overlay' | 'ambient'
  ) => Promise<{ok: boolean; error?: string}>;
  openVoiceComparison?: () => Promise<{ok: boolean; error?: string}>;
  openDriveH: () => Promise<{ok: boolean; error: string | null}>;
  getDisplays: () => Promise<Win32DisplayInfo[]>;
  getAutoStart: () => Promise<{openAtLogin: boolean}>;
  setAutoStart: (enabled: boolean) => Promise<{openAtLogin: boolean}>;
}

declare global {
  interface Window {
    homearkWin32?: HomeArkWin32Bridge;
  }
}
