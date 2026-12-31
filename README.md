# 麻将算牌助手

输入手牌，实时计算 **向听数**、**听牌张数** 与 **舍牌建议**。纯前端静态网页，无需后端、无需登录，可离线使用。

## 功能

- 整手文本批量输入（`123456789万123筒5筒`），也可逐张摸牌
- 点牌输入手牌，最多 4 张；可撤销、可清空
- 支持 0–4 组副露（碰 / 杠 / 吃），自动调整手牌张数
- 13 张显示向听数、进张与有效牌
- 14 张列出每张舍牌后的向听、进张与危险度，排第一的标「推荐」
- 听牌时直接列出所有和牌张及剩余枚数
- **交叉验证**：回溯法 + 枚举法两套独立算法对比结果，不一致会标红
- **危险度分析**：根据牌河评估每张牌的放铳危险度
- 推荐条目可点击直接打出
- 支持标准型（4 面子 + 1 将）、七对、十三幺
- 响应式布局，竖屏单列 / 横屏双列 / 超宽三列，手机、平板、电脑都能用；支持安装为 PWA

## 本地运行

纯静态文件，直接双击 `index.html` 即可。或者起一个本地服务：

```bash
python3 -m http.server 8080
# 然后打开 http://localhost:8080
```

## 部署到 GitHub Pages

### 方法一：网页上传（最简单）

1. 在 GitHub 新建一个仓库，例如 `mahjong-helper`
2. 进入仓库 → **Add file → Upload files**
3. 把本目录下的 `index.html`、`styles.css`、`engine.js`、`app.js`、`manifest.webmanifest`、`icon.svg`、`sw.js` 全部拖进去，提交
4. 进入 **Settings → Pages**
5. **Source** 选 `Deploy from a branch`，Branch 选 `main`，目录选 `/ (root)`，点 Save
6. 等一两分钟，访问 `https://<你的用户名>.github.io/mahjong-helper/`

### 方法二：命令行

```bash
git init
git add .
git commit -m "feat: mahjong helper"
git branch -M main
git remote add origin https://github.com/<用户名>/mahjong-helper.git
git push -u origin main
```

然后同样到 **Settings → Pages** 把 Branch 设为 `main`、目录 `/ (root)`。

### 方法三：Actions（可选）

仓库已附带 `.github/workflows/pages.yml`，只要在 **Settings → Pages → Source** 里选 `GitHub Actions`，之后每次 push 到 `main` 会自动发布。

## 布局适配

- 竖屏手机：单列，从上到下输入 → 分析 → 交叉验证
- 横屏手机 / 小平板：左右两列，左输入右分析，高度压缩以适配横握
- 超宽横屏 / 桌面：三列，左输入、中结果、右交叉验证
- `manifest.webmanifest` 中 `orientation: any`，安装后也能横屏

## 文件结构

```
.
├── index.html              # 页面结构
├── styles.css              # 样式（含深色模式）
├── engine.js               # 算牌核心（向听、进张、听牌、舍牌推荐）
├── app.js                  # 界面与状态管理
├── sw.js                   # Service Worker，离线缓存
├── manifest.webmanifest    # PWA 配置
├── icon.svg                # 图标
├── README.md
└── .github/workflows/pages.yml
```

## 算法口径

- **向听数**：标准型 = `8 - 2×面子 - 搭子 - 雀头`，取所有拆解方式的最小值；同时与七对、十三幺取最小
- **交叉验证**：同一手牌分别用回溯拆解（`stdShanten`）和枚举拆解（`stdShantenBrute`）计算，结果一致才会标 ✓
- **进张**：遍历 34 种牌，模拟摸入后看向听是否下降；剩张数按 `4 - 手牌中已有` 计算
- **舍牌建议**：14 张时逐张试打，按「向听最低、进张最多、危险度最低」综合评分排序
- **危险度**：字牌 9、中张 8、2/8 为 7、幺九 6，被对手打过的牌每张减 2，钳制在 1–10
- 不计算番数、役种、宝牌；做的是「手牌效率 + 放铳风险」这一件事

## License

MIT
