(function () {
  'use strict';
  var QUIZ = window.__KP_QUIZ__ || { mcq: [], term: [], qa: [], essay: [] };
  var LETTERS = ['A', 'B', 'C', 'D'];
  var LABELS = { mcq: '选择题', term: '名词解释', qa: '问答题', essay: '论述题方向' };
  var state = {
    tab: 'kp',
    mcq:   { mode: 'list', idx: 0, showAllExp: false, picks: {}, expState: {}, q: '' },
    term:  { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} },
    qa:    { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} },
    essay: { mode: 'list', idx: 0, maskList: false, maskSpeed: true, q: '', drafts: {}, shown: {} }
  };
  var confirmTimers = {};
  var confirmPending = {};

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

  function switchTab(name) {
    state.tab = name;
    document.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    document.querySelectorAll('.pane').forEach(function (p) { p.classList.toggle('on', p.id === 'pane-' + name); });
    if (QUIZ[name]) renderQuizPane(name);
  }
  window.switchTab = switchTab;

  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () {
      switchTab(b.dataset.tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  function jumpKp(id) {
    switchTab('kp');
    var el = document.getElementById(id);
    if (el) {
      var d = el.querySelector('.kp-det');
      if (d) d.open = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1200);
    }
  }
  window.jumpKp = jumpKp;

  function renderRefLink(ref) {
    if (!ref) return '';
    var m = ref.match(/(\d+)/);
    if (!m) return '<span class="q-ref">' + escHtml(ref) + '</span>';
    return '<a class="q-ref-link" href="#kp' + m[1] + '" onclick="event.stopPropagation();event.preventDefault();jumpKp(\'kp' + m[1] + '\')" title="跳转到对应知识点">' + escHtml(ref) + ' ↗</a>';
  }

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

  // 知识点：默认全部折叠
  var folded = true;
  var bFold = document.getElementById('bFold');
  if (bFold) {
    bFold.addEventListener('click', function () {
      folded = !folded;
      document.querySelectorAll('.kp-det').forEach(function (d) { d.open = !folded; });
      bFold.setAttribute('aria-pressed', String(!folded));
      bFold.textContent = folded ? '全部展开' : '全部折叠';
    });
  }

  var bClozeKp = document.getElementById('bClozeKp');
  if (bClozeKp) {
    bClozeKp.addEventListener('click', function () {
      var on = document.body.classList.toggle('cloze-kp');
      bClozeKp.setAttribute('aria-pressed', String(on));
      if (on) document.querySelectorAll('.kp-body strong.rev').forEach(function (s) { s.classList.remove('rev'); });
    });
  }

  var bClozeOv = document.getElementById('bClozeOv');
  if (bClozeOv) {
    bClozeOv.addEventListener('click', function () {
      var on = document.body.classList.toggle('cloze-ov');
      bClozeOv.setAttribute('aria-pressed', String(on));
      if (on) document.querySelectorAll('.ov-flow strong.rev').forEach(function (s) { s.classList.remove('rev'); });
    });
  }

  document.addEventListener('click', function (e) {
    var srcLink = e.target.closest && e.target.closest('a.src-go');
    if (srcLink) {
      var unit = srcLink.closest('.kp-unit');
      if (unit && unit.id) {
        var noEl = unit.querySelector('.kp-no');
        var tiEl = unit.querySelector('.kp-ti');
        var href = srcLink.getAttribute('href') || '';
        var hashIdx = href.indexOf('#');
        try {
          sessionStorage.setItem('__acl3_from_kp__', JSON.stringify({
            kpId: unit.id,
            kpNo: noEl ? noEl.textContent.trim() : unit.id.replace('kp', ''),
            kpTitle: tiEl ? tiEl.textContent.trim() : '',
            kpUrl: location.href.split('#')[0] + '#' + unit.id,
            targetHash: hashIdx >= 0 ? href.slice(hashIdx) : '',
            ts: Date.now()
          }));
        } catch (err) {}
      }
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

  var fltKp = document.getElementById('fltKp');
  if (fltKp) {
    fltKp.addEventListener('input', function () {
      var v = fltKp.value.trim().toLowerCase();
      document.querySelectorAll('.kp-unit').forEach(function (el) {
        el.style.display = !v || el.textContent.toLowerCase().indexOf(v) !== -1 ? '' : 'none';
      });
    });
  }

  var CN_LEC = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,
    '十一':11,'十二':12,'十三':13,'十四':14,'十五':15,'十六':16,'十七':17,'十八':18,'十九':19,'二十':20,'二十一':21,'二十二':22 };

  function makeKpAnchor(label, lecNum, kpNum) {
    if (lecNum) {
      return '<a class="kp-inline-link" href="../lec' + lecNum + '-kp/index.html#kp' + kpNum + '" title="跳转到第 ' + lecNum + ' 讲知识点 ' + kpNum + '">' + label + ' ↗</a>';
    }
    return '<a class="kp-inline-link" href="#kp' + kpNum + '" onclick="event.stopPropagation();event.preventDefault();jumpKp(\'kp' + kpNum + '\')" title="跳转到本讲知识点 ' + kpNum + '">' + label + ' ↗</a>';
  }

  function linkifyKpRefs(text) {
    var safe = escHtml(text);
    var re = /(?:(本讲)|第\s*([一二三四五六七八九十]+|\d+)\s*讲)?\s*知识点\s*(\d+(?:-\(\d+\))?(?:[、,，]\s*\d+(?:-\(\d+\))?)*)/g;
    return safe.replace(re, function (full, localPrefix, lecRaw, numsStr) {
      var lecNum = null;
      if (lecRaw) {
        lecNum = /^\d+$/.test(lecRaw) ? Number(lecRaw) : (CN_LEC[lecRaw] || null);
      }
      var parts = numsStr.split(/([、,，]\s*)/);
      if (parts.length === 1) {
        var m1 = numsStr.match(/^(\d+)/);
        return m1 ? makeKpAnchor(full, lecNum, m1[1]) : full;
      }
      var prefix = full.slice(0, full.length - numsStr.length);
      var linkedNums = parts.map(function (seg) {
        if (/^[、,，]\s*$/.test(seg)) return seg;
        var m = seg.match(/^(\d+)/);
        return m ? makeKpAnchor(seg, lecNum, m[1]) : seg;
      }).join('');
      return prefix + linkedNums;
    });
  }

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
      '<div class="mcq-exp-box"><b>正确答案：' + ansL + '</b>' + item.exp +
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
          return '<article class="q-row"><div class="q-meta"><span class="q-num">第 ' + (item._i + 1) + ' 题</span>' + renderRefLink(item.ref) + '</div><h3>' + item.q + '</h3><div class="mcq-opts">' + opts + '</div>' + renderMcqExpCtrl(item._i, pick, showExp) + renderMcqExp(item, pick, showExp, st.showAllExp) + '</article>';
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
          return '<article class="q-row"><div class="q-meta"><span class="q-num">' + LABELS[type] + ' · ' + String(item._i + 1).padStart(2, '0') + '</span>' + renderRefLink(item.ref) + '</div><h3>' + item.q + '</h3><textarea class="ans-input" placeholder="在此输入作答，点击下方“显示答案并比对”即可高亮重合字词…" oninput="saveDraft(\'' + type + '\',' + item._i + ',this.value)">' + escHtml(draftRaw) + '</textarea><div class="sp-actions"><button type="button" class="btn" onclick="toggleListAns(\'' + type + '\',' + item._i + ')">' + (isShown ? '隐藏答案' : '显示答案并比对') + '</button></div>' + hitBar + '<div class="q-ans" style="' + (isShown ? '' : 'display:none') + '">' + cmp.html + '</div></article>';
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
        stageInner = '<div class="q-meta"><span class="q-num">选择题 · ' + (st.idx + 1) + ' / ' + total + '</span>' + renderRefLink(item.ref) + '</div><h3>' + item.q + '</h3><div class="mcq-opts">' + opts + '</div>' + renderMcqExpCtrl(st.idx, pick, showExp) + renderMcqExp(item, pick, showExp, st.showAllExp);
      } else {
        var draftRaw = st.drafts[st.idx] || '';
        var isShown = isSubjShown(type, st.idx);
        var cmp = isShown ? highlightOverlap(item.a, draftRaw) : { html: item.a, terms: [] };
        var hitBar = (isShown && draftRaw.trim())
          ? (cmp.terms.length
              ? '<div class="hit-bar">命中 ' + cmp.terms.length + ' 处重合词：' + escHtml(cmp.terms.join('、')) + '</div>'
              : '<div class="hit-bar" style="color:var(--sub);background:#f1f3f5">暂无明显重合关键词，可对照标准答案核对要点</div>')
          : '';
        stageInner = '<div class="q-meta"><span class="q-num">' + LABELS[type] + ' · ' + (st.idx + 1) + ' / ' + total + '</span>' + renderRefLink(item.ref) + '</div><h3>' + item.q + '</h3><textarea class="ans-input" placeholder="先默写作答，再点击“显示答案并比对”查看重合字词…" oninput="saveDraft(\'' + type + '\',' + st.idx + ',this.value)">' + escHtml(draftRaw) + '</textarea><div class="sp-actions"><button type="button" class="btn" aria-pressed="' + isShown + '" onclick="toggleSpAns(\'' + type + '\')">' + (isShown ? '隐藏答案' : '显示答案并比对') + '</button></div>' + hitBar + '<div class="sp-ans ' + (isShown ? '' : 'hid') + '" id="spAns-' + type + '" onclick="toggleSpAns(\'' + type + '\')">' + cmp.html + '</div>';
      }
      var navTip = type === 'mcq' ? '支持键盘 1–4 选选项 · ← / → 切题' : '支持键盘 空格 显隐答案 · ← / → 切题';
      bodyHtml = '<div class="speed-box">' +
        '<div class="sp-top"><span>第 ' + (st.idx + 1) + ' / ' + total + ' 题</span><div class="sp-prog"><div class="sp-fill" style="width:' + pct + '%"></div></div><span>' + pct + '%</span></div>' +
        '<div class="sp-stage">' + stageInner + '</div>' +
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

  if (/^#kp\d+$/.test(location.hash)) {
    jumpKp(location.hash.slice(1));
  }
})();
