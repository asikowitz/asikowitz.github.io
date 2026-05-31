import './style.css';
import {
  parseCsv,
  computeUserStats,
  computeChartSeries,
  getTodayScores,
  formatDate,
  type RawRow,
  type UserStats,
} from './data';
import { renderChart } from './chart';

// ── Config ─────────────────────────────────────────────────────────────────────
const BUCKET_URL =
  'https://storage.googleapis.com/f53de163362949f6/maptap_scores.csv';

const REFRESH_MS = 5 * 60 * 1000; // auto-refresh every 5 minutes

// ── App state ──────────────────────────────────────────────────────────────────
let allRows: RawRow[] = [];
let stats: UserStats[] = [];
let selectedUser: string | null = null;

// ── DOM ────────────────────────────────────────────────────────────────────────
function mount() {
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <header class="site-header">
      <h1 class="site-title">Map<span>Tap</span> Leaderboard</h1>
      <div class="site-meta">
        <div id="last-updated">Loading…</div>
        <div>gs://f53de163362949f6</div>
      </div>
    </header>

    <div class="status-bar">
      <div class="status-dot spin" id="status-dot"></div>
      <span id="status-text">Fetching scores…</span>
    </div>

    <div id="error-area"></div>

    <section class="section" id="today-section">
      <div class="section-label">Most Recent Day</div>
      <div id="today-content"><div class="empty-state">Loading…</div></div>
    </section>

    <section class="section" id="leaderboard-section">
      <div class="section-label">All-Time Standings</div>
      <div class="leaderboard-wrap">
        <table class="leaderboard">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th class="num">Wins</th>
              <th class="num">Played</th>
              <th>Avg Score</th>
              <th class="num">Last Score</th>
            </tr>
          </thead>
          <tbody id="leaderboard-body">
            <tr><td colspan="6"><div class="empty-state">Loading…</div></td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" id="chart-section">
      <div class="section-label">Wins vs. Games Played Over Time</div>
      <div class="chart-legend" id="chart-legend"></div>
      <div class="chart-container" id="chart-container"></div>
    </section>
  `;
}

// ── Render helpers ─────────────────────────────────────────────────────────────

function renderToday(rows: RawRow[]) {
  const todayRows = getTodayScores(rows);
  const el = document.getElementById('today-content')!;

  if (todayRows.length === 0) {
    el.innerHTML = '<div class="empty-state">No scores recorded yet</div>';
    return;
  }

  const date = todayRows[0].date;
  const maxFinal = Math.max(...todayRows.map(r => r.final));

  el.innerHTML = `
    <div style="font-size:0.75rem;color:var(--grey);margin-bottom:0.75rem;">
      ${formatDate(date)}
    </div>
    <div class="today-strip">
      ${todayRows.map((r, i) => {
        const isWinner = r.final === maxFinal && i === 0;
        const rounds = [r.r1, r.r2, r.r3, r.r4, r.r5];
        return `
          <div class="today-card">
            ${isWinner ? '<span class="winner-crown">🏆</span>' : ''}
            <div class="card-name">${escHtml(r.user)}</div>
            <div class="card-final">${r.final}</div>
            <div class="card-rounds">
              ${rounds.map(v => `
                <span class="round-pip${v === 100 ? ' perfect' : ''}">
                  ${v}
                </span>
              `).join('')}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderLeaderboard(statsArr: UserStats[]) {
  const body = document.getElementById('leaderboard-body')!;
  const maxAvg = Math.max(...statsArr.map(s => s.avgScore), 1);

  if (statsArr.length === 0) {
    body.innerHTML = '<tr><td colspan="6"><div class="empty-state">No data</div></td></tr>';
    return;
  }

  body.innerHTML = statsArr.map((s, i) => {
    const rankClass = i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : '';
    const barPct = Math.round((s.avgScore / maxAvg) * 100);
    const isSelected = selectedUser === s.user;
    return `
      <tr
        data-user="${escHtml(s.user)}"
        class="${isSelected ? 'selected-row' : ''}"
        style="cursor:pointer"
      >
        <td class="rank-cell ${rankClass}">${i + 1}</td>
        <td class="username-cell">${escHtml(s.user)}</td>
        <td class="num">
          <span class="win-badge">${s.wins}</span>
        </td>
        <td class="num played-cell">${s.played}</td>
        <td>
          <div class="avg-wrap">
            <div class="avg-bar-track">
              <div class="avg-bar-fill" style="width:${barPct}%"></div>
            </div>
            <span class="avg-num">${s.avgScore}</span>
          </div>
        </td>
        <td class="num last-score-cell">
          ${s.lastScore !== null
            ? `${s.lastScore} <span style="color:var(--rule);font-size:0.7rem">${s.lastDate ?? ''}</span>`
            : '—'}
        </td>
      </tr>
    `;
  }).join('');

  // Row click → update chart to show that user's wins
  body.querySelectorAll<HTMLTableRowElement>('tr[data-user]').forEach(row => {
    row.addEventListener('click', () => {
      const user = row.dataset.user ?? null;
      if (selectedUser === user) {
        selectedUser = null; // deselect
      } else {
        selectedUser = user;
      }
      // Re-render leaderboard to update highlight
      renderLeaderboard(statsArr);
      renderLineChart();
    });
  });

  // Highlight selected
  if (selectedUser) {
    body.querySelectorAll<HTMLTableRowElement>('tr[data-user]').forEach(row => {
      row.style.background =
        row.dataset.user === selectedUser ? 'var(--cream)' : '';
    });
  }
}

function renderLineChart() {
  const container = document.getElementById('chart-container')!;
  const legendEl  = document.getElementById('chart-legend')!;

  const user = selectedUser ?? stats[0]?.user ?? '';
  const series = computeChartSeries(allRows, user);

  legendEl.innerHTML = `
    <div class="legend-item">
      <div class="legend-swatch" style="background:var(--teal)"></div>
      ${escHtml(user)} cumulative wins
    </div>
    <div class="legend-item">
      <div class="legend-swatch" style="background:var(--gold)"></div>
      Total games played (all users)
    </div>
    ${selectedUser ? `<div style="font-size:0.72rem;color:var(--grey);align-self:center">
      (click row again to deselect)
    </div>` : ''}
  `;

  renderChart({ container, data: series, userLabel: user });
}

// ── Fetch & wire up ────────────────────────────────────────────────────────────

async function fetchAndRender() {
  const dot  = document.getElementById('status-dot')!;
  const text = document.getElementById('status-text')!;
  const errArea = document.getElementById('error-area')!;

  dot.className  = 'status-dot spin';
  text.textContent = 'Fetching scores…';
  errArea.innerHTML = '';

  try {
    const res = await fetch(`${BUCKET_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const csv = await res.text();

    allRows = parseCsv(csv);
    stats   = computeUserStats(allRows);

    renderToday(allRows);
    renderLeaderboard(stats);
    renderLineChart();

    dot.className    = 'status-dot ok';
    text.textContent = `${allRows.length} scores loaded`;

    const upd = document.getElementById('last-updated')!;
    upd.textContent = `Updated ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    dot.className    = 'status-dot err';
    text.textContent = 'Failed to load scores';
    errArea.innerHTML = `
      <div class="error-box">
        <strong>Could not fetch scores:</strong> ${escHtml(String(err))}<br/>
        <small>Make sure the GCS object is public and CORS is configured for your GitHub Pages domain.</small>
      </div>
    `;
    console.error(err);
  }
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Boot ───────────────────────────────────────────────────────────────────────
mount();
fetchAndRender();

// Auto-refresh
setInterval(fetchAndRender, REFRESH_MS);

// Re-render chart on window resize
let resizeTimer: ReturnType<typeof setTimeout>;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (allRows.length > 0) renderLineChart();
  }, 200);
});
