/* 麻将算牌核心：向听数、进张、听牌、舍牌推荐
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

  /* 标准型向听数。fixed 为已副露组数（每组相当于一个面子）。 */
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

  /* 七对向听。四张相同按两对算（大众/国标常见口径）。 */
  function sevenPairsShanten(counts) {
    var pairs = 0, kinds = 0;
    for (var i = 0; i < 34; i++) {
      if (counts[i] > 0) kinds++;
      pairs += Math.floor(counts[i] / 2);
    }
    return 6 - pairs + Math.max(0, 7 - kinds);
  }

  /* 十三幺向听。 */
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

  /* 有效牌：摸到后向听数下降的牌。count 为剩余枚数（仅按手牌扣减）。 */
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

  /* 听牌：摸到即和牌的牌。 */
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

  /* 14 张（或 13-3*fixed+1 张）时的舍牌建议。
   * 每项：{ tile, sh, uke:{tiles,total}, waits }。按向听升序、进张降序。
   * 已打出的那张会从进张里扣掉 1 枚。 */
  function recommend(counts, fixed) {
    var out = [];
    for (var t = 0; t < 34; t++) {
      if (counts[t] === 0) continue;
      counts[t]--;
      var sh = shantenAll(counts, fixed);
      var u = sh === -1 ? { tiles: [], total: 0 } : ukeire(counts, fixed, sh);
      if (sh === -1) {
        u = { tiles: [], total: 0 };
      } else {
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

  function tileName(t) { return TILE_NAMES[t]; }

  global.MahjongEngine = {
    TILE_NAMES: TILE_NAMES,
    countsFromTiles: countsFromTiles,
    stdShanten: stdShanten,
    sevenPairsShanten: sevenPairsShanten,
    kokushiShanten: kokushiShanten,
    shantenAll: shantenAll,
    ukeire: ukeire,
    waits: waits,
    recommend: recommend,
    tileName: tileName
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.MahjongEngine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
