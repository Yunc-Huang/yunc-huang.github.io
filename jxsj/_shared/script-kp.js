(function () {
  'use strict';
  var QUIZ = window.__KP_QUIZ__ || { mcq: [], term: [], qa: [], essay: [] };
  var LETTERS = ['A', 'B', 'C', 'D'];
  var LABELS = { mcq: '概念快测', term: '课标论述', qa: '教学设计', essay: '案例分析' };
  var state = {
    tab: 'doc-0',
    mcq:   { mode: 'list', idx: 0, showAllExp: false, picks: {}, expState: {}, q: '' },
    term:  { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} },
    qa:    { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} },
    essay: { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} }
  };
  var confirmTimers = {};
  var confirmPending = {};
  var FROM_QUIZ_KEY = '__jxsj_from_quiz__';
  var RETURN_QUIZ_KEY = '__jxsj_return_quiz__';
  var FROM_KP_KEY = '__jxsj_from_kp__';
  var WN_PREFIX = '__JXSJ_KP_NAV__:';
  var activeQuizBack = null;

  /* ── Mermaid 延迟加载并在可见章节展开时精准渲染（避免闭合 details / 隐藏 Tab 下 0px SVG） ── */
  var mermaidLoading = false;
  var mermaidRunning = false;
  var mermaidPending = [];
  function flushMermaidQueue() {
    if (!window.mermaid || mermaidRunning) return;
    var seen = [];
    while (mermaidPending.length) {
      var el = mermaidPending.shift();
      if (el && el.isConnected && !el.getAttribute('data-processed') && seen.indexOf(el) === -1) {
        seen.push(el);
      }
    }
    if (!seen.length) return;
    mermaidRunning = true;
    try {
      Promise.resolve(window.mermaid.run({ nodes: seen }))
        .catch(function () {})
        .then(function () {
          mermaidRunning = false;
          if (mermaidPending.length) requestAnimationFrame(flushMermaidQueue);
        });
    } catch (e) {
      mermaidRunning = false;
    }
  }
  function renderMermaidIn(root) {
    var scope = root || document;
    var nodes = [].slice.call(scope.querySelectorAll('.mermaid')).filter(function (el) {
      return !el.getAttribute('data-processed');
    });
    if (!nodes.length) return;
    nodes.forEach(function (el) {
      if (mermaidPending.indexOf(el) === -1) mermaidPending.push(el);
    });
    if (window.mermaid) {
      requestAnimationFrame(flushMermaidQueue);
      return;
    }
    if (mermaidLoading) return;
    mermaidLoading = true;
    var sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';
    sc.async = true;
    sc.onload = function () {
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
      } catch (e) {}
      requestAnimationFrame(flushMermaidQueue);
    };
    document.head.appendChild(sc);
  }

  function readNavBag() {
    try {
      if (typeof window.name === 'string' && window.name.indexOf(WN_PREFIX) === 0) {
        return JSON.parse(window.name.slice(WN_PREFIX.length)) || {};
      }
    } catch (e) {}
    return {};
  }

  function writeNavBag(mutator) {
    try {
      if (window.name && window.name.indexOf(WN_PREFIX) !== 0) return;
      var bag = readNavBag();
      mutator(bag);
      window.name = WN_PREFIX + JSON.stringify(bag);
    } catch (e) {}
  }

  function storeNavItem(key, obj) {
    try { sessionStorage.setItem(key, JSON.stringify(obj)); } catch (e) {}
    writeNavBag(function (bag) { bag[key] = obj; });
  }

  function loadNavItem(key) {
    try {
      var raw = sessionStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    var bag = readNavBag();
    return bag[key] || null;
  }

  function removeNavItem(key) {
    try { sessionStorage.removeItem(key); } catch (e) {}
    writeNavBag(function (bag) { delete bag[key]; });
  }

  function countAnswered(type) {
    var st = state[type];
    if (type === 'mcq') return Object.keys(st.picks).length;
    var n = 0;
    Object.keys(st.drafts).forEach(function (k) { if ((st.drafts[k] || '').trim()) n++; });
    return n;
  }

  function refreshClearBtn(type) {
    var btn = document.getElementById('clr-' + type);
    if (!btn) return;
    var n = countAnswered(type);
    var pending = !!confirmPending[type];
    btn.disabled = n === 0;
    btn.classList.toggle('btn-confirm', pending && n > 0);
    btn.textContent = (pending && n > 0) ? '确认清空？' : (n > 0 ? '清空作答 (' + n + ')' : '清空作答');
  }

  function clearQuizAnswers(type) {
    var n = countAnswered(type);
    if (!n) return;
    if (!confirmPending[type]) {
      confirmPending[type] = true;
      clearTimeout(confirmTimers[type]);
      confirmTimers[type] = setTimeout(function () {
        confirmPending[type] = false;
        refreshClearBtn(type);
      }, 3000);
      refreshClearBtn(type);
      return;
    }
    clearTimeout(confirmTimers[type]);
    confirmPending[type] = false;
    var st = state[type];
    if (type === 'mcq') {
      st.picks = {};
      st.expState = {};
    } else {
      st.drafts = {};
      st.shown = {};
    }
    renderQuizPane(type);
  }

  function escAttr(s) { return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function escHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  var lastTopbarH = -1;
  var lastBarH = -1;
  function syncStickyMetrics() {
    var tb = document.querySelector('.topbar');
    var th = tb ? Math.floor(tb.getBoundingClientRect().height) : 0;
    if (th !== lastTopbarH) {
      lastTopbarH = th;
      document.documentElement.style.setProperty('--topbar-h', th + 'px');
    }
    var bar = document.querySelector('.pane.on .bar');
    var bh = bar ? Math.ceil(bar.getBoundingClientRect().height) : 0;
    if (bh !== lastBarH) {
      lastBarH = bh;
      document.documentElement.style.setProperty('--bar-h', bh + 'px');
    }
  }

  function switchTab(name) {
    state.tab = name;
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    document.querySelectorAll('.pane').forEach(function (p) { p.classList.toggle('on', p.id === 'pane-' + name); });
    if (QUIZ[name]) {
      clearQuizBackUi();
      renderQuizPane(name);
    } else {
      var activePane = document.getElementById('pane-' + name);
      if (activePane && activePane.classList.contains('doc-pane')) {
        syncPaneFoldBtn(activePane);
        activePane.querySelectorAll('.kp-det[open]').forEach(function (openDet) {
          renderMermaidIn(openDet);
        });
      }
    }
    syncStickyMetrics();
  }
  window.switchTab = switchTab;

  document.querySelectorAll('.tab[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      switchTab(b.dataset.tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  function clearQuizBackUi() {
    activeQuizBack = null;
    document.querySelectorAll('.quiz-back-bar').forEach(function (n) { n.remove(); });
    document.querySelectorAll('.top-quiz-back').forEach(function (n) { n.remove(); });
    removeNavItem(FROM_QUIZ_KEY);
    requestAnimationFrame(syncStickyMetrics);
  }

  function saveCurrentLecSession() {
    if (!CUR_LEC) return;
    storeNavItem('__jxsj_kp_state_T' + CUR_LEC + '__', {
      mcq:   { picks: state.mcq.picks, expState: state.mcq.expState, showAllExp: state.mcq.showAllExp },
      term:  { drafts: state.term.drafts, shown: state.term.shown, maskList: state.term.maskList, maskSpeed: state.term.maskSpeed },
      qa:    { drafts: state.qa.drafts, shown: state.qa.shown, maskList: state.qa.maskList, maskSpeed: state.qa.maskSpeed },
      essay: { drafts: state.essay.drafts, shown: state.essay.shown, maskList: state.essay.maskList, maskSpeed: state.essay.maskSpeed },
      ts: Date.now()
    });
  }

  function restoreCurrentLecSession() {
    if (!CUR_LEC) return;
    var saved = loadNavItem('__jxsj_kp_state_T' + CUR_LEC + '__');
    if (!saved || Date.now() - (saved.ts || 0) > 1800000) return;
    if (saved.mcq) {
      state.mcq.picks = saved.mcq.picks || {};
      state.mcq.expState = saved.mcq.expState || {};
      state.mcq.showAllExp = !!saved.mcq.showAllExp;
    }
    ['term', 'qa', 'essay'].forEach(function (t) {
      if (!saved[t]) return;
      state[t].drafts = saved[t].drafts || {};
      state[t].shown = saved[t].shown || {};
      if (typeof saved[t].maskList === 'boolean') state[t].maskList = saved[t].maskList;
      if (typeof saved[t].maskSpeed === 'boolean') state[t].maskSpeed = saved[t].maskSpeed;
    });
  }

  function returnToQuiz(info) {
    if (!info) return;
    clearQuizBackUi();
    if (!info.fromLec || info.fromLec === CUR_LEC) {
      focusQuizItem(info.fromTab, info.fromMode, info.fromIdx);
      return;
    }
    storeNavItem(RETURN_QUIZ_KEY, {
      targetLec: info.fromLec,
      tab: info.fromTab,
      mode: info.fromMode,
      idx: info.fromIdx,
      ts: Date.now()
    });
    smoothNavigate(info.fromUrl || ('../topic' + info.fromLec + '-kp/index.html'));
  }

  function waitGateReady(fn) {
    var tries = 0;
    function tick() {
      if (document.getElementById('__gate_hide__') && tries < 40) {
        tries++;
        setTimeout(tick, 40);
        return;
      }
      requestAnimationFrame(fn);
    }
    tick();
  }

  function focusQuizItem(tab, mode, idx) {
    if (!QUIZ[tab]) return;
    state[tab].mode = mode === 'speed' ? 'speed' : 'list';
    if (typeof idx === 'number' && idx >= 0) state[tab].idx = idx;
    switchTab(tab);
    waitGateReady(function () {
      var target = state[tab].mode === 'speed'
        ? document.querySelector('#pane-' + tab + ' .sp-stage')
        : document.querySelector('#pane-' + tab + ' .q-row[data-qidx="' + idx + '"]');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('q-flash');
        setTimeout(function () { target.classList.remove('q-flash'); }, 1500);
      }
    });
  }

  function mountQuizBackUi(kpEl, info) {
    clearQuizBackUi();
    if (!info) return;
    activeQuizBack = info;
    var isCross = info.fromLec && info.fromLec !== CUR_LEC;
    var fromTag = (isCross ? ('专题 ' + info.fromLec + ' · ') : '本专题 · ') + (info.fromLabel || '原题');
    var shortQ = info.fromTitle ? ('「' + (info.fromTitle.length > 24 ? info.fromTitle.slice(0, 24) + '…' : info.fromTitle) + '」') : '';

    if (kpEl) {
      var det = kpEl.querySelector('.kp-det');
      if (det) {
        var bar = document.createElement('div');
        bar.className = 'quiz-back-bar';
        bar.innerHTML =
          '<span class="qbb-txt">来自 <b>' + escHtml(fromTag) + '</b> ' + escHtml(shortQ) + '</span>' +
          '<span class="qbb-acts">' +
            '<button type="button" class="quiz-back-btn">↩ 返回原题</button>' +
            '<button type="button" class="quiz-back-x" title="关闭提示" aria-label="关闭提示">×</button>' +
          '</span>';
        bar.querySelector('.quiz-back-btn').onclick = function (ev) {
          ev.stopPropagation();
          returnToQuiz(info);
        };
        bar.querySelector('.quiz-back-x').onclick = function (ev) {
          ev.stopPropagation();
          clearQuizBackUi();
        };
        var bodyEl = det.querySelector('.kp-body');
        if (bodyEl) det.insertBefore(bar, bodyEl);
        else det.appendChild(bar);
      }
    }

    var topbar = document.querySelector('.topbar');
    if (topbar) {
      var topBtn = document.createElement('button');
      topBtn.type = 'button';
      topBtn.className = 'top-quiz-back';
      topBtn.textContent = '↩ 返回' + (isCross ? ('专题' + info.fromLec + '原题') : '原题');
      topBtn.title = '返回 ' + fromTag + shortQ;
      topBtn.onclick = function () { returnToQuiz(info); };
      var sp = topbar.querySelector('.sp');
      if (sp) topbar.insertBefore(topBtn, sp.nextSibling);
      else topbar.appendChild(topBtn);
      requestAnimationFrame(syncStickyMetrics);
    }
  }

  function jumpKp(id, backInfo) {
    var el = document.getElementById(id);
    if (el) {
      var hostPane = el.closest('.pane');
      if (hostPane && hostPane.id && hostPane.id.indexOf('pane-') === 0) {
        switchTab(hostPane.id.slice(5));
      } else {
        switchTab('doc-0');
      }
      var d = el.querySelector('.kp-det');
      if (d) d.open = true;
      if (hostPane) syncPaneFoldBtn(hostPane);
      if (backInfo) mountQuizBackUi(el, backInfo);
      waitGateReady(function () {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('flash');
        setTimeout(function () { el.classList.remove('flash'); }, 1200);
      });
    }
  }
  window.jumpKp = jumpKp;

  var CN_LEC = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,
    '十一':11,'十二':12,'十三':13,'十四':14,'十五':15,'十六':16,'十七':17,'十八':18,'十九':19,'二十':20,'二十一':21,'二十二':22 };

  function parseLecNum(raw) {
    if (!raw) return null;
    return /^\d+$/.test(raw) ? Number(raw) : (CN_LEC[raw] || null);
  }

  function detectCurLec() {
    var m = (location.pathname || '').match(/(?:topic|lec)(\d+)-kp/i);
    if (m) return Number(m[1]);
    var k = document.querySelector('.side-kicker');
    if (k) {
      var km = (k.textContent || '').match(/(?:第|专题\s*)([一二三四五六七八九十]+|\d+)(?:讲)?/);
      if (km) return parseLecNum(km[1]);
    }
    return null;
  }
  var CUR_LEC = detectCurLec();

  function lookupKp(lecNum, kpNum) {
    var idx = window.__KP_INDEX__;
    var targetLec = lecNum || CUR_LEC;
    if (!idx || !targetLec) return null;
    var lObj = idx[String(targetLec)];
    if (!lObj || !lObj.kps) return null;
    var kObj = lObj.kps[String(Number(kpNum))];
    if (!kObj) return null;
    return { lecTitle: lObj.title, short: kObj.short, full: kObj.full };
  }

  function expandNumSpec(spec) {
    var out = [];
    var segs = spec.split(/[、,，]\s*/);
    segs.forEach(function (seg) {
      seg = seg.trim();
      if (!seg) return;
      var rm = seg.match(/^(\d+)\s*[–-]\s*(\d+)$/);
      if (rm) {
        var a = Number(rm[1]), b = Number(rm[2]);
        if (b >= a && b - a <= 20) {
          for (var n = a; n <= b; n++) out.push(n);
          return;
        }
      }
      var m1 = seg.match(/^(\d+)/);
      if (m1) out.push(Number(m1[1]));
    });
    return out;
  }

  function parseRefItems(ref) {
    if (!ref) return [];
    var items = [];
    var seen = {};
    var re = /(?:(本讲|本专题)|(?:第\s*|专题\s*)([一二三四五六七八九十]+|\d+)\s*讲?)?\s*知识点\s*(\d+(?:-\(\d+\))?(?:[、,，–-]\s*\d+(?:-\(\d+\))?)*)/g;
    var m;
    while ((m = re.exec(ref)) !== null) {
      var lecNum = parseLecNum(m[2]);
      if (lecNum === CUR_LEC) lecNum = null;
      var nums = expandNumSpec(m[3]);
      nums.forEach(function (kpNum) {
        var key = (lecNum || 'local') + ':' + kpNum;
        if (seen[key]) return;
        seen[key] = true;
        items.push({ lec: lecNum, kp: kpNum, meta: lookupKp(lecNum, kpNum) });
      });
    }
    return items;
  }

  function makeKpAnchor(label, lecNum, kpNum, cls) {
    var c = cls || 'kp-inline-link';
    var info = lookupKp(lecNum, kpNum);
    var tip = info
      ? ((lecNum ? '专题 ' + lecNum + '《' + info.lecTitle + '》' : '本专题') + ' 知识点 ' + String(kpNum).padStart(2, '0') + '：' + info.full)
      : (lecNum ? '跳转到专题 ' + lecNum + ' 知识点 ' + kpNum : '跳转到本专题知识点 ' + kpNum);
    var showText = info ? (label + '（' + info.short + '）') : label;
    if (lecNum) {
      return '<a class="' + c + '" data-target-lec="' + lecNum + '" data-target-kp="' + kpNum + '" href="../topic' + lecNum + '-kp/index.html#kp' + kpNum + '" title="' + escAttr(tip) + '">' + escHtml(showText) + ' ↗</a>';
    }
    return '<a class="' + c + '" data-target-kp="' + kpNum + '" href="#kp' + kpNum + '" title="' + escAttr(tip) + '">' + escHtml(showText) + ' ↗</a>';
  }

  function linkifyKpRefs(text, cls) {
    var safe = escHtml(text);
    var re = /(?:(本讲|本专题)|专题\s*([一二三四五六七八九十]+|\d+))?\s*知识点\s*(\d+(?:-\(\d+\))?(?:[、,，–-]\s*\d+(?:-\(\d+\))?)*)/g;
    var out = safe.replace(re, function (full, localPrefix, lecRaw, numsStr) {
      var lecNum = parseLecNum(lecRaw);
      if (lecNum === CUR_LEC) lecNum = null;
      var nums = expandNumSpec(numsStr);
      if (!nums.length) return full;
      var locPrefix = lecNum ? ('专题 ' + lecNum + ' ') : '本专题 ';
      return nums.map(function (kpNum, idx) {
        var lbl = (idx === 0 ? locPrefix : '') + '知识点 ' + kpNum;
        return makeKpAnchor(lbl, lecNum, kpNum, cls);
      }).join('、');
    });
    out = out.replace(/(^|[^<a-zA-Z0-9"'>])专题\s*(\d+|[一二三四五六七八九十]+)(?!\s*知识点)(?![^<]*<\/a>)/g, function (full, lead, lecRaw) {
      var lecNum = parseLecNum(lecRaw);
      var lObj = lecNum && window.__KP_INDEX__ && window.__KP_INDEX__[String(lecNum)];
      if (!lObj) return full;
      var tip = '专题 ' + lecNum + '：' + lObj.title;
      return lead + '<a class="' + (cls || 'kp-inline-link') + '" href="../topic' + lecNum + '-kp/index.html" title="' + escAttr(tip) + '">专题 ' + lecNum + ' ↗</a>';
    });
    return out;
  }

  // 独立一行渲染带知识点名称的可点芯片（本讲淡青绿、跨讲淡灰蓝；超 5 条自动提供展开钮）
  function renderRefBar(ref) {
    if (!ref) return '';
    var items = parseRefItems(ref);
    if (!items.length) return '<div class="q-refs-bar"><span class="q-refs-lbl">关联考点</span><span class="q-ref">' + escHtml(ref) + '</span></div>';
    var COLLAPSE_AT = 5;
    var hasExtra = items.length > COLLAPSE_AT;
    var chips = items.map(function (it, idx) {
      var isCross = !!it.lec;
      var loc = isCross ? ('专题' + it.lec + ' · ' + String(it.kp).padStart(2, '0')) : ('本专题 · ' + String(it.kp).padStart(2, '0'));
      var shortTi = it.meta ? it.meta.short : ('知识点 ' + it.kp);
      var tip = it.meta
        ? ((isCross ? '专题 ' + it.lec + '《' + it.meta.lecTitle + '》' : '本专题') + ' 知识点 ' + String(it.kp).padStart(2, '0') + '：' + it.meta.full)
        : (loc + ' 知识点');
      var cls = 'ref-chip' + (isCross ? ' is-cross' : '') + (idx >= COLLAPSE_AT ? ' is-extra' : '');
      var inner = '<span class="rc-loc">' + escHtml(loc) + '</span><span class="rc-sep">|</span><span class="rc-ti">' + escHtml(shortTi) + '</span><span>↗</span>';
      if (isCross) {
        return '<a class="' + cls + '" data-target-lec="' + it.lec + '" data-target-kp="' + it.kp + '" href="../topic' + it.lec + '-kp/index.html#kp' + it.kp + '" title="' + escAttr(tip) + '">' + inner + '</a>';
      }
      return '<a class="' + cls + '" data-target-kp="' + it.kp + '" href="#kp' + it.kp + '" title="' + escAttr(tip) + '">' + inner + '</a>';
    }).join('');
    var moreBtn = hasExtra
      ? '<button type="button" class="ref-more-btn" onclick="toggleRefBar(this)" data-extra="' + (items.length - COLLAPSE_AT) + '">+ 展开其余 ' + (items.length - COLLAPSE_AT) + ' 条考点</button>'
      : '';
    return '<div class="q-refs-bar' + (hasExtra ? ' is-collapsed' : '') + '"><span class="q-refs-lbl">关联考点</span>' + chips + moreBtn + '</div>';
  }

  window.toggleRefBar = function (btn) {
    var bar = btn.closest('.q-refs-bar');
    if (!bar) return;
    var collapsed = bar.classList.toggle('is-collapsed');
    var extra = btn.getAttribute('data-extra') || '';
    btn.textContent = collapsed ? ('+ 展开其余 ' + extra + ' 条考点') : '收起部分考点';
  };

  var STOP_CH = new Set('的了是在与和为而之以于其也等将把被对从由至有及或但并且一不这那所则即就都又更很可要能会应须如若因故各其此该'.split(''));
  function highlightOverlap(answerHtml, userText) {
    var u = (userText || '').trim();
    if (!u) return { html: answerHtml, terms: [] };
    var plainAns = answerHtml.replace(/<[^>]+>/g, '');
    var uClean = u.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ' ');
    var found = new Set();
    var chunks = uClean.split(/\s+/).filter(Boolean);
    for (var ci = 0; ci < chunks.length; ci++) {
      var ch = chunks[ci];
      for (var len = Math.min(8, ch.length); len >= 2; len--) {
        for (var i = 0; i <= ch.length - len; i++) {
          var sub = ch.slice(i, i + len);
          if (STOP_CH.has(sub[0]) || STOP_CH.has(sub[sub.length - 1])) continue;
          if (plainAns.indexOf(sub) !== -1) found.add(sub);
        }
      }
    }
    var sorted = Array.from(found).sort(function (a, b) { return b.length - a.length; });
    var kept = [];
    for (var si = 0; si < sorted.length; si++) {
      var w = sorted[si];
      if (!kept.some(function (k) { return k.indexOf(w) !== -1; })) kept.push(w);
    }
    if (!kept.length) return { html: answerHtml, terms: [] };
    var escRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    var re = new RegExp('(' + kept.map(escRe).join('|') + ')', 'g');
    var outHtml = answerHtml.replace(/(<[^>]+>)|([^<]+)/g, function (m, tag, txt) {
      return tag ? tag : txt.replace(re, '<mark class="hit">$1</mark>');
    });
    return { html: outHtml, terms: kept.slice(0, 18) };
  }

  // 知识点：默认全部折叠；整卡可点击展开/关闭 + 小分点与子节可独立点击折叠/展开
  function hasTextSelection() {
    try {
      var sel = window.getSelection && window.getSelection();
      return !!(sel && !sel.isCollapsed && String(sel.toString() || '').trim());
    } catch (e) { return false; }
  }

  function syncPaneFoldBtn(pane) {
    if (!pane) return;
    var btn = pane.querySelector('.js-fold');
    if (!btn) return;
    var dets = pane.querySelectorAll('.kp-det');
    if (!dets.length) return;
    var openCount = 0;
    dets.forEach(function (d) { if (d.open) openCount++; });
    var allClosed = openCount === 0;
    btn.setAttribute('aria-pressed', String(!allClosed));
    btn.textContent = allClosed ? '全部展开' : '全部折叠';
  }
  function syncGlobalFoldBtn() {
    document.querySelectorAll('.doc-pane').forEach(syncPaneFoldBtn);
  }
  document.querySelectorAll('.doc-pane').forEach(function (pane) {
    var btn = pane.querySelector('.js-fold');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var dets = pane.querySelectorAll('.kp-det');
      var openCount = 0;
      dets.forEach(function (d) { if (d.open) openCount++; });
      var targetOpen = openCount === 0;
      dets.forEach(function (d) { d.open = targetOpen; });
      syncPaneFoldBtn(pane);
      if (targetOpen) renderMermaidIn(pane);
    });
  });

  (function initKpInteractiveFolding() {
    var units = document.querySelectorAll('.kp-unit');
    units.forEach(function (unit) {
      var det = unit.querySelector('.kp-det');
      var body = unit.querySelector('.kp-body');
      if (det) {
        unit.classList.toggle('is-open', !!det.open);
        det.addEventListener('toggle', function () {
          unit.classList.toggle('is-open', !!det.open);
          syncGlobalFoldBtn();
          if (det.open) renderMermaidIn(det);
        });
      }
      if (!body) return;

      // 仅标题层（H3 / H4 / 课标条文子标题 .sub-sec > .sub-h）支持点击折叠/展开；正文列表与段落保持连贯阅读不折叠
      body.querySelectorAll('.sub-sec > .sub-h').forEach(function (sh) {
        if (sh.querySelector('.sub-chev')) return;
        var chev = document.createElement('span');
        chev.className = 'sub-chev';
        chev.setAttribute('aria-hidden', 'true');
        chev.textContent = '▾';
        sh.insertBefore(chev, sh.firstChild);
        sh.setAttribute('title', '点击折叠或展开本小节');
      });
    });

    // 统一委托点击：H3/H4/课标条文子节折叠，以及折叠态章节点击展开
    var mainEl = document.querySelector('.main');
    if (mainEl) {
      mainEl.addEventListener('click', function (e) {
        if (!e.target.closest('.doc-pane')) return;
        if (hasTextSelection()) return;
        if (e.target.closest('a, button, input, textarea, select, label, details.q-fold, .quiz-back-bar, figure, table, pre, .mermaid-box, .tbl-wrap, .doc-intro, .doc-pager')) return;
        if (e.target.tagName === 'STRONG' && document.body.classList.contains('cloze-kp')) return;

        // 1. H3 / H4 / 课标条文子节标题折叠
        var subH = e.target.closest('.sub-h');
        if (subH) {
          var subSec = subH.closest('.sub-sec');
          if (subSec) {
            var col = subSec.classList.toggle('is-collapsed');
            if (!col) renderMermaidIn(subSec);
          }
          return;
        }

        // 原生 <summary> 交由浏览器自行切换
        if (e.target.closest('summary.kp-sum')) return;

        // 折叠态点击章标题区域展开；展开态不误收整章
        var unit = e.target.closest('.kp-unit');
        if (!unit) return;
        var det = unit.querySelector('.kp-det');
        if (!det) return;
        if (!det.open) {
          det.open = true;
        }
      });
    }
    syncGlobalFoldBtn();
    // 仅对当前可见文章的默认展开章节立即渲染 Mermaid（其余文章切到该 Tab 时自动渲染）
    var firstActivePane = document.querySelector('.doc-pane.on');
    if (firstActivePane) {
      firstActivePane.querySelectorAll('.kp-det[open]').forEach(function (openDet) {
        renderMermaidIn(openDet);
      });
    }
  })();

  document.querySelectorAll('.js-cloze-kp').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var on = document.body.classList.toggle('cloze-kp');
      document.querySelectorAll('.js-cloze-kp').forEach(function (b) {
        b.setAttribute('aria-pressed', String(on));
      });
      if (on) document.querySelectorAll('.kp-body strong.rev').forEach(function (s) { s.classList.remove('rev'); });
    });
  });

  var bClozeOv = document.getElementById('bClozeOv');
  if (bClozeOv) {
    bClozeOv.addEventListener('click', function () {
      var on = document.body.classList.toggle('cloze-ov');
      bClozeOv.setAttribute('aria-pressed', String(on));
      if (on) document.querySelectorAll('.ov-flow strong.rev').forEach(function (s) { s.classList.remove('rev'); });
    });
  }

  document.addEventListener('click', function (e) {
    // 捕获答题区内的考点跳转链接（本讲 & 跨讲），记录来源以支持一键回跳原题
    var kpLink = e.target.closest && e.target.closest('a.ref-chip, a.kp-inline-link, a.q-ref-link');
    if (kpLink) {
      var qHost = kpLink.closest('.q-row, .sp-stage');
      var paneEl = kpLink.closest('.pane');
      var fromTab = paneEl && paneEl.id && paneEl.id.indexOf('pane-') === 0 ? paneEl.id.slice(5) : null;
      var targetKp = kpLink.getAttribute('data-target-kp');
      var targetLecRaw = kpLink.getAttribute('data-target-lec');
      var targetLec = targetLecRaw ? Number(targetLecRaw) : null;

      var backInfo = null;
      if (qHost && fromTab && QUIZ[fromTab]) {
        var qIdx = Number(qHost.getAttribute('data-qidx'));
        var qTitleEl = qHost.querySelector('h3');
        var qNumEl = qHost.querySelector('.q-num');
        backInfo = {
          fromLec: CUR_LEC,
          fromTab: fromTab,
          fromMode: state[fromTab].mode,
          fromIdx: isNaN(qIdx) ? 0 : qIdx,
          fromLabel: qNumEl ? qNumEl.textContent.trim() : (LABELS[fromTab] || fromTab),
          fromTitle: qTitleEl ? qTitleEl.textContent.trim() : '',
          fromUrl: location.href.split('#')[0],
          targetLec: targetLec || CUR_LEC,
          targetKp: targetKp ? Number(targetKp) : null,
          ts: Date.now()
        };
      }

      if (!targetLec && targetKp) {
        e.preventDefault();
        e.stopPropagation();
        jumpKp('kp' + targetKp, backInfo);
        return;
      }
      if (targetLec && backInfo) {
        saveCurrentLecSession();
        storeNavItem(FROM_QUIZ_KEY, backInfo);
        return;
      }
    }

    var srcLink = e.target.closest && e.target.closest('a.src-go, p.sub-src a');
    if (srcLink) {
      var unit = srcLink.closest('.kp-unit');
      recordFromKp(unit, srcLink.getAttribute('href') || '');
      return;
    }
    if (e.target.tagName !== 'STRONG') return;
    if (document.body.classList.contains('cloze-kp') && e.target.closest('.kp-body')) {
      e.target.classList.toggle('rev');
      e.stopPropagation();
    } else if (document.body.classList.contains('cloze-ov') && e.target.closest('.ov-flow')) {
      e.target.classList.toggle('rev');
      e.stopPropagation();
    }
  });

  document.querySelectorAll('.doc-pane').forEach(function (pane) {
    var flt = pane.querySelector('.js-flt-kp');
    if (!flt) return;
    flt.addEventListener('input', function () {
      var v = flt.value.trim().toLowerCase();
      pane.querySelectorAll('.kp-unit').forEach(function (el) {
        el.style.display = !v || el.textContent.toLowerCase().indexOf(v) !== -1 ? '' : 'none';
      });
    });
  });

  window.addEventListener('hashchange', function () {
    if (/^#kp\d+$/.test(location.hash)) {
      jumpKp(location.hash.slice(1));
    }
  });

  /* ── 课件图 & Mermaid 流程图统一点击灯箱放大 ── */
  (function initKpLightbox() {
    var mask = document.getElementById('lbMask');
    var img = document.getElementById('lbImg');
    if (!mask || !img) return;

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

    document.addEventListener('click', function (e) {
      var target = e.target && e.target.closest && e.target.closest('.kp-body figure.fig img');
      if (target) {
        e.stopPropagation();
        svgBox.style.display = 'none';
        img.src = target.currentSrc || target.src;
        img.alt = target.alt || '';
        mask.style.display = 'block';
        img.style.display = 'block';
        return;
      }
      var mbox = e.target && e.target.closest && e.target.closest('.kp-body .mermaid-box');
      if (mbox) {
        var svg = mbox.querySelector('svg');
        if (!svg) return;
        e.stopPropagation();
        openSvgLightbox(svg);
      }
    });
    mask.addEventListener('click', closeLb);
    img.addEventListener('click', closeLb);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mask.style.display === 'block') closeLb();
    });
  })();

  function renderMcqExp(item, pick, showExp, showAllExp) {
    if (!showExp) return '<div class="mcq-exp"></div>';
    var ansL = LETTERS[item.ans];
    var optExps = item.optExps;
    if (!optExps || !optExps.length) {
      return '<div class="mcq-exp show"><div class="mcq-exp-box"><b>正确答案：' + ansL + '</b>' + item.exp + '</div></div>';
    }
    var blocks = [];
    var pickedWrong = pick !== undefined && pick !== item.ans;
    if (pickedWrong && optExps[pick]) {
      var woe = optExps[pick];
      blocks.push(
        '<div class="mcq-exp-box is-err"><b>所选 ' + LETTERS[pick] + ' 错因：</b>' + linkifyKpRefs(woe.why) +
        (woe.kb ? '<div class="mcq-kb"><em>涉及知识</em>' + linkifyKpRefs(woe.kb) + '</div>' : '') + '</div>'
      );
    }
    var roe = optExps[item.ans];
    blocks.push(
      '<div class="mcq-exp-box"><b>正确答案：' + ansL + '</b>' + linkifyKpRefs(item.exp) +
      (roe && roe.kb ? '<div class="mcq-kb"><em>核心知识</em>' + linkifyKpRefs(roe.kb) + '</div>' : '') + '</div>'
    );
    var others = [];
    for (var oi = 0; oi < item.opts.length; oi++) {
      if (oi === item.ans || (pickedWrong && oi === pick)) continue;
      if (optExps[oi]) others.push(oi);
    }
    if (others.length) {
      var otherLetters = others.map(function (i) { return LETTERS[i]; }).join('、');
      var rows = others.map(function (oi) {
        var oe = optExps[oi];
        return '<div class="mcq-other-row"><b>' + LETTERS[oi] + ' 项：</b>' + linkifyKpRefs(oe.why) +
          (oe.kb ? '<div class="mcq-kb"><em>涉及知识</em>' + linkifyKpRefs(oe.kb) + '</div>' : '') + '</div>';
      }).join('');
      blocks.push(
        '<details class="q-fold mcq-others"' + (showAllExp ? ' open' : '') + '>' +
          '<summary>查看其余 ' + others.length + ' 个干扰项错因与涉及知识（' + otherLetters + ' 项）</summary>' +
          '<div class="q-in">' + rows + '</div>' +
        '</details>'
      );
    }
    return '<div class="mcq-exp show">' + blocks.join('') + '</div>';
  }

  function renderMetaBadges(item) {
    var html = '';
    if (item.cross) html += '<span class="cross-badge">跨专题综合</span>';
    if (item.isNew) html += '<span class="new-badge">新增题</span>';
    return html;
  }

  function isMaskedMode(type) {
    var st = state[type];
    return st.mode === 'list' ? st.maskList : st.maskSpeed;
  }

  function isSubjShown(type, idx) {
    var st = state[type];
    var masked = isMaskedMode(type);
    if (st.shown[idx] !== undefined) return !!st.shown[idx];
    return !masked;
  }

  function isMcqExpShown(qIdx) {
    var st = state.mcq;
    if (st.expState[qIdx] !== undefined) return !!st.expState[qIdx];
    return !!st.showAllExp;
  }

  function renderMcqExpCtrl(qIdx, pick, showExp) {
    if (pick === undefined && !showExp) return '';
    return '<div class="mcq-exp-bar"><button type="button" class="mcq-exp-toggle" onclick="toggleMcqExp(' + qIdx + ')">' + (showExp ? '收起解析 ▴' : '展开解析 ▾') + '</button></div>';
  }

  function renderQuizPane(type) {
    var st = state[type];
    var all = QUIZ[type] || [];
    var pane = document.getElementById('pane-' + type);
    if (!pane) return;
    if (!all.length) {
      pane.innerHTML = '<div class="q-list"><p style="color:var(--sub);padding:18px 4px">本讲暂无此类题目。</p></div>';
      return;
    }
    var kw = st.q.trim().toLowerCase();
    var list = all.map(function (x, i) { return Object.assign({ _i: i }, x); }).filter(function (x) {
      return !kw || JSON.stringify(x).toLowerCase().indexOf(kw) !== -1;
    });

    var anyMcqExpOpen = type === 'mcq' && (st.showAllExp || all.some(function (_, idx) { return isMcqExpShown(idx); }));
    var extraBtn = type === 'mcq'
      ? '<button class="btn" id="exp-' + type + '" aria-pressed="' + anyMcqExpOpen + '">' + (anyMcqExpOpen ? '隐藏全部解析' : '显示全部答案与解析') + '</button>'
      : '<button class="btn" id="mask-' + type + '" aria-pressed="' + isMaskedMode(type) + '">答案遮罩</button>';

    var nAns = countAnswered(type);
    var clrBtn = '<button class="btn' + (confirmPending[type] && nAns > 0 ? ' btn-confirm' : '') + '" id="clr-' + type + '"' + (nAns === 0 ? ' disabled' : '') + '>' +
      (confirmPending[type] && nAns > 0 ? '确认清空？' : (nAns > 0 ? '清空作答 (' + nAns + ')' : '清空作答')) + '</button>';

    var searchHtml = st.mode === 'list'
      ? '<input type="search" id="flt-' + type + '" placeholder="筛选' + LABELS[type] + '…" value="' + escAttr(st.q) + '">'
      : '';

    var bodyHtml = '';
    if (st.mode === 'list') {
      if (type === 'mcq') {
        bodyHtml = '<div class="q-list">' + list.map(function (item) {
          var pick = st.picks[item._i];
          var opts = item.opts.map(function (o, oi) {
            var cls = 'mcq-opt';
            if (pick !== undefined) {
              if (oi === item.ans) cls += ' right';
              else if (oi === pick) cls += ' wrong';
            }
            return '<button class="' + cls + '" onclick="pickMcq(' + item._i + ',' + oi + ')">' + o + '</button>';
          }).join('');
          var showExp = isMcqExpShown(item._i);
          return '<article class="q-row" data-qidx="' + item._i + '"><div class="q-meta"><span class="q-meta-l"><span class="q-num">第 ' + (item._i + 1) + ' 题</span>' + renderMetaBadges(item) + '</span></div><h3>' + item.q + '</h3>' + renderRefBar(item.ref) + '<div class="mcq-opts">' + opts + '</div>' + renderMcqExpCtrl(item._i, pick, showExp) + renderMcqExp(item, pick, showExp, st.showAllExp) + '</article>';
        }).join('') + '</div>';
      } else {
        bodyHtml = '<div class="q-list">' + list.map(function (item) {
          var draftRaw = st.drafts[item._i] || '';
          var isShown = isSubjShown(type, item._i);
          var cmp = isShown ? highlightOverlap(item.a, draftRaw) : { html: item.a, terms: [] };
          var hitBar = (isShown && draftRaw.trim())
            ? (cmp.terms.length
                ? '<div class="hit-bar">命中 ' + cmp.terms.length + ' 处重合词：' + escHtml(cmp.terms.join('、')) + '</div>'
                : '<div class="hit-bar" style="color:var(--sub);background:#f1f3f5">暂无明显重合关键词，可对照标准答案核对要点</div>')
            : '';
          return '<article class="q-row" data-qidx="' + item._i + '"><div class="q-meta"><span class="q-meta-l"><span class="q-num">' + LABELS[type] + ' · ' + String(item._i + 1).padStart(2, '0') + '</span>' + renderMetaBadges(item) + '</span></div><h3>' + item.q + '</h3>' + renderRefBar(item.ref) + '<textarea class="ans-input" placeholder="在此输入作答，点击下方“显示答案并比对”即可高亮重合字词…" oninput="saveDraft(\'' + type + '\',' + item._i + ',this.value)">' + escHtml(draftRaw) + '</textarea><div class="sp-actions"><button type="button" class="btn" onclick="toggleListAns(\'' + type + '\',' + item._i + ')">' + (isShown ? '隐藏答案' : '显示答案并比对') + '</button></div>' + hitBar + '<div class="q-ans" style="' + (isShown ? '' : 'display:none') + '">' + cmp.html + '</div></article>';
        }).join('') + '</div>';
      }
    } else {
      var total = all.length;
      st.idx = ((st.idx % total) + total) % total;
      var item = all[st.idx];
      var pct = Math.round(((st.idx + 1) / total) * 100);
      var stageInner = '';
      if (type === 'mcq') {
        var pick = st.picks[st.idx];
        var opts = item.opts.map(function (o, oi) {
          var cls = 'mcq-opt';
          if (pick !== undefined) {
            if (oi === item.ans) cls += ' right';
            else if (oi === pick) cls += ' wrong';
          }
          return '<button class="' + cls + '" onclick="pickMcq(' + st.idx + ',' + oi + ')">' + o + '</button>';
        }).join('');
        var showExp = isMcqExpShown(st.idx);
        stageInner = '<div class="q-meta"><span class="q-meta-l"><span class="q-num">' + LABELS.mcq + ' · ' + (st.idx + 1) + ' / ' + total + '</span>' + renderMetaBadges(item) + '</span></div><h3>' + item.q + '</h3>' + renderRefBar(item.ref) + '<div class="mcq-opts">' + opts + '</div>' + renderMcqExpCtrl(st.idx, pick, showExp) + renderMcqExp(item, pick, showExp, st.showAllExp);
      } else {
        var draftRaw = st.drafts[st.idx] || '';
        var isShown = isSubjShown(type, st.idx);
        var cmp = isShown ? highlightOverlap(item.a, draftRaw) : { html: item.a, terms: [] };
        var hitBar = (isShown && draftRaw.trim())
          ? (cmp.terms.length
              ? '<div class="hit-bar">命中 ' + cmp.terms.length + ' 处重合词：' + escHtml(cmp.terms.join('、')) + '</div>'
              : '<div class="hit-bar" style="color:var(--sub);background:#f1f3f5">暂无明显重合关键词，可对照标准答案核对要点</div>')
          : '';
        stageInner = '<div class="q-meta"><span class="q-meta-l"><span class="q-num">' + LABELS[type] + ' · ' + (st.idx + 1) + ' / ' + total + '</span>' + renderMetaBadges(item) + '</span></div><h3>' + item.q + '</h3>' + renderRefBar(item.ref) + '<textarea class="ans-input" placeholder="先默写作答，再点击“显示答案并比对”查看重合字词…" oninput="saveDraft(\'' + type + '\',' + st.idx + ',this.value)">' + escHtml(draftRaw) + '</textarea><div class="sp-actions"><button type="button" class="btn" aria-pressed="' + isShown + '" onclick="toggleSpAns(\'' + type + '\')">' + (isShown ? '隐藏答案' : '显示答案并比对') + '</button></div>' + hitBar + '<div class="sp-ans ' + (isShown ? '' : 'hid') + '" id="spAns-' + type + '" onclick="toggleSpAns(\'' + type + '\')">' + cmp.html + '</div>';
      }
      var navTip = type === 'mcq' ? '支持键盘 1–4 选选项 · ← / → 切题' : '支持键盘 空格 显隐答案 · ← / → 切题';
      bodyHtml = '<div class="speed-box">' +
        '<div class="sp-top"><span>第 ' + (st.idx + 1) + ' / ' + total + ' 题</span><div class="sp-prog"><div class="sp-fill" style="width:' + pct + '%"></div></div><span>' + pct + '%</span></div>' +
        '<div class="sp-stage" data-qidx="' + st.idx + '">' + stageInner + '</div>' +
        '<div class="sp-nav"><button type="button" onclick="stepSpeed(\'' + type + '\',-1)">← 上一题</button><span class="tip">' + navTip + '</span><button type="button" onclick="stepSpeed(\'' + type + '\',1)">下一题 →</button></div>' +
        '</div>';
    }

    pane.innerHTML = '<div class="bar"><div class="seg">' +
      '<button type="button" class="' + (st.mode === 'list' ? 'on' : '') + '" onclick="setQuizMode(\'' + type + '\',\'list\')">列表浏览</button>' +
      '<button type="button" class="' + (st.mode === 'speed' ? 'on' : '') + '" onclick="setQuizMode(\'' + type + '\',\'speed\')">速测模式</button>' +
      '</div>' + extraBtn + clrBtn + searchHtml + '</div>' + bodyHtml;

    var maskBtn = document.getElementById('mask-' + type);
    if (maskBtn) maskBtn.onclick = function () {
      if (st.mode === 'list') st.maskList = !st.maskList;
      else st.maskSpeed = !st.maskSpeed;
      st.shown = {};
      renderQuizPane(type);
    };
    var expBtn = document.getElementById('exp-' + type);
    if (expBtn) expBtn.onclick = function () {
      if (anyMcqExpOpen) {
        st.showAllExp = false;
        st.expState = {};
      } else {
        st.showAllExp = true;
        st.expState = {};
      }
      renderQuizPane(type);
    };
    var clr = document.getElementById('clr-' + type);
    if (clr) clr.onclick = function () { clearQuizAnswers(type); };
    var flt = document.getElementById('flt-' + type);
    if (flt) flt.oninput = function (e) {
      st.q = e.target.value;
      renderQuizPane(type);
      var n = document.getElementById('flt-' + type);
      if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
    };
  }

  window.setQuizMode = function (type, mode) {
    state[type].mode = mode;
    if (type !== 'mcq') state[type].shown = {};
    renderQuizPane(type);
  };
  window.stepSpeed = function (type, delta) { state[type].idx += delta; renderQuizPane(type); };
  window.pickMcq = function (qIdx, optIdx) {
    state.mcq.picks[qIdx] = optIdx;
    state.mcq.expState[qIdx] = true;
    confirmPending.mcq = false;
    renderQuizPane('mcq');
  };
  window.toggleMcqExp = function (qIdx) {
    state.mcq.expState[qIdx] = !isMcqExpShown(qIdx);
    renderQuizPane('mcq');
  };
  window.saveDraft = function (type, qIdx, val) { state[type].drafts[qIdx] = val; confirmPending[type] = false; refreshClearBtn(type); };
  window.toggleListAns = function (type, qIdx) {
    state[type].shown[qIdx] = !isSubjShown(type, qIdx);
    renderQuizPane(type);
  };
  window.toggleSpAns = function (type) {
    var idx = state[type].idx;
    state[type].shown[idx] = !isSubjShown(type, idx);
    renderQuizPane(type);
  };

  document.addEventListener('keydown', function (e) {
    if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    var t = state.tab;
    if (QUIZ[t] && state[t].mode === 'speed') {
      if (e.key === 'ArrowLeft') { e.preventDefault(); window.stepSpeed(t, -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); window.stepSpeed(t, 1); }
      else if (t === 'mcq' && ['1', '2', '3', '4'].indexOf(e.key) !== -1) {
        var oi = Number(e.key) - 1;
        var cur = QUIZ.mcq[state.mcq.idx];
        if (cur && oi < cur.opts.length) { e.preventDefault(); window.pickMcq(state.mcq.idx, oi); }
      } else if (t !== 'mcq' && e.key === ' ') {
        e.preventDefault();
        window.toggleSpAns(t);
      }
    }
  });

  var totop = document.getElementById('totop');
  if (totop) {
    window.addEventListener('scroll', function () { totop.classList.toggle('show', window.scrollY > 500); }, { passive: true });
    totop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  waitGateReady(syncStickyMetrics);
  window.addEventListener('resize', syncStickyMetrics, { passive: true });
  window.addEventListener('scroll', syncStickyMetrics, { passive: true });
  window.addEventListener('load', syncStickyMetrics, { once: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncStickyMetrics).catch(function () {});
  }
  if (typeof ResizeObserver === 'function') {
    var tbObs = document.querySelector('.topbar');
    if (tbObs) {
      try { new ResizeObserver(syncStickyMetrics).observe(tbObs); } catch (e) {}
    }
  }

  var navProgEl = null;
  var navProgTimer = null;
  var navBusy = false;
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
  function setNavProg(val, dur) {
    if (!navProgEl) return;
    navProgEl.style.setProperty('--np-dur', (dur || 0) + 's');
    navProgEl.style.setProperty('--np', String(val));
  }
  function startNavProgress() {
    if (!document.body) return;
    if (!navProgEl) {
      navProgEl = document.createElement('div');
      navProgEl.className = 'nav-prog';
      document.body.appendChild(navProgEl);
    }
    navProgEl.classList.remove('on', 'done');
    setNavProg(0.08, 0);
    void navProgEl.offsetWidth;
    navProgEl.classList.add('on');
    setNavProg(0.68, 1.4);
    clearTimeout(navProgTimer);
    navProgTimer = setTimeout(stopNavProgress, 12000);
  }
  function stopNavProgress() {
    clearTimeout(navProgTimer);
    navBusy = false;
    if (navProgEl) {
      navProgEl.classList.remove('on', 'done');
      setNavProg(0, 0);
    }
  }
  function smoothNavigate(url) {
    if (!url) return;
    var targetUrl;
    try { targetUrl = new URL(url, location.href); } catch (e) { location.href = url; return; }
    if (targetUrl.origin === location.origin && normNavPath(targetUrl.pathname) === normNavPath(location.pathname) && targetUrl.search === location.search) {
      if (/^#kp\d+$/.test(targetUrl.hash)) {
        try { history.replaceState(null, '', targetUrl.hash); } catch (e) {}
        jumpKp(targetUrl.hash.slice(1));
        return;
      }
      location.href = targetUrl.href;
      return;
    }
    if (location.protocol === 'file:' || !window.fetch) {
      startNavProgress();
      location.href = targetUrl.href;
      return;
    }
    if (navBusy) return;
    navBusy = true;
    startNavProgress();
    var fetchUrl = targetUrl.origin + targetUrl.pathname + targetUrl.search;
    var done = false;
    function finishAndGo() {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      if (navProgEl) navProgEl.classList.add('done');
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
        setNavProg(0.82, 0.22);
        return preDecryptGateHtml(htmlText, targetUrl);
      })
      .then(function (patchedHtml) {
        if (!patchedHtml) return;
        setNavProg(0.92, 0.16);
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
  window.addEventListener('pageshow', function () {
    stopNavProgress();
    var sel = document.querySelector('.lecsel');
    if (sel) {
      var defOpt = sel.querySelector('option[selected]');
      if (defOpt) sel.value = defOpt.value;
    }
  });

  function findActiveKpUnit() {
    var units = [].slice.call(document.querySelectorAll('.doc-pane.on .kp-unit[id]'));
    if (!units.length) return null;
    var tb = document.querySelector('.topbar');
    var bar = document.querySelector('.pane.on .bar');
    var topLine = (tb ? tb.offsetHeight : 58) + (bar ? bar.offsetHeight : 52);
    var bestOpen = null, bestOpenDist = Infinity;
    var bestAny = null, bestAnyDist = Infinity;
    units.forEach(function (u) {
      if (u.style.display === 'none') return;
      var r = u.getBoundingClientRect();
      var dist = r.bottom >= topLine ? Math.abs(r.top - topLine) : (topLine - r.bottom + 2000);
      var det = u.querySelector('.kp-det');
      if (det && det.open && dist < bestOpenDist) { bestOpenDist = dist; bestOpen = u; }
      if (dist < bestAnyDist) { bestAnyDist = dist; bestAny = u; }
    });
    return bestOpen || bestAny;
  }

  function recordFromKp(unit, href) {
    var targetUnit = unit || findActiveKpUnit();
    if (!targetUnit || !targetUnit.id) return;
    var noEl = targetUnit.querySelector('.kp-no');
    var tiEl = targetUnit.querySelector('.kp-ti');
    var h = String(href || '');
    var hashIdx = h.indexOf('#');
    var targetPath = '';
    try { targetPath = new URL(h, location.href).pathname; } catch (e) {}
    storeNavItem(FROM_KP_KEY, {
      kpId: targetUnit.id,
      kpNo: noEl ? noEl.textContent.trim() : targetUnit.id.replace('kp', ''),
      kpTitle: tiEl ? tiEl.textContent.trim() : '',
      kpUrl: location.href.split('#')[0] + '#' + targetUnit.id,
      fromLec: CUR_LEC,
      targetPath: targetPath,
      targetHash: hashIdx >= 0 ? h.slice(hashIdx) : '',
      ts: Date.now()
    });
  }

  // 接管顶栏与侧栏跳页按钮及讲次下拉，点击后旧页先留在屏幕上，待目标页拉入缓存再平滑切换
  document.querySelectorAll('.topbar button[onclick], .side button[onclick]').forEach(function (btn) {
    var oc = btn.getAttribute('onclick') || '';
    var m = oc.match(/location\.href\s*=\s*['"]([^'"]+)['"]/);
    if (!m) return;
    var target = m[1];
    btn.setAttribute('data-nav-href', target);
    btn.removeAttribute('onclick');
    btn.addEventListener('click', function () {
      if (/(?:notes|standards)\//i.test(target)) {
        recordFromKp(null, target);
      }
      smoothNavigate(target);
    });
  });
  document.querySelectorAll('select.lecsel').forEach(function (sel) {
    sel.removeAttribute('onchange');
    sel.addEventListener('change', function () {
      if (sel.value) smoothNavigate(sel.value);
    });
  });

  // 冒泡阶段接管站内跨页链接（在考点回跳/溯源 sessionStorage 写入之后执行）
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    var raw = (a.getAttribute('href') || '').trim();
    if (!raw || raw[0] === '#' || /^(?:javascript|mailto|tel):/i.test(raw)) return;
    if (a.origin !== location.origin) return;
    e.preventDefault();
    smoothNavigate(a.href);
  });

  (function initIdlePrefetch() {
    if (location.protocol === 'file:' || !CUR_LEC) return;
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && (conn.saveData || /^(?:slow-2g|2g)$/.test(conn.effectiveType || ''))) return;
    var run = function () {
      var urls = [];
      if (CUR_LEC < 3) urls.push('../topic' + (CUR_LEC + 1) + '-kp/index.html');
      try {
        if (window.HTMLScriptElement && typeof HTMLScriptElement.supports === 'function' && HTMLScriptElement.supports('speculationrules')) {
          var s = document.createElement('script');
          s.type = 'speculationrules';
          s.textContent = JSON.stringify({
            prefetch: [
              { source: 'list', urls: urls, eagerness: 'eager' },
              { source: 'document', where: { href_matches: '../topic*' }, eagerness: 'moderate' }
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
      requestIdleCallback(run, { timeout: 2000 });
    } else {
      setTimeout(run, 1200);
    }
  })();

  /* ── 打印前自动展开当前激活文章的全部折叠章节与子节，打印后原样恢复 ── */
  (function initPrintAutoExpand() {
    var closedDets = [], collapsedEls = [];
    window.addEventListener('beforeprint', function () {
      closedDets = [];
      collapsedEls = [];
      var active = document.querySelector('.pane.on') || document;
      active.querySelectorAll('.kp-det').forEach(function (d) {
        if (!d.open) { closedDets.push(d); d.open = true; }
      });
      active.querySelectorAll('.sub-sec.is-collapsed').forEach(function (el) {
        collapsedEls.push(el);
        el.classList.remove('is-collapsed');
      });
    });
    window.addEventListener('afterprint', function () {
      closedDets.forEach(function (d) { d.open = false; });
      collapsedEls.forEach(function (el) { el.classList.add('is-collapsed'); });
      closedDets = [];
      collapsedEls = [];
    });
  })();

  // 初始化：优先检查跨讲返回原题、跨讲由答题跳入考点、以及常规 #kpN 锚点
  restoreCurrentLecSession();
  (function initNavigationState() {
    // 1. 从他讲考点点「返回原题」回到本讲
    var ret = loadNavItem(RETURN_QUIZ_KEY);
    if (ret && ret.targetLec === CUR_LEC && Date.now() - (ret.ts || 0) < 1800000) {
      removeNavItem(RETURN_QUIZ_KEY);
      focusQuizItem(ret.tab, ret.mode, ret.idx);
      return;
    }

    // 2. 由他讲答题页点跨讲考点跳入本讲
    var crossBack = null;
    var from = loadNavItem(FROM_QUIZ_KEY);
    if (from && from.targetLec === CUR_LEC && Date.now() - (from.ts || 0) < 1800000) {
      crossBack = from;
    }

    if (/^#kp\d+$/.test(location.hash)) {
      jumpKp(location.hash.slice(1), crossBack);
    } else if (crossBack && crossBack.targetKp) {
      jumpKp('kp' + crossBack.targetKp, crossBack);
    }
  })();
})();
