'use strict';
// 타이머 엔진, 화면 꺼짐 대응(운동 전체를 오디오로 녹음해 재생), 완료 화면(그립별 중량·홀드·메모)
const RING = 2 * Math.PI * 90;
const countEl = $('count');
const ringEl = $('ring');
let run = null; // end: WAV 사용 시 미디어 시각(ms), 실시간 모드에서는 performance.now() 기준
const ACTIVE = t => t === 'hang';

// 설치된 v8 워커는 HTML만 구 캐시에서 가져올 수 있다. 새 UI가 없어도 복구 가능한 화면을 만든다.
function ensureAudioControls() {
  const screen = $('run');
  const add = (parent, tag, id, text, className) => {
    if ($(id)) return $(id);
    const element = document.createElement(tag);
    element.id = id; element.textContent = text; element.className = className;
    parent.append(element);
    return element;
  };
  add(screen, 'button', 'btn-audio-recover', '소리 테스트 / 다시 켜기', 'text-btn');
  add(screen, 'p', 'run-audio-status', '', 'screen-tip').setAttribute('role', 'status');
  if (!$('audio-modal')) {
    const modal = add(screen, 'div', 'audio-modal', '', 'modal');
    modal.hidden = true;
    const card = document.createElement('div'); card.className = 'modal-card'; modal.append(card);
    add(card, 'b', 'audio-title', '운동 소리 준비', '');
    add(card, 'p', 'audio-message', '', '').setAttribute('role', 'status');
    add(card, 'button', 'btn-audio-start', '소리 준비 중', 'btn-pause');
    add(card, 'button', 'btn-audio-cancel', '취소', 'text-btn');
  }
  const silent = add($('btn-audio-start').parentElement, 'button', 'btn-audio-silent', '소리 없이 화면으로 시작', 'btn-ghost');
  $('btn-audio-cancel').before(silent);
  $('audio-message').style.wordBreak = 'keep-all';
  silent.hidden = true;
}
ensureAudioControls();

function start() {
  if (run) return;
  bgEl.pause();
  bgReady = false;
  liveMuted = false;
  clearSounds();
  unlockAudio().catch(err => console.warn('오디오 준비', err));
  lockScreen();
  const rt = getRoutine(settings.routine);
  const built = buildSteps(rt.items, settings);
  let acc = 0;
  const offs = built.steps.map(s => { const o = acc; acc += s.dur; return o; }); // 각 단계 시작 시각(초)
  run = { ...built, offs, i: -1, paused: true, preparing: true, audio: false, elapsed: 0,
    startedAt: null, setsDone: 0, cfg: { ...settings }, title: rt.title, rt, operation: 0 };
  $('run-routine').textContent = rt.title;
  show('run');
  enterStep(0, performance.now());
  $('run-audio-status').textContent = '';
  $('audio-modal').hidden = false;
  $('audio-message').textContent = '소리를 준비하고 있어요. 아직 매달리지 마세요.';
  $('btn-audio-start').disabled = true;
  $('btn-audio-start').textContent = '소리 준비 중';
  $('btn-audio-silent').hidden = true;
  if (settings.bgAudio) startBgAudio();
  else audioPrepared('화면을 켜 두고 사용해주세요. 실시간 소리로 시작합니다.');
}

function audioPrepared(message) {
  $('audio-message').textContent = message;
  $('btn-audio-start').disabled = false;
  $('btn-audio-start').textContent = '준비 완료 · 시작';
}

function enterStep(i, at) {
  const st = run.steps[i];
  run.i = i;
  run.end = at + st.dur * 1000;
  run.lastSec = st.dur;
  run.lastTick = performance.now();
  countEl.textContent = st.dur;
  countEl.classList.remove('last');
  document.body.dataset.phase = st.type === 'off' ? 'rest' : st.type;
  $('screen-tip').hidden = st.type !== 'prep';
  renderStep();
}

function renderStep() {
  const { steps, i, totalSets } = run;
  const st = steps[i];
  // 휴식/준비 중에는 다음 매달리기 그립을 미리 보여줌
  const focus = st.type === 'hang' ? st : steps.slice(i + 1).find(s => s.type === 'hang') || st;
  $('phase').textContent = PHASE_LABEL[st.type];
  $('run-count').textContent = `세트 ${Math.max(focus.set, 1)} / ${totalSets}`;
  $('grip-art').innerHTML = handSVG(focus.fingers, focus.side, focus.grip);
  $('grip-tag').textContent = st.type === 'hang' ? '지금' : '다음';
  $('grip-hands').textContent = SIDE_LABEL[focus.side] + (focus.reps > 1 ? ` · ${focus.rep}/${focus.reps}` : '')
    + (focus.hn > 1 ? ` · ${focus.hk}/${focus.hn}번` : '');
  $('grip-name').textContent = exName(focus);
  $('grip-sub').textContent = exSub(focus);

  const nextHang = steps.slice(i + 1).find(s => s.type === 'hang' && s !== focus);
  const after = steps.slice(steps.indexOf(focus) + 1).find(s => s.type === 'hang');
  if (st.type === 'hang') {
    const nx = steps[i + 1];
    $('next').textContent = !nx ? '마지막 세트!'
      : nx.type === 'off' ? `다음 · ${nx.dur}초 쉬고 ${nx.hk}/${nx.hn}번째`
      : nx.type === 'switch' ? `다음 · 손 바꾸기 ${nx.dur}초 → 오른손`
      : nx.type === 'hang' ? `다음 · 바로 ${SIDE_LABEL[nx.side]} ${exName(nx)}`
      : `다음 · 휴식 ${fmtRest(nx.dur)} → ${nextHang ? exName(nextHang) : ''}`;
  } else {
    $('next').textContent = after ? `그다음 · ${SIDE_LABEL[after.side]} ${exName(after)}` : '이번이 마지막 세트';
  }
  $('progress-bar').style.width = `${(run.setsDone / totalSets) * 100}%`;
}

// 단계가 바뀔 때 나는 소리 (실시간 재생용. 녹음 오디오도 같은 규칙으로 만든다)
function transitionSfx(st, nx, t, c) {
  if (!nx) { SFX.done(t, c); return; }
  if (ACTIVE(st.type)) SFX.stop(t, c);  // 매달리기 끝 "뚜우~"
  if (ACTIVE(nx.type)) SFX.go(t, c);    // 매달리기 시작 "띠이~"
}

function tick() {
  if (!run || run.paused) return;
  const wall = performance.now();
  const now = run.audio ? bgEl.currentTime * 1000 : wall;
  if (run.audio && bgEl.currentTime >= totalSec(run.steps)) {
    run.setsDone = run.totalSets;
    return finish(true);
  }
  if (run.audio && (bgEl.paused || bgEl.error)) return interrupted();
  if (run.audio) {
    if (bgEl.currentTime !== run.lastMedia) { run.lastMedia = bgEl.currentTime; run.mediaAt = wall; }
    else if (wall - run.mediaAt > 2000) return interrupted();
  }
  // 실시간 모드에서 화면 코드가 오래 멈췄으면 운동도 안전하게 멈춘다.
  if (!run.audio && run.lastTick && wall - run.lastTick > 3000) {
    run.end += wall - run.lastTick;
    run.lastTick = wall;
    return interrupted();
  }
  run.lastTick = wall;
  while (now >= run.end) {
    const st = run.steps[run.i];
    if (st.countsSet) run.setsDone++;
    const nextI = run.i + 1;
    if (nextI >= run.steps.length) return finish(true);
    const nx = run.steps[nextI];
    if (now - run.end <= 1000) {
      if (!run.silent) transitionSfx(st, nx, 0);
      if (ACTIVE(st.type)) vibrate(500);
      if (ACTIVE(nx.type)) vibrate(250);
    }
    enterStep(nextI, run.end);
  }
  const remain = (run.end - now) / 1000;
  const sec = Math.ceil(remain);
  const st = run.steps[run.i];
  const cdOn = sec <= settings.cd;
  setLight(lightFor(sec));
  // 숫자·소리는 초가 바뀔 때만 갱신, 링은 매 프레임 부드럽게
  if (sec !== run.lastSec) {
    run.lastSec = sec;
    countEl.textContent = sec;
    countEl.classList.toggle('last', cdOn);
    if (!run.silent && st.type === 'rest' && sec === 10 && st.dur >= 15) restTenCue();
    if (cdOn && sec >= 1) {
      if (!run.silent) countdown(sec);
      countEl.classList.remove('beat'); void countEl.offsetWidth; countEl.classList.add('beat');
    }
  }
  ringEl.style.strokeDashoffset = RING * (1 - remain / st.dur);
}

// 휴식이 10초 남았을 때 "삐삐" 두 번 (분필·자세 준비용)
function restTenCue() {
  if (voiceOn()) say('Ten seconds');
  else SFX.ten(0);
  vibrate([80, 80, 80]);
}

let raf = 0, iv = 0;
function loop() {
  cancelAnimationFrame(raf); clearInterval(iv);
  const frame = () => { tick(); if (run) raf = requestAnimationFrame(frame); };
  raf = requestAnimationFrame(frame);
  iv = setInterval(tick, 250); // 화면 프레임이 멈춰도 소리 타이밍 유지
}

function stopLoop() { cancelAnimationFrame(raf); clearInterval(iv); }

// 운동 시작부터 지금까지 흐른 시간(초): 녹음 오디오 위치와 맞출 때 씀
function runElapsed() {
  if (run.paused) return run.elapsed;
  if (run.audio) return bgEl.currentTime;
  const left = run.end - performance.now();
  return run.offs[run.i] + run.steps[run.i].dur - left / 1000;
}

function togglePause() {
  if (!run || run.preparing || run.resuming) return;
  if (run.paused) {
    resumeWorkout();
  } else {
    run.elapsed = runElapsed();
    run.paused = true;
    clearSounds();
    $('btn-pause').textContent = '계속';
    $('phase').textContent = 'PAUSED';
    document.body.classList.add('paused');
    bgEl.pause();
    liveMuted = false;
  }
}

// 분필 묻은 손으로 버튼 찾기 어려우니 화면 아무 데나 두 번 탭하면 일시정지/계속 (한 번 탭은 실수 방지로 무시)
let lastTap = 0;
$('run').addEventListener('pointerup', e => {
  if (!run || e.target.closest('button, .modal')) return;
  const t = performance.now();
  if (t - lastTap < 350) { togglePause(); vibrate(40); lastTap = 0; } else lastTap = t;
});

function skip() {
  if (!run || run.preparing || run.resuming) return;
  const st = run.steps[run.i];
  if (st.countsSet) run.setsDone++;
  const nextI = run.i + 1;
  if (nextI >= run.steps.length) return finish(true, false);
  if (!run.paused) togglePause();
  run.elapsed = run.offs[nextI];
  enterStep(nextI, performance.now());
  resumeWorkout(true);
}

function finish(completed, natural = true) {
  const elapsed = run.startedAt ? Math.round((Date.now() - run.startedAt) / 1000) : 0;
  stopLoop();
  releaseScreen();
  stopBgAudio(completed, natural);
  const r = run;
  run = null;
  document.body.classList.remove('paused');
  $('btn-pause').textContent = '일시정지';
  $('audio-modal').hidden = true;
  $('resume-modal').hidden = true;
  logSession({ ts: Date.now(), type: 'fb', rid: r.rt.id, title: r.title, hang: r.cfg.hang,
    sets: r.setsDone, total: r.totalSets, sec: elapsed, completed });
  if (!completed) return backToMain();
  vibrate([200, 100, 200]);
  showDone(r.rt, elapsed, r.setsDone);
}

// 1세트라도 했으면 기록. 완료 화면에서 중량·홀드·메모를 덧붙이려고 ts 를 기억해 둔다
let doneTs = null;
function logSession(entry) {
  doneTs = null;
  if (entry.sets <= 0) return;
  doneTs = entry.ts;
  writeLog([entry, ...readLog()]);
}

// 신호등: 평소 초록 → 3초 남으면 노랑 → 1초 남으면 빨강 (링·숫자·화면 테두리 색)
const lightFor = sec => (sec <= 1 ? 'red' : sec <= 3 ? 'yellow' : 'green');
function setLight(l) { if (document.body.dataset.light !== l) document.body.dataset.light = l; }

function backToMain() { setLight(''); document.body.dataset.phase = 'idle'; renderSetup(); show('setup'); }

/* ================= 화면 꺼져도 소리: 운동 전체를 오디오 한 개로 만들어 음악처럼 재생 ================= */
// 아이폰은 화면이 꺼지면 웹앱 코드는 멈추지만 재생 중인 오디오는 계속 틀어준다.
// 그래서 시작할 때 모든 비프를 정해진 시각에 넣은 오디오를 만들어 재생하고, 화면 타이머는 그 위치에 맞춘다.
const bgEl = new Audio();
bgEl.setAttribute('playsinline', '');
let bgReady = false;
let bgUrl = null;
const bgPlaying = () => bgReady && !bgEl.paused;

// 8비트 모노 WAV (비프만 들어 있어 품질 충분, 30분에 약 20MB)
function wavBlob(buf) {
  const data = buf.getChannelData(0);
  const n = data.length;
  const bytes = new Uint8Array(44 + n);
  const out = new DataView(bytes.buffer);
  const str = (o, s) => [...s].forEach((ch, k) => { bytes[o + k] = ch.charCodeAt(0); });
  str(0, 'RIFF'); out.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate, true);
  out.setUint16(32, 1, true); out.setUint16(34, 8, true); str(36, 'data'); out.setUint32(40, n, true);
  for (let k = 0; k < n; k++) {
    const v = data[k] * 127 + 128;
    bytes[44 + k] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

const MAX_AUDIO_SAMPLES = 12000000; // float32 48MB + WAV 12MB 이하 (디코더 메모리는 별도)
let renderingAudio = false;
async function renderSession(steps, owner = run) {
  const total = totalSec(steps) + 2;
  if (!Number.isFinite(total) || total > 15 * 60 || total * 12000 > MAX_AUDIO_SAMPLES) {
    throw new Error('긴 운동은 화면을 켜 두고 실시간 소리로 사용해주세요');
  }
  if (renderingAudio) throw new Error('이전 소리 준비가 끝날 때까지 실시간 소리를 사용해주세요');
  renderingAudio = true;
  try {
    let oc;
    try { oc = new OfflineAudioContext(1, Math.ceil(total * 12000), 12000); }
    catch {
      if (total * 22050 > MAX_AUDIO_SAMPLES) throw new Error('오디오 메모리 한도 초과');
      oc = new OfflineAudioContext(1, Math.ceil(total * 22050), 22050);
    }
    const beepMode = !voiceOn(); // 음성 모드는 기존처럼 화면이 켜져 있을 때 음성 안내
    let at = 0;
    steps.forEach((st, i) => {
      const end = at + st.dur;
      if (beepMode) {
        for (let s = Math.min(settings.cd, st.dur - 1); s >= 1; s--) SFX.beep(end - s, oc);
        if (st.type === 'rest' && st.dur >= 15) SFX.ten(end - 10, oc);
      }
      transitionSfx(st, steps[i + 1], end, oc);
      at = end;
    });
    const buffer = await oc.startRendering();
    if (owner && (run !== owner || owner.renderExpired)) throw new Error('취소된 소리 준비');
    return wavBlob(buffer);
  } finally { renderingAudio = false; }
}

function startBgAudio() {
  bgReady = false;
  const myRun = run;
  if (bgUrl) { bgEl.removeAttribute('src'); bgEl.load(); URL.revokeObjectURL(bgUrl); bgUrl = null; }
  audioTimeout(renderSession(run.steps), 30000).then(blob => {
    if (run !== myRun) return; // 그사이 종료됨
    if (bgUrl) URL.revokeObjectURL(bgUrl);
    bgUrl = URL.createObjectURL(blob);
    bgEl.src = bgUrl;
    bgReady = true;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: run.title, artist: 'Hangry', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
      navigator.mediaSession.setActionHandler('pause', () => { if (run && !run.paused) togglePause(); });
      navigator.mediaSession.setActionHandler('play', () => { if (run && run.paused) togglePause(); });
    }
    bgEl.load();
    audioPrepared('소리 준비가 끝났어요. 시작을 누르면 재생 확인 후 카운트다운합니다.'
      + (voiceOn() ? ' 음성 안내는 화면을 켜 두세요. 잠금 화면에서는 시작·종료 비프만 나옵니다.' : ''));
  }).catch(err => {
    if (run !== myRun) return;
    myRun.renderExpired = true;
    console.warn('운동 오디오 준비 실패', err);
    bgReady = false;
    audioPrepared('녹음 소리를 준비하지 못했거나 길이·메모리 한도를 넘었어요. 화면을 켜 두고 실시간 소리로 시작해주세요.');
  });
}

// 반드시 클릭 동기 구간에서 resume/play를 호출. 준비 중에는 운동 시계를 멈춘다.
async function resumeWorkout(seek = false, silent = false) {
  if (!run || !run.paused || run.resuming) return;
  const r = run, operation = ++r.operation;
  r.resuming = true;
  clearSounds();
  const ready = silent || r.silent ? Promise.resolve() : unlockAudio();
  ready.catch(err => console.warn('실시간 오디오 복구', err));
  $('btn-audio-start').disabled = true;
  $('audio-message').textContent = '소리 재생을 확인하고 있어요. 아직 매달리지 마세요.';
  $('run-audio-status').textContent = '소리 재생 확인 중';
  if (silent) { bgReady = false; bgEl.pause(); r.silent = true; }
  const triedMedia = bgReady;
  try {
    if (bgReady) {
      if (seek) bgEl.currentTime = r.elapsed;
      const before = bgEl.currentTime;
      // await 이전에 실제 play 호출: iPhone 사용자 동작 권한 유지
      const source = bgEl.src;
      const playing = bgEl.play();
      playing.then(() => {
        if ((run !== r || r.operation !== operation) && bgEl.src === source && !run?.resuming) bgEl.pause();
      }, err => console.warn('미디어 재생', err));
      await audioTimeout(playing);
      await audioTimeout(new Promise(resolve => {
        const deadline = performance.now() + 5000;
        const check = () => {
          if (run !== r || r.operation !== operation || performance.now() >= deadline || bgEl.paused || bgEl.currentTime > before) resolve();
          else setTimeout(check, 50);
        };
        check();
      }));
      if (bgEl.paused || bgEl.error || bgEl.currentTime <= before) throw new Error('오디오 재생 중단');
    } else await ready;
    if (run !== r || r.operation !== operation) return;
    r.audio = bgReady;
    r.preparing = false;
    r.paused = false;
    r.startedAt ??= Date.now();
    liveMuted = r.audio || !!r.silent;
    const elapsed = r.audio ? bgEl.currentTime : r.elapsed;
    enterStep(r.i, (r.audio ? r.offs[r.i] : performance.now() / 1000 - elapsed + r.offs[r.i]) * 1000);
    r.lastMedia = bgEl.currentTime;
    r.mediaAt = performance.now();
    $('btn-pause').textContent = '일시정지';
    document.body.classList.remove('paused');
    $('audio-modal').hidden = true;
    $('resume-modal').hidden = true;
    $('run-audio-status').textContent = r.silent ? '무음 운동 · 화면을 켜 두고 숫자를 확인하세요' : r.audio ? '소리와 화면이 함께 진행돼요' : '실시간 소리 · 화면을 켜 두세요';
    tick();
    if (run === r) loop();
  } catch (err) {
    if (run !== r || r.operation !== operation) return;
    console.warn('소리 재생 실패', err);
    r.operation++;
    r.resuming = false;
    bgReady = false;
    liveMuted = false;
    r.audio = false;
    bgEl.pause();
    $('audio-modal').hidden = false;
    audioPrepared('소리가 시작되지 않았어요. 화면을 켜 두고 실시간 소리로 다시 시작해주세요. 계속 무음이면 Safari 새 탭에서 열어주세요.');
    if (!triedMedia) {
      $('audio-message').textContent = '실시간 소리도 켜지 못했어요. 무음으로 진행하려면 아래 버튼을 선택하세요. 화면을 계속 확인해야 합니다.';
      $('btn-audio-start').textContent = '소리 다시 시도';
      $('btn-audio-silent').hidden = false;
    }
  } finally { if (run === r && r.operation === operation) r.resuming = false; }
}

function stopBgAudio(completed, natural) {
  clearSounds();
  // 끝까지 했으면 완료 멜로디가 녹음 끝에 들어 있으니 잠깐 더 재생
  if (run.audio && completed && natural && bgEl.currentTime >= totalSec(run.steps)) {
    const source = bgEl.src;
    setTimeout(() => { if (!run && bgEl.src === source) bgEl.pause(); }, 1500);
  } else { bgEl.pause(); liveMuted = false; if (completed && !run.silent && ctx?.state === 'running') SFX.done(0, ctx); }
  liveMuted = false;
  bgReady = false;
}
for (const event of ['pause', 'error', 'ended']) bgEl.addEventListener(event, () => {
  if (event === 'pause' && !bgEl.paused) return;
  if (event === 'ended' && run && run.audio && bgEl.currentTime >= totalSec(run.steps)) {
    run.setsDone = run.totalSets;
    return finish(true);
  }
  liveMuted = false;
  if (!run || run.paused || run.resuming) return;
  interrupted();
  if (event === 'error') bgReady = false;
});

// 오디오 재생 위치(= 실제 흐른 시간)로 화면 타이머를 맞춘다
function syncToAudio() {
  tick();
}

/* ================= 완료 화면 ================= */
function showDone(rt, elapsed, sets) {
  setLight('');
  document.body.dataset.phase = 'done';
  $('done-sub').textContent = rt.title;
  $('d-time').textContent = fmt(elapsed);
  $('d-sets').textContent = sets;
  const hangs = [...new Set(rt.items.map(x => itemTimes(x, settings).hang))];
  $('d-hang').textContent = hangs.length === 1 ? `${hangs[0]}s` : `${Math.min(...hangs)}~${Math.max(...hangs)}s`;
  doneGrips = [...new Set(rt.items.map(exName))];
  $('weights-title').textContent = rt.test ? '10초 버틴 최대 추가 중량' : '그립별 추가 중량';
  $('memo').value = '';
  renderWeights();
  renderHold();
  show('done');
}

/* ---------- 그립별 추가 중량 (마지막 값 기억) ---------- */
let doneGrips = [];
const weightLabel = w => (w === 0 ? '맨몸' : `${w > 0 ? '+' : '−'}${Math.abs(w)}kg`);
function renderWeights() {
  $('weights').innerHTML = doneGrips.map((g, k) => `
    <div class="w-item"><span>${escapeHTML(g)}</span><div class="weight-ctl">
      <button data-w="-1" data-g="${k}" aria-label="줄이기">−</button><output>${weightLabel(settings.gw[g] || 0)}</output>
      <button data-w="1" data-g="${k}" aria-label="늘리기">+</button></div></div>`).join('');
}
$('weights').addEventListener('click', e => {
  const b = e.target.closest('[data-w]');
  if (!b) return;
  const g = doneGrips[+b.dataset.g];
  settings.gw[g] = Math.min(60, Math.max(-40, (settings.gw[g] || 0) + 2.5 * +b.dataset.w));
  saveSettings(); renderWeights();
});

/* ---------- 홀드 선택 (보드 그림 터치) ---------- */
const findHold = (board, id) => (BOARD_HOLDS[board] || []).find(h => h.id === id);
function renderHold() {
  $('board-seg').innerHTML = Object.entries(BOARDS).map(([k, name]) =>
    `<button class="seg ${k === settings.board ? 'active' : ''}" data-board="${k}">${name}</button>`).join('');
  $('board-art').innerHTML = boardSVG(settings.board, settings.hold);
  const h = findHold(settings.board, settings.hold);
  $('hold-sel').innerHTML = h ? `선택: <b>${BOARDS[settings.board]} · ${h.mm}mm</b>` : '사용한 홀드를 눌러주세요 (선택 안 해도 돼요)';
}
$('board-seg').addEventListener('click', e => {
  const b = e.target.closest('[data-board]');
  if (!b) return;
  settings.board = b.dataset.board;
  if (!findHold(settings.board, settings.hold)) settings.hold = null;
  saveSettings(); renderHold();
});
$('board-art').addEventListener('click', e => {
  const g = e.target.closest('[data-hold]');
  if (!g) return;
  settings.hold = settings.hold === g.dataset.hold ? null : g.dataset.hold; // 다시 누르면 선택 해제
  saveSettings(); renderHold();
});

// 완료 화면에서 고른 홀드·중량·메모를 방금 저장한 기록에 덧붙인다
function saveDoneExtras() {
  if (!doneTs) return;
  const log = readLog();
  const entry = log.find(l => l.ts === doneTs);
  if (!entry) return;
  const h = findHold(settings.board, settings.hold);
  if (h) { entry.board = settings.board; entry.mm = h.mm; entry.hold = h.id; }
  entry.weights = Object.fromEntries(doneGrips.map(g => [g, settings.gw[g] || 0]));
  const memo = $('memo').value.trim();
  if (memo) entry.memo = memo;
  writeLog(log);
}

$('btn-start').addEventListener('click', start);
$('btn-audio-start').addEventListener('click', () => resumeWorkout());
$('btn-audio-silent').addEventListener('click', () => resumeWorkout(false, true));
$('btn-audio-cancel').addEventListener('click', () => { if (run) finish(false); });
$('btn-audio-recover').addEventListener('click', async () => {
  if (!run || run.preparing || run.resuming) return;
  if (!run.paused) togglePause();
  const r = run;
  const generation = soundGeneration;
  try {
    await unlockAudio(true);
    if (run !== r || !r.paused || generation !== soundGeneration) return;
    liveMuted = false;
    r.silent = false;
    SFX.beep(0);
    $('run-audio-status').textContent = '소리를 확인한 뒤 계속을 눌러주세요. 안 들리면 무음 모드 해제 또는 Safari 새 탭에서 열어주세요.';
  } catch { $('run-audio-status').textContent = '소리를 켜지 못했어요. 앱을 완전히 닫거나 Safari 새 탭에서 열어주세요.'; }
});
$('btn-pause').addEventListener('click', togglePause);
$('btn-skip').addEventListener('click', skip);
$('btn-stop').addEventListener('click', () => {
  if (!run.paused) togglePause();
  if (confirm('운동을 종료할까요?')) finish(false);
});
$('btn-done').addEventListener('click', () => { saveDoneExtras(); backToMain(); });

/* ---------- 화면 꺼짐 / 앱 전환 ---------- */
// 녹음 오디오가 재생 중이면 계속 진행, 아니면 소리가 멈추므로 자동 일시정지 → 돌아오면 이어갈지 물어본다
function interrupted() {
  if (!run) return;
  if (!run.paused) togglePause();
  $('resume-modal').hidden = false;
}
document.addEventListener('visibilitychange', () => {
  if (!run) return;
  if (document.visibilityState === 'hidden') {
    if (!run.paused && !bgPlaying()) { togglePause(); run.autoPaused = true; }
  } else {
    lockScreen();
    if (ctx && ctx.state !== 'running') unlockAudio().catch(err => console.warn('화면 복귀 오디오', err));
    if (bgPlaying()) syncToAudio();
    else if (run.autoPaused) { run.autoPaused = false; interrupted(); }
  }
});
$('btn-resume').addEventListener('click', () => {
  $('resume-modal').hidden = true;
  if (run && run.paused) togglePause();
});
$('btn-restart-step').addEventListener('click', () => {
  $('resume-modal').hidden = true;
  if (!run) return;
  if (run.resuming || run.preparing) return;
  if (!run.paused) togglePause();
  run.elapsed = run.offs[run.i];
  enterStep(run.i, performance.now());
  resumeWorkout(true);
});
