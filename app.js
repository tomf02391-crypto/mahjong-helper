/* 界面逻辑：手牌输入、状态管理、实时分析、交叉验证、渲染 */
(function () {
  'use strict';

  var E = window.MahjongEngine;
  var NAMES = E.TILE_NAMES;

  var SUITS = [
    { key: 'man', start: 0, count: 9 },
    { key: 'pin', start: 9, count: 9 },
    { key: 'sou', start: 18, count: 9 },
    { key: 'honor', start: 27, count: 7 }
  ];

  var state = {
    counts: new Array(34).fill(0),
    melds: 0,
    history: [],
    discards: new Array(34).fill(0),  // 对手牌河，用于危险度
    activeTab: 'tiles'
  };

  var STORE_KEY = 'mahjong-helper-state-v2';

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        counts: state.counts, melds: state.melds, discards: state.discards
      }));
    } catch (e) {}
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY) || localStorage.getItem('mahjong-helper-state-v1');
      if (!raw) return;
      var data = JSON.parse(raw);
      if (Array.isArray(data.counts) && data.counts.length === 34) {
        state.counts = data.counts.map(function (n) { return Math.max(0, Math.min(4, n | 0)); });
      }
      if (typeof data.melds === 'number' && data.melds >= 0 && data.melds <= 4) state.melds = data.melds;
      if (Array.isArray(data.discards) && data.discards.length === 34) {
        state.discards = data.discards.map(function (n) { return Math.max(0, Math.min(4, n | 0)); });
      }
    } catch (e) {}
  }

  var $ = function (id) { return document.getElementById(id); };

  function handTotal() {
    var s = 0;
    for (var i = 0; i < 34; i++) s += state.counts[i];
    return s;
  }
  function need() { return 13 - 3 * state.melds; }

  function suitOf(t) {
    if (t < 9) return 'man';
    if (t < 18) return 'pin';
    if (t < 27) return 'sou';
    return 'honor';
  }
  function faceOf(t) {
    if (t < 27) return { num: String((t % 9) + 1), suit: ['万', '筒', '条'][Math.floor(t / 9)] };
    return { honor: ['东', '南', '西', '北', '中', '发', '白'][t - 27] };
  }
  function tileFaceHTML(t) {
    var f = faceOf(t);
    if (f.honor) return '<span class="honor-char">' + f.honor + '</span>';
    return '<span class="num">' + f.num + '</span><span class="suit">' + f.suit + '</span>';
  }

  /* ---------- 批量文本解析 ---------- */
  function parseHandText(text) {
    var c = new Array(34).fill(0);
    var errs = [];
    var src = String(text || '').trim();
    var honorMap = { '东': 27, '南': 28, '西': 29, '北': 30, '中': 31, '发': 32, '白': 33 };
    var latinBase = { m: 0, p: 9, s: 18, z: 27 };
    var i = 0, n = src.length;

    function suitBase(ch) {
      if (ch === '万') return 0;
      if (ch === '筒') return 9;
      if (ch === '条') return 18;
      return -1;
    }

    while (i < n) {
      var ch = src[i];
      if (/[\s,，、;；]/.test(ch)) { i++; continue; }

      if (/[0-9]/.test(ch)) {
        var j = i;
        while (j < n && /[0-9]/.test(src[j])) j++;
        var digits = src.slice(i, j);
        var next = src[j];
        var base = -1;
        if (next && suitBase(next) >= 0) {
          base = suitBase(next); j++;
          for (var k = 0; k < digits.length; k++) {
            var d = Number(digits[k]);
            if (d >= 1 && d <= 9) c[base + d - 1]++;
            else errs.push(d);
          }
          i = j;
          continue;
        }
        if (next && /[mpsz]/i.test(next)) {
          var lb = latinBase[next.toLowerCase()];
          if (digits.length === 1) {
            var v = Number(digits);
            if (lb === 27) { if (v >= 1 && v <= 7) c[27 + v - 1]++; else errs.push(digits + next); }
            else if (v >= 1 && v <= 9) c[lb + v - 1]++;
            else errs.push(digits + next);
          } else {
            for (var q = 0; q < digits.length; q++) {
              var v2 = Number(digits[q]);
              if (lb === 27) { if (v2 >= 1 && v2 <= 7) c[27 + v2 - 1]++; }
              else if (v2 >= 1 && v2 <= 9) c[lb + v2 - 1]++;
            }
          }
          i = j + 1;
          continue;
        }
        base = 0;
        for (var m = 0; m < digits.length; m++) {
          var dm = Number(digits[m]);
          if (dm >= 1 && dm <= 9) c[base + dm - 1]++;
          else errs.push(dm);
        }
        i = j;
        continue;
      }

      if (honorMap[ch] !== undefined) { c[honorMap[ch]]++; i++; continue; }

      var st = i;
      while (i < n && !/[0-9]/.test(src[i]) && honorMap[src[i]] === undefined && !/[\s,，、;；]/.test(src[i])) i++;
      errs.push(src.slice(st, i));
    }

    var total = 0;
    for (var t = 0; t < 34; t++) {
      if (c[t] > 4) { c[t] = 4; errs.push(NAMES[t] + ' 超过 4 张'); }
      total += c[t];
    }
    return { counts: c, total: total, errs: errs };
  }

  function showParseMsg(msg) {
    var el = $('parseMsg');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }

  function applyHandText() {
    var input = $('handInput');
    var r = parseHandText(input.value);
    if (r.errs.length) { showParseMsg('没认出来：' + r.errs.join('、')); return; }
    if (r.total === 0) { showParseMsg('先输入手牌，例如 123456789万123筒5筒'); return; }
    var cap = need() + 1;
    state.counts = r.counts;
    var t = 33;
    while (handTotal() > cap && t >= 0) {
      while (state.counts[t] > 0 && handTotal() > cap) state.counts[t]--;
      t--;
    }
    if (r.total > cap) showParseMsg('共 ' + r.total + ' 张，超过上限 ' + cap + ' 张，已截断');
    else showParseMsg('');
    state.history.push({ type: 'bulk' });
    input.value = '';
    render();
  }

  function applyDraw() {
    var input = $('handInput');
    var r = parseHandText(input.value);
    if (r.total !== 1) {
      showParseMsg(r.total === 0 ? '输入一张牌，比如 5筒 或 东' : '一次只摸一张');
      return;
    }
    var cap = need() + 1;
    if (handTotal() >= cap) { showParseMsg('手牌已经 ' + handTotal() + ' 张，先打出一张再摸'); return; }
    var tile = -1;
    for (var t = 0; t < 34; t++) if (r.counts[t] > 0) { tile = t; break; }
    if (tile < 0) return;
    if (state.counts[tile] >= 4) { showParseMsg(NAMES[tile] + ' 已有 4 张'); return; }
    state.counts[tile]++;
    state.history.push({ type: 'add', tile: tile });
    input.value = '';
    showParseMsg('');
    render();
  }

  /* ---------- 手牌操作 ---------- */
  function addTile(t) {
    if (state.counts[t] >= 4) return;
    if (handTotal() >= need() + 1) return;
    state.counts[t]++;
    state.history.push({ type: 'add', tile: t });
    render();
  }
  function removeTile(t) {
    if (state.counts[t] <= 0) return;
    state.counts[t]--;
    state.history.push({ type: 'rem', tile: t });
    render();
  }
  function undo() {
    var h = state.history.pop();
    if (!h) return;
    if (h.type === 'add') state.counts[h.tile]--;
    else if (h.type === 'rem') state.counts[h.tile]++;
    render();
  }
  function clearAll() {
    state.counts = new Array(34).fill(0);
    state.history = [];
    render();
  }
  function setMelds(n) {
    state.melds = n;
    while (handTotal() > need()) {
      for (var t = 33; t >= 0; t--) {
        if (state.counts[t] > 0) { state.counts[t]--; break; }
      }
    }
    render();
  }

  /* ---------- 渲染 ---------- */
  function buildTiles() {
    SUITS.forEach(function (s) {
      var box = document.querySelector('.tiles[data-suit="' + s.key + '"]');
      if (!box) return;
      for (var i = 0; i < s.count; i++) {
        var t = s.start + i;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'tile suit-' + s.key;
        b.dataset.tile = String(t);
        b.setAttribute('aria-label', '加一张 ' + NAMES[t]);
        b.innerHTML = tileFaceHTML(t) + '<span class="badge"></span>';
        b.addEventListener('click', (function (tile) {
          return function () { addTile(tile); };
        })(t));
        box.appendChild(b);
      }
    });
  }

  function renderTiles() {
    document.querySelectorAll('.tile').forEach(function (b) {
      var t = Number(b.dataset.tile);
      var c = state.counts[t];
      b.querySelector('.badge').textContent = c > 0 ? String(c) : '';
      b.classList.toggle('in-hand', c > 0);
      b.classList.toggle('disabled', c >= 4);
      b.disabled = c >= 4;
    });
  }

  function renderTray() {
    var tray = $('tray');
    tray.innerHTML = '';
    for (var t = 0; t < 34; t++) {
      for (var k = 0; k < state.counts[t]; k++) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip suit-' + suitOf(t);
        chip.setAttribute('aria-label', '删掉一张 ' + NAMES[t]);
        chip.innerHTML = tileFaceHTML(t);
        chip.addEventListener('click', (function (tile) {
          return function () { removeTile(tile); };
        })(t));
        tray.appendChild(chip);
      }
    }
  }

  function pillList(tiles) {
    if (!tiles.length) return '<span class="muted">无</span>';
    return '<div class="wait-list">' + tiles.map(function (x) {
      return '<span class="wait-pill">' + NAMES[x.tile] + ' ×' + x.count + '</span>';
    }).join('') + '</div>';
  }

  function renderResult() {
    var box = $('result');
    var total = handTotal();
    var needN = need();

    if (total === 0) {
      box.innerHTML = '<div class="empty-state">' +
        '<div class="empty-icon">🀄</div>' +
        '<div class="empty-title">还没输入手牌</div>' +
        '<div class="muted">在上面一次性输入整副手牌，或点牌加入</div></div>';
      return;
    }

    if (total !== needN && total !== needN + 1) {
      box.innerHTML = '<div class="warn-box">当前 ' + total + ' 张。' +
        state.melds + ' 组副露时，手牌应该是 ' + needN + ' 张（等摸牌）或 ' + (needN + 1) + ' 张（准备打牌）。</div>';
      return;
    }

    var sh = E.shantenAll(state.counts, state.melds);
    var is14 = total === needN + 1;
    var html = '';

    if (sh === -1) {
      html += '<div class="result-head"><div class="metric"><span class="k">状态</span>' +
        '<span class="v ok">已和牌</span></div></div>';
      box.innerHTML = html;
      return;
    }

    html += '<div class="result-head">' +
      '<div class="metric"><span class="k">向听</span><span class="v ' + (sh === 0 ? 'ok' : '') + '">' + sh + '</span></div>';

    if (!is14) {
      var u = E.ukeire(state.counts, state.melds, sh);
      html += '<div class="metric"><span class="k">进张</span><span class="v">' + u.total + '</span></div>';
      html += '<div class="metric"><span class="k">状态</span><span class="v state-label">' +
        (sh === 0 ? '听牌' : sh === 1 ? '听牌前一步' : '还差 ' + sh + ' 步') + '</span></div></div>';

      if (sh === 0) {
        var w = E.waits(state.counts, state.melds);
        html += '<div class="sub-label">听这些牌</div>' + pillList(w);
      } else {
        html += '<div class="sub-label">能推进手牌的有效牌</div>' + pillList(u.tiles);
      }
    } else {
      var rec = E.recommendWithDanger(state.counts, state.melds, state.discards);
      html += '<div class="metric"><span class="k">打后</span><span class="v state-label">' +
        rec[0].sh + ' 向听</span></div></div>';
      html += '<div class="sub-label">打哪张（综合评分排序）</div>';
      html += '<div class="discard-list">';
      rec.slice(0, 8).forEach(function (r, i) {
        var dangerCls = r.danger >= 8 ? 'danger-hi' : r.danger >= 6 ? 'danger-mid' : 'danger-lo';
        html += '<button type="button" class="discard-row' + (i === 0 ? ' best' : '') + '" data-discard="' + r.tile + '">';
        html += '<span class="d-left"><span class="mini suit-' + suitOf(r.tile) + '">' + tileFaceHTML(r.tile) + '</span>' +
          '打 ' + NAMES[r.tile] + (i === 0 ? '<span class="badge-rec">推荐</span>' : '') + '</span>';
        html += '<span class="d-right"><span class="stat-line">' + r.sh + ' 向听 · 进张 ' + r.uke.total + '</span>' +
          '<span class="stat-line ' + dangerCls + '">危险 ' + r.danger + '/10</span></span>';
        html += '</button>';
      });
      html += '</div>';
    }

    box.innerHTML = html;
  }

  function renderVerify() {
    var body = $('verifyBody');
    var stateEl = $('verifyState');
    var total = handTotal();

    if (total === 0 || (total !== need() && total !== need() + 1)) {
      body.innerHTML = '<div class="muted">输入完整手牌后开始交叉验证。</div>';
      stateEl.textContent = '待验证';
      stateEl.className = 'verify-state idle';
      return;
    }

    var v = E.verifyShanten(state.counts, state.melds);
    if (v.ok) {
      stateEl.textContent = '✓ 一致';
      stateEl.className = 'verify-state ok';
      body.innerHTML = '<div class="verify-grid">' +
        '<div class="verify-item"><span class="v-label">算法 A（回溯）</span><span class="v-num">' + v.fast + '</span></div>' +
        '<div class="verify-item"><span class="v-label">算法 B（枚举）</span><span class="v-num">' + v.brute + '</span></div>' +
        '<div class="verify-item"><span class="v-label">差值</span><span class="v-num">' + v.delta + '</span></div>' +
        '</div>';
    } else {
      stateEl.textContent = '⚠ 不一致';
      stateEl.className = 'verify-state warn';
      body.innerHTML = '<div class="warn-box">两套算法结果不一致：A=' + v.fast + '，B=' + v.brute +
        '。已采用较小值 ' + Math.min(v.fast, v.brute) + ' 作为结果。</div>';
    }
  }

  function render() {
    $('handCounter').textContent = handTotal() + ' / ' + need() + ' 张';
    document.querySelectorAll('#meldSeg button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.meld) === state.melds));
    });
    document.querySelectorAll('#inputTabs button').forEach(function (b) {
      var on = b.dataset.tab === state.activeTab;
      b.setAttribute('aria-pressed', String(on));
    });
    var tilesTab = $('tab-tiles'), trayTab = $('tab-tray');
    if (tilesTab) tilesTab.hidden = state.activeTab !== 'tiles';
    if (trayTab) trayTab.hidden = state.activeTab !== 'tray';
    renderTiles();
    renderTray();
    renderResult();
    renderVerify();
    document.querySelectorAll('[data-discard]').forEach(function (b) {
      b.addEventListener('click', function () { removeTile(Number(b.dataset.discard)); });
    });
    saveState();
  }

  buildTiles();
  loadState();

  document.querySelectorAll('#meldSeg button').forEach(function (b) {
    b.addEventListener('click', function () { setMelds(Number(b.dataset.meld)); });
  });
  document.querySelectorAll('#inputTabs button').forEach(function (b) {
    b.addEventListener('click', function () { state.activeTab = b.dataset.tab; render(); });
  });
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);
  if ($('handApply')) $('handApply').addEventListener('click', applyHandText);
  if ($('handDraw')) $('handDraw').addEventListener('click', applyDraw);
  if ($('handInput')) {
    $('handInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); applyHandText(); }
    });
  }

  render();
})();
