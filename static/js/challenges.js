/* Coding challenges: pick one, write C, submit, read the verdict. */

const SECTION = qs('section') || 'c-programming';
const DRAFT_PREFIX = 'examprep.draft.';

let CHALLENGES = [];
let current = null;

/* ---------------------------------------------------------------- */

async function showGcc() {
  const el = document.getElementById('gccbadge');
  try {
    const h = await API.health();
    el.textContent = h.gcc_found ? `gcc ready (${h.flags})` : 'gcc NOT found';
    el.style.color = h.gcc_found ? '' : 'var(--bad)';
  } catch (e) {
    el.textContent = 'backend not reachable';
  }
}

function renderList() {
  const p = loadProgress();
  const host = document.getElementById('list');
  host.innerHTML = CHALLENGES.map((c, i) => {
    const done = p.challenges[`${SECTION}:${c.id}`];
    const tick = done && done.solved ? ' &#10003;' : '';
    const active = current && current.id === c.id ? ' active' : '';
    return `<button class="item${active}" data-i="${i}">
      <span class="t">${esc(c.id)}. ${esc(c.title)}${tick}</span>
      <span class="m"><span class="badge ${esc(c.difficulty)}">${esc(c.difficulty)}</span> ${esc(c.topic)}</span>
    </button>`;
  }).join('');

  host.querySelectorAll('.item').forEach((b) => {
    b.addEventListener('click', () => select(CHALLENGES[Number(b.dataset.i)]));
  });
}

function draftKey(id) {
  return `${DRAFT_PREFIX}${SECTION}.${id}`;
}

function select(c) {
  current = c;
  renderList();
  renderDetail();
  const url = new URL(window.location);
  url.searchParams.set('section', SECTION);
  url.searchParams.set('id', c.id);
  history.replaceState(null, '', url);
}

/* ---------------------------------------------------------------- */

function renderDetail() {
  const c = current;
  const saved = localStorage.getItem(draftKey(c.id));
  const code = saved !== null ? saved : c.starter;

  const samples = (c.samples || [])
    .map(
      (s) => `<div class="grid2" style="gap:10px;margin-bottom:10px">
        <div><div class="small muted">Sample input</div><pre class="io">${esc(s.input || '(none)')}</pre></div>
        <div><div class="small muted">Sample output</div><pre class="io">${esc(s.output)}</pre></div>
      </div>`
    )
    .join('');

  document.getElementById('detail').innerHTML = `
    <div class="card">
      <h1 style="margin-bottom:4px">${esc(c.title)}</h1>
      <p class="lede">
        <span class="badge ${esc(c.difficulty)}">${esc(c.difficulty)}</span>
        <span class="badge">${esc(c.topic)}</span>
        <span class="badge">${esc(c.id)}</span>
      </p>
      <div id="statement">${c.statement.split('\n\n').map((para) => `<p>${esc(para)}</p>`).join('')}</div>
      ${c.notes ? `<p class="small muted">${esc(c.notes)}</p>` : ''}
      <h3>Samples</h3>
      ${samples || '<p class="small muted">No sample given.</p>'}
    </div>

    <div class="editorcols">
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0">Your code</h3>
          <button id="reset" class="small">Reset to starter</button>
        </div>
        <textarea class="code" id="editor" spellcheck="false"></textarea>
        <div class="row" style="margin-top:10px">
          <button id="submit" class="primary">Submit</button>
          <button id="showsol">Show suggested solution</button>
          <span id="saving" class="small muted"></span>
        </div>
      </div>

      <div>
        <div class="card" id="output">
          <h3 style="margin-top:0">Result</h3>
          <p class="small muted">Submit your code and the checker will compile it with
          <code>gcc -Wall -Wextra -std=c11</code> and run every test case.</p>
        </div>
        <div id="solution"></div>
      </div>
    </div>
  `;

  const editor = document.getElementById('editor');
  editor.value = code;
  enableCodeEditing(editor);

  let saveTimer = null;
  editor.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      localStorage.setItem(draftKey(c.id), editor.value);
      const s = document.getElementById('saving');
      s.textContent = 'draft saved';
      setTimeout(() => (s.textContent = ''), 1200);
    }, 400);
  });

  document.getElementById('reset').addEventListener('click', () => {
    editor.value = c.starter;
    localStorage.removeItem(draftKey(c.id));
  });

  document.getElementById('submit').addEventListener('click', submit);
  document.getElementById('showsol').addEventListener('click', () => renderSolution(true));
}

/* ---------------------------------------------------------------- */

async function submit() {
  const btn = document.getElementById('submit');
  const out = document.getElementById('output');
  btn.disabled = true;
  out.innerHTML = '<h3 style="margin-top:0">Result</h3><p class="muted">Compiling and running...</p>';

  let res;
  try {
    res = await API.run(SECTION, current.id, document.getElementById('editor').value);
  } catch (e) {
    out.innerHTML = `<h3 style="margin-top:0">Result</h3>
      <div class="result-banner fail">Could not reach the backend. Is the server window still open?</div>`;
    btn.disabled = false;
    return;
  }
  btn.disabled = false;

  renderResult(res);
  recordChallengeAttempt(SECTION, current.id, !!res.all_passed);
  renderList();
  /* The point of the exercise is the explanation, so always show it. */
  renderSolution(false);
}

function renderResult(res) {
  const out = document.getElementById('output');

  if (res.stage === 'setup') {
    out.innerHTML = `<h3 style="margin-top:0">Result</h3>
      <div class="result-banner fail">${esc(res.message)}</div>`;
    return;
  }

  if (res.stage === 'compile') {
    out.innerHTML = `<h3 style="margin-top:0">Result</h3>
      <div class="result-banner fail">${esc(res.message)}</div>
      <h4>Compiler output</h4>
      <pre class="io bad">${esc(res.compiler_output || '(none)')}</pre>
      <p class="small muted">Read the first error first. Later errors are often knock-on effects of it.</p>`;
    return;
  }

  const warnings = (res.compiler_output || '').trim();
  const firstFail = res.results.find((r) => !r.passed);

  const rows = res.results
    .map((r, i) => {
      const cls = r.passed ? 'pass' : 'fail';
      const verdict = r.passed ? 'PASS' : 'FAIL';
      /* Only the first failing case gets the full actual-vs-expected dump,
         so the panel stays readable when several cases fail at once. */
      const detail =
        r.passed || r !== firstFail
          ? ''
          : `<div class="grid2" style="gap:10px;margin-top:8px">
              <div><div class="small muted">Expected</div><pre class="io good">${esc(r.expected)}</pre></div>
              <div><div class="small muted">Your output</div><pre class="io bad">${esc(r.actual || '(nothing)')}</pre></div>
            </div>
            ${r.stdin ? `<div class="small muted" style="margin-top:6px">Input given</div><pre class="io">${esc(r.stdin)}</pre>` : ''}
            ${r.stderr ? `<div class="small muted" style="margin-top:6px">stderr</div><pre class="io bad">${esc(r.stderr)}</pre>` : ''}
            ${r.exit_code !== null && r.exit_code !== 0 && !r.timed_out ? `<p class="small" style="color:var(--bad)">The program ended with exit code ${esc(r.exit_code)}. A crash usually means a bad pointer or an array index out of range.</p>` : ''}`;

      return `<div class="testrow ${cls}">
        <div class="head">${verdict} &nbsp; <span class="small" style="font-weight:400">${esc(r.name)}</span></div>
        ${detail}
      </div>`;
    })
    .join('');

  const banner = res.all_passed
    ? '<div class="result-banner pass">All test cases passed.</div>'
    : `<div class="result-banner fail">${res.results.filter((r) => r.passed).length} of ${res.results.length} test cases passed.</div>`;

  out.innerHTML = `<h3 style="margin-top:0">Result</h3>
    ${banner}
    ${rows}
    ${
      warnings
        ? `<h4>Compiler warnings</h4>
           <pre class="io">${esc(warnings)}</pre>
           <p class="small muted">It compiled, but gcc is pointing at something. In an exam these are usually real mistakes.</p>`
        : '<p class="small muted">No compiler warnings.</p>'
    }`;
}

/* ---------------------------------------------------------------- */

function renderSolution(scrollTo) {
  const c = current;
  const host = document.getElementById('solution');

  host.innerHTML = `
    <div class="card">
      <h3 style="margin-top:0">Suggested solution</h3>
      <div class="codeblock">${numberedCode(c.solution)}</div>

      <h3>Line by line</h3>
      <table class="explain">
        ${(c.explanation || [])
          .map(
            (e) => `<tr>
              <td class="ln">${esc(e.line)}</td>
              <td class="cd">${esc(e.code || '')}</td>
              <td>${esc(e.text)}</td>
            </tr>`
          )
          .join('')}
      </table>
      ${c.takeaway ? `<h3>Remember</h3><p>${esc(c.takeaway)}</p>` : ''}
    </div>`;

  if (scrollTo) host.scrollIntoView({ behavior: 'auto', block: 'start' });
}

/* ---------------------------------------------------------------- */

(async function init() {
  showGcc();
  try {
    const data = await API.challenges(SECTION);
    CHALLENGES = data.challenges || [];
  } catch (e) {
    document.getElementById('list').innerHTML = `<p class="small" style="color:var(--bad)">${esc(e.message)}</p>`;
    return;
  }
  const wanted = qs('id');
  current = CHALLENGES.find((c) => c.id === wanted) || CHALLENGES[0] || null;
  renderList();
  if (current) renderDetail();
})();
