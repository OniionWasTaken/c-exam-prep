/* Predict-the-output drills: read a fragment, type what it prints, then
   compare against a step-by-step trace. No compiler needed at run time -
   every expected answer was produced by gcc when the content was built. */

const SECTION = qs('section') || 'c-programming';

let ALL = [];
let queue = [];
let pos = 0;
let answered = false;
let right = 0;
let done = 0;

/* The student's typing should not have to match our spacing exactly, so
   collapse every run of whitespace. Everything else is compared exactly,
   including case and punctuation. */
function flatten(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function buildQueue() {
  const diff = document.getElementById('difficulty').value;
  const topic = document.getElementById('topic').value;
  const order = document.getElementById('order').value;

  let pool = ALL.slice();
  if (diff !== 'Mixed') pool = pool.filter((t) => t.difficulty === diff);
  if (topic !== 'all') pool = pool.filter((t) => t.topic === topic);

  queue = order === 'shuffle' ? shuffle(pool) : pool;
  pos = 0;
  right = 0;
  done = 0;
  render();
}

function showStreak() {
  const el = document.getElementById('streak');
  if (!done) {
    el.textContent = `${queue.length} drill${queue.length === 1 ? '' : 's'} in this set.`;
  } else {
    const left = Math.max(0, queue.length - pos - (answered ? 1 : 0));
    el.textContent = `${right} right out of ${done} answered - ${left} left in this set.`;
  }
}

function render() {
  const host = document.getElementById('drill');
  showStreak();

  if (!queue.length) {
    host.innerHTML = '<div class="card"><p class="muted">Nothing matches those settings.</p></div>';
    return;
  }

  if (pos >= queue.length) {
    const pct = done ? Math.round((right / done) * 100) : 0;
    host.innerHTML = `<div class="card">
      <h2 style="margin-top:0">Set finished</h2>
      <p class="scorebig">${right} / ${done}</p>
      <p class="muted">${pct}%</p>
      <button id="again" class="primary">Go again</button>
    </div>`;
    document.getElementById('again').addEventListener('click', buildQueue);
    return;
  }

  const t = queue[pos];
  answered = false;

  host.innerHTML = `
    <div class="card">
      <div class="row small muted" style="margin-bottom:8px">
        <strong style="color:var(--ink)">${pos + 1} of ${queue.length}</strong>
        <span class="badge ${esc(t.difficulty)}">${esc(t.difficulty)}</span>
        <span class="badge">${esc(t.topic)}</span>
        <span class="badge">${esc(t.id)}</span>
      </div>
      <p class="small muted">${esc(t.preamble || '')}</p>
      <div class="codeblock">${numberedCode(t.snippet)}</div>

      <h3>What exactly does it print?</h3>
      <p class="small muted" style="margin-top:0">Type the output on one line. Extra spaces do not matter; the characters do.</p>
      <input type="text" id="guess" class="code" spellcheck="false" autocomplete="off"
             style="width:100%;min-height:0;padding:10px 12px" placeholder="your answer">
      <div class="row" style="margin-top:10px">
        <button id="check" class="primary">Check</button>
        <button id="reveal">I do not know - show me</button>
        <button id="skip">Skip</button>
      </div>
    </div>
    <div id="verdict"></div>`;

  const guess = document.getElementById('guess');
  guess.focus();
  guess.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (answered) next();
      else check();
    }
  });
  document.getElementById('check').addEventListener('click', check);
  document.getElementById('reveal').addEventListener('click', () => reveal(null));
  document.getElementById('skip').addEventListener('click', next);
}

function check() {
  if (answered) return;
  const typed = document.getElementById('guess').value;
  const t = queue[pos];
  const ok = flatten(typed) === flatten(t.expected);
  done += 1;
  if (ok) right += 1;
  recordTracingAttempt(t, ok);
  reveal(ok);
}

function reveal(ok) {
  answered = true;
  const t = queue[pos];
  const host = document.getElementById('verdict');

  const banner =
    ok === true
      ? '<div class="result-banner pass">Correct.</div>'
      : ok === false
        ? '<div class="result-banner fail">Not quite.</div>'
        : '<div class="result-banner warn">Here it is.</div>';

  const yours =
    ok === false
      ? `<div><div class="small muted">You typed</div><pre class="io bad">${esc(document.getElementById('guess').value || '(nothing)')}</pre></div>`
      : '';

  host.innerHTML = `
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
        ${t.trace
          .map(
            (r) => `<tr>
              <td>${esc(r.step)}</td>
              <td class="small muted">${esc(r.vars)}</td>
              <td><code>${r.out ? esc(r.out) : '<span class="muted">-</span>'}</code></td>
            </tr>`
          )
          .join('')}
      </table>

      <h3>The rule</h3>
      <p>${esc(t.explanation)}</p>

      <button id="next" class="primary">Next drill</button>
    </div>`;

  document.getElementById('next').addEventListener('click', next);
  document.getElementById('next').focus();
  showStreak();
}

function next() {
  pos += 1;
  render();
  window.scrollTo(0, 0);
}

/* Wrong drills feed the same "weakest topics" panel as exam mode. */
function recordTracingAttempt(t, ok) {
  const p = loadProgress();
  p.attempts.push({
    ts: Date.now(),
    section: SECTION,
    mode: 'tracing',
    score: ok ? 1 : 0,
    total: 1,
    difficulty: t.difficulty,
    wrongTopics: ok ? [] : [t.topic],
    seenTopics: [t.topic],
  });
  if (p.attempts.length > 400) p.attempts = p.attempts.slice(-400);
  saveProgress(p);
}

/* ------------------------------------------------------------------ */

(async function init() {
  let data;
  try {
    const r = await fetch(`/api/sections/${SECTION}/tracing`);
    if (!r.ok) throw new Error('No tracing drills for that section yet.');
    data = await r.json();
  } catch (e) {
    document.getElementById('drill').innerHTML =
      `<div class="card"><p class="small" style="color:var(--bad)">${esc(e.message)}</p></div>`;
    return;
  }

  ALL = data.tracing || [];
  document.getElementById('intro').textContent = data.intro || '';
  document.getElementById('bankinfo').textContent = `${ALL.length} drills`;

  const topics = [...new Set(ALL.map((t) => t.topic))].sort();
  const sel = document.getElementById('topic');
  for (const name of topics) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    sel.appendChild(opt);
  }

  ['difficulty', 'topic', 'order'].forEach((id) =>
    document.getElementById(id).addEventListener('change', buildQueue)
  );
  document.getElementById('restart').addEventListener('click', buildQueue);

  buildQueue();
})();
