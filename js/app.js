import { SITE_CONFIG } from './config.js';

    const state = {
      data: { site: { title: "博物館檢索系統", subtitle: "THE MUSEUM ARCHIVE", welcomeText: "載入中..." }, sections: [], entries: [] }, githubToken: localStorage.getItem("museum_pat") || "",
      isAdmin: false, unsaved: false, activeSection: 'glossary', sidebarFilter: '', sortMode: 'default',
      view: 'home', standbyTier: null, standbySection: null,
      currentEntryId: null, editing: false, activeEditBlockIdx: null,
      unlockedTiers: new Set(['public']), comments: {}
    };

    const $ = id => document.getElementById(id);
    const esc = (s = '') => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    function showToast(msg) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; $('toast-container').appendChild(el); setTimeout(() => el.remove(), 2800); }

    function playLinuxClearance(tier) {
      return new Promise(resolve => {
        const overlay = $('linux-boot-overlay');
        const logEl = $('linux-terminal-log');
        const skipBtn = $('linux-skip-btn');
        const isBlack = tier === 'black';
        $('linux-tty-title').textContent = isBlack ? 'tty1 — CLASSIFIED ACCESS // LEVEL-6' : 'tty1 — RESTRICTED ACCESS';
        const steps = isBlack ? [
          { t: '[  0.004] authd[4092]: CLASSIFIED ACCESS requested', c: '', d: 360 },
          { t: '[  0.241] kernel: probing encrypted block /dev/sec0...', c: '', d: 440 },
          { t: '[  0.618] pam_clearance(tty1): verifying LEVEL-6 credential...', c: 'linux-warn', d: 480 },
          { t: '[  1.092] WARN: unauthorized biometric signature', c: 'linux-err', d: 560 },
          { t: '[  1.610] override: elevating privilege ring 3 -> ring 0...', c: 'linux-warn', d: 440 },
          { progress: 'decrypting classified sector', duration: 1150 },
          { t: '[  2.985] kernel: /dev/sec0 mounted (ro,noexec,nodev)', c: '', d: 380 },
          { t: '[  3.340] [  OK  ] Classified session established.', c: 'linux-ok', d: 520 }
        ] : [
          { t: '[  0.012] authd[4092]: RESTRICTED ACCESS requested', c: '', d: 340 },
          { t: '[  0.290] kernel: attaching volume /dev/sec1 (ro)', c: '', d: 400 },
          { t: '[  0.715] pam_clearance(tty1): verifying clearance token...', c: 'linux-warn', d: 480 },
          { t: '[  1.180] override: applying read-only authorization', c: '', d: 440 },
          { progress: 'verifying file integrity', duration: 960 },
          { t: '[  2.490] [  OK  ] Restricted session established.', c: 'linux-ok', d: 480 }
        ];
        overlay.classList.remove('hidden'); logEl.innerHTML = '';
        let i = 0, doneFlag = false, timer = null, progIv = null;
        function done() {
          if (doneFlag) return; doneFlag = true; clearTimeout(timer); clearInterval(progIv);
          window.removeEventListener('keydown', onEsc); overlay.classList.add('hidden');
          state.unlockedTiers.add(tier); resolve();
        }
        function onEsc(e) { if (e.key === 'Escape') done(); }
        window.addEventListener('keydown', onEsc); skipBtn.onclick = done;
        function runNext() {
          if (doneFlag) return;
          if (i >= steps.length) { done(); return; }
          const s = steps[i++];
          if (s.progress) {
            const lineEl = document.createElement('div'); lineEl.className = 'linux-warn'; logEl.appendChild(lineEl);
            const frames = ['|', '/', '-', '\\']; let pct = 0, tick = 0;
            const inc = Math.max(4, Math.ceil(100 / (s.duration / 70)));
            progIv = setInterval(() => {
              if (doneFlag) { clearInterval(progIv); return; }
              pct = Math.min(100, pct + inc); const filled = Math.round((pct / 100) * 18);
              lineEl.textContent = `[  .... ] ${s.progress} [${'█'.repeat(filled)}${'░'.repeat(18 - filled)}] ${String(pct).padStart(3,' ')}% ${pct < 100 ? frames[tick++ % 4] : '✓'}`;
              if (pct >= 100) { clearInterval(progIv); lineEl.className = 'linux-ok'; timer = setTimeout(runNext, 260); }
            }, 70);
          } else {
            const d = document.createElement('div'); if (s.c) d.className = s.c; d.textContent = s.t; logEl.appendChild(d);
            timer = setTimeout(runNext, s.d || 360);
          }
        }
        runNext();
      });
    }

    function getEntries({ section = null, query = '', applySort = true } = {}) {
      let list = [...state.data.entries];
      if (!state.isAdmin) list = list.filter(e => e.clearance !== 'DRAFT');
      if (section) list = list.filter(e => e.section === section);
      if (query && query.trim()) {
        const q = query.trim().toLowerCase();
        list = list.filter(e => [e.title, e.subtitle, e.docCode, ...(e.blocks||[]).map(b => `${b.title||''} ${b.text||''} ${b.body||''}`)].join(' ').toLowerCase().includes(q));
      }
      if (applySort && state.sortMode === 'code') {
        list.sort((a, b) => (a.docCode || '').localeCompare(b.docCode || '', 'en', { numeric: true, sensitivity: 'base' }));
      } else if (applySort && state.sortMode === 'title') {
        list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-Hant', { numeric: true }));
      }
      return list;
    }

    function moveEntryInSection(entryId, dir) {
      const target = state.data.entries.find(e => e.id === entryId);
      if (!target) return;
      const indices = [];
      state.data.entries.forEach((e, idx) => { if (e.section === target.section) indices.push(idx); });
      const pos = indices.findIndex(idx => state.data.entries[idx].id === entryId);
      const swapPos = pos + dir;
      if (pos < 0 || swapPos < 0 || swapPos >= indices.length) return;
      const a = indices[pos], b = indices[swapPos];
      [state.data.entries[a], state.data.entries[b]] = [state.data.entries[b], state.data.entries[a]];
      state.unsaved = true;
  
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

    }

    function persistSectionSort(sectionId, mode) {
      const indices = [];
      const items = [];
      state.data.entries.forEach((e, idx) => {
        if (e.section === sectionId) { indices.push(idx); items.push(e); }
      });
      if (mode === 'code') items.sort((a, b) => (a.docCode || '').localeCompare(b.docCode || '', 'en', { numeric: true, sensitivity: 'base' }));
      else items.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-Hant', { numeric: true }));
      indices.forEach((origIdx, k) => { state.data.entries[origIdx] = items[k]; });
      state.sortMode = 'default';
      state.unsaved = true;
      showToast(mode === 'code' ? '已將本分類依編號永久排序' : '已將本分類依名稱永久排序');
  
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

    }

    function formatInline(raw = '') {
      let html = esc(raw);
      html = html.replace(/\|\|(.+?)\|\|/g, '<span class="redacted" title="點擊揭露／隱藏塗黑內容">$1</span>');
      html = html.replace(/\[\[([^\]]+)\]\]/g, (_, target) => {
        const found = state.data.entries.find(e => e.title.toLowerCase() === target.trim().toLowerCase() || e.docCode.toLowerCase() === target.trim().toLowerCase());
        return found ? `<a class="wiki-link" data-jump-entry="${esc(found.id)}">${esc(target)}</a>` : `<span class="wiki-link">${esc(target)}</span>`;
      });
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      html = html.replace(/\n/g, '<br>');
      return html;
    }

    function renderClearanceMatrix(clearance = 'PUBLIC') {
      if (clearance === 'DRAFT') {
        return `<div class="clearance-matrix"><div class="clearance-matrix-head">CLEARANCE</div><div class="clearance-matrix-cells"><span class="cm-cell active-pub">DRAFT</span></div></div>`;
      }
      const cols = [['PUBLIC','P'],['LV.1','1'],['LV.2','2'],['LV.3','3'],['LV.4','4'],['LV.5','5'],['LV.6','6']];
      const norm = clearance === 'RESTRICTED' ? 'LV.3' : clearance;
      return `
        <div class="clearance-matrix">
          <div class="clearance-matrix-head">CLEARANCE</div>
          <div class="clearance-matrix-cells">
            ${cols.map(([v, l]) => `<span class="cm-cell ${norm === v ? (v === 'PUBLIC' ? 'active-pub' : 'active') : ''}">${l}</span>`).join('')}
          </div>
        </div>`;
    }

    function clearanceShortLabel(c = 'PUBLIC') {
      const m = { PUBLIC:'公開', 'LV.1':'一級', 'LV.2':'二級', 'LV.3':'三級', RESTRICTED:'三級', 'LV.4':'四級', 'LV.5':'五級', 'LV.6':'六級', DRAFT:'草稿' };
      return m[c] || '公開';
    }

    function renderSidebar() {
      const all = getEntries();
      const tiers = [
        { k: 'public', label: '公開檔案', cls: '' },
        { k: 'restricted', label: '受限檔案', cls: 'tier-restricted' },
        { k: 'black', label: '機密', cls: 'tier-black' }
      ];
      $('section-tabs').innerHTML = tiers.map(td => {
        const secs = state.data.sections.filter(s => s.tier === td.k);
        const canStandby = td.k !== 'public';
        return `
          <div class="tier-group">
            <div class="tier-heading ${td.cls}" ${canStandby ? `data-tier-standby="${td.k}" style="cursor:pointer;" title="開啟 ${td.label} 檢索終端機"` : ''}>
              <span>${td.label}</span>
              ${canStandby && !state.unlockedTiers.has(td.k) ? '<span style="font-size:0.56rem;opacity:0.85;">[AUTH]</span>' : (canStandby ? '<span style="font-size:0.56rem;opacity:0.75;">[TTY]</span>' : '')}
            </div>
            ${secs.map(s => {
              const cnt = all.filter(e => e.section === s.id).length;
              const cls = s.id === 'classified' || td.k === 'black' ? 'classified-tab' : '';
              return `<button class="section-tab-btn ${state.activeSection === s.id ? 'active' : ''} ${cls}" data-sec="${s.id}"><span>${esc(s.name)}</span><span class="tab-count">${cnt}</span></button>`;
            }).join('')}
          </div>`;
      }).join('');

      $('section-tabs').querySelectorAll('[data-tier-standby]').forEach(hd => {
        hd.onclick = async () => {
          const tier = hd.dataset.tierStandby;
          if (!state.unlockedTiers.has(tier)) await playLinuxClearance(tier);
          const firstSec = state.data.sections.find(s => s.tier === tier);
          if (firstSec) state.activeSection = firstSec.id;
          state.view = 'standby'; state.standbyTier = tier; state.standbySection = state.activeSection; state.editing = false;
      
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

        };
      });

      $('section-tabs').querySelectorAll('[data-sec]').forEach(btn => {
        btn.onclick = async () => {
          const sec = state.data.sections.find(s => s.id === btn.dataset.sec);
          const needsUnlock = sec.tier !== 'public' && !state.unlockedTiers.has(sec.tier);
          if (needsUnlock) await playLinuxClearance(sec.tier);
          state.activeSection = sec.id;
          if (sec.tier !== 'public') {
            state.view = 'standby'; state.standbyTier = sec.tier; state.standbySection = sec.id; state.editing = false;
        
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

          } else {
            renderSidebar();
          }
        };
      });

      const canReorder = state.isAdmin && state.editing && state.sortMode === 'default' && !state.sidebarFilter.trim();
      $('sidebar-sort-bar').innerHTML = `
        <div class="sort-pills">
          <button class="sort-pill ${state.sortMode==='default'?'active':''}" data-sort="default">預設</button>
          <button class="sort-pill ${state.sortMode==='code'?'active':''}" data-sort="code">編號</button>
          <button class="sort-pill ${state.sortMode==='title'?'active':''}" data-sort="title">名稱</button>
        </div>
        ${state.isAdmin && state.editing ? `<div class="sort-pills"><button class="sort-persist-btn" data-persist="code" title="依編號永久重排本分類">存#</button><button class="sort-persist-btn" data-persist="title" title="依名稱永久重排本分類">存A</button></div>` : ''}
      `;
      $('sidebar-sort-bar').querySelectorAll('[data-sort]').forEach(b => b.onclick = () => { state.sortMode = b.dataset.sort; renderAll(); });
      $('sidebar-sort-bar').querySelectorAll('[data-persist]').forEach(b => b.onclick = () => persistSectionSort(state.activeSection, b.dataset.persist));

      const visible = getEntries({ section: state.activeSection, query: state.sidebarFilter });
      $('entry-count-badge').textContent = `${visible.length} 份`;
      $('entry-list').innerHTML = visible.map((e, idx) => `
        <li class="entry-item ${e.id === state.currentEntryId && state.view === 'entry' ? 'active' : ''}" data-eid="${esc(e.id)}">
          <div class="entry-item-main">
            <span class="entry-item-title">${esc(e.title)}${e.clearance === 'DRAFT' ? ' [草稿]' : ''}</span>
            <span class="entry-item-sub">${esc(e.docCode)}${e.subtitle ? ' · ' + esc(e.subtitle) : ''}</span>
          </div>
          ${canReorder ? `<div class="entry-reorder-btns">
            ${idx > 0 ? `<button data-mv-up="${esc(e.id)}" title="上移">↑</button>` : ''}
            ${idx < visible.length - 1 ? `<button data-mv-dn="${esc(e.id)}" title="下移">↓</button>` : ''}
          </div>` : ''}
        </li>`).join('') || `<li style="padding:12px 8px;font-size:0.75rem;color:var(--chrome-muted);">此分類尚無條目。</li>`;

      $('entry-list').querySelectorAll('[data-eid]').forEach(li => {
        li.onclick = async () => { await openEntry(li.dataset.eid); $('left-sidebar').classList.remove('open'); };
      });
      $('entry-list').querySelectorAll('[data-mv-up]').forEach(btn => {
        btn.onclick = ev => { ev.stopPropagation(); moveEntryInSection(btn.dataset.mvUp, -1); };
      });
      $('entry-list').querySelectorAll('[data-mv-dn]').forEach(btn => {
        btn.onclick = ev => { ev.stopPropagation(); moveEntryInSection(btn.dataset.mvDn, 1); };
      });
    }

    async function openEntry(id) {
      const entry = state.data.entries.find(e => e.id === id);
      if (!entry) return;
      const sec = state.data.sections.find(s => s.id === entry.section);
      const tier = entry.clearance === 'LV.6' ? 'black' : (sec?.tier || 'public');
      if (tier !== 'public' && !state.unlockedTiers.has(tier)) await playLinuxClearance(tier);
      state.activeSection = entry.section; state.view = 'entry'; state.currentEntryId = entry.id;
      state.activeEditBlockIdx = null;
  
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

    }

    function renderRightNormal(metaRows = []) {
      $('right-sidebar').innerHTML = `
        <div class="meta-panel">
          <div class="meta-panel-title">文件資訊</div>
          <dl class="meta-dl">${metaRows.map(r => `<div class="meta-row"><dt>${esc(r.k)}</dt><dd>${esc(r.v)}</dd></div>`).join('')}</dl>
        </div>`;
    }

    function renderRightEditToolbox(entry) {
      const clOpts = [['PUBLIC','公開'],['LV.1','一級・內部'],['LV.2','二級・限閱'],['LV.3','三級・受限'],['LV.4','四級・機密'],['LV.5','五級・極機密'],['LV.6','六級・最高機密'],['DRAFT','草稿（僅 A）']];
      const secOpts = state.data.sections.map(s => `<option value="${s.id}" ${entry.section===s.id?'selected':''}>${esc(s.name)}</option>`).join('');
      const extraMeta = entry.section === 'essays' ? `
        <div class="right-field"><label>報刊名稱（留空則非報紙）</label><input id="rt-pub" value="${esc(entry.meta?.publication||'')}"></div>
        <div class="right-field"><label>刊登日期</label><input id="rt-pubdate" value="${esc(entry.meta?.pubDate||'')}"></div>
        <div class="right-field"><label>版面／期號</label><input id="rt-edition" value="${esc(entry.meta?.edition||'')}"></div>
        <div class="right-field"><label>記者／紀錄</label><input id="rt-byline" value="${esc(entry.meta?.byline||'')}"></div>
      ` : entry.section === 'characters' ? `
        <div class="right-field"><label>檔案性質</label><input id="rt-formtype" value="${esc(entry.meta?.formType||'人事登錄檔案')}"></div>
        <div class="right-field"><label>檔案照片路徑／網址（自動黑白化）</label><input id="rt-photo" placeholder="例：assets/portraits/wang.jpg" value="${esc(entry.meta?.photo||'')}"></div>
      ` : '';

      $('right-sidebar').innerHTML = `
        <div class="meta-panel">
          <div class="meta-panel-title">檔案屬性</div>
          <div class="right-field"><label>檔案編號</label><input id="rt-code" value="${esc(entry.docCode)}"></div>
          <div class="right-field"><label>所屬分類</label><select id="rt-sec">${secOpts}</select></div>
          <div class="right-field"><label>等級</label><select id="rt-clr">${clOpts.map(([v,l])=>`<option value="${v}" ${entry.clearance===v?'selected':''}>${l}</option>`).join('')}</select></div>
          ${extraMeta}
        </div>
        <div class="meta-panel">
          <div class="meta-panel-title">新增板塊至中央</div>
          <div class="toolbox-grid">
            <button class="toolbox-btn" data-add-blk="paragraph">+ 段落</button>
            <button class="toolbox-btn" data-add-blk="heading">+ 小標題</button>
            <button class="toolbox-btn" data-add-blk="marginalia">+ 紙條手記</button>
            <button class="toolbox-btn" data-add-blk="toggle">+ 折疊附卷</button>
            <button class="toolbox-btn" data-add-blk="quote">+ 引言</button>
            <button class="toolbox-btn" data-add-blk="callout">+ 註記框</button>
          </div>
        </div>
        <div style="font-family:var(--font-mono);font-size:0.64rem;color:var(--chrome-muted);line-height:1.6;">
          點擊中央標題、表單或報告欄位即可原地編輯；雙擊段落可修改內文。
        </div>`;

      const bindVal = (id, fn) => { const el = $(id); if (el) el.onchange = () => { fn(el.value); state.unsaved = true; renderAll(); }; };
      bindVal('rt-code', v => entry.docCode = v);
      bindVal('rt-sec', v => { entry.section = v; state.activeSection = v; });
      bindVal('rt-clr', v => entry.clearance = v);
      bindVal('rt-pub', v => { entry.meta = entry.meta || {}; entry.meta.publication = v; });
      bindVal('rt-pubdate', v => { entry.meta = entry.meta || {}; entry.meta.pubDate = v; });
      bindVal('rt-edition', v => { entry.meta = entry.meta || {}; entry.meta.edition = v; });
      bindVal('rt-byline', v => { entry.meta = entry.meta || {}; entry.meta.byline = v; });
      bindVal('rt-formtype', v => { entry.meta = entry.meta || {}; entry.meta.formType = v; });
      bindVal('rt-photo', v => { entry.meta = entry.meta || {}; entry.meta.photo = v.trim(); });

      $('right-sidebar').querySelectorAll('[data-add-blk]').forEach(btn => {
        btn.onclick = () => {
          const t = btn.dataset.addBlk;
          const b = t === 'heading' ? { type:'heading', level:2, text:'新章節標題' }
            : t === 'marginalia' ? { type:'marginalia', author:'Ghost', tilt: -0.9, text:'輸入紙條文字...' }
            : t === 'toggle' ? { type:'toggle', title:'[異常夾帶紀錄]', classified:true, body:'輸入內容...' }
            : t === 'quote' ? { type:'quote', text:'輸入引言...', attribution:'' }
            : t === 'callout' ? { type:'callout', style:'note', title:'備註', text:'輸入註記...' }
            : { type:'paragraph', text:'點擊此處開始輸入文字...' };
          entry.blocks.push(b); state.activeEditBlockIdx = entry.blocks.length - 1; state.unsaved = true; renderAll();
        };
      });
    }

    function mountCommentsBox(mountEl, pageId, skipFetch = false) {
      if (SITE_CONFIG.commentsApiUrl && !skipFetch && !state.comments[pageId]) {
        fetch(`${SITE_CONFIG.commentsApiUrl}?entryId=${encodeURIComponent(pageId)}`)
          .then(r => r.json())
          .then(d => { if (d && Array.isArray(d.comments)) { state.comments[pageId] = d.comments.reverse().map(c => ({ author: c.author, text: c.text, createdAt: c.time })); mountCommentsBox(mountEl, pageId, true); } })
          .catch(() => {});
      }
      const items = state.comments[pageId] || [];
      mountEl.innerHTML = `
        <details class="archive-toggle">
          <summary><span>備註紀錄</span><span style="margin-left:auto;font-family:var(--font-mono);font-size:0.66rem;color:var(--ink-muted);">[ ${items.length} 筆 ]</span></summary>
          <div class="toggle-body" style="padding:12px 14px;">
            <form class="comment-form" id="c-form">
              <input type="text" name="author" required maxlength="32" placeholder="代號（免登入）">
              <textarea name="text" required maxlength="800" placeholder="寫入備註、考據或留言..."></textarea>
              <div class="comment-form-actions">
                <span style="font-family:var(--font-mono);font-size:0.63rem;color:var(--ink-muted);">僅限附加備註，不影響原檔</span>
                <button type="submit" class="btn-primary">寫入紀錄</button>
              </div>
            </form>
            ${items.map(c => `<div class="comment-card"><div class="comment-meta"><strong>${esc(c.author)}</strong><span class="comment-date">${esc(c.createdAt)}</span></div><div style="white-space:pre-wrap;">${esc(c.text)}</div></div>`).join('') || `<div style="font-family:var(--font-mono);font-size:0.72rem;color:var(--ink-muted);">尚無備註紀錄。</div>`}
          </div>
        </details>`;
      mountEl.querySelector('#c-form').onsubmit = e => {
        e.preventDefault();
        if (!state.comments[pageId]) state.comments[pageId] = [];
        const author = e.target.author.value.trim() || '匿名';
        const text = e.target.text.value.trim();
        state.comments[pageId].unshift({ author, text, createdAt: new Date().toLocaleString('zh-TW', { hour12: false }) });
        if (SITE_CONFIG.commentsApiUrl) {
          fetch(SITE_CONFIG.commentsApiUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ entryId: pageId, author, text }) }).catch(()=>{});
        }
        showToast('備註已寫入'); mountCommentsBox(mountEl, pageId, true); mountEl.querySelector('details').open = true;
      };
    }

    function bindDirectInlineFields(entry) {
      if (!state.editing || !state.isAdmin) return;
      $('main-content').querySelectorAll('[data-live-field]').forEach(el => {
        el.classList.add('live-editable');
        el.onclick = (e) => {
          e.stopPropagation();
          if (el.querySelector('input, textarea')) return;
          const path = el.dataset.liveField; const isArea = el.dataset.liveArea === '1';
          const curVal = path.startsWith('meta.') ? (entry.meta?.[path.slice(5)] || '') : (entry[path] || '');
          const editorEl = document.createElement(isArea ? 'textarea' : 'input');
          editorEl.className = isArea ? 'inline-editor-ta' : 'inline-editor-input';
          if (isArea) editorEl.rows = Math.max(3, curVal.split('\n').length + 1);
          editorEl.value = curVal; el.innerHTML = ''; el.appendChild(editorEl); editorEl.focus();
          const commit = () => {
            if (path.startsWith('meta.')) { entry.meta = entry.meta || {}; entry.meta[path.slice(5)] = editorEl.value; }
            else entry[path] = editorEl.value;
            state.unsaved = true; renderAll();
          };
          editorEl.onblur = commit;
          if (!isArea) editorEl.onkeydown = ev => { if (ev.key === 'Enter') editorEl.blur(); };
        };
      });
    }

    function renderAll() {
      $('admin-bar').classList.toggle('hidden', !state.isAdmin);
      $('admin-auth-label').textContent = state.isAdmin ? '[A · ON]' : '[A]';
      $('unsaved-indicator').classList.toggle('hidden', !state.unsaved);
      $('identity-status').textContent = state.isAdmin ? '權限：A（讀寫）' : '權限：唯讀';
      const toggleBtn = $('btn-toggle-edit');
      toggleBtn.textContent = state.editing ? '直接編輯模式：開' : '直接編輯模式：關';
      toggleBtn.classList.toggle('active-toggle', state.editing);
      renderSidebar();

      if (state.view === 'entry') {
        const entry = state.data.entries.find(e => e.id === state.currentEntryId);
        if (!entry) { state.view = 'home'; renderAll(); return; }
        const sec = state.data.sections.find(s => s.id === entry.section);
        const live = state.editing && state.isAdmin;
        const isNewspaper = entry.section === 'essays' && entry.meta && (entry.meta.publication || entry.meta.pubDate);
        const isPersonnel = entry.section === 'characters';
        const isMembrane = entry.section === 'membrane';
        const isDarkClassified = entry.clearance === 'LV.6' || sec?.tier === 'black';

        let headerExtra = '';
        if (isNewspaper) {
          const m = entry.meta;
          headerExtra = `
            <header class="newspaper-masthead">
              <div class="newspaper-pub-name" data-live-field="meta.publication">${esc(m.publication || '報刊剪報')}</div>
              <div class="newspaper-meta-bar">
                <span>刊登日期：<span data-live-field="meta.pubDate">${esc(m.pubDate || '日期不詳')}</span></span>
                <span data-live-field="meta.edition">${esc(m.edition || '第一版')}</span>
                ${m.byline || live ? `<span>紀錄：<span data-live-field="meta.byline">${esc(m.byline || '（點擊填寫）')}</span></span>` : ''}
              </div>
            </header>`;
        } else if (isPersonnel && entry.meta) {
          const m = entry.meta;
          headerExtra = `
            <section class="personnel-form">
              <div class="personnel-form-bar"><strong data-live-field="meta.formType">${esc(m.formType || '人事登錄檔案')}</strong><span>表單編號：${esc(entry.docCode)}</span></div>
              <div class="personnel-top-grid">
                <div class="personnel-fields">
                  <div class="p-cell"><div class="p-label">姓名</div><div class="p-val" data-live-field="title">${esc(entry.title)}</div></div>
                  <div class="p-cell"><div class="p-label">原文</div><div class="p-val" data-live-field="subtitle">${esc(entry.subtitle||'—')}</div></div>
                  <div class="p-cell"><div class="p-label">出生日期</div><div class="p-val" data-live-field="meta.birthday">${esc(m.birthday||'不詳')}</div></div>
                  <div class="p-cell"><div class="p-label">威脅評級</div><div class="p-val" data-live-field="meta.tier">${esc(m.tier||'待評定')}</div></div>
                  <div class="p-cell span-2"><div class="p-label">隸屬機構與職銜</div><div class="p-val" data-live-field="meta.faction">${formatInline(m.faction||'—')}</div></div>
                  <div class="p-cell span-2"><div class="p-label">專長領域</div><div class="p-val" data-live-field="meta.specialties">${formatInline(m.specialties||'—')}</div></div>
                </div>
                <div class="personnel-photo-box">
                  <div class="personnel-photo-frame">${m.photo
                    ? `<img src="${esc(m.photo)}" alt="${esc(entry.title)}" onerror="this.outerHTML='<div class=\\'photo-placeholder\\'><span class=\\'photo-placeholder-stamp\\'>影像缺漏</span><span class=\\'photo-placeholder-sub\\'>載入失敗</span></div>'">`
                    : `<div class="photo-placeholder"><span class="photo-placeholder-stamp">影像缺漏</span><span class="photo-placeholder-sub">待補檔</span></div>`}</div>
                  <div class="photo-serial">REF: ${esc(entry.docCode)}</div>
                </div>
              </div>
              <div class="personnel-row-full"><div class="p-label">外觀與生體特徵紀錄</div><div class="p-val" data-live-field="meta.appearance" data-live-area="1" style="margin-top:3px;">${formatInline(m.appearance || (live ? '（點擊填寫）' : '—'))}</div></div>
              <div class="personnel-row-full"><div class="p-label">言行紀錄摘錄</div><div class="personnel-transcript" data-live-field="meta.quote" data-live-area="1">${formatInline(m.quote || (live ? '（點擊填寫）' : '—'))}</div></div>
            </section>`;
        } else if (isMembrane && entry.meta?.subject) {
          const m = entry.meta;
          headerExtra = `
            <section class="lab-report-box">
              <div class="lab-report-bar"><strong>力場實測與戰力測驗報告單</strong><span>樣本編號：${esc(entry.docCode)}</span></div>
              <div class="lab-report-meta">
                <span>測驗單位：<span data-live-field="meta.testFacility">${esc(m.testFacility||'—')}</span></span>
                <span>校準儀器：<span data-live-field="meta.instrument">${esc(m.instrument||'—')}</span></span>
              </div>
              <div class="lab-grid-2">
                <div class="lab-cell"><div class="lab-cell-label">主體</div><div class="lab-cell-val" data-live-field="meta.subject">${formatInline(m.subject)}</div></div>
                <div class="lab-cell"><div class="lab-cell-label">標的物</div><div class="lab-cell-val" data-live-field="meta.object">${formatInline(m.object||'—')}</div></div>
              </div>
              <div class="lab-grid-3">
                <div class="lab-cell"><div class="lab-cell-label">維度數</div><div class="lab-cell-val" data-live-field="meta.dimC">${esc(m.dimC||'—')}</div></div>
                <div class="lab-cell"><div class="lab-cell-label">力場峰值半徑 (m)</div><div class="lab-cell-val" data-live-field="meta.peakRadius">${esc(m.peakRadius||'—')}</div></div>
                <div class="lab-cell"><div class="lab-cell-label">激發速率 (m/s)</div><div class="lab-cell-val" data-live-field="meta.excitationRate">${esc(m.excitationRate||'—')}</div></div>
              </div>
              <div class="lab-grid-3 last-grid">
                <div class="lab-cell"><div class="lab-cell-label">穩定質量</div><div class="lab-cell-val" data-live-field="meta.stableMass">${esc(m.stableMass||'—')}</div></div>
                <div class="lab-cell"><div class="lab-cell-label">構成式</div><div class="lab-cell-val" data-live-field="meta.composition">${esc(m.composition||'—')}</div></div>
                <div class="lab-cell fmi-cell"><div class="lab-cell-label">力場指數</div><div class="lab-cell-val" data-live-field="meta.fmi">${esc(m.fmi||'—')}</div></div>
              </div>
              ${m.tacticalNotes || live ? `<div class="lab-report-notes"><div class="lab-report-notes-title">戰術實驗</div><div data-live-field="meta.tacticalNotes" data-live-area="1">${formatInline(m.tacticalNotes || '（點擊填寫戰術實驗）')}</div></div>` : ''}
              ${m.remarks || live ? `<div class="lab-report-notes"><div class="lab-report-notes-title">備註</div><div data-live-field="meta.remarks" data-live-area="1">${formatInline(m.remarks || '（點擊填寫備註）')}</div></div>` : ''}
            </section>`;
        }

        const bodyHtml = (entry.blocks||[]).map((b, idx) => {
          const isEditingThis = live && state.activeEditBlockIdx === idx;
          let inner = '';
          if (isEditingThis) {
            if (b.type === 'marginalia') {
              inner = `<div style="background:rgba(255,255,255,0.7);padding:10px;border:1.5px solid var(--accent-academic);">
                <div style="display:flex;gap:6px;margin-bottom:6px;">
                  <input id="blk-author" value="${esc(b.author||'')}" placeholder="署名" style="flex:1;padding:4px 6px;">
                  <input id="blk-tilt" type="number" step="0.1" min="-3.5" max="3.5" value="${b.tilt??''}" placeholder="傾角°" style="width:74px;padding:4px 6px;">
                  <button id="blk-done" class="btn-primary" style="padding:3px 10px;">完成</button>
                </div>
                <textarea id="blk-text" class="inline-editor-ta" rows="4">${esc(b.text||'')}</textarea>
              </div>`;
            } else if (b.type === 'toggle') {
              inner = `<div style="background:rgba(255,255,255,0.7);padding:10px;border:1.5px solid var(--accent-academic);">
                <div style="display:flex;gap:6px;margin-bottom:6px;">
                  <input id="blk-title" value="${esc(b.title||'')}" style="flex:1;padding:4px 6px;">
                  <button id="blk-done" class="btn-primary" style="padding:3px 10px;">完成</button>
                </div>
                <textarea id="blk-body" class="inline-editor-ta" rows="5">${esc(b.body||'')}</textarea>
              </div>`;
            } else {
              inner = `<div style="background:rgba(255,255,255,0.7);padding:8px;border:1.5px solid var(--accent-academic);">
                <textarea id="blk-text" class="inline-editor-ta" rows="${Math.max(3, (b.text||(b.items||[]).join('\n')||'').split('\n').length + 1)}">${esc(b.text || (b.items||[]).join('\n') || '')}</textarea>
                <div style="text-align:right;margin-top:5px;"><button id="blk-done" class="btn-primary" style="padding:2px 10px;">完成預覽</button></div>
              </div>`;
            }
          } else {
            if (b.type === 'heading') inner = `<h2>${esc(b.text)}</h2>`;
            else if (b.type === 'paragraph') inner = `<p>${formatInline(b.text)}</p>`;
            else if (b.type === 'quote') inner = `<blockquote>${formatInline(b.text)}${b.attribution?`<div style="margin-top:5px;font-family:var(--font-mono);font-size:0.72rem;color:var(--ink-muted);">— ${esc(b.attribution)}</div>`:''}</blockquote>`;
            else if (b.type === 'marginalia') {
              const deg = typeof b.tilt === 'number' && !Number.isNaN(b.tilt) ? b.tilt : -0.9;
              inner = `<aside class="marginalia-slip" style="transform:rotate(${deg}deg);"><div>${(b.text||'').split(/\n\n+/).map(p=>`<p style="margin:0 0 8px;">${formatInline(p)}</p>`).join('')}</div>${b.author?`<div class="marginalia-sig">— ${esc(b.author)}</div>`:''}</aside>`;
            }
            else if (b.type === 'callout') inner = `<div class="callout callout-${esc(b.style||'note')}">${b.title?`<div class="callout-title">${esc(b.title)}</div>`:''}<div>${formatInline(b.text)}</div></div>`;
            else if (b.type === 'toggle') inner = `<details class="archive-toggle ${b.classified?'toggle-secret':''}"><summary>${formatInline(b.title)}</summary><div class="toggle-body">${(b.body||'').split(/\n\n+/).map(p=>`<p>${formatInline(p)}</p>`).join('')}</div></details>`;
            else if (b.type === 'list') inner = `<${b.ordered?'ol':'ul'}>${(b.items||[]).map(x=>`<li>${formatInline(x)}</li>`).join('')}</${b.ordered?'ol':'ul'}>`;
            else if (b.type === 'table') inner = `<div class="sci-table-wrap"><table class="sci-table"><thead><tr>${(b.headers||[]).map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${(b.rows||[]).map(r=>`<tr>${r.map(c=>`<td>${formatInline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
          }
          if (!live) return inner;
          return `<div class="live-block-wrap" data-live-blk="${idx}"><div class="live-block-tools">${idx>0?`<button data-blk-up="${idx}">↑</button>`:''}${idx<entry.blocks.length-1?`<button data-blk-dn="${idx}">↓</button>`:''}<button data-blk-ed="${idx}">編</button><button data-blk-del="${idx}">✕</button></div>${inner}</div>`;
        }).join('');

        const secList = getEntries({ section: entry.section });
        const curPos = secList.findIndex(e => e.id === entry.id);
        const prevEntry = curPos > 0 ? secList[curPos - 1] : null;
        const nextEntry = curPos >= 0 && curPos < secList.length - 1 ? secList[curPos + 1] : null;
        const pagerHtml = (prevEntry || nextEntry) ? `
          <nav class="entry-pager" aria-label="同分類上下頁">
            ${prevEntry ? `<button class="pager-btn" data-jump-entry="${esc(prevEntry.id)}">← 上一份：${esc(prevEntry.title)}</button>` : '<span class="pager-spacer"></span>'}
            ${nextEntry ? `<button class="pager-btn" data-jump-entry="${esc(nextEntry.id)}">下一份：${esc(nextEntry.title)} →</button>` : '<span class="pager-spacer"></span>'}
          </nav>` : '';

        const docCore = `
          ${live ? `<div class="live-edit-hint">直接編輯模式：點擊標題、表單或報告欄位即可原地修改；雙擊段落編輯內文；右側欄可新增板塊。</div>` : ''}
          <div class="sheet-top-bar">
            <div class="sheet-id-col">
              <span class="sheet-serial">檔案編號：${esc(entry.docCode)}</span>
              <h1 class="sheet-title-main" data-live-field="title">${esc(entry.title)}</h1>
              ${entry.subtitle || live ? `<p class="sheet-subtitle" data-live-field="subtitle">${esc(entry.subtitle || '（點擊填寫副標題）')}</p>` : ''}
            </div>
            ${renderClearanceMatrix(entry.clearance)}
          </div>
          ${headerExtra}
          <div class="dossier-body${isNewspaper && !live ? ' newspaper-columns' : ''}">${bodyHtml}</div>
          ${pagerHtml}
          <section id="entry-comments" class="comments-section"></section>
        `;

        // Deterministic per-entry randomized paper stack angle & offset
        const getStackStyle = (seedStr) => {
          let h = 2166136261;
          for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
          const rand = (shift) => (((h >>> shift) & 0xff) / 255);
          const dir = (h & 1) ? 1 : -1;
          const r1 = (dir * (0.45 + rand(1) * 1.15)).toFixed(2);
          const r2 = (-dir * (0.4 + rand(9) * 1.05)).toFixed(2);
          const tx1 = Math.round(dir * (-3 - rand(17) * 5));
          const ty1 = Math.round(2 + rand(21) * 5);
          const tx2 = Math.round(-dir * (-3 - rand(5) * 5));
          const ty2 = Math.round(3 + rand(13) * 6);
          return `--stack1-rot:${r1}deg;--stack1-tx:${tx1}px;--stack1-ty:${ty1}px;--stack2-rot:${r2}deg;--stack2-tx:${tx2}px;--stack2-ty:${ty2}px;`;
        };

        // Choose physical Resident Evil container by section!
        if (isPersonnel) {
          let h = 5381;
          for (let i = 0; i < entry.id.length; i++) h = ((h << 5) + h) + entry.id.charCodeAt(i);
          const innerTilt = (((Math.abs(h) % 100) / 100 - 0.5) * 0.9).toFixed(2);
          $('main-content').innerHTML = `
            <div class="manila-folder" data-tab-label="FILE // ${esc(entry.docCode)}">
              <article class="manila-inner-sheet" style="transform:rotate(${innerTilt}deg);">
                ${PAPERCLIP_SVG}
                ${docCore}
              </article>
            </div>`;
        } else {
          const isSingleSheet = entry.section === 'glossary' || entry.section === 'timeline';
          const cls = isDarkClassified ? 'dossier-sheet stacked classified-sheet'
            : isMembrane ? 'dossier-sheet stacked card-stock'
            : isSingleSheet ? 'dossier-sheet'
            : 'dossier-sheet stacked';
          const stackStyle = isSingleSheet ? '' : getStackStyle(entry.id + ':' + entry.docCode);
          $('main-content').innerHTML = `
            <article class="${cls}"${stackStyle ? ` style="${stackStyle}"` : ''}>
              <div class="sheet-inner-frame"><div class="sheet-inner-border">${docCore}</div></div>
            </article>`;
        }

        $('main-content').querySelectorAll('.redacted').forEach(el => el.onclick = () => el.classList.toggle('revealed'));
        $('main-content').querySelectorAll('[data-jump-entry]').forEach(a => a.onclick = () => openEntry(a.dataset.jumpEntry));
        bindDirectInlineFields(entry);

        if (live) {
          $('main-content').querySelectorAll('[data-live-blk]').forEach(w => w.ondblclick = () => { state.activeEditBlockIdx = +w.dataset.liveBlk; renderAll(); });
          $('main-content').querySelectorAll('[data-blk-ed]').forEach(btn => btn.onclick = e => { e.stopPropagation(); state.activeEditBlockIdx = +btn.dataset.blkEd; renderAll(); });
          $('main-content').querySelectorAll('[data-blk-up]').forEach(btn => btn.onclick = e => { e.stopPropagation(); const i = +btn.dataset.blkUp; [entry.blocks[i-1], entry.blocks[i]] = [entry.blocks[i], entry.blocks[i-1]]; state.unsaved = true; renderAll(); });
          $('main-content').querySelectorAll('[data-blk-dn]').forEach(btn => btn.onclick = e => { e.stopPropagation(); const i = +btn.dataset.blkDn; [entry.blocks[i], entry.blocks[i+1]] = [entry.blocks[i+1], entry.blocks[i]]; state.unsaved = true; renderAll(); });
          $('main-content').querySelectorAll('[data-blk-del]').forEach(btn => btn.onclick = e => { e.stopPropagation(); entry.blocks.splice(+btn.dataset.blkDel, 1); state.activeEditBlockIdx = null; state.unsaved = true; renderAll(); });
          if ($('blk-done')) {
            $('blk-done').onclick = () => {
              const b = entry.blocks[state.activeEditBlockIdx];
              if (b.type === 'marginalia') { b.author = $('blk-author').value; b.tilt = $('blk-tilt').value === '' ? undefined : Number($('blk-tilt').value); b.text = $('blk-text').value; }
              else if (b.type === 'toggle') { b.title = $('blk-title').value; b.body = $('blk-body').value; }
              else if (b.type === 'list') { b.items = $('blk-text').value.split('\n').filter(Boolean); }
              else { b.text = $('blk-text').value; }
              state.activeEditBlockIdx = null; state.unsaved = true; renderAll();
            };
          }
          renderRightEditToolbox(entry);
        } else {
          renderRightNormal([
            { k:'檔案編號', v: entry.docCode },
            { k:'歸檔分類', v: sec ? sec.name : entry.section },
            { k:'等級', v: clearanceShortLabel(entry.clearance) },
            { k:'修訂日期', v: entry.updatedAt }
          ]);
        }
        mountCommentsBox($('entry-comments'), entry.id);
        return;
      }

      if (state.view === 'standby') {
        const tier = state.standbyTier || 'restricted';
        const isBlack = tier === 'black';
        const tierSecs = state.data.sections.filter(s => s.tier === tier);
        const curSec = tierSecs.find(s => s.id === state.standbySection) || tierSecs[0];
        if (curSec) { state.standbySection = curSec.id; state.activeSection = curSec.id; }
        const items = curSec ? getEntries({ section: curSec.id }) : [];
        const mountPt = isBlack ? '/mnt/sec0' : '/mnt/sec1';
        const devNode = isBlack ? '/dev/mapper/sec0-l6' : '/dev/sec1';
        const dirSlug = curSec ? curSec.id : 'root';
        const perms = isBlack ? '-r--------' : '-r--r-----';
        const ownerStr = isBlack ? 'root:sec0' : 'arch:sec1';

        $('main-content').innerHTML = `
          <section class="tui-window ${isBlack ? 'tui-black' : ''}">
            <div class="tui-topbar">
              <span>[0] ${isBlack ? 'vault-tui v2.4.1' : 'archive-tui v2.4.1'} — ${mountPt}/${esc(dirSlug)}</span>
              <span>tty1 | ${isBlack ? 'CLEARANCE: LV.6' : 'CLEARANCE: LV.1-5'} | ${state.isAdmin ? 'rw (A)' : 'ro'}</span>
            </div>
            <div class="tui-body">
              <div class="tui-sysinfo">
                <div>mount: ${devNode} on ${mountPt} type ext4 (ro,noexec,nodev${isBlack ? ',sync' : ''}) <span class="tui-ok">[OK]</span></div>
                <div>${isBlack ? 'crypt: aes-256-xts-plain64  keyslot=0  audit=enabled' : 'session: pam_clearance verified  audit=read-only  total_dirs=' + tierSecs.length}</div>
              </div>
              <div class="tui-dir-tabs">
                ${tierSecs.map(s => `<button class="tui-dir-tab ${curSec && s.id === curSec.id ? 'active' : ''}" data-tui-sec="${esc(s.id)}">./${esc(s.id)}/ (${getEntries({ section: s.id }).length}) — ${esc(s.name)}</button>`).join('')}
              </div>
              <table class="tui-ls-table">
                <thead>
                  <tr><th>MODE</th><th>OWNER</th><th>DOC_CODE</th><th>LV</th><th>UPDATED</th><th>FILE</th></tr>
                </thead>
                <tbody>
                  ${items.map(e => `
                    <tr class="tui-ls-row" data-jump-entry="${esc(e.id)}">
                      <td class="tui-perm">${perms}</td>
                      <td class="tui-perm">${ownerStr}</td>
                      <td class="tui-code">${esc(e.docCode)}</td>
                      <td class="tui-lv">${esc(e.clearance)}</td>
                      <td class="tui-perm">${esc(e.updatedAt || '—')}</td>
                      <td>${esc(e.title)}${e.clearance === 'DRAFT' ? ' [DRAFT]' : ''}</td>
                    </tr>`).join('') || `<tr><td colspan="6" style="color:#6f7c8a;padding:12px 8px;">(empty directory — 0 records)</td></tr>`}
                </tbody>
              </table>
              <div class="tui-prompt-line">
                <span>${isBlack ? 'root@vault' : 'session@archive'}:${mountPt}/${esc(dirSlug)}${isBlack ? '#' : '$'}</span>
                <span style="opacity:0.7;">select record to open...</span>
                <span class="tui-cursor" aria-hidden="true"></span>
              </div>
            </div>
            <div class="tui-keybar">
              <span><b>Click</b>開啟檔案</span>
              <span><b>Tab</b>切換子目錄</span>
              <button class="tui-key-btn" id="tui-go-home"><b>Esc</b>返回首頁</button>
            </div>
          </section>`;

        $('main-content').querySelectorAll('[data-tui-sec]').forEach(b => {
          b.onclick = () => { state.standbySection = b.dataset.tuiSec; state.activeSection = b.dataset.tuiSec; renderAll(); };
        });
        $('main-content').querySelectorAll('[data-jump-entry]').forEach(r => r.onclick = () => openEntry(r.dataset.jumpEntry));
        if ($('tui-go-home')) $('tui-go-home').onclick = () => { state.view = 'home'; renderAll(); };

        renderRightNormal([
          { k:'掛載點', v: `${mountPt}/${dirSlug}` },
          { k:'存取狀態', v: isBlack ? '六級解密會話' : '受限唯讀會話' },
          { k:'目錄件數', v: `${items.length} 份` },
          { k:'操作提示', v: '點選中央清單或左側條目開啟檔案' }
        ]);
        return;
      }

      // Home View (Stacked Archival Index Sheet on Dark Desk)
      const all = getEntries();
      const tierLabel = { public:'公開檔案', restricted:'受限檔案', black:'機密' };
      $('main-content').innerHTML = `
        <article class="dossier-sheet stacked">
          <div class="sheet-inner-frame"><div class="sheet-inner-border">
            <div class="sheet-top-bar">
              <div class="sheet-id-col">
                <span class="sheet-serial" style="color:var(--accent-stamp);">存取須知</span>
                <h1 class="sheet-title-main">${esc(state.data.site.title)}</h1>
              </div>
            </div>
            <div class="dossier-body"><p>${formatInline(state.data.site.welcomeText)}</p></div>
            <h2 style="font-family:var(--font-serif);font-size:1.05rem;margin:22px 0 8px;">資料庫目錄索引</h2>
            <div class="sci-table-wrap">
              <table class="sci-table">
                <thead><tr><th>代碼</th><th>目錄名稱</th><th>等級</th><th>件數</th><th>最後異動</th></tr></thead>
                <tbody>
                  ${state.data.sections.map(s => {
                    const items = all.filter(e => e.section === s.id);
                    const latest = items.map(e => e.updatedAt || '').sort().pop() || '—';
                    return `<tr data-nav-sec="${s.id}" style="cursor:pointer;"><td><code>${esc(s.code)}</code></td><td><strong>${esc(s.name)}</strong></td><td>${tierLabel[s.tier]}</td><td><code>${items.length}</code></td><td><code>${esc(latest)}</code></td></tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div></div>
        </article>`;
      $('main-content').querySelectorAll('[data-nav-sec]').forEach(c => c.onclick = async () => {
        const sec = state.data.sections.find(s => s.id === c.dataset.navSec);
        if (sec.tier !== 'public' && !state.unlockedTiers.has(sec.tier)) await playLinuxClearance(sec.tier);
        state.activeSection = sec.id;
        if (sec.tier !== 'public') {
          state.view = 'standby'; state.standbyTier = sec.tier; state.standbySection = sec.id;
      
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

        } else {
          const first = getEntries({ section: sec.id })[0];
          if (first) await openEntry(first.id); else renderAll();
        }
      });
      renderRightNormal([
        { k:'檔案總數', v:`${all.length} 份` },
        { k:'權限', v: state.isAdmin ? 'A（讀寫）' : '唯讀' }
      ]);
    }

    $('brand-home-btn').onclick = () => { state.view = 'home'; state.editing = false; renderAll(); };
    $('mobile-menu-btn').onclick = () => $('left-sidebar').classList.toggle('open');
    $('sidebar-filter-input').oninput = e => { state.sidebarFilter = e.target.value; renderSidebar(); };
    $('global-search').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { const res = getEntries({ query: e.target.value.trim() }); if (res[0]) openEntry(res[0].id); else showToast('查無符合條目'); } };
    $('admin-auth-btn').onclick = () => {
      if (state.isAdmin) { showToast('目前已處於 A 權限'); return; }
      $('modal-root').innerHTML = `
        <div class="modal-backdrop" id="auth-backdrop">
          <div class="modal-dialog">
            <h3 style="margin:0 0 8px;font-family:var(--font-serif);">A 權限驗證</h3>
            <p style="font-size:0.78rem;color:var(--chrome-muted);margin:0 0 12px;line-height:1.6;">
              請輸入具備本儲存庫 Contents 讀寫權限的 GitHub Fine-grained PAT（僅存於你的本機瀏覽器，訪客無法取得）。若僅需離線試編，可點「僅本機試編」。
            </p>
            <input id="pat-input" type="password" placeholder="github_pat_..." value="${esc(state.githubToken)}" style="width:100%;padding:7px 9px;margin-bottom:12px;font-family:var(--font-mono);font-size:0.76rem;">
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button id="pat-cancel" class="btn-outline">取消</button>
              <button id="pat-local" class="btn-outline">僅本機試編</button>
              <button id="pat-confirm" class="btn-primary">驗證並啟用</button>
            </div>
          </div>
        </div>`;
      $('pat-cancel').onclick = () => $('modal-root').innerHTML = '';
      $('pat-local').onclick = () => { state.isAdmin = true; $('modal-root').innerHTML = ''; showToast('已啟用本機編輯模式（可下載備份 JSON）'); renderAll(); };
      $('pat-confirm').onclick = () => {
        const tok = $('pat-input').value.trim();
        if (!tok) { showToast('請輸入 GitHub Token'); return; }
        state.githubToken = tok;
        localStorage.setItem('museum_pat', tok);
        state.isAdmin = true;
        $('modal-root').innerHTML = '';
        showToast('已啟用 A 權限（可直接同步至 GitHub）');
    
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

      };
    };
    $('btn-logout').onclick = () => { localStorage.removeItem('museum_pat'); state.githubToken = ''; state.isAdmin = false; state.editing = false; state.activeEditBlockIdx = null; showToast('已切換回唯讀模式'); renderAll(); };
    $('btn-toggle-edit').onclick = () => { if (state.view !== 'entry') { showToast('請先點選任一檔案再開啟直接編輯'); return; } state.editing = !state.editing; state.activeEditBlockIdx = null; renderAll(); };
    $('btn-new-entry').onclick = () => {
      const neo = { id: 'e-'+Date.now(), section: state.activeSection, docCode: 'NEW-001', title: '未命名檔案', subtitle: '', clearance: 'PUBLIC', updatedAt: '2026-12-01', meta: {}, blocks: [{ type:'paragraph', text:'點擊此處開始輸入...' }] };
      state.data.entries.unshift(neo); state.view = 'entry'; state.currentEntryId = neo.id; state.editing = true; state.unsaved = true; renderAll();
    };
    $('btn-manage-sections').onclick = () => {
      const secs = JSON.parse(JSON.stringify(state.data.sections));
      function drawSecModal() {
        $('modal-dialog').innerHTML = `
          <h3 style="font-family:var(--font-serif);margin:0 0 6px;">管理分類名稱與等級</h3>
          <p style="font-size:0.78rem;color:var(--chrome-muted);margin:0 0 12px;">可修改各分類名稱、代碼與所屬層級，或新增分類。</p>
          <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:12px;">
            ${secs.map((s,i) => `
              <div style="display:grid;grid-template-columns:76px 1fr 90px;gap:6px;">
                <input data-si="${i}" data-sk="code" value="${esc(s.code)}" style="padding:5px 6px;font-family:var(--font-mono);font-size:0.75rem;">
                <input data-si="${i}" data-sk="name" value="${esc(s.name)}" style="padding:5px 7px;font-size:0.8rem;">
                <select data-si="${i}" data-sk="tier" style="padding:5px 4px;font-size:0.75rem;">
                  <option value="public" ${s.tier==='public'?'selected':''}>公開檔案</option>
                  <option value="restricted" ${s.tier==='restricted'?'selected':''}>受限檔案</option>
                  <option value="black" ${s.tier==='black'?'selected':''}>機密</option>
                </select>
              </div>`).join('')}
          </div>
          <button id="m-add-sec" class="btn-outline" style="font-size:0.75rem;">+ 新增分類</button>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;padding-top:10px;border-top:1px solid var(--chrome-border);">
            <button id="m-cancel" class="btn-outline">取消</button>
            <button id="m-save-sec" class="btn-primary">儲存分類</button>
          </div>`;
        $('modal-backdrop').classList.remove('hidden');
        const syncS = () => $('modal-dialog').querySelectorAll('[data-si]').forEach(el => secs[+el.dataset.si][el.dataset.sk] = el.value.trim());
        $('m-cancel').onclick = () => $('modal-backdrop').classList.add('hidden');
        $('m-add-sec').onclick = () => { syncS(); secs.push({ id:'sec-'+Date.now().toString(36), code:'DOC-NEW', tier:'public', name:'新分類' }); drawSecModal(); };
        $('m-save-sec').onclick = () => { syncS(); state.data.sections = secs; state.unsaved = true; $('modal-backdrop').classList.add('hidden'); showToast('分類已更新'); renderAll(); };
      }
      drawSecModal();
    };
    $('modal-backdrop').onclick = e => { if (e.target === $('modal-backdrop')) $('modal-backdrop').classList.add('hidden'); };
    $('btn-replay-linux').onclick = () => { state.unlockedTiers = new Set(['public']); showToast('已重設權限狀態'); renderSidebar(); };


    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'archive.json';
      a.click();
      showToast('已下載最新 archive.json');
    };

    $('btn-save-github').onclick = async () => {
      if (!state.githubToken) { showToast('未設定 GitHub Token，請改用「下載備份」或重新登入填入 PAT'); return; }
      if (SITE_CONFIG.githubOwner === 'YOUR_GITHUB_USERNAME') { showToast('請先在 js/config.js 填入你的 GitHub 帳號與 Repo 名稱'); return; }
      const url = `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}/contents/${SITE_CONFIG.dataPath}`;
      const headers = { Authorization: `Bearer ${state.githubToken}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
      try {
        showToast('正在同步至 GitHub...');
        const getRes = await fetch(`${url}?ref=${SITE_CONFIG.githubBranch}`, { headers });
        const cur = getRes.ok ? await getRes.json() : null;
        const jsonStr = JSON.stringify(state.data, null, 2);
        const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
        const putRes = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `archive: update data (${new Date().toISOString().slice(0,16)})`,
            content: b64,
            branch: SITE_CONFIG.githubBranch,
            ...(cur?.sha ? { sha: cur.sha } : {})
          })
        });
        if (!putRes.ok) { const err = await putRes.json().catch(()=>({})); throw new Error(err.message || putRes.status); }
        state.unsaved = false;
        showToast('已成功同步至 GitHub！約 1 分鐘後全站生效');
        renderAll();
      } catch (e) {
        showToast('同步失敗：' + e.message);
      }
    };

    async function boot() {
      try {
        const res = await fetch(`./${SITE_CONFIG.dataPath}?v=${Date.now()}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.data = await res.json();
        if (state.githubToken) state.isAdmin = true;
        renderAll();
      } catch (e) {
        $('main-content').innerHTML = `<article class="dossier-sheet"><div class="sheet-inner-frame"><div class="sheet-inner-border"><h2>資料載入失敗</h2><p>無法讀取 <code>${SITE_CONFIG.dataPath}</code>（${esc(e.message)}）。若在本機直接雙擊開啟，請改用本地伺服器或部署至 GitHub Pages。</p></div></div></article>`;
      }
    }
    boot();

  
