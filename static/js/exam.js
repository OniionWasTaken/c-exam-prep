/* Exam mode: timed, one question at a time, full review afterwards. */

const SECTION = qs('section') || 'c-programming';
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

let BANK = [];
let paper = [];      // the questions for this attempt, in their shuffled order
let index = 0;
let deadline = null; // ms timestamp, or null for no limit
let ticker = null;
let finished = false;

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

(async function init() {
  try {
    const data = await API.mcqs(SECTION);
    BANK = data.mcqs || [];
    document.getElementById('bankinfo').textContent = `${BANK.length} questions in the bank`;
  } catch (e) {
    document.getElementById('setupmsg').textContent = e.message;
  }
})();

document.getElementById('start').addEventListener('click', startExam);

function startExam() {
  const difficulty = document.getElementById('difficulty').value;
  const countSel = document.getElementById('count').value;
  const qtype = document.getElementById('qtype').value;
  const minutesSel = document.getElementById('minutes').value;

  let pool = BANK.slice();
  if (difficulty !== 'Mixed') pool = pool.filter((q) => q.difficulty === difficulty);
  if (qtype !== 'all') pool = pool.filter((q) => q.type === qtype);

  if (!pool.length) {
    document.getElementById('setupmsg').textContent = 'No questions match those settings.';
    return;
  }

  pool = shuffle(pool);
  const n = countSel === 'all' ? pool.length : Math.min(Number(countSel), pool.length);
  const picked = pool.slice(0, n);

  paper = picked.map((q) => ({
    q,
    /* A fresh permutation of the option positions for every attempt, so you
       cannot remember "the answer was C" from last time. */
    order: shuffle(q.options.map((_, i) => i)),
    chosen: null,
    marked: false,
  }));

  index = 0;
  finished = false;

  const minutes = minutesSel === 'auto' ? Math.max(1, Math.round((paper.length * 90) / 60)) : Number(minutesSel);
  deadline = minutes > 0 ? Date.now() + minutes * 60000 : null;

  document.getElementById('setup').classList.add('hidden');
  document.getElementById('results').classList.add('hidden');
  document.getElementById('exam').classList.remove('hidden');

  renderQuestion();
  renderNav();
  startTicker();
}

/* ------------------------------------------------------------------ */
/* Timer                                                               */
/* ------------------------------------------------------------------ */

function startTicker() {
  clearInterval(ticker);
  const el = document.getElementById('timer');
  if (!deadline) {
    el.textContent = 'no limit';
    return;
  }
  const tick = () => {
    const left = Math.max(0, deadline - Date.now());
    const total = Math.floor(left / 1000);
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    el.textContent = `${mm}:${ss}`;
    el.classList.toggle('low', total <= 60);
    if (left <= 0) {
      clearInterval(ticker);
      submitExam(true);
    }
  };
  tick();
  ticker = setInterval(tick, 250);
}

/* ------------------------------------------------------------------ */
/* Question view                                                       */
/* ------------------------------------------------------------------ */

function renderQuestion() {
  const item = paper[index];
  const q = item.q;
  const prose = q.type === 'knowledge';

  document.getElementById('progress').textContent = `Question ${index + 1} of ${paper.length}`;
  document.getElementById('markbtn').textContent = item.marked ? 'Unmark' : 'Mark for review';

  document.getElementById('qcard').innerHTML = `
    <div class="row small muted" style="margin-bottom:8px">
      <span class="badge ${esc(q.difficulty)}">${esc(q.difficulty)}</span>
      <span class="badge">${esc(q.topic)}</span>
    </div>
    <p style="font-weight:600;margin-top:0">${esc(q.question)}</p>
    ${q.code ? `<div class="codeblock">${numberedCode(q.code)}</div>` : ''}
    <ul class="options ${prose ? 'prose' : ''}" id="options">
      ${item.order
        .map(
          (origIdx, display) => `<li>
            <label class="${item.chosen === display ? 'chosen' : ''}" data-d="${display}">
              <input type="radio" name="opt" value="${display}" ${item.chosen === display ? 'checked' : ''}>
              <span class="key">${LETTERS[display]}.</span>
              <span class="val">${esc(q.options[origIdx])}</span>
            </label>
          </li>`
        )
        .join('')}
    </ul>`;

  document.querySelectorAll('#options label').forEach((lab) => {
    lab.addEventListener('click', () => {
      item.chosen = Number(lab.dataset.d);
      renderQuestion();
      renderNav();
    });
  });
}

function renderNav() {
  const host = document.getElementById('navgrid');
  host.innerHTML = paper
    .map((it, i) => {
      const cls = [
        it.chosen !== null ? 'answered' : '',
        it.marked ? 'marked' : '',
        i === index ? 'current' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<button class="${cls}" data-i="${i}">${i + 1}</button>`;
    })
    .join('');
  host.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      index = Number(b.dataset.i);
      renderQuestion();
      renderNav();
    });
  });
}

document.getElementById('prev').addEventListener('click', () => {
  if (index > 0) { index--; renderQuestion(); renderNav(); }
});
document.getElementById('next').addEventListener('click', () => {
  if (index < paper.length - 1) { index++; renderQuestion(); renderNav(); }
});
document.getElementById('markbtn').addEventListener('click', () => {
  paper[index].marked = !paper[index].marked;
  renderQuestion();
  renderNav();
});
document.getElementById('clearans').addEventListener('click', () => {
  paper[index].chosen = null;
  renderQuestion();
  renderNav();
});
document.getElementById('submitbtn').addEventListener('click', () => submitExam(false));

/* ------------------------------------------------------------------ */
/* Marking                                                             */
/* ------------------------------------------------------------------ */

function correctDisplayIndex(item) {
  return item.order.indexOf(item.q.answer);
}

function submitExam(auto) {
  if (finished) return;
  const unanswered = paper.filter((p) => p.chosen === null).length;
  if (!auto && unanswered > 0) {
    if (!confirm(`${unanswered} question${unanswered === 1 ? ' is' : 's are'} still unanswered. Submit anyway?`)) return;
  }
  finished = true;
  clearInterval(ticker);

  let score = 0;
  const wrongTopics = [];
  const seenTopics = [];
  const byTopic = {};

  for (const item of paper) {
    const topic = item.q.topic;
    seenTopics.push(topic);
    byTopic[topic] = byTopic[topic] || { right: 0, total: 0 };
    byTopic[topic].total += 1;
    if (item.chosen !== null && item.chosen === correctDisplayIndex(item)) {
      score += 1;
      byTopic[topic].right += 1;
    } else {
      wrongTopics.push(topic);
    }
  }

  recordExamAttempt({
    ts: Date.now(),
    section: SECTION,
    score,
    total: paper.length,
    difficulty: document.getElementById('difficulty').value,
    wrongTopics,
    seenTopics,
  });

  showResults(score, byTopic, auto);
}

function showResults(score, byTopic, auto) {
  document.getElementById('exam').classList.add('hidden');
  document.getElementById('results').classList.remove('hidden');
  window.scrollTo(0, 0);

  const pct = Math.round((score / paper.length) * 100);
  document.getElementById('scorebig').textContent = `${score} / ${paper.length}`;
  document.getElementById('scoresub').textContent =
    `${pct}%${auto ? ' - time ran out, so the paper was submitted for you' : ''}`;

  const topics = Object.keys(byTopic).sort();
  document.getElementById('bytopic').innerHTML =
    `<tr><th>Topic</th><th>Score</th></tr>` +
    topics
      .map((t) => {
        const b = byTopic[t];
        const bad = b.right < b.total;
        return `<tr><td>${esc(t)}</td><td class="${bad ? '' : 'muted'}" style="${bad ? 'color:var(--bad)' : ''}">${b.right}/${b.total}</td></tr>`;
      })
      .join('');

  renderReview('all');
}

/* ------------------------------------------------------------------ */
/* Review                                                              */
/* ------------------------------------------------------------------ */

function renderReview(filter) {
  const host = document.getElementById('review');

  const blocks = paper
    .map((item, i) => {
      const q = item.q;
      const correct = correctDisplayIndex(item);
      const right = item.chosen === correct;
      const skipped = item.chosen === null;
      if (filter === 'wrong' && right) return '';

      const cls = right ? 'right' : skipped ? 'skipped' : 'wrong';
      const verdict = right ? 'Correct' : skipped ? 'Not answered' : 'Wrong';

      const opts = item.order
        .map((origIdx, display) => {
          const isCorrect = display === correct;
          const isChosen = display === item.chosen;
          const klass = isCorrect ? 'correct' : isChosen ? 'wrong' : '';
          const tag = isCorrect ? ' &nbsp;<span class="small">&#10003; correct answer</span>'
            : isChosen ? ' &nbsp;<span class="small">&larr; you picked this</span>' : '';
          return `<li><label class="${klass}" style="cursor:default">
              <span class="key">${LETTERS[display]}.</span>
              <span class="val">${esc(q.options[origIdx])}</span>${tag}
            </label></li>`;
        })
        .join('');

      /* option_notes are written against the ORIGINAL option order, so they
         have to be looked up through the shuffle, not by display position. */
      const notes = (q.option_notes || [])
        .map((note, origIdx) => {
          const display = item.order.indexOf(origIdx);
          return { display, note, isCorrect: origIdx === q.answer };
        })
        .sort((a, b) => a.display - b.display)
        .map(
          (n) =>
            `<li><span class="k">${LETTERS[n.display]}</span>${n.isCorrect ? '<strong>Correct. </strong>' : ''}${esc(n.note)}</li>`
        )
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
        <h3>Why</h3>
        <p>${esc(q.explanation)}</p>
        ${notes ? `<ul class="whylist">${notes}</ul>` : ''}
      </div>`;
    })
    .join('');

  host.innerHTML = blocks || '<p class="muted">Nothing to show - you got everything right.</p>';
}

document.getElementById('filterall').addEventListener('click', () => {
  document.getElementById('filterall').classList.add('primary');
  document.getElementById('filterwrong').classList.remove('primary');
  renderReview('all');
});
document.getElementById('filterwrong').addEventListener('click', () => {
  document.getElementById('filterwrong').classList.add('primary');
  document.getElementById('filterall').classList.remove('primary');
  renderReview('wrong');
});
document.getElementById('again').addEventListener('click', () => {
  document.getElementById('results').classList.add('hidden');
  document.getElementById('setup').classList.remove('hidden');
  window.scrollTo(0, 0);
});

/* Keyboard: 1-4 pick an option, arrows move. Faster than clicking. */
document.addEventListener('keydown', (e) => {
  if (document.getElementById('exam').classList.contains('hidden')) return;
  if (e.key >= '1' && e.key <= '6') {
    const d = Number(e.key) - 1;
    if (d < paper[index].q.options.length) {
      paper[index].chosen = d;
      renderQuestion();
      renderNav();
    }
  } else if (e.key === 'ArrowRight' && index < paper.length - 1) {
    index++; renderQuestion(); renderNav();
  } else if (e.key === 'ArrowLeft' && index > 0) {
    index--; renderQuestion(); renderNav();
  }
});
