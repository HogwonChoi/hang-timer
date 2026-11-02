'use strict';
// 기록: 목록, 그래프(주별·루틴별·홀드별·맥스행 테스트), 상세(메모 수정·삭제)
const logType = l => l.type || 'fb'; // type 없는 예전 기록은 핑거보드 (예전 ILV 기록은 ilv)
const logTitle = l => l.title ?? (l.routine === 2 ? '마무리' : '웜업'); // 이전 버전 기록은 루틴 번호만 있음
const isTest = l => l.rid === 'test';
// 그립별 중량(weights) 또는 예전 단일 중량(weight)을 칩 문구로
const weightChips = l => (l.weights
  ? Object.entries(l.weights).filter(([, w]) => w).map(([g, w]) => `${g} ${weightLabel(w)}`)
  : l.weight ? [weightLabel(l.weight)] : []);
const maxWeight = l => (l.weights ? Math.max(...Object.values(l.weights)) : l.weight || 0);

function logLine(l, time) {
  return logDetail(l, time) + (l.memo ? `<small class="log-memo">“${escapeHTML(l.memo)}”</small>` : '');
}
function logDetail(l, time) {
  const base = `${time} · ${l.sets}/${l.total}세트 · ${fmt(l.sec)}`;
  const chips = [];
  if (l.mm) chips.push(`${BOARDS[l.board]} · ${l.mm}mm`);
  chips.push(...weightChips(l));
  const chipHTML = `<span class="log-chips">${chips.map(c => `<span class="chip">${escapeHTML(c)}</span>`).join('')}</span>`;
  if (logType(l) === 'ilv') return `<small>${base} · 유지 ${l.holdSec}s · 턱걸이 ${l.pullSec}s</small>${chipHTML}`;
  return `<small>${base}</small>${chipHTML}`;
}

function renderHistory() {
  const log = readLog();
  const now = new Date();
  const weekStart = new Date(now); weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7)); // 월요일 시작
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const done = log.filter(l => l.completed);
  $('h-week').textContent = done.filter(l => l.ts >= weekStart).length;
  $('h-month').textContent = done.filter(l => l.ts >= monthStart).length;
  $('h-all').textContent = done.length;
  $('charts').innerHTML = done.length ? chartsHTML(done, weekStart) : '';

  if (!log.length) { $('log-list').innerHTML = '<p class="empty">아직 기록이 없어요</p>'; return; }
  let html = '', lastDay = '';
  for (const l of log) {
    const d = new Date(l.ts);
    const day = d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
    if (day !== lastDay) { html += `<div class="log-day">${day}</div>`; lastDay = day; }
    const time = d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
    html += `<button class="log-item" data-ts="${l.ts}"><div class="log-main"><b>${escapeHTML(logTitle(l))}</b>${logLine(l, time)}</div>
      <span class="chip ${l.completed ? 'badge-ok' : 'badge-stop'}">${l.completed ? '완료' : '중단'}</span></button>`;
  }
  $('log-list').innerHTML = html;
}

/* ---------- 기록 상세: 메모 수정 / 기록 삭제 ---------- */
let openLog = null; // { ts }

function renderLogModal() {
  const l = readLog().find(x => x.ts === openLog.ts);
  const d = new Date(l.ts);
  $('lm-kind').textContent = logType(l) === 'ilv' ? 'ILV' : isTest(l) ? 'Test' : 'Fingerboard';
  $('lm-title').textContent = logTitle(l);
  $('lm-meta').innerHTML = `${d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })} `
    + `${d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}<br>${l.sets}/${l.total}세트 · ${fmt(l.sec)}`
    + (l.mm ? ` · ${BOARDS[l.board]} ${l.mm}mm` : '')
    + weightChips(l).map(c => `<br>${escapeHTML(c)}`).join('');
}

$('log-list').addEventListener('click', e => {
  const b = e.target.closest('[data-ts]');
  if (!b) return;
  const l = readLog().find(x => x.ts === +b.dataset.ts);
  if (!l) return;
  openLog = { ts: l.ts };
  $('lm-memo').value = l.memo || '';
  renderLogModal();
  $('log-modal').hidden = false;
});
const closeLogModal = () => { $('log-modal').hidden = true; openLog = null; renderHistory(); };
$('lm-close').addEventListener('click', closeLogModal);
$('lm-save').addEventListener('click', () => {
  const log = readLog();
  const l = log.find(x => x.ts === openLog.ts);
  const memo = $('lm-memo').value.trim();
  if (memo) l.memo = memo; else delete l.memo;
  writeLog(log);
  closeLogModal();
});
$('lm-del').addEventListener('click', () => {
  if (!confirm('이 기록을 삭제할까요?')) return;
  writeLog(readLog().filter(x => x.ts !== openLog.ts));
  closeLogModal();
});

// 완료한 운동만 집계: 최근 8주 주별 횟수 + 맥스행 테스트 추이 + 루틴별·홀드별 횟수
function chartsHTML(done, weekStart) {
  const WEEK = 7 * 86400000;
  const weeks = Array.from({ length: 8 }, (_, k) => {
    const start = weekStart.getTime() - (7 - k) * WEEK;
    const n = done.filter(l => l.ts >= start && l.ts < start + WEEK).length;
    const d = new Date(start);
    return { label: `${d.getMonth() + 1}/${d.getDate()}`, n, now: k === 7 };
  });
  const maxW = Math.max(1, ...weeks.map(w => w.n));
  const weekBars = weeks.map(w => `
    <div class="vbar ${w.now ? 'now' : ''}"><span class="vbar-n">${w.n || ''}</span>
      <i style="height:${(w.n / maxW) * 100}%"></i><span class="vbar-l">${w.now ? '이번 주' : w.label}</span></div>`).join('');

  const tally = keysOf => {
    const m = new Map();
    for (const l of done) for (const k of [].concat(keysOf(l) || [])) m.set(k, (m.get(k) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const hbars = rows => {
    const max = Math.max(1, ...rows.map(r => r[1]));
    return rows.map(([k, n]) => `<div class="hbar"><span class="hbar-k">${escapeHTML(k)}</span>
      <span class="hbar-track"><i style="width:${(n / max) * 100}%"></i></span><b>${n}회</b></div>`).join('');
  };
  const card = (label, rows, empty) => `<section class="card chart"><div class="label">${label}</div>
    ${rows.length ? hbars(rows) : `<p class="chart-empty">${empty}</p>`}</section>`;

  const detail = weightTrendHTML(done.filter(isTest))
    + card('루틴별 횟수', tally(logTitle), '')
    + card('홀드별 횟수', tally(l => (l.mm ? `${BOARDS[l.board]} ${l.mm}mm` : null)), '운동을 마치고 홀드를 고르면 여기에 쌓여요');

  return `<section class="card chart"><div class="label">주별 운동 횟수</div><div class="vbars">${weekBars}</div></section>${detail}`;
}

$('btn-history').addEventListener('click', () => { renderHistory(); show('history'); });
$('btn-back').addEventListener('click', () => { renderSetup(); show('setup'); });
$('btn-clear').addEventListener('click', () => {
  if (confirm('기록을 모두 삭제할까요?')) { localStorage.removeItem(LOG_KEY); renderHistory(); }
});

// 맥스행 테스트 최대 중량 변화: 최근 12번을 날짜순 꺾은선으로
function weightTrendHTML(tests) {
  const label = '맥스행 테스트 · 10초 최대 추가 중량';
  if (tests.length < 2) return `<section class="card chart"><div class="label">${label}</div><p class="chart-empty">`
    + `'Max Hang Test' 루틴을 2번 이상 하면 변화가 그려져요${tests.length ? ` (지금 ${weightLabel(maxWeight(tests[0]))})` : ''}</p></section>`;
  const pts = tests.slice(0, 12).reverse().map(l => ({ w: maxWeight(l), d: new Date(l.ts) }));
  const W = 320, H = 130, PX = 22, PT = 22, PB = 26;
  const ws = pts.map(p => p.w);
  let lo = Math.min(...ws), hi = Math.max(...ws);
  if (hi - lo < 5) { const mid = (hi + lo) / 2; lo = mid - 2.5; hi = mid + 2.5; } // 변화가 작아도 납작하지 않게
  const x = i => PX + (i * (W - PX * 2)) / (pts.length - 1);
  const y = w => PT + ((hi - w) * (H - PT - PB)) / (hi - lo);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.w).toFixed(1)}`).join(' ');
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.w).toFixed(1)}" r="4" fill="var(--hang)" stroke="none"/>`
    + `<text x="${x(i).toFixed(1)}" y="${(y(p.w) - 9).toFixed(1)}" text-anchor="middle" class="wt-v">${p.w > 0 ? '+' : ''}${p.w}</text>`
    + `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="wt-d">${p.d.getMonth() + 1}/${p.d.getDate()}</text>`).join('');
  return `<section class="card chart"><div class="label">${label} (kg)</div>
    <svg class="wt-chart" viewBox="0 0 ${W} ${H}"><polyline points="${line}" fill="none" stroke="var(--hang)" stroke-width="2.5"/>${dots}</svg></section>`;
}
