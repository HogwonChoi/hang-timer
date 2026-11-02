'use strict';
// 메인 화면: 루틴 선택·설명, 매달리기 시간, 주간 목표 / 설정 화면 / 기록 백업
const exRowHTML = it => {
  const tags = [
    `<span class="chip">${it.one ? '한손 · 좌/우' : '양손'}</span>`,
    it.reps > 1 ? `<span class="chip chip-accent">×${it.reps}</span>` : '',
  ].join('');
  const time = it.t ? `<small class="ex-time">${timesLabel(itemTimes(it, settings), it.one)}</small>` : '';
  return `<div class="ex-art">${handSVG(it.fingers, it.one ? 'L' : 'both', it.grip)}</div>
    <div class="ex-name">${exName(it)}${time}</div><div class="ex-tags">${tags}</div>`;
};

// 이번 주(월요일 시작) 완료한 운동 횟수
function weekCount() {
  const ws = new Date(); ws.setHours(0, 0, 0, 0);
  ws.setDate(ws.getDate() - ((ws.getDay() + 6) % 7));
  return readLog().filter(l => l.completed && l.ts >= ws).length;
}

function renderSetup() {
  document.querySelectorAll('.stepper').forEach(st => { st.querySelector('output').textContent = settings[st.dataset.key]; });
  document.querySelectorAll('[data-sound]').forEach(b => b.classList.toggle('active', b.dataset.sound === settings.sound));
  document.querySelectorAll('[data-cd]').forEach(b => b.classList.toggle('active', +b.dataset.cd === settings.cd));
  document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('active', (b.dataset.bg === '1') === settings.bgAudio));

  const rt = getRoutine(settings.routine);
  settings.routine = rt.id;
  $('routine-chips').innerHTML = allRoutines().map(r =>
    `<button class="rchip ${r.id === rt.id ? 'active' : ''}" data-rid="${r.id}">${escapeHTML(r.title)}</button>`).join('')
    + '<button class="rchip rchip-add" id="btn-new">+ 새 루틴</button>';
  $('rt-desc').hidden = !rt.desc;
  if (rt.desc) $('rt-desc').innerHTML = `<b class="rt-tag">${rt.tag}</b>${rt.desc}`;
  $('routine-list').innerHTML = rt.items.map(i => `<li>${exRowHTML(i)}</li>`).join('');
  const open = settings.listOpen;
  $('routine-list').hidden = !open;
  $('btn-list').setAttribute('aria-expanded', open);
  $('btn-edit').textContent = rt.builtin ? '복사해서 편집' : '편집';
  $('btn-share').hidden = !!rt.builtin;

  // 모든 동작이 시간 직접 설정이면 메인의 매달리기 시간은 쓰이지 않으므로 숨김
  $('hang-card').hidden = rt.items.every(x => x.t);
  $('rest-hint').textContent = `휴식 ${SET_LEN - settings.hang}초`;
  document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('active', +b.dataset.q === settings.hang));

  const fb = buildSteps(rt.items, settings);
  $('list-summary').textContent = `${rt.items.length}개 동작 · ${fb.totalSets}세트`;
  $('total-line').innerHTML = `총 <b>${fmt(totalSec(fb.steps))}</b> · ${fb.totalSets}세트`;

  $('goal').hidden = !settings.goal;
  if (settings.goal) {
    const n = weekCount();
    $('goal').innerHTML = `<span>이번 주 <b>${n} / ${settings.goal}회</b>${n >= settings.goal ? ' · 목표 달성!' : ''}</span>`
      + `<span class="goal-dots">${Array.from({ length: settings.goal }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</span>`;
  }
}

$('routine-chips').addEventListener('click', e => {
  if (e.target.id === 'btn-new') return openEditor(null);
  const b = e.target.closest('[data-rid]');
  if (!b) return;
  settings.routine = b.dataset.rid; saveSettings(); renderSetup();
});
$('btn-list').addEventListener('click', () => {
  settings.listOpen = !settings.listOpen; saveSettings(); renderSetup();
});
$('btn-edit').addEventListener('click', () => openEditor(getRoutine(settings.routine)));
$('btn-settings').addEventListener('click', () => show('settings'));
$('btn-settings-back').addEventListener('click', () => { renderSetup(); show('setup'); });

document.querySelectorAll('[data-sound]').forEach(b => b.addEventListener('click', () => {
  settings.sound = b.dataset.sound; saveSettings(); renderSetup();
}));
document.querySelectorAll('[data-cd]').forEach(b => b.addEventListener('click', () => {
  settings.cd = +b.dataset.cd; saveSettings(); renderSetup();
}));
document.querySelectorAll('[data-bg]').forEach(b => b.addEventListener('click', () => {
  settings.bgAudio = b.dataset.bg === '1'; saveSettings(); renderSetup();
}));
document.querySelectorAll('.stepper').forEach(st => st.querySelectorAll('button').forEach(b => {
  b.addEventListener('click', () => {
    const k = st.dataset.key;
    const v = settings[k] + (+b.dataset.d) * (+st.dataset.step);
    settings[k] = Math.min(+st.dataset.max, Math.max(+st.dataset.min, v));
    saveSettings(); renderSetup();
  });
}));
$('hang-quick').addEventListener('click', e => {
  const b = e.target.closest('[data-q]');
  if (b) { settings.hang = +b.dataset.q; saveSettings(); renderSetup(); }
});
$('btn-preview').addEventListener('click', preview);

/* ---------- 기록 백업: 루틴·설정·기록을 파일 하나로 ---------- */
const BACKUP_KEYS = [SETTINGS_KEY, LOG_KEY, ROUTINES_KEY];
$('btn-export').addEventListener('click', () => {
  const data = { app: 'hangry', v: 1, at: new Date().toISOString() };
  for (const k of BACKUP_KEYS) data[k] = JSON.parse(localStorage.getItem(k) || 'null');
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `hangry-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  // 아이폰은 공유창(파일에 저장·카톡 등)이 편하고, 안 되면 다운로드
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name }).catch(err => { if (err.name !== 'AbortError') download(); });
  } else download();
});
$('btn-import-file').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); } catch { data = null; }
  if (!data || data.app !== 'hangry' || !Array.isArray(data[LOG_KEY] || [])) { alert('Hangry 백업 파일이 아니에요'); return; }
  const n = (data[LOG_KEY] || []).length;
  if (!confirm(`백업(${n}개 기록)으로 지금 기록·루틴·설정을 바꿀까요? 지금 데이터는 덮어써져요.`)) return;
  for (const k of BACKUP_KEYS) if (data[k] != null) localStorage.setItem(k, JSON.stringify(data[k]));
  location.reload();
});
