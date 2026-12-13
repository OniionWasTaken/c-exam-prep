/* Home page: the section list and a simple progress summary. */

async function showGccBadge() {
  const el = document.getElementById('gccbadge');
  try {
    const h = await API.health();
    el.textContent = h.gcc_found ? `gcc ready (${h.flags})` : 'gcc NOT found';
    el.style.color = h.gcc_found ? '' : 'var(--bad)';
    el.title = h.gcc_found ? `${h.gcc_path}\n${h.gcc_version}` : 'See README: Installing gcc';
  } catch (e) {
    el.textContent = 'backend not reachable';
  }
}

async function showSections() {
  const host = document.getElementById('sections');
  const sections = await API.sections();

  host.innerHTML = sections
    .map((s) => {
      if (!s.active) {
        return `<div class="card">
          <h3 style="margin-top:0">${esc(s.name)} <span class="badge">not set up</span></h3>
          <p class="small muted">${esc(s.description)}</p>
        </div>`;
      }
      return `<div class="card">
        <h3 style="margin-top:0">${esc(s.name)}</h3>
        <p class="small muted">${esc(s.code)}</p>
        <p class="small">${esc(s.description)}</p>
        <div class="row">
          <a class="btn primary" href="/exam?section=${encodeURIComponent(s.id)}">Exam mode</a>
          <a class="btn" href="/tracing?section=${encodeURIComponent(s.id)}">Predict the output</a>
          <a class="btn" href="/challenges?section=${encodeURIComponent(s.id)}">Challenges</a>
        </div>
      </div>`;
    })
    .join('');
}

function showProgress() {
  const p = loadProgress();

  /* --- past attempts ------------------------------------------------- */
  const attempts = p.attempts.slice().reverse().slice(0, 10);
  const aHost = document.getElementById('attempts');
  if (!attempts.length) {
    aHost.innerHTML = '<p class="small muted">No exams taken yet.</p>';
  } else {
    aHost.innerHTML = `<table class="data">
      <tr><th>When</th><th>Set</th><th>Score</th></tr>
      ${attempts
        .map((a) => {
          const pct = a.total ? Math.round((a.score / a.total) * 100) : 0;
          return `<tr>
            <td class="small">${esc(formatDate(a.ts))}</td>
            <td class="small">${esc(a.difficulty || 'Mixed')} &middot; ${esc(a.total)} Q</td>
            <td><strong>${esc(a.score)}/${esc(a.total)}</strong> <span class="muted small">${pct}%</span></td>
          </tr>`;
        })
        .join('')}
    </table>`;
  }

  /* --- weakest topics ------------------------------------------------ */
  const weak = weakestTopics(p);
  const wHost = document.getElementById('weak');
  if (!weak.length) {
    wHost.innerHTML = '<p class="small muted">Nothing yet. Sit an exam and the topics you miss show up here.</p>';
  } else {
    const max = weak[0].wrong;
    wHost.innerHTML = `<table class="data">
      ${weak
        .map(
          (w) => `<tr>
          <td>${esc(w.topic)}</td>
          <td style="width:40%"><div class="bar"><span style="width:${Math.round((w.wrong / max) * 100)}%"></span></div></td>
          <td class="small muted" style="width:90px">${w.wrong} wrong</td>
        </tr>`
        )
        .join('')}
    </table>`;
  }

  /* --- challenges ----------------------------------------------------- */
  const keys = Object.keys(p.challenges);
  const solved = keys.filter((k) => p.challenges[k].solved);
  const sHost = document.getElementById('solved');
  if (!keys.length) {
    sHost.innerHTML = '<p class="small muted">No challenges attempted yet.</p>';
  } else {
    sHost.innerHTML = `<p><strong>${solved.length}</strong> solved out of <strong>${keys.length}</strong> attempted.</p>
      <p class="small muted">${esc(solved.map((k) => k.split(':')[1]).sort().join(', ')) || '&mdash;'}</p>`;
  }
}

document.getElementById('clear').addEventListener('click', () => {
  if (confirm('Delete all saved scores and challenge progress on this computer?')) {
    localStorage.removeItem(STORE_KEY);
    showProgress();
  }
});

showGccBadge();
showSections().catch((e) => {
  document.getElementById('sections').innerHTML =
    `<div class="card"><p class="small" style="color:var(--bad)">${esc(e.message)}</p></div>`;
});
showProgress();
