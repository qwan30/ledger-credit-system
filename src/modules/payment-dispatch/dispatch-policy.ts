export function canRepeatUncertainSubmission(
  firstSendAt: Date | null,
  now: Date,
  retryWindowMs: number
): boolean {
  if (!firstSendAt) return false;
  const elapsed = now.getTime() - firstSendAt.getTime();
  return elapsed >= 0 && elapsed < retryWindowMs;
}
