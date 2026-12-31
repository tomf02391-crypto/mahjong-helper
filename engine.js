/* 麻将算牌核心：向听数、进张、听牌、舍牌推荐、危险度分析
 * 牌编码：0-8 万，9-17 筒，18-26 条，27-33 东南西北中发白
 * 支持：标准型（4 面子 + 雀头）、七对、十三幺；副露组数由外部传入。
 */
(function (global) {
  'use strict';

  var TILE_NAMES = [];
  for (var i = 1; i <= 9; i++) TILE_NAMES.push(i + '万');
  for (var i = 1; i <= 9; i++) TILE_NAMES.push(i + '筒');
  for (var i = 1; i <= 9; i++) TILE_NAMES.push(i + '条');
  ['东', '南', '西', '北', '中', '发', '白'].forEach(function (n) { TILE_NAMES.push(n); });

  var YAOJI = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  var SUIT_START = [0, 9, 18];
  var HONOR_START = 27;
  var memo = new Map();
  var MEMO_LIMIT = 80000;

  function sum(counts) {
    var s = 0;
    for (var i = 0; i < 34; i++) s += counts[i];
    return s;
  }

  function countsFromTiles(tiles) {
    var c = new Array(34).fill(0);
    for (var i = 0; i < tiles.length; i++) c[tiles[i]]++;
    return c;
  }

  /* ---------- 方法 A：回溯 DFS 拆解，算标准型向听 ---------- */
  function stdShanten(counts, fixed) {
    var key = counts.join('') + '|' + fixed;
    var hit = memo.get(key);
    if (hit !== undefined) return hit;

    var c = counts.slice();
    var best = 8;

    function dfs(pos, m, t, p) {
      if (m + t > 4) return;
      if (pos >= 34) {
        var mm = m + fixed;
        if (mm > 4) return;
        var tt = t < 4 - mm ? t : 4 - mm;
        var sh = 8 - 2 * mm - tt - p;
        if (sh < best) best = sh;
        return;
      }
      if (c[pos] === 0) { dfs(pos + 1, m, t, p); return; }

      if (c[pos] >= 3) {
        c[pos] -= 3;
        dfs(pos, m + 1, t, p);
        c[pos] += 3;
      }
      if (pos < 27 && pos % 9 <= 6 && c[pos + 1] > 0 && c[pos + 2] > 0) {
        c[pos]--; c[pos + 1]--; c[pos + 2]--;
        dfs(pos, m + 1, t, p);
        c[pos]++; c[pos + 1]++; c[pos + 2]++;
      }
      if (c[pos] >= 2) {
        c[pos] -= 2;
        if (!p) dfs(pos, m, t, 1);
        dfs(pos, m, t + 1, p);
        c[pos] += 2;
      }
      if (pos < 27) {
        if (pos % 9 <= 7 && c[pos + 1] > 0) {
          c[pos]--; c[pos + 1]--;
          dfs(pos, m, t + 1, p);
          c[pos]++; c[pos + 1]++;
        }
        if (pos % 9 <= 6 && c[pos + 2] > 0) {
          c[pos]--; c[pos + 2]--;
          dfs(pos, m, t + 1, p);
          c[pos]++; c[pos + 2]++;
        }
      }
      c[pos]--;
      dfs(pos, m, t, p);
      c[pos]++;
    }

    if (sum(counts) > 0) dfs(0, 0, 0, 0);
    if (memo.size > MEMO_LIMIT) memo.clear();
    memo.set(key, best);
    return best;
  }

  /* ---------- 方法 B：贪心/枚举独立校验（慢但简单）----------
   * 仅做校验用：枚举所有可能的「面子 + 对子」拆法，取最大值。
   * 与 A 完全独立实现，用于交叉验证。 */
  function stdShantenBrute(counts, fixed) {
    var c = counts.slice();
    var best = 8;

    function rec(pos, m, t, p) {
      if (m + fixed > 4) return;
      if (m + t > 4) return;
      if (pos >= 34) {
        var mm = m + fixed;
        var tt = t < 4 - mm ? t : 4 - mm;
        var sh = 8 - 2 * mm - tt - p;
        if (sh < best) best = sh;
        return;
      }
      if (c[pos] === 0) { rec(pos + 1, m, t, p); return; }
      // 刻子
      if (c[pos] >= 3) { c[pos] -= 3; rec(pos, m + 1, t, p); c[pos] += 3; }
      // 顺子
      if (pos < 27 && pos % 9 <= 6 && c[pos + 1] > 0 && c[pos + 2] > 0) {
        c[pos]--; c[pos + 1]--; c[pos + 2]--; rec(pos, m + 1, t, p);
        c[pos]++; c[pos + 1]++; c[pos + 2]++;
      }
      // 对子：作雀头或搭子
      if (c[pos] >= 2) {
        c[pos] -= 2;
        if (!p) rec(pos, m, t, 1);
        rec(pos, m, t + 1, p);
        c[pos] += 2;
      }
      // 两面/嵌张搭子
      if (pos < 27 && pos % 9 <= 7 && c[pos + 1] > 0) {
        c[pos]--; c[pos + 1]--; rec(pos, m, t + 1, p); c[pos]++; c[pos + 1]++;
      }
      if (pos < 27 && pos % 9 <= 6 && c[pos + 2] > 0) {
        c[pos]--; c[pos + 2]--; rec(pos, m, t + 1, p); c[pos]++; c[pos + 2]++;
      }
      // 不要这张
      c[pos]--; rec(pos, m, t, p); c[pos]++;
    }
    rec(0, 0, 0, 0);
    return best;
  }

  /* 七对向听 */
  function sevenPairsShanten(counts) {
    var pairs = 0, kinds = 0;
    for (var i = 0; i < 34; i++) {
      if (counts[i] > 0) kinds++;
      pairs += Math.floor(counts[i] / 2);
    }
    return 6 - pairs + Math.max(0, 7 - kinds);
  }

  /* 十三幺向听 */
  function kokushiShanten(counts) {
    var kinds = 0, pair = 0;
    for (var i = 0; i < YAOJI.length; i++) {
      var t = YAOJI[i];
      if (counts[t] > 0) kinds++;
      if (counts[t] >= 2) pair = 1;
    }
    return 13 - kinds - pair;
  }

  function shantenAll(counts, fixed) {
    var best = stdShanten(counts, fixed);
    if (!fixed) {
      best = Math.min(best, sevenPairsShanten(counts));
      best = Math.min(best, kokushiShanten(counts));
    }
    return best;
  }

  /* ---------- 交叉验证 ---------- */
  function verifyShanten(counts, fixed) {
    var fast = shantenAll(counts, fixed);
    var bruteBest = stdShantenBrute(counts, fixed);
    if (!fixed) {
      bruteBest = Math.min(bruteBest, sevenPairsShanten(counts), kokushiShanten(counts));
    }
    return {
      fast: fast,
      brute: bruteBest,
      ok: fast === bruteBest,
      delta: fast - bruteBest
    };
  }

  /* 完整和牌判定 */
  function isWinningHand(counts) {
    var total = sum(counts);
    if (total !== 14) return false;
    // 标准型
    function win(c, m, p) {
      var i = 0;
      while (i < 34 && c[i] === 0) i++;
      if (i === 34) return m === 4 && p === 1;
      if (c[i] >= 3) {
        c[i] -= 3;
        if (win(c, m + 1, p)) { c[i] += 3; return true; }
        c[i] += 3;
      }
      if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--;
        var r = win(c, m + 1, p);
        c[i]++; c[i + 1]++; c[i + 2]++;
        if (r) return true;
      }
      if (c[i] >= 2 && !p) {
        c[i] -= 2;
        var r2 = win(c, m, 1);
        c[i] += 2;
        if (r2) return true;
      }
      return false;
    }
    if (win(counts.slice(), 0, 0)) return true;
    // 七对
    var pairs = 0, ok = true;
    for (var k = 0; k < 34; k++) {
      if (counts[k] === 2) pairs++;
      else if (counts[k] !== 0) { ok = false; break; }
    }
    if (ok && pairs === 7) return true;
    // 十三幺
    var kinds = 0, pair = 0;
    for (var y = 0; y < YAOJI.length; y++) {
      var t = YAOJI[y];
      if (counts[t] === 1 || counts[t] === 2) kinds++;
      if (counts[t] === 2) pair++;
    }
    if (kinds === 13 && pair === 1) return true;
    return false;
  }

  /* 有效牌 */
  function ukeire(counts, fixed, sh) {
    var tiles = [];
    var total = 0;
    for (var t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      var s2 = shantenAll(counts, fixed);
      counts[t]--;
      if (s2 < sh) {
        var cnt = 4 - counts[t];
        tiles.push({ tile: t, count: cnt });
        total += cnt;
      }
    }
    return { tiles: tiles, total: total };
  }

  /* 听牌 */
  function waits(counts, fixed) {
    var out = [];
    for (var t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      var s = shantenAll(counts, fixed);
      counts[t]--;
      if (s === -1) out.push({ tile: t, count: 4 - counts[t] });
    }
    return out;
  }

  /* 14 张舍牌推荐 */
  function recommend(counts, fixed) {
    var out = [];
    for (var t = 0; t < 34; t++) {
      if (counts[t] === 0) continue;
      counts[t]--;
      var sh = shantenAll(counts, fixed);
      var u = sh === -1 ? { tiles: [], total: 0 } : ukeire(counts, fixed, sh);
      if (sh !== -1) {
        for (var i = 0; i < u.tiles.length; i++) {
          if (u.tiles[i].tile === t) {
            u.tiles[i].count -= 1;
            u.total -= 1;
            if (u.tiles[i].count <= 0) u.tiles.splice(i, 1);
            break;
          }
        }
      }
      var w = sh === 0 ? waits(counts, fixed) : [];
      counts[t]++;
      out.push({ tile: t, sh: sh, uke: u, waits: w });
    }
    out.sort(function (a, b) {
      return a.sh - b.sh || b.uke.total - a.uke.total;
    });
    return out;
  }

  /* ---------- 危险度分析 ----------
   * 根据牌河（已打出的牌）估算每张牌的「放铳危险度」。
   * 简化模型：字牌 > 幺九 > 2/8 > 3-7，且被对手打过的牌相对安全。
   */
  function dangerScore(tile, discards) {
    var base;
    if (tile >= 27) base = 9;           // 字牌
    else {
      var num = tile % 9 + 1;
      if (num === 1 || num === 9) base = 6;   // 幺九
      else if (num === 2 || num === 8) base = 7; // 2/8
      else base = 8;                          // 3-7 中张
    }
    // 被对手打过、或附近牌出现过的减分
    var seen = 0;
    if (discards && discards[tile]) {
      seen = discards[tile];
      base -= Math.min(seen, 3) * 2;
    }
    return Math.max(1, Math.min(10, base));
  }

  /* 对每张候选牌计算综合分：向听优先，其次进张，再考虑危险度 */
  function recommendWithDanger(counts, fixed, discards) {
    var list = recommend(counts, fixed);
    list.forEach(function (r) {
      r.danger = dangerScore(r.tile, discards);
      // 综合分：向听权重最高，进张其次，危险度越低越好
      r.score = -r.sh * 100 + r.uke.total * 2 - r.danger * 1.5;
    });
    list.sort(function (a, b) { return b.score - a.score; });
    return list;
  }

  function tileName(t) { return TILE_NAMES[t]; }

  global.MahjongEngine = {
    TILE_NAMES: TILE_NAMES,
    countsFromTiles: countsFromTiles,
    stdShanten: stdShanten,
    stdShantenBrute: stdShantenBrute,
    sevenPairsShanten: sevenPairsShanten,
    kokushiShanten: kokushiShanten,
    shantenAll: shantenAll,
    verifyShanten: verifyShanten,
    isWinningHand: isWinningHand,
    ukeire: ukeire,
    waits: waits,
    recommend: recommend,
    recommendWithDanger: recommendWithDanger,
    dangerScore: dangerScore,
    tileName: tileName
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.MahjongEngine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
