export enum RunState {
  DETECTED = 'DETECTED',
  LOCATING = 'LOCATING',
  GENERATING = 'GENERATING',
  VALIDATING = 'VALIDATING',
  REVIEWING = 'REVIEWING',
  APPLIED = 'APPLIED',
  COMMITTED = 'COMMITTED',
  PR_OPENED = 'PR_OPENED',
  FAILED = 'FAILED'
}

export type RunRecord = {
  signature: string;
  errorMessage: string;
  route?: string;
  firstDetectedAt: string;
  status: RunState;
  attempts: number;
  history: Array<{ status: RunState; at: string; note?: string }>;
  locatedFile?: string;
  generatedDiff?: string;
  reviewResult?: any;
  prUrl?: string;
  failureReason?: string;
};
