// Browser side of the brain page: hash routing, tabs, decisions tree, loops,
// calendar, per-card graph and search. When served by the local app (D.api is set),
// tick boxes and answer boxes write to the vault; as a static file it is read-only.
(() => {
  const D = JSON.parse(document.getElementById('data').textContent);
  const API = D.api;
  const byId = new Map(D.docs.map((d) => [d.id, d]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const TYPE = { project: 'Project', note: 'Note', person: 'Person', core: 'Core' };
  const STATUSES = ['live', 'building', 'planning', 'idea', 'paused', 'dead'];
  const niceDate = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
  const daysAgo = (iso) => Math.round((Date.parse(D.today) - Date.parse(iso)) / 86400000);

  const pill = (t) => `<span class="pill t-${t}">${TYPE[t] ?? t}</span>`;
  const statusPill = (s) => (s ? `<span class="status s-${esc(s)}">${esc(s)}</span>` : '');
  const link = (id, label) => {
    const d = byId.get(id);
    return d ? `<a class="wl t-${d.type}" href="#/${encodeURI(id)}">${esc(label ?? d.title)}</a>` : esc(label ?? id);
  };
  const tile = (label, n, href, warn) => `<a class="tile${warn && n ? ' warn' : ''}" href="${href}"><span class="muted small">${label}</span><b>${n}</b></a>`;
  const refAttrs = (r) => `data-id="${esc(r.id)}" data-line="${r.line}" data-hash="${esc(r.hash)}"`;
  const tickBox = (r) => (API ? `<input type="checkbox" class="tick" title="Tick off in the vault" ${refAttrs(r)}>` : '<span class="dot">•</span>');

  // ---------- writing (local app only) ----------
  async function post(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-brain-token': API.token },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
  }
  const refOf = (el) => ({ id: el.dataset.id, line: Number(el.dataset.line), hash: el.dataset.hash });

  // ---------- shared lists ----------
  const decRow = (d) =>
    `<div><span class="date">${d.date}</span>${d.mentions.length ? d.mentions.map((m) => link(m)).join(' · ') + ' — ' : esc(d.topic) + ' — '}${d.textHtml}
     ${d.reverses.length ? ` <span class="pill warn">reverses ${d.reverses.join(', ')}</span>` : ''}<div class="why">${d.whyHtml}</div></div>`;
  const decList = (list) => `<div class="rows">${list.map(decRow).join('')}</div>`;

  function questionList(list) {
    if (!list.length) return '<p class="muted">Nothing waiting. Add <code>- [ ] DECIDE: …</code> to any file to put a question here.</p>';
    return `<div class="rows">${list
      .map(
        (q) => `<div>${link(q.ref.id)}<div>${q.html}</div>
        ${
          API
            ? `<form class="answer" ${refAttrs(q.ref)}><input name="a" placeholder="Your answer" autocomplete="off"><button>Answer</button><span class="err small"></span></form>`
            : '<div class="muted small">Run the local app to answer here.</div>'
        }</div>`,
      )
      .join('')}</div>`;
  }

  function todoList(todos) {
    const urgent = todos.filter((t) => t.urgent);
    const rest = todos.filter((t) => !t.urgent);
    const byProject = new Map();
    for (const t of rest) {
      if (!byProject.has(t.ref.id)) byProject.set(t.ref.id, []);
      byProject.get(t.ref.id).push(t);
    }
    return `<div class="rows">${urgent.map((t) => `<div class="todo">${tickBox(t.ref)}<div><span class="pill urgent">urgent</span> ${t.html} <span class="muted small">· ${link(t.ref.id)}</span></div></div>`).join('')}</div>
      <details><summary class="muted" style="cursor:pointer;margin-top:10px">All ${rest.length} other next steps, by project</summary>
      ${[...byProject].map(([id, ts]) => `<h3>${link(id)}</h3><div class="rows">${ts.map((t) => `<div class="todo">${tickBox(t.ref)}<div>${t.html}</div></div>`).join('')}</div>`).join('')}</details>`;
  }

  function changedList() {
    if (!D.changed.length) return '<p class="muted">Nothing changed in the last 48 hours.</p>';
    const shown = D.changed.slice(0, 15);
    const ago = (t) => {
      const h = Math.round((Date.parse(D.generatedAt) - Date.parse(t)) / 3600000);
      return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
    };
    return `<div class="rows">${shown.map((c) => `<div>${c.isNew ? '<span class="pill new">new</span> ' : ''}${link(c.id)} <span class="muted small">${ago(c.mtime)}</span></div>`).join('')}</div>
      ${D.changed.length > shown.length ? `<p class="muted small">and ${D.changed.length - shown.length} more</p>` : ''}`;
  }

  function quietList() {
    if (!D.quiet.length) return '<p class="muted">Nobody is overdue. Put <code>keep_in_touch: 30</code> on a person’s card to be reminded after 30 days.</p>';
    return `<div class="rows">${D.quiet.map((q) => `<div>${link(q.id)} <span class="muted small">last contact ${niceDate(q.lastContact)} · ${q.days} days, aim ${q.every}</span></div>`).join('')}</div>`;
  }

  // ---------- views ----------
  function home() {
    const count = (s) => D.docs.filter((d) => d.type === 'project' && d.status === s).length;
    const memory = byId.get('MEMORY');
    return `<section class="tiles">
        ${tile('Waiting on you', D.questions.length, '#decisions', true)}${tile('Open loops', D.loops.filter((l) => !l.done).length, '#loops', true)}
        ${tile('Urgent to-dos', D.todos.filter((t) => t.urgent).length, '#home', true)}${tile('Gone quiet', D.quiet.length, '#people', true)}
        ${tile('Live projects', count('live'), '#projects')}${tile('Decisions logged', D.decisions.length, '#decisions')}
      </section>
      <div class="cols">
        <div><h2>Waiting on you</h2>${questionList(D.questions)}</div>
        <div><h2>What changed <span class="muted small">last 48 hours</span></h2>${changedList()}</div>
      </div>
      <div class="cols">
        <div><h2>To do</h2>${todoList(D.todos)}</div>
        <div><h2>Gone quiet <span class="muted small">longer than you meant to leave it</span></h2>${quietList()}</div>
      </div>
      <h2>Latest decisions</h2>${decList(D.decisions.slice(0, 8))}
      <p><a href="#decisions">All ${D.decisions.length} decisions →</a></p>
      ${memory ? `<h2>Always-on facts</h2><div class="card doc">${memory.html}</div>` : ''}`;
  }

  let loopFilter = 'open';
  function loops() {
    const list = D.loops.filter((l) => (loopFilter === 'all' ? true : loopFilter === 'done' ? l.done : !l.done));
    const sections = new Map();
    for (const l of [...list].sort((a, b) => (a.done === b.done ? (a.iso < b.iso ? -1 : 1) : a.done ? 1 : -1))) {
      if (!sections.has(l.section)) sections.set(l.section, []);
      sections.get(l.section).push(l);
    }
    const open = D.loops.filter((l) => !l.done).length;
    return `<div class="bar">${['open', 'done', 'all'].map((f) => `<button data-act="loops" data-v="${f}" class="${f === loopFilter ? 'on' : ''}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}
        <span class="muted small">${open} open, ${D.loops.length - open} done · ${link('projects/open-loops', 'Open loops page')}</span></div>
      ${
        sections.size
          ? [...sections]
              .map(
                ([s, ls]) => `<h2>${esc(s)} <span class="muted small">${ls.length}</span></h2><div class="rows">${ls
                  .map(
                    (l) => `<div class="todo${l.done ? ' done' : ''}">${l.done ? '<span class="dot">✓</span>' : tickBox(l.ref)}<div>
                      <span class="date">${l.date}</span>${!l.done ? `<span class="pill${daysAgo(l.iso) > 7 ? ' urgent' : ''}">${daysAgo(l.iso)}d</span> ` : ''}${l.ticket ? `<span class="chip">${esc(l.ticket)}</span> ` : ''}${l.html}</div></div>`,
                  )
                  .join('')}</div>`,
              )
              .join('')
          : '<p class="muted">Nothing here.</p>'
      }`;
  }

  let decMode = 'tree';
  function decisions() {
    return `<div class="bar">
        <button data-act="mode" data-v="tree" class="${decMode === 'tree' ? 'on' : ''}">Tree</button>
        <button data-act="mode" data-v="timeline" class="${decMode === 'timeline' ? 'on' : ''}">Timeline</button>
        <input id="dfilter" placeholder="Filter decisions, e.g. hosting, supplier" autocomplete="off">
      </div>
      <h2>Waiting on you <span class="muted small">${D.questions.length}</span></h2>${questionList(D.questions)}
      <p class="muted small" style="margin-top:20px">${D.decisions.length} decisions. Amber leaves are the open questions above.</p>
      <div id="dbody">${decMode === 'tree' ? tree('') : timeline('')}</div>`;
  }

  function matches(text, f) {
    if (!f) return true;
    const t = text.toLowerCase();
    return f.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
  }

  function tree(f) {
    const html = D.tree
      .map((a) => {
        const topics = a.topics
          .map((t) => {
            const head = `${t.label} ${a.area}`;
            const decs = t.decisions.filter((d) => matches(`${head} ${d.plain}`, f));
            const open = t.open.filter((o) => matches(`${head} ${o.plain}`, f));
            return decs.length || open.length ? { t, decs, open } : null;
          })
          .filter(Boolean);
        if (!topics.length) return '';
        const n = topics.reduce((s, x) => s + x.decs.length, 0);
        return `<details class="area" open><summary>${esc(a.area)} <span class="muted small">${n} decisions</span></summary>
          ${topics
            .map(
              ({ t, decs, open }) => `<details class="topic"${f || open.length ? ' open' : ''}>
              <summary>${t.id ? link(t.id, t.label) : `<b>${esc(t.label)}</b>`} <span class="muted small">${decs.length || ''}</span>
              ${open.length ? `<span class="pill warn">${open.length} open</span>` : ''}</summary>
              <ul class="leaves">
                ${open.map((o) => `<li class="leaf open"><b>Decide:</b> ${o.html}</li>`).join('')}
                ${decs
                  .map(
                    (d) => `<li class="leaf"><span class="date">${d.date}</span>${d.textHtml}
                      ${d.reverses.length ? ` <span class="pill warn">reverses ${d.reverses.join(', ')}</span>` : ''}<div class="why">${d.whyHtml}</div></li>`,
                  )
                  .join('')}
              </ul></details>`,
            )
            .join('')}</details>`;
      })
      .join('');
    return html || '<p class="muted">No decisions match.</p>';
  }

  function timeline(f) {
    const months = new Map();
    for (const d of D.decisions.filter((x) => matches(`${x.topic} ${x.plain}`, f))) {
      const key = new Date(`${d.iso}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(d);
    }
    if (!months.size) return '<p class="muted">No decisions match.</p>';
    return [...months].map(([m, list]) => `<div class="month"><h2>${m} <span class="muted small">${list.length}</span></h2>${decList(list)}</div>`).join('');
  }

  const KINDS = { due: 'Due', loop: 'Open loop', decision: 'Decision', log: 'Log' };
  const kindOn = { due: true, loop: true, decision: true, log: true };
  let calMonth = D.today.slice(0, 7);
  let calDay = '';
  function calendar() {
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7; // Monday first
    const ev = new Map();
    for (const e of D.calendar) {
      if (!kindOn[e.kind] || !e.iso.startsWith(calMonth)) continue;
      if (!ev.has(e.iso)) ev.set(e.iso, []);
      ev.get(e.iso).push(e);
    }
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="day empty"></div>');
    for (let d = 1; d <= daysIn; d++) {
      const iso = `${calMonth}-${String(d).padStart(2, '0')}`;
      const list = ev.get(iso) ?? [];
      const kinds = Object.keys(KINDS).filter((k) => list.some((e) => e.kind === k));
      cells.push(`<button class="day${iso === D.today ? ' today' : ''}${iso === calDay ? ' sel' : ''}" data-act="day" data-v="${iso}">
        <span class="n">${d}</span>${list.length ? `<span class="dots">${kinds.map((k) => `<i class="k-${k}"></i>`).join('')}<span class="small">${list.length}</span></span>` : ''}</button>`);
    }
    const label = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const dayList = calDay && calDay.startsWith(calMonth) ? ev.get(calDay) ?? [] : [];
    return `<div class="bar"><button data-act="cal" data-v="-1">←</button><b style="min-width:150px;text-align:center">${label}</b><button data-act="cal" data-v="1">→</button>
        <button data-act="cal" data-v="0">Today</button>
        ${Object.entries(KINDS).map(([k, l]) => `<button data-act="kind" data-v="${k}" class="${kindOn[k] ? 'on' : ''}"><i class="k-${k}"></i> ${l}</button>`).join('')}</div>
      <div class="cal"><div class="dow">Mon</div><div class="dow">Tue</div><div class="dow">Wed</div><div class="dow">Thu</div><div class="dow">Fri</div><div class="dow">Sat</div><div class="dow">Sun</div>${cells.join('')}</div>
      ${
        calDay
          ? `<h2>${niceDate(calDay)}</h2>${
              dayList.length
                ? `<div class="rows">${dayList.map((e) => `<div><i class="k-${e.kind}"></i> <span class="muted small">${KINDS[e.kind]}</span> ${link(e.id)} — ${esc(e.text)}</div>`).join('')}</div>`
                : '<p class="muted">Nothing on this day.</p>'
            }`
          : '<p class="muted small">Pick a day to see what happened or is due.</p>'
      }`;
  }

  let area = 'All';
  function projects() {
    return `<div class="bar">${['All', ...D.areas]
      .map((a) => `<button data-act="area" data-v="${esc(a)}" class="${a === area ? 'on' : ''}">${esc(a)}</button>`)
      .join('')}</div><div class="board">${board()}</div>`;
  }

  function board() {
    const list = D.docs.filter((d) => d.type === 'project' && (area === 'All' || d.area === area));
    return STATUSES.map((s) => {
      const items = list.filter((d) => d.status === s);
      if (!items.length) return '';
      return `<div class="col s-${s}"><h3>${s} <span class="muted small">${items.length}</span></h3>
        ${items.map((d) => `<div class="pcard">${link(d.id)}<p>${esc(d.summary).slice(0, 160)}</p><p>${area === 'All' ? esc(d.area) + ' · ' : ''}updated ${esc(d.updated || '?')}</p></div>`).join('')}</div>`;
    }).join('');
  }

  function people() {
    return `<div class="bar"><input id="pfilter" placeholder="Filter people and companies" autocomplete="off"></div><div id="pbody">${peopleBody('')}</div>`;
  }

  function peopleBody(f) {
    const all = D.docs.filter((d) => d.type === 'person');
    const branches = new Map();
    for (const d of all.filter((x) => x.kind === 'branch' && x.parent)) {
      if (!branches.has(d.parent)) branches.set(d.parent, []);
      branches.get(d.parent).push(d);
    }
    const groups = new Map();
    for (const d of all.filter((x) => x.kind !== 'branch' || !x.parent)) {
      const kids = branches.get(d.id) ?? [];
      if (!matches(`${d.title} ${d.relationship} ${d.summary} ${kids.map((k) => k.title).join(' ')}`, f)) continue;
      const g = d.relationship || 'other';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(d);
    }
    if (!groups.size) return '<p class="muted">No matches.</p>';
    return [...groups]
      .sort((a, b) => b[1].length - a[1].length)
      .map(
        ([g, list]) => `<h2>${esc(g[0].toUpperCase() + g.slice(1))} <span class="muted small">${list.length}</span></h2>
        <div class="board">${list
          .map((d) => {
            const kids = branches.get(d.id) ?? [];
            return `<div class="pcard">${link(d.id)}<p>${esc(d.summary).slice(0, 140)}</p>
              ${d.lastContact ? `<p>Last contact ${niceDate(d.lastContact)}</p>` : ''}
              ${kids.length ? `<div class="branches">Branches: ${kids.map((k) => link(k.id, k.title.replace(/^.*?—\s*/, ''))).join(' · ')}</div>` : ''}</div>`;
          })
          .join('')}</div>`,
      )
      .join('');
  }

  function notes() {
    const list = D.docs.filter((d) => d.type === 'note' || d.type === 'core');
    return `<div class="board">${list.map((d) => `<div class="pcard">${pill(d.type)} ${link(d.id)}<p>${esc(d.summary).slice(0, 180)}</p></div>`).join('')}</div>`;
  }

  function learnings() {
    const byTag = new Map();
    for (const l of D.learnings) {
      if (!byTag.has(l.tag)) byTag.set(l.tag, []);
      byTag.get(l.tag).push(l);
    }
    return `<p class="muted small">${D.learnings.length} lessons, grouped by tag.</p>${[...byTag]
      .map(([tag, ls]) => {
        const id = byId.has(`projects/${tag}`) ? `projects/${tag}` : byId.has(`notes/${tag}`) ? `notes/${tag}` : null;
        return `<h2>${id ? link(id, tag) : esc(tag)}</h2><ul>${ls.map((l) => `<li>${l.html}</li>`).join('')}</ul>`;
      })
      .join('')}`;
  }

  let searchType = '';
  function runSearch(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return D.docs
      .map((d) => {
        const text = d.text.toLowerCase();
        const title = d.title.toLowerCase();
        if (!terms.every((t) => text.includes(t) || title.includes(t))) return null;
        let score = 0;
        for (const t of terms) score += (title.includes(t) ? 20 : 0) + Math.min(text.split(t).length - 1, 10);
        return { d, score };
      })
      .filter((r) => r && (!searchType || r.d.type === searchType))
      .sort((a, b) => b.score - a.score);
  }

  function snippet(text, terms) {
    const lower = text.toLowerCase();
    const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0)) - 70);
    let s = esc((at > 0 ? '…' : '') + text.slice(at, at + 220) + (text.length > at + 220 ? '…' : ''));
    for (const t of terms) s = s.replace(new RegExp(`(${reEsc(esc(t))})`, 'gi'), '<mark>$1</mark>');
    return s;
  }

  function search(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const results = runSearch(q);
    const types = ['', 'project', 'person', 'note', 'core'];
    return `<div class="bar">${types.map((t) => `<button data-act="stype" data-v="${t}" class="${t === searchType ? 'on' : ''}">${t ? TYPE[t] + 's' : 'All'}</button>`).join('')}</div>
      ${
        !terms.length
          ? '<p class="muted">Type in the search box. All words must match; titles rank first.</p>'
          : `<p class="muted small">${results.length} result${results.length === 1 ? '' : 's'} for “${esc(q)}”</p>
        ${results.slice(0, 80).map((r) => `<div class="result">${pill(r.d.type)} ${link(r.d.id)} ${statusPill(r.d.status)}<div class="snip">${snippet(r.d.text, terms)}</div></div>`).join('')}`
      }`;
  }

  // A small radial map of a card's connections: links out, links in, or both
  function graph(id) {
    const out = new Set(D.outlinks[id] ?? []);
    const back = new Set(D.backlinks[id] ?? []);
    const all = [...new Set([...out, ...back])].filter((n) => byId.has(n));
    if (!all.length) return '';
    const both = all.filter((n) => out.has(n) && back.has(n));
    const nodes = [...both, ...all.filter((n) => !both.includes(n))].slice(0, 36);
    const W = 760;
    const H = nodes.length > 14 ? 460 : 340;
    const cx = W / 2;
    const cy = H / 2;
    const ring = (i) => (nodes.length > 14 && i % 2 ? Math.min(H, W) / 2 - 30 : Math.min(H, W) / 2 - 95);
    const pts = nodes.map((n, i) => {
      const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
      const r = ring(i);
      return { n, x: cx + Math.cos(a) * r * 1.45, y: cy + Math.sin(a) * r };
    });
    const short = (s) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
    const me = byId.get(id);
    return `<h2>Connections <span class="muted small">${all.length}${all.length > nodes.length ? `, showing ${nodes.length}` : ''} · solid = both ways</span></h2>
      <svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Connections of ${esc(me.title)}">
        ${pts.map((p) => `<line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" class="${out.has(p.n) && back.has(p.n) ? 'both' : ''}"/>`).join('')}
        <circle cx="${cx}" cy="${cy}" r="11" class="n-${me.type}"/>
        <text x="${cx}" y="${cy + 27}" text-anchor="middle" class="me">${esc(short(me.title))}</text>
        ${pts
          .map((p) => {
            const d = byId.get(p.n);
            return `<a href="#/${encodeURI(p.n)}"><title>${esc(d.title)}</title><circle cx="${p.x}" cy="${p.y}" r="7" class="n-${d.type}"/>
              <text x="${p.x}" y="${p.y + (p.y < cy ? -12 : 20)}" text-anchor="middle">${esc(short(d.title))}</text></a>`;
          })
          .join('')}
      </svg>`;
  }

  function docView(id) {
    const d = byId.get(id);
    if (!d) return `<p>Not found: ${esc(id)}</p>`;
    const back = D.backlinks[id] ?? [];
    const decs = D.decisions.filter((x) => x.mentions.includes(id));
    const qs = D.questions.filter((q) => q.ref.id === id);
    const obsidian = `obsidian://open?vault=${encodeURIComponent(D.vaultName)}&file=${encodeURIComponent(id)}`;
    return `<article>
      <div class="meta">${pill(d.type)} ${statusPill(d.status)}
        ${d.relationship ? `<span class="chip">${esc(d.relationship)}</span>` : ''}
        ${d.parent ? `<span class="chip">part of ${link(d.parent)}</span>` : ''}
        ${d.lastContact ? `<span class="chip">last contact ${niceDate(d.lastContact)}</span>` : ''}
        ${d.tags.map((t) => `<span class="chip">#${esc(t)}</span>`).join('')}
        <span class="muted small">${d.updated ? 'updated ' + esc(d.updated) : ''}</span>
        <a class="muted small" href="${obsidian}">Open in Obsidian</a>
        <span class="muted path">${esc(id)}.md</span></div>
      ${qs.length ? `<div class="card"><h3 style="margin-top:0">Waiting on you</h3>${questionList(qs)}</div>` : ''}
      <div class="doc">${d.html}</div>
      ${graph(id)}
      ${decs.length ? `<h2>Decisions (${decs.length})</h2>${decList(decs)}` : ''}
      ${back.length ? `<h2>Linked from (${back.length})</h2><p>${back.map((b) => link(b)).join(' · ')}</p>` : ''}
    </article>`;
  }

  // ---------- routing ----------
  const VIEWS = { home, loops, decisions, calendar, projects, people, notes, learnings };
  const tabFor = (d) => (!d ? 'home' : d.type === 'project' ? 'projects' : d.type === 'person' ? 'people' : 'notes');

  function route(keepScroll) {
    const h = decodeURIComponent(location.hash.slice(1)) || 'home';
    let tab;
    let html;
    if (h.startsWith('/')) {
      tab = tabFor(byId.get(h.slice(1)));
      html = docView(h.slice(1));
    } else if (h.startsWith('search=')) {
      tab = 'search';
      const q = h.slice(7);
      if ($('#q').value !== q) $('#q').value = q;
      html = search(q);
    } else {
      tab = VIEWS[h] ? h : 'home';
      html = VIEWS[tab]();
    }
    document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    $('#main').innerHTML = html;
    if (!keepScroll && !h.startsWith('search=')) window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', () => route());

  $('#q').addEventListener('input', (e) => {
    history.replaceState(null, '', `#search=${encodeURIComponent(e.target.value)}`);
    route();
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
    if (e.key === '/' && !typing) {
      e.preventDefault();
      $('#q').focus();
      $('#q').select();
    } else if (e.key === 'Escape' && typing) {
      document.activeElement.blur();
    }
  });

  $('#main').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const v = b.dataset.v;
    const act = b.dataset.act;
    if (act === 'mode') {
      decMode = v;
      const f = $('#dfilter')?.value ?? '';
      route(true);
      $('#dfilter').value = f;
      $('#dbody').innerHTML = decMode === 'tree' ? tree(f) : timeline(f);
      return;
    }
    if (act === 'area') area = v;
    else if (act === 'stype') searchType = v;
    else if (act === 'loops') loopFilter = v;
    else if (act === 'kind') kindOn[v] = !kindOn[v];
    else if (act === 'day') calDay = calDay === v ? '' : v;
    else if (act === 'cal') {
      if (v === '0') calMonth = D.today.slice(0, 7);
      else {
        const [y, m] = calMonth.split('-').map(Number);
        const d = new Date(Date.UTC(y, m - 1 + Number(v), 1));
        calMonth = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      }
      calDay = '';
    }
    route(true);
  });

  $('#main').addEventListener('input', (e) => {
    if (e.target.id === 'dfilter') $('#dbody').innerHTML = decMode === 'tree' ? tree(e.target.value) : timeline(e.target.value);
    if (e.target.id === 'pfilter') $('#pbody').innerHTML = peopleBody(e.target.value);
  });

  if (API) {
    $('#main').addEventListener('change', async (e) => {
      const box = e.target.closest('input.tick');
      if (!box) return;
      box.disabled = true;
      try {
        await post('/api/tick', refOf(box));
        location.reload();
      } catch (err) {
        alert(err.message);
        location.reload();
      }
    });
    $('#main').addEventListener('submit', async (e) => {
      const form = e.target.closest('form.answer');
      if (!form) return;
      e.preventDefault();
      const answer = form.elements.a.value.trim();
      const errEl = $('.err', form);
      if (!answer) {
        errEl.textContent = 'Write an answer first.';
        return;
      }
      form.querySelectorAll('input,button').forEach((x) => (x.disabled = true));
      try {
        await post('/api/decide', { ...refOf(form), answer });
        location.reload();
      } catch (err) {
        errEl.textContent = err.message;
        form.querySelectorAll('input,button').forEach((x) => (x.disabled = false));
      }
    });
  }

  route();
})();
