/* C Exam Prep - hosted build.
   Same content as the local app, minus the gcc runner, which a web page
   cannot provide. Data lives in data/*.json beside this file. */

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function numberedCode(code) {
  const lines = String(code).replace(/\r\n/g, '\n').split('\n');
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const w = String(lines.length).length;
  return lines.map((line, i) =>
    `<div class="cline"><span class="cnum">${String(i + 1).padStart(w, ' ')}</span><span class="ctext">${esc(line) || '&nbsp;'}</span></div>`
  ).join('');
}

/* Marking a program's output: trailing spaces on a line and the
   Windows/Unix line-ending difference are not mistakes. */
function normalise(text) {
  if (text === undefined || text === null) return '';
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/* Marking a typed one-line answer: be lenient about spacing only. */
function flatten(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function formatDate(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* confirm() is refused in a hosted page, so this stands in for it. */
function ask(question) {
  return new Promise((resolve) => {
    const back = document.getElementById('ask');
    document.getElementById('ask-text').textContent = question;
    back.classList.remove('hidden');
    const done = (v) => {
      back.classList.add('hidden');
      yes.removeEventListener('click', onYes);
      no.removeEventListener('click', onNo);
      resolve(v);
    };
    const yes = document.getElementById('ask-yes');
    const no = document.getElementById('ask-no');
    const onYes = () => done(true);
    const onNo = () => done(false);
    yes.addEventListener('click', onYes);
    no.addEventListener('click', onNo);
  });
}

/* ------------------------------------------------------------------ */
/* Progress - one localStorage key, and it must survive a bad read     */
/* ------------------------------------------------------------------ */

const STORE_KEY = 'examprep.progress.v1';

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { attempts: [], challenges: {} };
    const d = JSON.parse(raw);
    return {
      attempts: Array.isArray(d.attempts) ? d.attempts : [],
      challenges: d.challenges && typeof d.challenges === 'object' ? d.challenges : {},
    };
  } catch (e) {
    return { attempts: [], challenges: {} };
  }
}

function saveProgress(p) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (e) { /* full or blocked */ }
}

function pushAttempt(a) {
  const p = loadProgress();
  p.attempts.push(a);
  if (p.attempts.length > 400) p.attempts = p.attempts.slice(-400);
  saveProgress(p);
}

function weakestTopics(progress, limit = 8) {
  const wrong = {}, seen = {};
  for (const a of progress.attempts) {
    for (const t of a.wrongTopics || []) wrong[t] = (wrong[t] || 0) + 1;
    for (const t of a.seenTopics || []) seen[t] = (seen[t] || 0) + 1;
  }
  return Object.keys(wrong)
    .map((t) => ({ topic: t, wrong: wrong[t], seen: seen[t] || wrong[t] }))
    .sort((a, b) => b.wrong - a.wrong || a.topic.localeCompare(b.topic))
    .slice(0, limit);
}

function draftKey(id) { return `examprep.draft.c-programming.${id}`; }

/* ------------------------------------------------------------------ */
/* Data + router                                                       */
/* ------------------------------------------------------------------ */

let CHALLENGES = [], MCQS = [], DRILLS = [], DRILL_INTRO = '';

const VIEWS = ['home', 'drills', 'exam', 'challenges'];

function currentView() {
  const h = (location.hash || '').replace('#', '');
  return VIEWS.includes(h) ? h : 'home';
}

function showView(name) {
  for (const v of VIEWS) {
    document.getElementById('view-' + v).style.display = v === name ? 'block' : 'none';
  }
  document.querySelectorAll('#nav a').forEach((a) => {
    a.classList.toggle('here', a.dataset.view === name);
  });
  if (name === 'home') renderHome();
  if (name === 'challenges' && !currentChallenge) selectChallenge(CHALLENGES[0]);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => showView(currentView()));

(async function init() {
  let ok = true;
  try {
    const [c, m, t] = await Promise.all([
      fetch('data/challenges.json').then((r) => r.json()),
      fetch('data/mcqs.json').then((r) => r.json()),
      fetch('data/tracing.json').then((r) => r.json()),
    ]);
    CHALLENGES = c.challenges || [];
    MCQS = m.mcqs || [];
    DRILLS = t.tracing || [];
    DRILL_INTRO = t.intro || '';
  } catch (e) {
    ok = false;
    document.getElementById('main').innerHTML =
      `<div class="card"><h2>Could not load the question data</h2>
       <p class="small">${esc(e.message)}</p></div>`;
  }
  if (!ok) return;

  document.getElementById('n-drills').textContent = DRILLS.length;
  document.getElementById('n-mcqs').textContent = MCQS.length;
  document.getElementById('n-challenges').textContent = CHALLENGES.length;
  document.getElementById('bankinfo').textContent =
    `${MCQS.length} MCQs · ${DRILLS.length} drills · ${CHALLENGES.length} challenges`;
  document.getElementById('drill-intro').textContent = DRILL_INTRO;

  setupHome();
  setupDrills();
  setupExam();
  setupChallenges();
  showView(currentView());
})();

/* ------------------------------------------------------------------ */
/* Home                                                                */
/* ------------------------------------------------------------------ */

function setupHome() {
  document.getElementById('clear').addEventListener('click', async () => {
    if (await ask('Delete all saved scores and drafts in this browser?')) {
      try {
        localStorage.removeItem(STORE_KEY);
        Object.keys(localStorage)
          .filter((k) => k.startsWith('examprep.draft.'))
          .forEach((k) => localStorage.removeItem(k));
      } catch (e) { /* ignore */ }
      renderHome();
    }
  });
}

function renderHome() {
  const p = loadProgress();

  const exams = p.attempts.filter((a) => a.mode !== 'tracing').slice().reverse().slice(0, 8);
  const drills = p.attempts.filter((a) => a.mode === 'tracing');
  const drillRight = drills.filter((a) => a.score === 1).length;

  const aHost = document.getElementById('attempts');
  let html = '';
  if (exams.length) {
    html += `<table class="data"><tr><th>When</th><th>Set</th><th>Score</th></tr>` +
      exams.map((a) => {
        const pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
        return `<tr><td class="small">${esc(formatDate(a.ts))}</td>
          <td class="small">${esc(a.difficulty || 'Mixed')} &middot; ${esc(a.total)} Q</td>
          <td><strong>${esc(a.score)}/${esc(a.total)}</strong> <span class="muted small">${pct}%</span></td></tr>`;
      }).join('') + `</table>`;
  } else {
    html += '<p class="small muted">No exams sat yet.</p>';
  }
  if (drills.length) {
    html += `<p class="small" style="margin-bottom:0">Drills answered: <strong>${drillRight}</strong> right out of <strong>${drills.length}</strong>.</p>`;
  }
  aHost.innerHTML = html;

  const weak = weakestTopics(p);
  const wHost = document.getElementById('weak');
  if (!weak.length) {
    wHost.innerHTML = '<p class="small muted">Nothing yet. Sit an exam or run some drills and the topics you miss appear here.</p>';
  } else {
    const max = weak[0].wrong;
    wHost.innerHTML = `<table class="data">` + weak.map((w) =>
      `<tr><td>${esc(w.topic)}</td>
       <td style="width:40%"><div class="bar"><span style="width:${Math.round((w.wrong / max) * 100)}%"></span></div></td>
       <td class="small muted" style="width:110px">${w.wrong} of ${w.seen} wrong</td></tr>`
    ).join('') + `</table>`;
  }
}

/* ------------------------------------------------------------------ */
/* Drills                                                              */
/* ------------------------------------------------------------------ */

let dQueue = [], dPos = 0, dAnswered = false, dRight = 0, dDone = 0;

function setupDrills() {
  const topics = [...new Set(DRILLS.map((t) => t.topic))].sort();
  const sel = document.getElementById('d-topic');
  for (const name of topics) {
    const o = document.createElement('option');
    o.value = name; o.textContent = name;
    sel.appendChild(o);
  }
  ['d-difficulty', 'd-topic', 'd-order'].forEach((id) =>
    document.getElementById(id).addEventListener('change', buildDrills));
  document.getElementById('d-restart').addEventListener('click', buildDrills);
  buildDrills();
}

function buildDrills() {
  const diff = document.getElementById('d-difficulty').value;
  const topic = document.getElementById('d-topic').value;
  const order = document.getElementById('d-order').value;

  let pool = DRILLS.slice();
  if (diff !== 'Mixed') pool = pool.filter((t) => t.difficulty === diff);
  if (topic !== 'all') pool = pool.filter((t) => t.topic === topic);

  dQueue = order === 'shuffle' ? shuffle(pool) : pool;
  dPos = 0; dRight = 0; dDone = 0;
  renderDrill();
}

function drillStreak() {
  const el = document.getElementById('d-streak');
  if (!dDone) {
    el.textContent = `${dQueue.length} drill${dQueue.length === 1 ? '' : 's'} in this set.`;
  } else {
    const left = Math.max(0, dQueue.length - dPos - (dAnswered ? 1 : 0));
    el.textContent = `${dRight} right out of ${dDone} answered - ${left} left in this set.`;
  }
}

function renderDrill() {
  const host = document.getElementById('drill');
  drillStreak();

  if (!dQueue.length) {
    host.innerHTML = '<div class="card"><p class="muted">Nothing matches those settings.</p></div>';
    return;
  }
  if (dPos >= dQueue.length) {
    const pct = dDone ? Math.round((dRight / dDone) * 100) : 0;
    host.innerHTML = `<div class="card"><h2 style="margin-top:0">Set finished</h2>
      <p class="scorebig">${dRight} / ${dDone}</p><p class="muted">${pct}%</p>
      <button id="d-again" class="primary">Go again</button></div>`;
    document.getElementById('d-again').addEventListener('click', buildDrills);
    return;
  }

  const t = dQueue[dPos];
  dAnswered = false;

  host.innerHTML = `
    <div class="card">
      <div class="row small muted" style="margin-bottom:8px">
        <strong style="color:var(--ink)">${dPos + 1} of ${dQueue.length}</strong>
        <span class="badge ${esc(t.difficulty)}">${esc(t.difficulty)}</span>
        <span class="badge">${esc(t.topic)}</span>
        <span class="badge">${esc(t.id)}</span>
      </div>
      <p class="small muted">${esc(t.preamble || '')}</p>
      <div class="codeblock">${numberedCode(t.snippet)}</div>
      <h3>What exactly does it print?</h3>
      <p class="small muted" style="margin-top:0">Type the output on one line. Extra spaces do not matter; the characters do.</p>
      <input type="text" id="d-guess" class="code oneline" spellcheck="false" autocomplete="off" placeholder="your answer">
      <div class="row" style="margin-top:10px">
        <button id="d-check" class="primary">Check</button>
        <button id="d-reveal">I do not know - show me</button>
        <button id="d-skip">Skip</button>
      </div>
    </div>
    <div id="d-verdict"></div>`;

  const g = document.getElementById('d-guess');
  g.focus();
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { if (dAnswered) nextDrill(); else checkDrill(); }
  });
  document.getElementById('d-check').addEventListener('click', checkDrill);
  document.getElementById('d-reveal').addEventListener('click', () => revealDrill(null));
  document.getElementById('d-skip').addEventListener('click', nextDrill);
}

function checkDrill() {
  if (dAnswered) return;
  const t = dQueue[dPos];
  const ok = flatten(document.getElementById('d-guess').value) === flatten(t.expected);
  dDone += 1;
  if (ok) dRight += 1;
  pushAttempt({
    ts: Date.now(), mode: 'tracing', score: ok ? 1 : 0, total: 1,
    difficulty: t.difficulty, wrongTopics: ok ? [] : [t.topic], seenTopics: [t.topic],
  });
  revealDrill(ok);
}

function revealDrill(ok) {
  dAnswered = true;
  const t = dQueue[dPos];
  const banner = ok === true
    ? '<div class="result-banner pass">Correct.</div>'
    : ok === false
      ? '<div class="result-banner fail">Not quite.</div>'
      : '<div class="result-banner warn">Here it is.</div>';
  const yours = ok === false
    ? `<div><div class="small muted">You typed</div><pre class="io bad">${esc(document.getElementById('d-guess').value || '(nothing)')}</pre></div>`
    : '';

  document.getElementById('d-verdict').innerHTML = `
    <div class="card">
      ${banner}
      ${t.caution ? `<div class="result-banner warn" style="font-weight:400">${esc(t.caution)}</div>` : ''}
      <div class="grid2" style="gap:10px">
        <div><div class="small muted">It prints</div><pre class="io good">${esc(t.expected)}</pre></div>
        ${yours}
      </div>
      <h3>Step by step</h3>
      <table class="data">
        <tr><th>What happens</th><th>State</th><th>Output so far</th></tr>
        ${t.trace.map((r) => `<tr><td>${esc(r.step)}</td>
          <td class="small muted">${esc(r.vars)}</td>
          <td><code>${r.out ? esc(r.out) : '<span class="muted">-</span>'}</code></td></tr>`).join('')}
      </table>
      <h3>The rule</h3>
      <p>${esc(t.explanation)}</p>
      <button id="d-next" class="primary">Next drill</button>
    </div>`;

  document.getElementById('d-next').addEventListener('click', nextDrill);
  document.getElementById('d-next').focus();
  drillStreak();
}

function nextDrill() {
  dPos += 1;
  renderDrill();
  window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------ */
/* Exam                                                                */
/* ------------------------------------------------------------------ */

let paper = [], eIndex = 0, eDeadline = null, eTicker = null, eFinished = false;

function setupExam() {
  document.getElementById('e-start').addEventListener('click', startExam);
  document.getElementById('e-prev').addEventListener('click', () => {
    if (eIndex > 0) { eIndex--; renderQuestion(); renderNav(); }
  });
  document.getElementById('e-next').addEventListener('click', () => {
    if (eIndex < paper.length - 1) { eIndex++; renderQuestion(); renderNav(); }
  });
  document.getElementById('e-mark').addEventListener('click', () => {
    paper[eIndex].marked = !paper[eIndex].marked; renderQuestion(); renderNav();
  });
  document.getElementById('e-clear').addEventListener('click', () => {
    paper[eIndex].chosen = null; renderQuestion(); renderNav();
  });
  document.getElementById('e-submit').addEventListener('click', () => submitExam(false));
  document.getElementById('e-again').addEventListener('click', () => {
    document.getElementById('exam-results').classList.add('hidden');
    document.getElementById('exam-setup').classList.remove('hidden');
    window.scrollTo(0, 0);
  });
  document.getElementById('e-filterall').addEventListener('click', () => {
    document.getElementById('e-filterall').classList.add('primary');
    document.getElementById('e-filterwrong').classList.remove('primary');
    renderReview('all');
  });
  document.getElementById('e-filterwrong').addEventListener('click', () => {
    document.getElementById('e-filterwrong').classList.add('primary');
    document.getElementById('e-filterall').classList.remove('primary');
    renderReview('wrong');
  });

  document.addEventListener('keydown', (e) => {
    if (currentView() !== 'exam') return;
    if (document.getElementById('exam-run').classList.contains('hidden')) return;
    if (e.key >= '1' && e.key <= '6') {
      const d = Number(e.key) - 1;
      if (d < paper[eIndex].q.options.length) {
        paper[eIndex].chosen = d; renderQuestion(); renderNav();
      }
    } else if (e.key === 'ArrowRight' && eIndex < paper.length - 1) {
      eIndex++; renderQuestion(); renderNav();
    } else if (e.key === 'ArrowLeft' && eIndex > 0) {
      eIndex--; renderQuestion(); renderNav();
    }
  });
}

function startExam() {
  const difficulty = document.getElementById('e-difficulty').value;
  const countSel = document.getElementById('e-count').value;
  const qtype = document.getElementById('e-qtype').value;
  const minutesSel = document.getElementById('e-minutes').value;

  let pool = MCQS.slice();
  if (difficulty !== 'Mixed') pool = pool.filter((q) => q.difficulty === difficulty);
  if (qtype !== 'all') pool = pool.filter((q) => q.type === qtype);
  if (!pool.length) {
    document.getElementById('e-msg').textContent = 'No questions match those settings.';
    return;
  }
  document.getElementById('e-msg').textContent = '';

  pool = shuffle(pool);
  const n = countSel === 'all' ? pool.length : Math.min(Number(countSel), pool.length);

  paper = pool.slice(0, n).map((q) => ({
    q,
    /* a fresh permutation each attempt, so "it was C last time" is useless */
    order: shuffle(q.options.map((_, i) => i)),
    chosen: null,
    marked: false,
  }));

  eIndex = 0;
  eFinished = false;
  const minutes = minutesSel === 'auto'
    ? Math.max(1, Math.round((paper.length * 90) / 60))
    : Number(minutesSel);
  eDeadline = minutes > 0 ? Date.now() + minutes * 60000 : null;

  document.getElementById('exam-setup').classList.add('hidden');
  document.getElementById('exam-results').classList.add('hidden');
  document.getElementById('exam-run').classList.remove('hidden');

  renderQuestion(); renderNav(); startTicker();
}

function startTicker() {
  clearInterval(eTicker);
  const el = document.getElementById('e-timer');
  if (!eDeadline) { el.textContent = 'no limit'; return; }
  const tick = () => {
    const left = Math.max(0, eDeadline - Date.now());
    const total = Math.floor(left / 1000);
    el.textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    el.classList.toggle('low', total <= 60);
    if (left <= 0) { clearInterval(eTicker); submitExam(true); }
  };
  tick();
  eTicker = setInterval(tick, 250);
}

function renderQuestion() {
  const item = paper[eIndex];
  const q = item.q;
  document.getElementById('e-progress').textContent = `Question ${eIndex + 1} of ${paper.length}`;
  document.getElementById('e-mark').textContent = item.marked ? 'Unmark' : 'Mark for review';

  document.getElementById('e-qcard').innerHTML = `
    <div class="row small muted" style="margin-bottom:8px">
      <span class="badge ${esc(q.difficulty)}">${esc(q.difficulty)}</span>
      <span class="badge">${esc(q.topic)}</span>
    </div>
    <p style="font-weight:600;margin-top:0">${esc(q.question)}</p>
    ${q.code ? `<div class="codeblock">${numberedCode(q.code)}</div>` : ''}
    <ul class="options ${q.type === 'knowledge' ? 'prose' : ''}" id="e-options">
      ${item.order.map((orig, d) => `<li>
        <label class="${item.chosen === d ? 'chosen' : ''}" data-d="${d}">
          <input type="radio" name="opt" ${item.chosen === d ? 'checked' : ''}>
          <span class="key">${LETTERS[d]}.</span>
          <span class="val">${esc(q.options[orig])}</span>
        </label></li>`).join('')}
    </ul>`;

  document.querySelectorAll('#e-options label').forEach((lab) => {
    lab.addEventListener('click', () => {
      item.chosen = Number(lab.dataset.d);
      renderQuestion(); renderNav();
    });
  });
}

function renderNav() {
  const host = document.getElementById('e-navgrid');
  host.innerHTML = paper.map((it, i) => {
    const cls = [it.chosen !== null ? 'answered' : '', it.marked ? 'marked' : '', i === eIndex ? 'current' : '']
      .filter(Boolean).join(' ');
    return `<button class="${cls}" data-i="${i}">${i + 1}</button>`;
  }).join('');
  host.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      eIndex = Number(b.dataset.i); renderQuestion(); renderNav();
    });
  });
}

function correctDisplayIndex(item) { return item.order.indexOf(item.q.answer); }

async function submitExam(auto) {
  if (eFinished) return;
  const unanswered = paper.filter((p) => p.chosen === null).length;
  if (!auto && unanswered > 0) {
    const go = await ask(`${unanswered} question${unanswered === 1 ? ' is' : 's are'} still unanswered. Submit anyway?`);
    if (!go) return;
  }
  eFinished = true;
  clearInterval(eTicker);

  let score = 0;
  const wrongTopics = [], seenTopics = [], byTopic = {};
  for (const item of paper) {
    const topic = item.q.topic;
    seenTopics.push(topic);
    byTopic[topic] = byTopic[topic] || { right: 0, total: 0 };
    byTopic[topic].total += 1;
    if (item.chosen !== null && item.chosen === correctDisplayIndex(item)) {
      score += 1; byTopic[topic].right += 1;
    } else {
      wrongTopics.push(topic);
    }
  }

  pushAttempt({
    ts: Date.now(), mode: 'exam', score, total: paper.length,
    difficulty: document.getElementById('e-difficulty').value, wrongTopics, seenTopics,
  });

  document.getElementById('exam-run').classList.add('hidden');
  document.getElementById('exam-results').classList.remove('hidden');
  window.scrollTo(0, 0);

  const pct = Math.round((score / paper.length) * 100);
  document.getElementById('e-scorebig').textContent = `${score} / ${paper.length}`;
  document.getElementById('e-scoresub').textContent =
    `${pct}%${auto ? ' - time ran out, so the paper was submitted for you' : ''}`;

  document.getElementById('e-bytopic').innerHTML =
    `<tr><th>Topic</th><th>Score</th></tr>` +
    Object.keys(byTopic).sort().map((t) => {
      const b = byTopic[t];
      const bad = b.right < b.total;
      return `<tr><td>${esc(t)}</td><td style="${bad ? 'color:var(--bad)' : ''}" class="${bad ? '' : 'muted'}">${b.right}/${b.total}</td></tr>`;
    }).join('');

  renderReview('all');
}

function renderReview(filter) {
  const host = document.getElementById('e-review');
  const blocks = paper.map((item, i) => {
    const q = item.q;
    const correct = correctDisplayIndex(item);
    const right = item.chosen === correct;
    const skipped = item.chosen === null;
    if (filter === 'wrong' && right) return '';

    const cls = right ? 'right' : skipped ? 'skipped' : 'wrong';
    const verdict = right ? 'Correct' : skipped ? 'Not answered' : 'Wrong';

    const opts = item.order.map((orig, d) => {
      const isCorrect = d === correct, isChosen = d === item.chosen;
      const klass = isCorrect ? 'correct' : isChosen ? 'wrong' : '';
      const tag = isCorrect ? ' &nbsp;<span class="small">&#10003; correct answer</span>'
        : isChosen ? ' &nbsp;<span class="small">&larr; you picked this</span>' : '';
      return `<li><label class="${klass}" style="cursor:default">
        <span class="key">${LETTERS[d]}.</span>
        <span class="val">${esc(q.options[orig])}</span>${tag}</label></li>`;
    }).join('');

    /* option_notes are written against the ORIGINAL order, so they have to
       be looked up through the shuffle, not by displayed position. */
    const notes = (q.option_notes || [])
      .map((note, orig) => ({ d: item.order.indexOf(orig), note, isCorrect: orig === q.answer }))
      .sort((a, b) => a.d - b.d)
      .map((n) => `<li><span class="k">${LETTERS[n.d]}</span>${n.isCorrect ? '<strong>Correct. </strong>' : ''}${esc(n.note)}</li>`)
      .join('');

    return `<div class="reviewq ${cls}">
      <div class="row small muted" style="margin-bottom:6px">
        <strong style="color:var(--ink)">Q${i + 1}</strong>
        <span class="badge ${esc(q.difficulty)}">${esc(q.difficulty)}</span>
        <span class="badge">${esc(q.topic)}</span>
        <span class="badge">${esc(verdict)}</span>
      </div>
      <p style="font-weight:600">${esc(q.question)}</p>
      ${q.code ? `<div class="codeblock">${numberedCode(q.code)}</div>` : ''}
      <ul class="options ${q.type === 'knowledge' ? 'prose' : ''}">${opts}</ul>
      <h3>Why</h3><p>${esc(q.explanation)}</p>
      ${notes ? `<ul class="whylist">${notes}</ul>` : ''}
    </div>`;
  }).join('');

  host.innerHTML = blocks || '<p class="muted">Nothing to show - you got everything right.</p>';
}

/* ------------------------------------------------------------------ */
/* Challenges (reference + self-check, no compiler)                    */
/* ------------------------------------------------------------------ */

let currentChallenge = null;

function setupChallenges() {
  renderChallengeList();
}

function renderChallengeList() {
  const host = document.getElementById('c-list');
  host.innerHTML = CHALLENGES.map((c, i) => {
    const active = currentChallenge && currentChallenge.id === c.id ? ' active' : '';
    return `<button class="item${active}" data-i="${i}">
      <span class="t">${esc(c.id)}. ${esc(c.title)}</span>
      <span class="m"><span class="badge ${esc(c.difficulty)}">${esc(c.difficulty)}</span> ${esc(c.topic)}</span>
    </button>`;
  }).join('');
  host.querySelectorAll('.item').forEach((b) => {
    b.addEventListener('click', () => selectChallenge(CHALLENGES[Number(b.dataset.i)]));
  });
}

function selectChallenge(c) {
  if (!c) return;
  currentChallenge = c;
  renderChallengeList();
  renderChallengeDetail();
}

function renderChallengeDetail() {
  const c = currentChallenge;
  let saved = null;
  try { saved = localStorage.getItem(draftKey(c.id)); } catch (e) { /* ignore */ }
  const code = saved !== null ? saved : c.starter;

  const samples = (c.samples || []).map((s) =>
    `<div class="grid2" style="gap:10px;margin-bottom:10px">
      <div><div class="small muted">Sample input</div><pre class="io">${esc(s.input || '(none)')}</pre></div>
      <div><div class="small muted">Sample output</div><pre class="io">${esc(s.output)}</pre></div>
    </div>`).join('');

  document.getElementById('c-detail').innerHTML = `
    <div class="card">
      <h1 style="margin-bottom:4px">${esc(c.title)}</h1>
      <p class="lede">
        <span class="badge ${esc(c.difficulty)}">${esc(c.difficulty)}</span>
        <span class="badge">${esc(c.topic)}</span>
        <span class="badge">${esc(c.id)}</span>
      </p>
      ${c.statement.split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}
      ${c.notes ? `<p class="small muted">${esc(c.notes)}</p>` : ''}
      <h3>Samples</h3>
      ${samples || '<p class="small muted">No sample given.</p>'}
    </div>

    <div class="editorcols">
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0">Your code</h3>
          <div class="row">
            <button id="c-copy" class="small">Copy</button>
            <button id="c-reset" class="small">Reset</button>
          </div>
        </div>
        <textarea class="code" id="c-editor" spellcheck="false"></textarea>
        <p class="small muted" style="margin-bottom:0">Saved in this browser as you type. Copy it into
        Code::Blocks, or into the local app, to compile and run it.</p>
      </div>

      <div>
        <div class="card">
          <h3 style="margin-top:0">Self-check</h3>
          <p class="small muted" style="margin-top:0">Run your program on your own machine, paste what it
          printed, and this compares it with the real expected output. Trailing spaces and line endings
          are ignored.</p>
          <div id="c-tests"></div>
        </div>
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h3 style="margin:0">Suggested solution</h3>
            <button id="c-showsol" class="small">Show</button>
          </div>
          <div id="c-solution"></div>
        </div>
      </div>
    </div>`;

  const ed = document.getElementById('c-editor');
  ed.value = code;
  ed.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const s = ed.selectionStart, t = ed.selectionEnd;
    ed.value = ed.value.slice(0, s) + '    ' + ed.value.slice(t);
    ed.selectionStart = ed.selectionEnd = s + 4;
  });
  let timer = null;
  ed.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(draftKey(c.id), ed.value); } catch (e) { /* ignore */ }
    }, 400);
  });

  document.getElementById('c-reset').addEventListener('click', () => {
    ed.value = c.starter;
    try { localStorage.removeItem(draftKey(c.id)); } catch (e) { /* ignore */ }
  });
  document.getElementById('c-copy').addEventListener('click', async () => {
    const btn = document.getElementById('c-copy');
    try {
      await navigator.clipboard.writeText(ed.value);
      btn.textContent = 'Copied';
    } catch (e) {
      ed.select();
      btn.textContent = 'Select and copy';
    }
    setTimeout(() => (btn.textContent = 'Copy'), 1500);
  });

  renderTests();
  document.getElementById('c-showsol').addEventListener('click', renderSolution);
}

function renderTests() {
  const c = currentChallenge;
  document.getElementById('c-tests').innerHTML = (c.tests || []).map((t, i) => `
    <div class="testrow" id="c-test-${i}">
      <div class="head">${esc(t.name || 'Test case ' + (i + 1))}</div>
      ${t.stdin ? `<div class="small muted">Input given to the program</div><pre class="io">${esc(t.stdin)}</pre>` : '<p class="small muted">No input.</p>'}
      <div class="small muted" style="margin-top:6px">What your program printed</div>
      <textarea class="io selfcheck" data-i="${i}" rows="3" spellcheck="false" placeholder="paste your output"></textarea>
      <div class="row" style="margin-top:6px">
        <button class="small c-cmp" data-i="${i}">Compare</button>
        <button class="small c-rev" data-i="${i}">Reveal expected</button>
      </div>
      <div class="cmp-out" data-i="${i}"></div>
    </div>`).join('');

  document.querySelectorAll('.c-cmp').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      const t = currentChallenge.tests[i];
      const typed = document.querySelector(`.selfcheck[data-i="${i}"]`).value;
      const ok = normalise(typed) === normalise(t.expected_stdout);
      const row = document.getElementById('c-test-' + i);
      row.classList.toggle('pass', ok);
      row.classList.toggle('fail', !ok);
      document.querySelector(`.cmp-out[data-i="${i}"]`).innerHTML = ok
        ? '<div class="result-banner pass" style="margin:8px 0 0">Matches.</div>'
        : `<div class="result-banner fail" style="margin:8px 0 0">Different.</div>
           <div class="grid2" style="gap:10px;margin-top:8px">
             <div><div class="small muted">Expected</div><pre class="io good">${esc(t.expected_stdout)}</pre></div>
             <div><div class="small muted">Yours</div><pre class="io bad">${esc(typed || '(nothing)')}</pre></div>
           </div>`;
    });
  });

  document.querySelectorAll('.c-rev').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      document.querySelector(`.cmp-out[data-i="${i}"]`).innerHTML =
        `<div class="small muted" style="margin-top:8px">Expected output</div>
         <pre class="io good">${esc(currentChallenge.tests[i].expected_stdout)}</pre>`;
    });
  });
}

function renderSolution() {
  const c = currentChallenge;
  document.getElementById('c-solution').innerHTML = `
    <div class="codeblock" style="margin-top:10px">${numberedCode(c.solution)}</div>
    <h3>Line by line</h3>
    <table class="explain">
      ${(c.explanation || []).map((e) => `<tr>
        <td class="ln">${esc(e.line)}</td>
        <td class="cd">${esc(e.code || '')}</td>
        <td>${esc(e.text)}</td></tr>`).join('')}
    </table>
    ${c.takeaway ? `<h3>Remember</h3><p>${esc(c.takeaway)}</p>` : ''}`;
  document.getElementById('c-showsol').textContent = 'Shown';
}
