'use strict';
// 공통: 운동 정의, 설정 저장, 단계(시퀀스) 생성, 소리, 화면 꺼짐 방지, DOM 도우미

/* ================= 운동 정의 ================= */
// 손가락 조합 (i=검지 m=중지 r=약지 p=새끼). 이름은 영어권 클라이머 표준 용어, 손가락은 한국어로 보조 표기
// pick: 편집 화면 버튼 글자, who: 쓰는 손가락
const FINGERS = {
  imrp: { label: '4 Finger', pick: '4 Finger', who: '검지~새끼' },
  imr: { label: 'Front 3', pick: 'Front 3', who: '검지·중지·약지' },
  mrp: { label: 'Back 3', pick: 'Back 3', who: '중지·약지·새끼' },
  im: { label: 'Front 2', pick: 'Front 2', who: '검지·중지' },
  mr: { label: 'Middle 2', pick: 'Middle 2', who: '중지·약지' },
  rp: { label: 'Back 2', pick: 'Back 2', who: '약지·새끼' },
  i: { label: 'Mono Index', pick: 'Index', who: '검지' },
  m: { label: 'Mono Middle', pick: 'Middle', who: '중지' },
  r: { label: 'Mono Ring', pick: 'Ring', who: '약지' },
  p: { label: 'Mono Pinky', pick: 'Pinky', who: '새끼' },
};
const FINGER_GROUPS = [
  ['4 Finger', ['imrp']],
  ['3 Finger', ['imr', 'mrp']],
  ['2 Finger', ['im', 'mr', 'rp']],
  ['Mono', ['i', 'm', 'r', 'p']],
];
const GRIPS = {
  half: { ko: '하프크림프', en: 'Half Crimp' },
  open: { ko: '오픈크림프', en: 'Open Hand' },
  full: { ko: '풀크림프', en: 'Full Crimp' },
};
const exName = it => `${FINGERS[it.fingers].label} ${GRIPS[it.grip].en}`;
const exSub = it => `${GRIPS[it.grip].ko} · ${FINGERS[it.fingers].who}`;

// 완료 후 선택하는 홀드 보드 (홀드 목록·그림은 art.js의 BOARD_HOLDS / boardSVG)
const BOARDS = { bm1000: 'BM 1000', bm2000: 'BM 2000', crimp: '크림프' };

// 기본 루틴. one: 한손 세트(왼손 → 손 바꾸기 → 오른손)
// t (선택) = { hang, sw, rest, n, off }: 매달리기·손 바꿈·세트 뒤 휴식(초), 한 세트 안 반복 횟수와 그 사이 짧은 휴식
const ex = (fingers, grip, reps = 1, one = false, t) => ({ fingers, grip, reps, one, ...(t ? { t } : {}) });
const tm = (hang, rest, n = 1, off = 0, sw = 10) => ({ hang, sw, rest, n, off });
const BUILTIN = [
  {
    id: 'r1', title: '웜업', builtin: true, tag: '워밍업',
    desc: '1분에 한 번씩 가볍게 매달리며 손가락을 데워요. 매달리기 시간은 아래에서 정해요.',
    items: [ex('imrp', 'half'), ex('imr', 'open'), ex('imrp', 'full'), ex('imr', 'full'),
      ex('imrp', 'half', 1, true), ex('imr', 'open', 1, true)],
  },
  {
    id: 'r2', title: '마무리', builtin: true, tag: '마무리 볼륨',
    desc: '운동 끝에 웜업 구성을 2번씩 반복해 손가락 볼륨을 채워요.',
    items: [ex('imrp', 'half', 2), ex('imr', 'open', 2), ex('imrp', 'full', 2), ex('imr', 'full', 2),
      ex('imrp', 'half', 1, true), ex('imr', 'open', 1, true)],
  },
  {
    id: 'p-rep', title: 'Repeaters', builtin: true, tag: '근지구력',
    desc: '7초 매달리고 3초 쉬기를 6번 = 1세트, 세트 사이 3분. 마지막 몇 번에 펌핑이 올 정도의 홀드·중량으로. 루트·긴 볼더의 버티는 힘.',
    items: [ex('imrp', 'half', 3, false, tm(7, 180, 6, 3)), ex('imr', 'open', 3, false, tm(7, 180, 6, 3))],
  },
  {
    id: 'p-max', title: 'Max Hangs', builtin: true, tag: '최대 근력',
    desc: '10초 매달리기 × 5세트, 세트 사이 3분 완전 휴식. 10초를 겨우 버틸 무게(보통 중량 추가)로. 작은 홀드를 잡는 최대 힘. 주 1~2회.',
    items: [ex('imrp', 'half', 5, false, tm(10, 180))],
  },
  {
    id: 'p-abra', title: 'Abrahangs', builtin: true, tag: '힘줄 · 매일',
    desc: '발을 땅에 두고 가볍게(최대의 40~60%) 10초 당기고 20초 쉬기. 6개 그립 × 6번. 힘줄을 튼튼하게, 회복일·매일 해도 되는 저강도.',
    items: [['imrp', 'open'], ['imrp', 'half'], ['imr', 'open'], ['imr', 'half'], ['mr', 'open'], ['mr', 'half']]
      .map(([f, g]) => ex(f, g, 1, false, tm(10, 20, 6, 20))),
  },
  {
    id: 'p-dens', title: 'Density Hangs', builtin: true, tag: '힘줄 · 지구력',
    desc: '30초 길게 매달리기, 1분 30초 휴식. 30~40초를 버틸 수 있는 가벼운 강도로 힘줄과 기초 지구력을 키워요.',
    items: [ex('imrp', 'open', 3, false, tm(30, 90)), ex('imrp', 'half', 3, false, tm(30, 90))],
  },
  {
    id: 'test', title: 'Max Hang Test', builtin: true, test: true, tag: '측정',
    desc: '20mm 엣지, 하프크림프 10초 × 3번(3분 휴식). 10초를 버틴 최대 추가 중량을 기록해요. 4~6주마다 해서 기록의 테스트 그래프로 변화를 봐요.',
    items: [ex('imrp', 'half', 3, false, tm(10, 180))],
  },
];

const SET_LEN = 60;
const PHASE_LABEL = { prep: 'GET READY', hang: 'HANG', rest: 'REST', off: 'REST', switch: 'SWITCH HANDS' };
const SIDE_LABEL = { both: '양손', L: '왼손', R: '오른손' };

/* ================= 저장 ================= */
const SETTINGS_KEY = 'hang-settings';
const LOG_KEY = 'hang-log';
const ROUTINES_KEY = 'hang-routines';
const settings = Object.assign(
  {
    routine: 'r1', hang: 20, sw: 10, prep: 10, sound: 'beep', cd: 5, listOpen: false,
    board: 'bm2000', hold: null, gw: {}, goal: 3, bgAudio: true,
  },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'),
);
// 이전 버전 설정값 정리 (서킷·ILV 제거, 단일 중량 → 그립별 중량)
for (const k of ['voice', 'mm', 'tab', 'cSel', 'cSets', 'cRest', 'ilvHold', 'ilvPull', 'ilvSets', 'ilvRest', 'ilvRestMin', 'weight']) delete settings[k];
if (typeof settings.routine === 'number') settings.routine = `r${settings.routine}`;
localStorage.removeItem('hang-circuit-ex');
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
const readLog = () => JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
// 서킷 기록은 기능과 함께 정리
if (readLog().some(l => l.type === 'circuit')) localStorage.setItem(LOG_KEY, JSON.stringify(readLog().filter(l => l.type !== 'circuit')));
const writeLog = log => localStorage.setItem(LOG_KEY, JSON.stringify(log));

let customs = JSON.parse(localStorage.getItem(ROUTINES_KEY) || '[]');
const saveCustoms = () => localStorage.setItem(ROUTINES_KEY, JSON.stringify(customs));
const allRoutines = () => [...BUILTIN, ...customs];
const getRoutine = id => allRoutines().find(r => r.id === id) || BUILTIN[0];

/* ================= 시퀀스 생성 ================= */
// 동작 시간: item.t = { hang, sw, rest } 가 있으면 직접 설정, 없으면 기본(1세트 = 1분, 메인 화면 매달리기 시간)
const itemTimes = (it, { hang, sw }) => ({ n: 1, off: 0, ...(it.t || { hang, sw, rest: SET_LEN - hang }) });
const timesLabel = (t, one) => (t.n > 1 ? `${t.hang}s/${t.off}s ×${t.n}` : `${t.hang}s`)
  + `${one ? ` · 바꿈 ${t.sw}s` : ''} · 휴식 ${fmtRest(t.rest)}`;
const fmtRest = s => (s >= 60 && s % 60 === 0 ? `${s / 60}분` : s >= 60 ? fmt(s) : `${s}s`);

// countsSet: 이 단계가 끝나면 세트 1개 완료로 센다
function buildSteps(items, cfg) {
  const { prep } = cfg;
  const sets = [];
  for (const item of items) {
    for (let r = 1; r <= item.reps; r++) sets.push({ ...item, rep: r });
  }
  const steps = [{ type: 'prep', dur: prep, set: 0 }];
  sets.forEach((s, i) => {
    const base = { fingers: s.fingers, grip: s.grip, rep: s.rep, reps: s.reps, set: i + 1 };
    const t = itemTimes(s, cfg);
    // 한 손(또는 양손)으로 n번: 매달리기 → 짧은 휴식 → 매달리기 …
    const hangs = (side, last) => {
      for (let k = 1; k <= t.n; k++) {
        steps.push({ ...base, type: 'hang', dur: t.hang, side, hk: k, hn: t.n, countsSet: last && k === t.n });
        if (k < t.n && t.off > 0) steps.push({ ...base, type: 'off', dur: t.off, side, hk: k + 1, hn: t.n });
      }
    };
    if (s.one) {
      hangs('L', false);
      if (t.sw > 0) steps.push({ ...base, type: 'switch', dur: t.sw, side: 'L' });
      hangs('R', true);
    } else {
      hangs('both', true);
    }
    if (i < sets.length - 1 && t.rest > 0) steps.push({ ...base, type: 'rest', dur: t.rest });
  });
  return { steps, totalSets: sets.length };
}
const totalSec = steps => steps.reduce((a, s) => a + s.dur, 0);

/* ================= 소리 ================= */
let ctx = null;
function audioTimeout(promise, ms = 5000) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('오디오 응답 시간 초과')), ms);
  })]).finally(() => clearTimeout(timer));
}
function unlockAudio(reset = false) {
  try {
    if (navigator.audioSession) {
      if (reset) navigator.audioSession.type = 'ambient';
      navigator.audioSession.type = 'playback';
    }
  } catch (err) { console.warn('오디오 세션 설정', err); }
  try {
    if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (err) { return Promise.reject(err); }
  const resumed = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  // iOS 음성 잠금 해제용 무음 발화
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
  return audioTimeout(resumed).then(() => {
    if (ctx.state !== 'running') throw new Error('오디오를 다시 켜주세요');
  });
}

// c: 소리를 낼 오디오 컨텍스트. 기본은 실시간(ctx), 화면 꺼짐용 녹음 때는 OfflineAudioContext
// liveMuted: 녹음된 운동 오디오가 재생 중이면 실시간 비프는 끈다(두 번 울리지 않게)
let liveMuted = false;
const activeTones = new Set();
let soundGeneration = 0;
function clearSounds() {
  soundGeneration++;
  previewTimers.forEach(clearTimeout);
  previewTimers = [];
  for (const osc of activeTones) osc.stop();
  activeTones.clear();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function tone(freq, start, dur, vol = 0.5, type = 'sine', c = ctx) {
  if (!c || (c === ctx && liveMuted)) return;
  const t = (c === ctx ? c.currentTime : 0) + start;
  const osc = c.createOscillator();
  if (c === ctx) {
    activeTones.add(osc);
    osc.onended = () => activeTones.delete(osc);
  }
  const filter = c.createBiquadFilter(); // 사각파의 거친 고음만 살짝 깎아 전자 타이머 느낌
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  filter.type = 'lowpass';
  filter.frequency.value = 5000;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  gain.gain.setValueAtTime(vol, t + dur - 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(filter).connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// IFSC 공식 타이머 규격 주파수: 낮은음 880Hz, 높은음 1760Hz
// SFX.x(시작 시각, 컨텍스트): 실시간과 녹음(화면 꺼짐용)에서 같은 소리를 쓴다
const SFX = {
  beep: (t, c) => tone(880, t, 0.2, 0.3, 'square', c),                       // 카운트다운 "뚜"
  stop: (t, c) => tone(880, t, 1.1, 0.3, 'square', c),                       // 매달리기 종료 "뚜우~~"
  go: (t, c) => tone(1760, t, 0.8, 0.22, 'square', c),                       // 매달리기 시작 "띠이~"
  ten: (t, c) => { tone(1175, t, 0.12, 0.25, 'square', c); tone(1175, t + 0.2, 0.12, 0.25, 'square', c); }, // 휴식 10초 전 "삐삐"
  warm: (t, c) => tone(880, t + 0.05, 0.12, 0.1, 'square', c),               // 시작 직후 오디오 예열
  done: (t, c) => [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.13, 0.32, 0.45, 'triangle', c)),
};
const sound = {
  beep: () => SFX.beep(0),
  stop: () => { SFX.stop(0); vibrate(700); },
  go: () => { SFX.go(0); vibrate(250); },
  done: () => SFX.done(0),
};

let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
  voice = vs.find(v => /Samantha|Google US English/.test(v.name))
    || vs.find(v => v.lang === 'en-US') || vs[0] || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

// 음성 모드 여부 / 영어로 읽기 (이전 말은 끊고 바로 읽음)
const voiceOn = () => settings.sound === 'voice' && 'speechSynthesis' in window;
function say(text, rate = 1.15) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  u.rate = rate;
  speechSynthesis.speak(u);
}

function countdown(n) {
  if (voiceOn()) say(['', 'One', 'Two', 'Three', 'Four', 'Five'][n]);
  else sound.beep();
}

// 설정 화면 "들어보기": 카운트다운 → 종료음 → 시작음
let previewTimers = [];
async function preview() {
  if (!$('sound-status')) {
    const status = document.createElement('p');
    status.id = 'sound-status'; status.className = 'row-sub'; status.setAttribute('role', 'status');
    $('btn-preview').parentElement.append(status);
  }
  clearSounds();
  const generation = soundGeneration;
  try { await unlockAudio(true); }
  catch { $('sound-status').textContent = '소리를 켜지 못했어요. 무음 모드를 해제하거나 Safari 새 탭에서 다시 열어주세요.'; return; }
  if (generation !== soundGeneration) return;
  $('sound-status').textContent = '소리가 들리는지 확인해주세요. 안 들리면 무음 모드·출력 장치를 확인해주세요.';
  const { cd } = settings;
  previewTimers = [];
  for (let n = cd; n >= 1; n--) previewTimers.push(setTimeout(() => countdown(n), (cd - n) * 1000));
  previewTimers.push(setTimeout(sound.stop, cd * 1000));
  previewTimers.push(setTimeout(sound.go, cd * 1000 + 1800));
}

function vibrate(p) { if (navigator.vibrate) navigator.vibrate(p); }

/* ================= 화면 꺼짐 방지 ================= */
let wakeLock = null;
async function lockScreen() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { /* 미지원 브라우저 */ }
}
function releaseScreen() { if (wakeLock) wakeLock.release(); wakeLock = null; }

/* ================= DOM ================= */
const $ = id => document.getElementById(id);
const screens = ['setup', 'settings', 'editor', 'run', 'done', 'history'];
function show(name) {
  screens.forEach(s => { $(s).hidden = s !== name; });
  window.scrollTo(0, 0);
}
const fmt = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const escapeHTML = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// 손 그림 handSVG(fingers, side, grip), 보드 그림 boardSVG 는 art.js
