/* 界面逻辑：手牌输入、状态管理、渲染 */
(function () {
  'use strict';

  var E = window.MahjongEngine;
  var NAMES = E.TILE_NAMES;

  var SUITS = [
    { key: 'man', start: 0, count: 9, label: '万' },
    { key: 'pin', start: 9, count: 9, label: '筒' },
    { key: 'sou', start: 18, count: 9, label: '条' },
    { key: 'honor', start: 27, count: 7, label: '字' }
  ];

  var state = {
    counts: new Array(34).fill(0),
    melds: 0,
    history: []
  };

  var STORE_KEY = 'mahjong-helper-state-v1';

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ counts: state.counts, melds: state.melds }));
    } catch (e) { /* 隐私模式或禁用存储时忽略 */ }
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (Array.isArray(data.counts) && data.counts.length === 34) {
        state.counts = data.counts.map(function (n) { return Math.max(0, Math.min(4, n | 0)); });
      }
      if (typeof data.melds === 'number' && data.melds >= 0 && data.melds <= 4) {
        state.melds = data.melds;
      }
    } catch (e) { /* 损坏的数据直接忽略 */ }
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

  function tileFaceHTML(t, cls) {
    var f = faceOf(t);
    if (f.honor) {
      return '<span class="' + (cls || '') + ' honor-char">' + f.honor + '</span>';
    }
    return '<span class="num ' + (cls || '') + '">' + f.num + '</span>' +
           '<span class="suit ' + (cls || '') + '">' + f.suit + '</span>';
  }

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

  function toggleTile(t) {
    if (state.counts[t] > 0) removeTile(t);
    else addTile(t);
  }

  function undo() {
    var h = state.history.pop();
    if (!h) return;
    if (h.type === 'add') state.counts[h.tile]--;
    else state.counts[h.tile]++;
    render();
  }

  function clearAll() {
    state.counts = new Array(34).fill(0);
    state.history = [];
    render();
  }

  function setMelds(n) {
    state.melds = n;
    // 副露变多时手牌上限变成 need()（等摸牌状态）；超出的牌从末尾移除
    while (handTotal() > need()) {
      for (var t = 33; t >= 0; t--) {
        if (state.counts[t] > 0) { state.counts[t]--; break; }
      }
    }
    render();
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
    return '<div class="wait-list">' + tiles.map(function (x) {
      return '<span class="wait-pill">' + NAMES[x.tile] + ' ×' + x.count + '</span>';
    }).join('') + '</div>';
  }

  function renderResult() {
    var box = $('result');
    var total = handTotal();
    var needN = need();

    if (total === 0) {
      box.innerHTML = '<div class="muted">先点上面的牌，把手里的牌输进来。</div>';
      return;
    }

    if (total !== needN && total !== needN + 1) {
      box.innerHTML = '<div class="warn-box">当前 ' + total + ' 张。' +
        state.melds + ' 组副露时，手牌应该是 ' + needN + ' 张（等摸牌）或 ' + (needN + 1) + ' 张（准备打牌）。</div>';
      return;
    }

    var sh = E.shantenAll(state.counts, state.melds);
    var is14 = total === needN + 1;
    var html = '<div class="result-head">';

    if (sh === -1) {
      html += '<div class="metric"><span class="k">状态</span><span class="v ok">已和牌</span></div>';
      html += '</div>';
      box.innerHTML = html;
      return;
    }

    html += '<div class="metric"><span class="k">向听</span><span class="v ' + (sh === 0 ? 'ok' : '') + '">' + sh + '</span></div>';

    if (!is14) {
      var u = E.ukeire(state.counts, state.melds, sh);
      html += '<div class="metric"><span class="k">进张</span><span class="v">' + u.total + '</span></div>';
      html += '<div class="metric"><span class="k">状态</span><span class="v" style="font-size:16px">' +
        (sh === 0 ? '听牌' : sh === 1 ? '听牌前一步' : '还差 ' + sh + ' 步') + '</span></div>';
      html += '</div>';
      if (sh === 0) {
        var w = E.waits(state.counts, state.melds);
        html += '<div class="muted" style="margin-top:4px">听这些牌：</div>' + pillList(w);
      } else {
        html += '<div class="muted" style="margin-top:4px">能推进手牌的有效牌：</div>' + pillList(u.tiles);
      }
    } else {
      var rec = E.recommend(state.counts, state.melds);
      html += '</div>';
      html += '<div class="muted" style="margin-bottom:4px">打哪张（从优到劣）：</div>';
      html += '<div class="discard-list">';
      rec.slice(0, 8).forEach(function (r, i) {
        var f = faceOf(r.tile);
        html += '<div class="discard-row' + (i === 0 ? ' best' : '') + '">';
        html += '<span class="d-left"><span class="mini suit-' + suitOf(r.tile) + '">' +
          (f.honor ? '<span class="honor-char">' + f.honor + '</span>' : '<span class="num">' + f.num + '</span><span class="suit">' + f.suit + '</span>') +
          '</span>打 ' + NAMES[r.tile] + (i === 0 ? '<span class="badge-rec">推荐</span>' : '') + '</span>';
        html += '<span class="d-right">' + r.sh + ' 向听 · 进张 ' + r.uke.total;
        if (r.sh === 0 && r.waits.length) {
          html += '<br>听 ' + r.waits.map(function (x) { return NAMES[x.tile] + '×' + x.count; }).join('、');
        }
        html += '</span></div>';
      });
      html += '</div>';
    }

    box.innerHTML = html;
  }

  function render() {
    $('handCounter').textContent = handTotal() + ' / ' + need() + ' 张';
    document.querySelectorAll('#meldSeg button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.meld) === state.melds));
    });
    renderTiles();
    renderTray();
    renderResult();
    saveState();
  }

  buildTiles();
  loadState();

  document.querySelectorAll('#meldSeg button').forEach(function (b) {
    b.addEventListener('click', function () { setMelds(Number(b.dataset.meld)); });
  });
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);

  render();
})();
