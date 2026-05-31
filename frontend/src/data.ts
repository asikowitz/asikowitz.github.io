// ── Types ──────────────────────────────────────────────────────────────────────

export interface RawRow {
  user: string;
  date: string;   // ISO date string "YYYY-MM-DD"
  r1: number;
  r2: number;
  r3: number;
  r4: number;
  r5: number;
  final: number;
}

export interface UserStats {
  user: string;
  wins: number;
  played: number;
  avgScore: number;
  lastScore: number | null;
  lastDate: string | null;
  totalScore: number;
}

export interface DailySummary {
  date: string;
  winner: string;
  winScore: number;
  playersCount: number;
}

// ── CSV parsing ───────────────────────────────────────────────────────────────

export function parseCsv(text: string): RawRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map(h => h.trim());
  const idx = (name: string) => headers.indexOf(name);

  const iUser  = idx('user');
  const iDate  = idx('date');
  const iR1    = idx('r1');
  const iR2    = idx('r2');
  const iR3    = idx('r3');
  const iR4    = idx('r4');
  const iR5    = idx('r5');
  const iFinal = idx('final');

  const rows: RawRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 8) continue;
    rows.push({
      user:  cols[iUser].trim(),
      date:  cols[iDate].trim(),
      r1:    Number(cols[iR1]),
      r2:    Number(cols[iR2]),
      r3:    Number(cols[iR3]),
      r4:    Number(cols[iR4]),
      r5:    Number(cols[iR5]),
      final: Number(cols[iFinal]),
    });
  }
  return rows;
}

// ── Aggregation ───────────────────────────────────────────────────────────────

/** Returns one entry per user, sorted by wins desc, then avg desc. */
export function computeUserStats(rows: RawRow[]): UserStats[] {
  // Determine winner per day
  const byDate = new Map<string, RawRow[]>();
  for (const r of rows) {
    const bucket = byDate.get(r.date) ?? [];
    bucket.push(r);
    byDate.set(r.date, bucket);
  }

  const winnerByDate = new Map<string, string>();
  for (const [date, dayRows] of byDate) {
    const best = dayRows.reduce((a, b) => (b.final > a.final ? b : a));
    winnerByDate.set(date, best.user);
  }

  // Aggregate per user
  const statMap = new Map<string, UserStats>();
  for (const r of rows) {
    const s = statMap.get(r.user) ?? {
      user: r.user,
      wins: 0,
      played: 0,
      avgScore: 0,
      lastScore: null,
      lastDate: null,
      totalScore: 0,
    };
    s.played++;
    s.totalScore += r.final;
    if (s.lastDate === null || r.date > s.lastDate) {
      s.lastDate  = r.date;
      s.lastScore = r.final;
    }
    if (winnerByDate.get(r.date) === r.user) s.wins++;
    statMap.set(r.user, s);
  }

  const stats = Array.from(statMap.values()).map(s => ({
    ...s,
    avgScore: s.played > 0 ? Math.round(s.totalScore / s.played) : 0,
  }));

  stats.sort((a, b) => b.wins - a.wins || b.avgScore - a.avgScore);
  return stats;
}

/** Returns per-day cumulative counts of wins and games played per user,
 *  as a time-series array for the chart. */
export interface ChartPoint {
  date: string;
  wins: number;   // total cumulative wins for the leader (top user by final wins)
  played: number; // total cumulative games played (all users)
}

export function computeChartSeries(rows: RawRow[], targetUser?: string): ChartPoint[] {
  const sortedRows = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set(sortedRows.map(r => r.date))].sort();

  // Determine winner per day
  const byDate = new Map<string, RawRow[]>();
  for (const r of sortedRows) {
    const bucket = byDate.get(r.date) ?? [];
    bucket.push(r);
    byDate.set(r.date, bucket);
  }

  const winnerByDate = new Map<string, string>();
  for (const [date, dayRows] of byDate) {
    const best = dayRows.reduce((a, b) => (b.final > a.final ? b : a));
    winnerByDate.set(date, best.user);
  }

  // Decide which user's win line to draw: the one with most total wins (or explicit targetUser)
  const userStats = computeUserStats(rows);
  const user = targetUser ?? userStats[0]?.user ?? '';

  let cumWins   = 0;
  let cumPlayed = 0;
  return dates.map(date => {
    const dayRows = byDate.get(date) ?? [];
    if (winnerByDate.get(date) === user) cumWins++;
    cumPlayed += dayRows.length;
    return { date, wins: cumWins, played: cumPlayed };
  });
}

/** Returns today's scores (or the most recent day's), sorted by final desc. */
export function getTodayScores(rows: RawRow[]): RawRow[] {
  if (rows.length === 0) return [];
  const maxDate = rows.reduce((a, b) => (b.date > a ? b.date : a), '');
  return rows
    .filter(r => r.date === maxDate)
    .sort((a, b) => b.final - a.final);
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
