/* Shared helpers: fetching, escaping, and the little progress store. */

const API = {
  async sections() {
    const r = await fetch('/api/sections');
    return (await r.json()).sections;
  },
  async challenges(section) {
    const r = await fetch(`/api/sections/${section}/challenges`);
    if (!r.ok) throw new Error('No challenges for that section yet.');
    return await r.json();
  },
  async mcqs(section) {
    const r = await fetch(`/api/sections/${section}/mcqs`);
    if (!r.ok) throw new Error('No MCQs for that section yet.');
    return await r.json();
  },
  async health() {
    const r = await fetch('/api/health');
    return await r.json();
  },
  async run(section, challengeId, code) {
    const r = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, challenge_id: challengeId, code }),
    });
    return await r.json();
  },
};

/* Never build HTML from content without this. */
function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function qs(name) {
  return new URLSearchParams(window.location.search).get(name);
}

/* --------------------------------------------------------------------- */
/* Progress: one localStorage key, deliberately simple.                   */
/* --------------------------------------------------------------------- */

const STORE_KEY = 'examprep.progress.v1';

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { attempts: [], challenges: {} };
    const data = JSON.parse(raw);
    return {
      attempts: Array.isArray(data.attempts) ? data.attempts : [],
      challenges: data.challenges && typeof data.challenges === 'object' ? data.challenges : {},
    };
  } catch (e) {
    return { attempts: [], challenges: {} };
  }
}

function saveProgress(p) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(p));
  } catch (e) {
    /* A full or blocked localStorage must not break the app. */
  }
}

function recordExamAttempt(attempt) {
  const p = loadProgress();
  p.attempts.push(attempt);
  if (p.attempts.length > 100) p.attempts = p.attempts.slice(-100);
  saveProgress(p);
}

function recordChallengeAttempt(section, id, solved) {
  const p = loadProgress();
  const key = `${section}:${id}`;
  const entry = p.challenges[key] || { attempts: 0, solved: false };
  entry.attempts += 1;
  if (solved) entry.solved = true;
  entry.last = Date.now();
  p.challenges[key] = entry;
  saveProgress(p);
}

/* Counts how often each topic appeared in a wrong answer. */
function weakestTopics(progress, limit = 6) {
  const wrong = {};
  const seen = {};
  for (const a of progress.attempts) {
    for (const t of a.wrongTopics || []) {
      wrong[t] = (wrong[t] || 0) + 1;
    }
    for (const t of a.seenTopics || []) {
      seen[t] = (seen[t] || 0) + 1;
    }
  }
  return Object.keys(wrong)
    .map((t) => ({
      topic: t,
      wrong: wrong[t],
      seen: seen[t] || wrong[t],
    }))
    .sort((a, b) => b.wrong - a.wrong || a.topic.localeCompare(b.topic))
    .slice(0, limit);
}

/* Fisher-Yates. Used for both question order and option order. */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatDate(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* Tab should indent inside a code box, not jump to the next control. */
function enableCodeEditing(textarea) {
  textarea.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.value = textarea.value.slice(0, start) + '    ' + textarea.value.slice(end);
    textarea.selectionStart = textarea.selectionEnd = start + 4;
  });
}

/* Renders code with a line number against every line. */
function numberedCode(code) {
  const lines = String(code).replace(/\r\n/g, '\n').split('\n');
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const width = String(lines.length).length;
  return lines
    .map(
      (line, i) =>
        `<div class="cline"><span class="cnum">${String(i + 1).padStart(width, ' ')}</span><span class="ctext">${esc(line) || '&nbsp;'}</span></div>`
    )
    .join('');
}
