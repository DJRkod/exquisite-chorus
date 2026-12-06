// Daily per-account limits, as GET /api/limits/publish reports them.

/** How much of a daily limit is left for the signed-in account. */
export interface DailyAllowanceDto {
  limit: number
  remaining: number
  /** When nothing is left: what the limit is and when it frees up. Otherwise null. */
  message: string | null
}
