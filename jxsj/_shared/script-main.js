/* 语文教学设计 · 期末复习站：移动端目录 / 回顶部 / 目录滚动跟踪 / 全文搜索 / 双向高亮 / 灯箱 / Mermaid */
(function () {
  'use strict';
  function byId(i) { return document.getElementById(i); }

  /* ── 移动端目录：顶栏下方弹出 ── */
  var nav = byId('side'), btnNav = byId('btnNav'), navMask = byId('navMask');
  function setTopH() {
    var t = document.querySelector('.topbar');
    var h = t ? t.offsetHeight : 0;
    if (!t && window.matchMedia('(max-width:900px)').matches) {
      // 成稿没有顶栏：用移动端「目录」按钮的高度当基准，面板从按钮下方展开
      var b = byId('btnNav');
      h = b ? (b.offsetHeight + 24) : 0;
    }
    document.documentElement.style.setProperty('--topbar-h', h + 'px');
  }
  function closeNav() {
    if (nav) { nav.classList.remove('open'); }
    if (navMask) { navMask.classList.remove('open'); }
  }
  if (btnNav) {
    btnNav.addEventListener('click', function () {
      if (nav.classList.contains('open')) { closeNav(); return; }
      setTopH();
      nav.classList.add('open');
      navMask.classList.add('open');
    });
  }
  if (navMask) { navMask.addEventListener('click', closeNav); }
  if (nav) {
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) { closeNav(); } });
  }
  window.addEventListener('resize', function () {
    if (!window.matchMedia('(max-width:900px)').matches) { closeNav(); }
    else if (nav && nav.classList.contains('open')) { setTopH(); }
  });
  setTopH();

  /* ── 目录滚动跟踪（按 offsetTop，同 lec2） ── */
  var links = [].slice.call(document.querySelectorAll('#toc a'));
  var secs = links.map(function (a) { return byId(a.getAttribute('href').slice(1)); });
  function spy() {
    var y = window.scrollY + 120, cur = 0;
    secs.forEach(function (s, i) { if (s && s.offsetTop <= y) { cur = i; } });
    links.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
  }
  window.addEventListener('scroll', spy, { passive: true });
  spy();

  /* ── 回到顶部 ── */
  var totop = byId('totop');
  function tt() { if (totop) { totop.classList.toggle('show', window.scrollY > 600); } }
  window.addEventListener('scroll', tt, { passive: true });
  tt();
  if (totop) {
    totop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ── 全文搜索（结果面板固定定位，JS 贴到搜索框下方，避免被侧栏 overflow 裁切）── */
  var q = byId('q'), main = contentRoot(), sPanel = byId('sPanel'), sList = byId('sList'),
      sCount = byId('sCount'), matches = [], mcur = -1;
  function contentRoot() { return byId('content'); }
  function placePanel() {
    if (!q || !sPanel) { return; }
    var r = q.getBoundingClientRect();
    var w = Math.min(380, window.innerWidth - 24);
    var left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    sPanel.style.width = w + 'px';
    sPanel.style.left = Math.round(left) + 'px';
    sPanel.style.top = Math.round(r.bottom + 8) + 'px';
  }
  function walk(n, f) {
    var c = n.childNodes, i, x;
    for (i = 0; i < c.length; i++) {
      x = c[i];
      if (x.nodeType === 3) { f(x); }
      else if (x.nodeType === 1) {
        if (/^(SCRIPT|STYLE|svg|TEXTAREA|INPUT)$/i.test(x.tagName)) { continue; }
        if (x.tagName === 'MARK' && !x.classList.contains('rep')) { continue; }
        walk(x, f);
      }
    }
  }
  function clearMarks() {
    var ms = main.querySelectorAll('mark:not(.rep)'), i, m, p;
    for (i = 0; i < ms.length; i++) {
      m = ms[i]; p = m.parentNode;
      if (!p) { continue; }
      p.replaceChild(document.createTextNode(m.textContent), m);
      p.normalize();
    }
  }
  function hitNode(nd, v) {
    var p = nd.nodeValue, pl = p.toLowerCase(), fr = document.createDocumentFragment(), k = 0, j;
    if (pl.indexOf(v) < 0) { return; }
    while ((j = pl.indexOf(v, k)) > -1) {
      if (j > k) { fr.appendChild(document.createTextNode(p.slice(k, j))); }
      var m = document.createElement('mark');
      m.textContent = p.slice(j, j + v.length);
      fr.appendChild(m);
      k = j + v.length;
    }
    if (k < p.length) { fr.appendChild(document.createTextNode(p.slice(k))); }
    nd.parentNode.replaceChild(fr, nd);
  }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function secOf(mk) {
    var heads = contentRoot().querySelectorAll('h2[id], h3[id], h4[id]'), head = null, i, el = mk.parentNode;
    for (i = 0; i < heads.length; i++) {
      if (heads[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) { head = heads[i]; }
    }
    return head ? (head.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }
  function ctxOf(mk) {
    var p = mk.parentNode, pre = '', n, post = '';
    for (n = p.firstChild; n && n !== mk; n = n.nextSibling) { pre += n.textContent; }
    for (n = mk.nextSibling; n; n = n.nextSibling) { post += n.textContent; }
    var t = mk.textContent, idx = pre.length, L = t.length, W = 34, all = pre + t + post;
    var a = Math.max(0, idx - W), b = Math.min(all.length, idx + L + W);
    return (a > 0 ? '…' : '') + esc(all.slice(a, idx)) + '<b>' + esc(t) + '</b>' +
      esc(all.slice(idx + L, b)) + (b < all.length ? '…' : '');
  }
  function buildPanel(v) {
    sList.innerHTML = '';
    matches = [].slice.call(main.querySelectorAll('mark:not(.rep)'));
    if (!matches.length) {
      mcur = -1; sCount.textContent = '0 / 0';
      sList.innerHTML = '<div class="si empty">未找到「' + esc(v) + '」</div>';
      return;
    }
    var f = document.createDocumentFragment();
    matches.forEach(function (mk, i) {
      var d = document.createElement('div');
      d.className = 'si';
      d.setAttribute('tabindex', '0');
      d.setAttribute('role', 'button');
      var sc = secOf(mk);
      d.innerHTML = (sc ? '<span class="sc">' + esc(sc) + '</span>' : '') + '<div class="sx">' + ctxOf(mk) + '</div>';
      function activate() { setCur(i, true); }
      d.addEventListener('click', activate);
      d.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });
      f.appendChild(d);
    });
    sList.appendChild(f);
  }
  function setCur(i, scroll) {
    if (!matches.length) { return; }
    if (scroll) { closeNav(); sPanel.classList.add('collapsed'); }
    if (mcur > -1 && matches[mcur]) { matches[mcur].classList.remove('cur'); }
    mcur = ((i % matches.length) + matches.length) % matches.length;
    matches[mcur].classList.add('cur');
    sCount.textContent = (mcur + 1) + ' / ' + matches.length;
    var items = sList.children, k;
    for (k = 0; k < items.length; k++) { items[k].classList.toggle('on', k === mcur); }
    if (items[mcur]) { items[mcur].scrollIntoView({ block: 'nearest' }); }
    if (scroll) { matches[mcur].scrollIntoView({ block: 'center' }); }
  }
  function exitSearch() {
    if (q) { q.value = ''; }
    clearMarks();
    sPanel.classList.remove('open');
    sList.innerHTML = '';
    matches = []; mcur = -1;
    if (q) { q.blur(); }
  }
  function runSearch() {
    clearMarks();
    var v = q.value.trim().toLowerCase();
    if (!v) { sPanel.classList.remove('open'); sList.innerHTML = ''; matches = []; mcur = -1; return; }
    walk(main, function (nd) { hitNode(nd, v); });
    buildPanel(v);
    placePanel();
    sPanel.classList.add('open');
    sPanel.classList.remove('collapsed');
    if (matches.length) { setCur(0, false); }
  }
  if (q) {
    var tm = null;
    q.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(runSearch, 150); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!matches.length) { return; }
        setCur(e.shiftKey ? (mcur < 0 ? matches.length - 1 : mcur - 1) : mcur + 1, true);
      } else if (e.key === 'Escape') { exitSearch(); }
    });
    byId('sPrev').addEventListener('click', function () { setCur(mcur - 1, true); });
    byId('sNext').addEventListener('click', function () { setCur(mcur + 1, true); });
    byId('sClose').addEventListener('click', exitSearch);
    document.querySelector('.sph').addEventListener('click', function (e) {
      if (e.target.closest('button')) { return; }
      sPanel.classList.toggle('collapsed');
    });
    window.addEventListener('scroll', function () { if (sPanel.classList.contains("open")) { placePanel(); } }, { passive: true });
    window.addEventListener('resize', function () { if (sPanel.classList.contains('open')) { placePanel(); } });
  }

  /* ── 从知识点页「查看实录 / 查看原文」跳转进入：常驻返回原知识点入口 + 整节高亮 ── */
  (function initKpOriginHighlight() {
    var KEY = '__jxsj_from_kp__';
    var WN_PREFIX = '__JXSJ_KP_NAV__:';

    function loadFromKp() {
      try {
        var raw = sessionStorage.getItem(KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      try {
        if (typeof window.name === 'string' && window.name.indexOf(WN_PREFIX) === 0) {
          var bag = JSON.parse(window.name.slice(WN_PREFIX.length)) || {};
          if (bag[KEY]) return bag[KEY];
        }
      } catch (e) {}
      return null;
    }

    function clearFromKp() {
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      try {
        if (typeof window.name === 'string' && window.name.indexOf(WN_PREFIX) === 0) {
          var bag = JSON.parse(window.name.slice(WN_PREFIX.length)) || {};
          delete bag[KEY];
          window.name = WN_PREFIX + JSON.stringify(bag);
        }
      } catch (e) {}
    }

    var info = loadFromKp();
    if (!info || !info.kpUrl || Date.now() - (info.ts || 0) > 1800000) return;

    function normP(p) { return String(p || '').replace(/\/index\.html$/i, '/'); }
    if (info.targetPath && normP(info.targetPath) !== normP(location.pathname)) {
      var bothStandards = /\/standards\//i.test(info.targetPath) && /\/standards\//i.test(location.pathname || '');
      var curPm = (location.pathname || '').match(/\/lec(\d+)-(?:note|transcript)(?:\/|$)/i);
      var infoLecNum = info.fromLec ? Number(info.fromLec) : null;
      if (!bothStandards && !(curPm && infoLecNum && Number(curPm[1]) === infoLecNum)) return;
    }

    var activeNodes = [];
    var originBar = null;
    var topBackBtn = null;
    var origTopBtnState = null;
    var lastHighlightAt = Date.now();

    function collectSectionNodes(anchorEl) {
      var tag = anchorEl.tagName;
      if (!/^H[234]$/.test(tag)) return [anchorEl];
      var level = Number(tag.slice(1));
      var nodes = [anchorEl];
      var cur = anchorEl.nextElementSibling;
      while (cur) {
        if (/^H[1234]$/.test(cur.tagName) && Number(cur.tagName.slice(1)) <= level) break;
        nodes.push(cur);
        cur = cur.nextElementSibling;
      }
      return nodes;
    }

    function fadeHighlightOnly() {
      activeNodes.forEach(function (el) {
        el.classList.remove('src-hl-sec', 'is-pulse', 'is-first', 'is-last');
      });
      activeNodes = [];
    }

    function dismissReturnUi() {
      fadeHighlightOnly();
      if (originBar && originBar.parentNode) {
        originBar.parentNode.removeChild(originBar);
        originBar = null;
      }
      if (topBackBtn) {
        if (origTopBtnState) {
          topBackBtn.classList.remove('back-kp-btn');
          topBackBtn.innerHTML = origTopBtnState.html;
          topBackBtn.setAttribute('title', origTopBtnState.title);
          topBackBtn.removeEventListener('click', goBackKp);
          topBackBtn.addEventListener('click', function () {
            if (typeof window.__jxsjSmoothNav === 'function') window.__jxsjSmoothNav(origTopBtnState.href);
            else location.href = origTopBtnState.href;
          });
        } else if (topBackBtn.parentNode) {
          topBackBtn.parentNode.removeChild(topBackBtn);
        }
        topBackBtn = null;
      }
      clearFromKp();
    }

    function goBackKp() {
      clearFromKp();
      if (info.kpUrl) {
        if (typeof window.__jxsjSmoothNav === 'function') window.__jxsjSmoothNav(info.kpUrl);
        else location.href = info.kpUrl;
      }
    }

    var kpNoStr = info.kpNo ? String(info.kpNo).trim() : '';
    var topicPrefix = info.fromLec ? ('专题' + info.fromLec + '·') : '';
    var shortTitle = info.kpTitle
      ? (info.kpTitle.length > 26 ? (info.kpTitle.slice(0, 26) + '…') : info.kpTitle)
      : '';
    var fullLabel = topicPrefix + (kpNoStr ? ('知识点 ' + kpNoStr) : '原知识点') + (shortTitle ? ('「' + shortTitle + '」') : '');

    // 1. 顶栏常驻醒目返回入口：独立插入在 .sp 后，不劫持「考情总纲」等原有导航按钮
    var topbarEl = document.querySelector('.topbar');
    if (topbarEl) {
      topBackBtn = document.createElement('button');
      topBackBtn.type = 'button';
      topBackBtn.className = 'back-kp-btn';
      topBackBtn.textContent = '↩ 返回' + topicPrefix + (kpNoStr ? ('知识点 ' + kpNoStr) : '原知识点');
      topBackBtn.setAttribute('title', '返回 ' + fullLabel);
      topBackBtn.addEventListener('click', goBackKp);
      var sp = topbarEl.querySelector('.sp');
      if (sp) topbarEl.insertBefore(topBackBtn, sp.nextSibling);
      else topbarEl.appendChild(topBackBtn);
    }

    // 2. 若命中锚点章节，在目标章节上方挂载行内返回条并整节柔底高亮
    var anchorId = info.targetHash && info.targetHash[0] === '#' ? info.targetHash.slice(1) : '';
    var shouldHighlight = !!(anchorId && (!location.hash || location.hash === info.targetHash));
    var target = shouldHighlight ? byId(anchorId) : null;
    if (!target || !main || !main.contains(target)) return;

    originBar = document.createElement('div');
    originBar.className = 'src-origin-bar';
    originBar.innerHTML =
      '<span class="sob-txt">来自 <strong>' + esc(fullLabel) + '</strong></span>' +
      '<span class="sob-acts">' +
        '<button type="button" class="back-link">↩ 返回原知识点</button>' +
        '<button type="button" class="dismiss-link" title="关闭返回提示" aria-label="关闭返回提示">×</button>' +
      '</span>';
    originBar.querySelector('.back-link').addEventListener('click', goBackKp);
    originBar.querySelector('.dismiss-link').addEventListener('click', dismissReturnUi);
    target.parentNode.insertBefore(originBar, target);

    activeNodes = collectSectionNodes(target);
    activeNodes.forEach(function (el, idx) {
      el.classList.add('src-hl-sec', 'is-pulse');
      if (idx === 0) el.classList.add('is-first');
      if (idx === activeNodes.length - 1) el.classList.add('is-last');
    });

    function scrollToOriginBar(behavior) {
      var scrollEl = originBar || target;
      if (!scrollEl || !scrollEl.isConnected) return;
      var topbar = document.querySelector('.topbar');
      var offset = (topbar ? topbar.offsetHeight : 52) + 16;
      var y = scrollEl.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, y), behavior: behavior });
    }
    requestAnimationFrame(function () { scrollToOriginBar('auto'); });
    setTimeout(function () { scrollToOriginBar('auto'); }, 220);
    window.addEventListener('load', function () { scrollToOriginBar('auto'); }, { once: true });

    // 点击高亮区外仅消退章节底色高亮，保留行内返回条与顶栏返回按钮
    document.addEventListener('click', function (e) {
      if (!activeNodes.length) return;
      if (Date.now() - lastHighlightAt < 300) return;
      if (e.target.closest('.topbar') || e.target.closest('.src-origin-bar')) return;
      var inside = activeNodes.some(function (n) { return n.contains(e.target); });
      if (!inside) fadeHighlightOnly();
    });
  })();

  /* ── 笔记 ↔ 课堂实录 同章定位同步（无高亮，仅平滑滚动到对应章节） ── */
  (function initNoteTranscriptSync() {
    var KEY = '__jxsj_sync_sec__';
    var pm = location.pathname.match(/\/lec(\d+)-(note|transcript)(?:\/|$)/i);
    if (!pm || !main) return;
    var curLec = pm[1], curKind = pm[2].toLowerCase();

    var LEC2_MAP = {
      note: { sec1: 'sec1', sec2: 'sec2', sec3: 'sec7', sec4: 'sec6', sec5: 'sec21', sec6: 'sec24', sec7: 'sec27', sec8: 'sec33', sec9: 'sec38' },
      transcript: { sec1: 'sec1', sec2: 'sec2', sec5: 'sec3', sec6: 'sec4', sec7: 'sec3', sec11: 'sec3', sec15: 'sec3', sec16: 'sec3', sec17: 'sec3', sec18: 'sec4', sec21: 'sec5', sec24: 'sec6', sec27: 'sec7', sec33: 'sec7', sec38: 'sec9' }
    };

    function cleanTitle(s) {
      return String(s || '')
        .replace(/\s*\d{1,2}:\d{2}(?:\s*[–—\-~]\s*\d{1,2}:\d{2})?\s*$/g, '')
        .replace(/^\s*(?:第[一二三四五六七八九十\d]+[章节讲]|附|[一二三四五六七八九十]+|\d+)\s*[、.．:：\s]*/, '')
        .replace(/^(?:开篇|课程衔接与|本讲主线)[：:\s]*/, '')
        .replace(/[\s\u3000·—\-（）()《》“”"':：,，。！？、]/g, '')
        .toLowerCase();
    }

    function bigrams(s) {
      var out = new Set();
      if (!s) return out;
      if (s.length < 2) { out.add(s); return out; }
      for (var i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
      return out;
    }

    function titleScore(a, b) {
      var ca = cleanTitle(a), cb = cleanTitle(b);
      if (!ca || !cb) return 0;
      if (ca === cb) return 1;
      if (ca.length >= 3 && cb.length >= 3 && (ca.indexOf(cb) !== -1 || cb.indexOf(ca) !== -1)) {
        return 0.78 + 0.2 * (Math.min(ca.length, cb.length) / Math.max(ca.length, cb.length));
      }
      var ga = bigrams(ca), gb = bigrams(cb), inter = 0;
      ga.forEach(function (g) { if (gb.has(g)) inter++; });
      if (!inter) return 0;
      return (2 * inter) / (ga.size + gb.size);
    }

    function findBestByTitle(queryTitle, candidates) {
      var best = null, bestScore = 0;
      for (var i = 0; i < candidates.length; i++) {
        var sc = titleScore(queryTitle, candidates[i].title);
        if (sc > bestScore) { bestScore = sc; best = candidates[i]; }
      }
      return { item: best, score: bestScore };
    }

    function getScrollY() {
      return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || (document.body ? document.body.scrollTop : 0) || 0;
    }

    function currentReadingState() {
      var topbarEl = document.querySelector('.topbar');
      var scrollTop = getScrollY();
      var y = scrollTop + (topbarEl ? topbarEl.offsetHeight : 52) + 40;
      var curTocEl = null;
      for (var i = 0; i < secs.length; i++) {
        if (secs[i] && secs[i].offsetTop <= y) curTocEl = secs[i];
      }
      var heads = main.querySelectorAll('h2[id], h3[id]');
      var curHeadEl = null;
      for (var j = 0; j < heads.length; j++) {
        if (heads[j].offsetTop <= y) curHeadEl = heads[j];
      }
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      return {
        tocId: curTocEl ? curTocEl.id : '',
        tocTitle: curTocEl ? (curTocEl.textContent || '').trim() : '',
        headId: curHeadEl ? curHeadEl.id : '',
        headTitle: curHeadEl ? (curHeadEl.textContent || '').trim() : '',
        ratio: Math.min(1, Math.max(0, scrollTop / maxScroll))
      };
    }

    function writeSyncPayload(payload) {
      var serialized = JSON.stringify(payload);
      try { sessionStorage.setItem(KEY, serialized); } catch (e) {}
      try {
        if (!window.name || window.name.indexOf(KEY + ':') === 0) {
          window.name = KEY + ':' + serialized;
        }
      } catch (e) {}
    }

    function readAndClearSyncPayload() {
      var raw = null;
      try { raw = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (e) {}
      try {
        if (typeof window.name === 'string' && window.name.indexOf(KEY + ':') === 0) {
          if (!raw) raw = window.name.slice(KEY.length + 1);
          window.name = '';
        }
      } catch (e) {}
      return raw;
    }

    // 捕获阶段记录当前章节，确保在按钮跳转前写入
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('.topbar button');
      if (!btn) return;
      var oc = btn.getAttribute('data-nav-href') || btn.getAttribute('onclick') || '';
      var tm = oc.match(/lec(\d+)-(note|transcript)\//i);
      if (!tm || tm[1] !== curLec) return;
      var toKind = tm[2].toLowerCase();
      if (toKind === curKind) return;
      if (getScrollY() < 100) {
        readAndClearSyncPayload();
        return;
      }
      var cur = currentReadingState();
      writeSyncPayload({
        lec: curLec,
        fromKind: curKind,
        toKind: toKind,
        tocId: cur.tocId,
        tocTitle: cur.tocTitle,
        headId: cur.headId,
        headTitle: cur.headTitle,
        ratio: cur.ratio,
        ts: Date.now()
      });
    }, true);

    // 若携带显式锚点（如从知识点页跳来），不干预
    if (location.hash) return;

    var raw = readAndClearSyncPayload();
    if (!raw) return;
    var info = null;
    try { info = JSON.parse(raw); } catch (e) {}
    if (!info || info.lec !== curLec || info.toKind !== curKind || Date.now() - (info.ts || 0) > 120000) return;

    var headCands = [].slice.call(main.querySelectorAll('h2[id], h3[id]')).map(function (el) {
      return { el: el, id: el.id, title: (el.textContent || '').trim() };
    });
    var tocCands = secs.filter(Boolean).map(function (el) {
      return { el: el, id: el.id, title: (el.textContent || '').trim() };
    });

    var targetEl = null;

    // 1. 优先尝试精细标题高置信匹配（如实录「八、严对偶」直达笔记子节「4. 严对偶」）
    var probeTitle = info.headTitle || info.tocTitle;
    if (probeTitle) {
      var subHit = findBestByTitle(probeTitle, headCands);
      if (subHit.item && subHit.score >= 0.72) targetEl = subHit.item.el;
    }

    // 2. lec2 合并/拆分章节走精确映射表
    if (!targetEl && curLec === '2' && LEC2_MAP[info.fromKind] && LEC2_MAP[info.fromKind][info.tocId]) {
      targetEl = byId(LEC2_MAP[info.fromKind][info.tocId]);
    }

    // 3. 通用一级章节标题相似度匹配
    if (!targetEl && info.tocTitle) {
      var tocHit = findBestByTitle(info.tocTitle, tocCands.length ? tocCands : headCands);
      if (tocHit.item && tocHit.score >= 0.25) targetEl = tocHit.item.el;
    }

    // 4. 兜底：按纵向进度比例找最接近章节
    if (!targetEl && tocCands.length && typeof info.ratio === 'number') {
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var approxY = info.ratio * maxScroll;
      var bestDist = Infinity;
      for (var k = 0; k < tocCands.length; k++) {
        var d = Math.abs(tocCands[k].el.offsetTop - approxY);
        if (d < bestDist) { bestDist = d; targetEl = tocCands[k].el; }
      }
    }

    if (targetEl) {
      var cancelled = false;
      var timers = [];
      function cancelSync() {
        cancelled = true;
        while (timers.length) clearTimeout(timers.pop());
        window.removeEventListener('touchmove', cancelSync);
        window.removeEventListener('wheel', cancelSync);
      }

      function jumpToTarget() {
        if (cancelled || !targetEl.isConnected) return;
        var topbar = document.querySelector('.topbar');
        var offset = (topbar ? topbar.offsetHeight : 52) + 14;
        var y = Math.max(0, Math.round(targetEl.getBoundingClientRect().top + getScrollY() - offset));
        var rootStyle = document.documentElement.style;
        var prevBehavior = rootStyle.scrollBehavior;
        rootStyle.scrollBehavior = 'auto';
        window.scrollTo(0, y);
        document.documentElement.scrollTop = y;
        if (document.body) document.body.scrollTop = y;
        requestAnimationFrame(function () { rootStyle.scrollBehavior = prevBehavior; });
      }

      var tries = 0;
      function waitReadyThenJump() {
        if (cancelled) return;
        if (byId('__gate_hide__') && tries < 32) {
          tries++;
          timers.push(setTimeout(waitReadyThenJump, 50));
          return;
        }
        requestAnimationFrame(jumpToTarget);
        timers.push(setTimeout(jumpToTarget, 200));
        timers.push(setTimeout(jumpToTarget, 600));
        timers.push(setTimeout(function () {
          window.addEventListener('touchmove', cancelSync, { passive: true, once: true });
          window.addEventListener('wheel', cancelSync, { passive: true, once: true });
        }, 180));
      }
      waitReadyThenJump();
      window.addEventListener('load', jumpToTarget, { once: true });
    }
  })();

  /* ── 全屏切页顶部 2.5px 进度条、拉取完毕再切换 + 相邻讲次空闲静默预取 ── */
  (function initNavProgressAndPrefetch() {
    var bar = null, timer = null, navBusy = false;
    var REM_KEY = '__staticrypt_remember__';
    var PREDEC_KEY = '__jxsj_predec__';
    function normNavPath(p) {
      return String(p || '').replace(/\/index\.html$/i, '/');
    }
    function b64ToU8(s) {
      var bin = atob(s), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u;
    }
    function gunzipBufToText(buf) {
      return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    function preDecryptGateHtml(htmlText, targetUrl) {
      try {
        if (!window.crypto || !crypto.subtle) return Promise.resolve(null);
        var pm = htmlText.match(/<script\s+id=["']payload["']\s+type=["']application\/json["']>([\s\S]*?)<\/script>/i);
        if (!pm) return Promise.resolve(null);
        var data = JSON.parse(pm[1]);
        var raw = null;
        try { raw = localStorage.getItem(REM_KEY) || sessionStorage.getItem(REM_KEY); } catch (e) {}
        if (!raw) return Promise.resolve(null);
        var o = JSON.parse(raw);
        if (!o || !(o.e > Date.now()) || o.s !== data.salt || !o.k) return Promise.resolve(null);
        var mm = htmlText.match(/<link\s+rel=["']manifest["']\s+href=["']([^"']*?)manifest\.webmanifest["']/i);
        var prefix = mm ? mm[1] : (normNavPath(targetUrl.pathname).endsWith('/acl-3/') ? './' : '../');
        return crypto.subtle.importKey('raw', b64ToU8(o.k), { name: 'AES-GCM' }, false, ['decrypt']).then(function (key) {
          if (data.v === 3) {
            if (typeof DecompressionStream !== 'function') return null;
            var ki = 0;
            function nextKey() {
              if (ki >= data.keys.length) return Promise.resolve(null);
              var kw = data.keys[ki++];
              return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToU8(kw.iv) }, key, b64ToU8(kw.ct)).then(function (dekRaw) {
                return crypto.subtle.importKey('raw', dekRaw, { name: 'AES-GCM' }, false, ['decrypt']).then(function (dek) {
                  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToU8(data.body.iv) }, dek, b64ToU8(data.body.ct));
                }).then(gunzipBufToText);
              }, nextKey);
            }
            return nextKey();
          }
          var bi = 0;
          function nextBlob() {
            if (!data.blobs || bi >= data.blobs.length) return Promise.resolve(null);
            var b = data.blobs[bi++];
            return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToU8(b.iv) }, key, b64ToU8(b.ct)).then(function (buf) {
              return new TextDecoder().decode(buf);
            }, nextBlob);
          }
          return nextBlob();
        }).then(function (plainHtml) {
          if (!plainHtml) return null;
          plainHtml = plainHtml.replace(/(<script\b[^>]*?)\s+defer(?:=["'][^"']*["'])?(?=\s|>)/gi, '$1');
          var pwaMeta = '<link rel="manifest" href="' + prefix + 'manifest.webmanifest"><meta name="theme-color" content="#f6f7f9"><link rel="icon" type="image/png" href="' + prefix + '_shared/icon-192.png"><style>@view-transition{navigation:auto}html{background:#f6f7f9}</style>';
          if (/<\/head>/i.test(plainHtml)) {
            plainHtml = plainHtml.replace(/<\/head>/i, pwaMeta + '</head>');
          }
          return plainHtml;
        }).catch(function () { return null; });
      } catch (e) {
        return Promise.resolve(null);
      }
    }
    function prewarmTargetAssets(patchedHtml, targetUrl) {
      try {
        var seen = {}, urls = [];
        var addRef = function (ref) {
          if (!ref) return;
          try {
            var u = new URL(ref, targetUrl.href);
            if (u.origin !== location.origin) return;
            var key = u.origin + u.pathname + u.search;
            if (!seen[key] && urls.length < 6) { seen[key] = 1; urls.push(key); }
          } catch (e) {}
        };
        var re = /<(?:link\b[^>]*\bhref=["']([^"']+)["'][^>]*|script\b[^>]*\bsrc=["']([^"']+)["'][^>]*)>/gi;
        var m;
        while ((m = re.exec(patchedHtml)) !== null) {
          if (m[1]) {
            if (/\brel=["']stylesheet["']/i.test(m[0])) addRef(m[1]);
          } else if (m[2]) {
            addRef(m[2]);
          }
        }
        if (!urls.length) return Promise.resolve();
        var jobs = urls.map(function (u) {
          return fetch(u, { credentials: 'same-origin', cache: 'default' })
            .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
            .catch(function () { return null; });
        });
        return Promise.race([
          Promise.all(jobs),
          new Promise(function (resolve) { setTimeout(resolve, 1200); })
        ]);
      } catch (e) {
        return Promise.resolve();
      }
    }
    function setProg(val, dur) {
      if (!bar) return;
      bar.style.setProperty('--np-dur', (dur || 0) + 's');
      bar.style.setProperty('--np', String(val));
    }
    function startProg() {
      if (!document.body) return;
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'nav-prog';
        document.body.appendChild(bar);
      }
      bar.classList.remove('on', 'done');
      setProg(0.08, 0);
      void bar.offsetWidth;
      bar.classList.add('on');
      setProg(0.68, 1.4);
      clearTimeout(timer);
      timer = setTimeout(stopProg, 12000);
    }
    function stopProg() {
      clearTimeout(timer);
      navBusy = false;
      if (bar) {
        bar.classList.remove('on', 'done');
        setProg(0, 0);
      }
    }
    function smoothNav(url) {
      if (!url) return;
      var targetUrl;
      try { targetUrl = new URL(url, location.href); } catch (e) { location.href = url; return; }
      if (targetUrl.origin === location.origin && normNavPath(targetUrl.pathname) === normNavPath(location.pathname) && targetUrl.search === location.search) {
        location.href = targetUrl.href;
        return;
      }
      if (location.protocol === 'file:' || !window.fetch) {
        startProg();
        location.href = targetUrl.href;
        return;
      }
      if (navBusy) return;
      navBusy = true;
      startProg();
      var fetchUrl = targetUrl.origin + targetUrl.pathname + targetUrl.search;
      var done = false;
      function finishAndGo() {
        if (done) return;
        done = true;
        clearTimeout(fallback);
        if (bar) bar.classList.add('done');
        setTimeout(function () {
          navBusy = false;
          location.href = targetUrl.href;
        }, 170);
      }
      var fallback = setTimeout(finishAndGo, 6000);
      fetch(fetchUrl, { credentials: 'same-origin', cache: 'default' })
        .then(function (r) { return r.ok ? r.text() : null; })
        .then(function (htmlText) {
          if (!htmlText) return null;
          setProg(0.82, 0.22);
          return preDecryptGateHtml(htmlText, targetUrl);
        })
        .then(function (patchedHtml) {
          if (!patchedHtml) return;
          setProg(0.92, 0.16);
          return prewarmTargetAssets(patchedHtml, targetUrl).then(function () {
            try {
              sessionStorage.setItem(PREDEC_KEY, JSON.stringify({
                p: normNavPath(targetUrl.pathname),
                h: patchedHtml,
                t: Date.now()
              }));
            } catch (e) {}
          });
        })
        .catch(function () {})
        .then(finishAndGo);
    }
    window.__jxsjSmoothNav = smoothNav;
    window.addEventListener('pageshow', function () {
      stopProg();
      var sel = document.querySelector('.lecsel');
      if (sel) {
        var defOpt = sel.querySelector('option[selected]');
        if (defOpt) sel.value = defOpt.value;
      }
    });

    document.querySelectorAll('.topbar button[onclick]').forEach(function (btn) {
      var oc = btn.getAttribute('onclick') || '';
      var m = oc.match(/location\.href\s*=\s*['"]([^'"]+)['"]/);
      if (!m) return;
      var target = m[1];
      btn.setAttribute('data-nav-href', target);
      btn.removeAttribute('onclick');
      btn.addEventListener('click', function () { smoothNav(target); });
    });
    document.querySelectorAll('select.lecsel').forEach(function (sel) {
      sel.removeAttribute('onchange');
      sel.addEventListener('change', function () {
        if (sel.value) smoothNav(sel.value);
      });
    });

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      var raw = (a.getAttribute('href') || '').trim();
      if (!raw || raw[0] === '#' || /^(?:javascript|mailto|tel):/i.test(raw)) return;
      if (a.origin !== location.origin) return;
      e.preventDefault();
      smoothNav(a.href);
    });

    if (location.protocol === 'file:') return;
    var pm = (location.pathname || '').match(/\/lec(\d+)-(note|transcript)(?:\/|$)/i);
    if (!pm) return;
    var curLec = Number(pm[1]), curKind = pm[2].toLowerCase();
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && (conn.saveData || /^(?:slow-2g|2g)$/.test(conn.effectiveType || ''))) return;

    var runPrefetch = function () {
      var urls = ['../lec' + curLec + '-kp/index.html'];
      if (curKind === 'note' && curLec < 22) urls.push('../lec' + (curLec + 1) + '-note/index.html');
      else if (curKind === 'transcript') {
        var nextTr = curLec < 5 ? curLec + 1 : (curLec === 5 ? 22 : null);
        if (nextTr) urls.push('../lec' + nextTr + '-transcript/index.html');
      }
      try {
        if (window.HTMLScriptElement && typeof HTMLScriptElement.supports === 'function' && HTMLScriptElement.supports('speculationrules')) {
          var s = document.createElement('script');
          s.type = 'speculationrules';
          s.textContent = JSON.stringify({
            prefetch: [
              { source: 'list', urls: urls, eagerness: 'eager' },
              { source: 'document', where: { href_matches: '../lec*' }, eagerness: 'moderate' }
            ]
          });
          document.head.appendChild(s);
          return;
        }
      } catch (e) {}
      urls.forEach(function (u) {
        var l = document.createElement('link');
        l.rel = 'prefetch';
        l.as = 'document';
        l.href = u;
        document.head.appendChild(l);
      });
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(runPrefetch, { timeout: 2000 });
    } else {
      setTimeout(runPrefetch, 1200);
    }
  })();

  /* ── 图片 & Mermaid 流程图灯箱放大（兼容 .figure img、figure.fig img 与 .mermaid-box） ── */
  (function initLightbox() {
    var mask = byId('lbMask'), img = byId('lbImg');
    if (!mask || !img || !main) return;

    var svgBox = document.createElement('div');
    svgBox.className = 'lb-svg-box';
    svgBox.innerHTML =
      '<div class="lb-svg-bar">' +
        '<span class="lb-svg-ttl">思维导图 / 流程图放大视图</span>' +
        '<button type="button" data-z="out" title="缩小">−</button>' +
        '<span class="lb-svg-pct" id="lbSvgPct">100%</span>' +
        '<button type="button" data-z="in" title="放大">+</button>' +
        '<button type="button" data-z="fit" title="适应窗口">适应窗口</button>' +
        '<button type="button" data-z="close" title="关闭">×</button>' +
      '</div>' +
      '<div class="lb-svg-body"></div>';
    document.body.appendChild(svgBox);
    var svgBody = svgBox.querySelector('.lb-svg-body');
    var svgPct = svgBox.querySelector('#lbSvgPct');
    var svgBar = svgBox.querySelector('.lb-svg-bar');
    var curSvg = null, baseW = 800, baseH = 450, curScale = 1;

    function calcFitScale() {
      var barH = (svgBar && svgBar.offsetHeight) ? svgBar.offsetHeight : 42;
      var availW = Math.max(260, Math.min(window.innerWidth * 0.94, 1240) - 56);
      var availH = Math.max(220, window.innerHeight * 0.90 - barH - 48);
      var sW = availW / Math.max(baseW, 1);
      var sH = availH / Math.max(baseH, 1);
      return Math.max(0.3, Math.min(sW, sH, 1.8));
    }

    function applySvgScale(scale) {
      if (!curSvg) return;
      curScale = Math.max(0.3, Math.min(3.0, scale));
      curSvg.style.width = Math.round(baseW * curScale) + 'px';
      curSvg.style.height = Math.round(baseH * curScale) + 'px';
      curSvg.style.maxWidth = 'none';
      if (svgPct) svgPct.textContent = Math.round(curScale * 100) + '%';
    }

    function cloneSvgSafe(origSvg) {
      var clone = origSvg.cloneNode(true);
      var pfx = 'lbsvg_' + Date.now().toString(36) + '_';
      var idMap = {};
      var oldRootId = clone.getAttribute('id');
      if (oldRootId) {
        idMap[oldRootId] = pfx + oldRootId;
        clone.setAttribute('id', idMap[oldRootId]);
      }
      clone.querySelectorAll('[id]').forEach(function (el) {
        var oid = el.getAttribute('id');
        if (!oid) return;
        var nid = pfx + oid;
        idMap[oid] = nid;
        el.setAttribute('id', nid);
      });
      var idKeys = Object.keys(idMap);
      if (idKeys.length) {
        clone.querySelectorAll('style').forEach(function (st) {
          var css = st.textContent || '';
          st.textContent = css.replace(/#([A-Za-z_][\w:-]*)/g, function (m, id) {
            return idMap[id] ? ('#' + idMap[id]) : m;
          });
        });
        clone.querySelectorAll('*').forEach(function (el) {
          ['href', 'xlink:href', 'marker-start', 'marker-mid', 'marker-end', 'clip-path', 'mask', 'filter', 'fill', 'stroke'].forEach(function (attr) {
            var v = el.getAttribute(attr);
            if (!v || v.indexOf('#') === -1) return;
            var nv = v.replace(/#([A-Za-z_][\w:-]*)/g, function (m, id) {
              return idMap[id] ? ('#' + idMap[id]) : m;
            });
            if (nv !== v) el.setAttribute(attr, nv);
          });
        });
      }
      clone.removeAttribute('width');
      clone.removeAttribute('height');
      return clone;
    }

    function openSvgLightbox(origSvg) {
      var vb = origSvg.viewBox && origSvg.viewBox.baseVal;
      var rect = origSvg.getBoundingClientRect();
      baseW = (vb && vb.width > 20) ? vb.width : Math.max(rect.width || 640, 240);
      baseH = (vb && vb.height > 20) ? vb.height : Math.max(rect.height || 360, 160);
      curSvg = cloneSvgSafe(origSvg);
      if (!curSvg.getAttribute('viewBox')) {
        curSvg.setAttribute('viewBox', '0 0 ' + baseW + ' ' + baseH);
      }
      svgBody.innerHTML = '';
      svgBody.appendChild(curSvg);
      img.style.display = 'none';
      mask.style.display = 'block';
      svgBox.style.display = 'flex';
      applySvgScale(calcFitScale());
      svgBody.scrollTop = 0;
      svgBody.scrollLeft = 0;
    }

    function closeLb() {
      mask.style.display = 'none';
      img.style.display = 'none';
      img.removeAttribute('src');
      svgBox.style.display = 'none';
      svgBody.innerHTML = '';
      curSvg = null;
    }

    svgBox.querySelector('.lb-svg-bar').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-z]');
      if (!b) return;
      e.stopPropagation();
      var act = b.getAttribute('data-z');
      if (act === 'in') applySvgScale(curScale + 0.2);
      else if (act === 'out') applySvgScale(curScale - 0.2);
      else if (act === 'fit') applySvgScale(calcFitScale());
      else if (act === 'close') closeLb();
    });

    main.addEventListener('click', function (e) {
      var target = e.target && e.target.closest && e.target.closest('figure.fig img, .figure img');
      if (target) {
        svgBox.style.display = 'none';
        img.src = target.currentSrc || target.src;
        img.alt = target.alt || '';
        mask.style.display = 'block';
        img.style.display = 'block';
        return;
      }
      var mbox = e.target && e.target.closest && e.target.closest('.mermaid-box');
      if (mbox) {
        var svg = mbox.querySelector('svg');
        if (!svg) return;
        openSvgLightbox(svg);
      }
    });
    mask.addEventListener('click', closeLb);
    img.addEventListener('click', closeLb);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mask.style.display === 'block') closeLb();
    });
  })();

  /* ── Mermaid 流程图按需渲染（离线时保留源码优雅降级） ── */
  (function initMermaid() {
    var nodes = document.querySelectorAll('.mermaid');
    if (!nodes.length) return;
    function renderAll() {
      if (!window.mermaid) return;
      try {
        window.mermaid.initialize({
          startOnLoad: false,
          theme: 'neutral',
          securityLevel: 'loose',
          flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
          themeVariables: {
            primaryColor: '#eef2f6',
            primaryTextColor: '#1f2328',
            primaryBorderColor: '#45617a',
            lineColor: '#5b7287',
            fontFamily: '"Noto Sans SC", system-ui, -apple-system, sans-serif'
          }
        });
        window.mermaid.run({ querySelector: '.mermaid' });
      } catch (e) {}
    }
    if (window.mermaid) { renderAll(); return; }
    var sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';
    sc.async = true;
    sc.onload = renderAll;
    document.head.appendChild(sc);
  })();
})();
