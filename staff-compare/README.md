# 五线谱渲染方案对比原型（不修改主页面）

目的：给老大直观对比两套大谱表渲染方案。**老大已拍板选方案 A（VexFlow）**，主页面 `../index.html` 已改用 VexFlow 渲染（VexFlow 本体已移到主项目 `../vendor/vexflow.js`）。本目录保留作对比参考；`hand-staff.js` 是旧手写实现的快照。

## 直接查看

双击 `index.html` 用 Chrome / Edge 打开即可（全部本地文件，离线可用，不需要服务器）。
页面同时展示 3 组和弦的 A/B 对比：

- `C E G A`（C6，高八度 C4/E4/G4/A4：C/E/G 同列，A 偏旁）
- `C D E`（连续二度：C/E 主列，D 偏旁）
- `Bb7#9`（跨谱表：Bb3 低音谱表 + D4 F4 Ab4 C#5 高音谱表，带 b/# 升降号）

- **方案 A**：VexFlow 5.12.0（本地 vendor：`../vendor/vexflow.js`，MIT，1,433,112 字节 ≈ 1.40 MB，内含 Bravura/Academico 字体数据）
- **方案 B**：现有手写 SVG（主列 + 错位列 + 单根共用符干），快照在 `hand-staff.js`（对应 `../index.html` v1.4.x）

## 截图与验收

- `screenshots/compare-1280.png`：桌面 1280 全页对比截图
- `screenshots/compare-390.png`：手机 390 全页对比截图
- `screenshots/compare-report.json`：验收脚本输出（含 VexFlow 内部 notehead x 调试数据与包统计）

运行无头验收（需要本机 Chrome + Node 22+）：
```bash
node staff-compare/verify-compare.mjs
```
本次结果：**10 / 10 通过**（页面无 JS 报错、VexFlow 5.12.0 本地加载、3 组 A/B 均完成渲染、手写符头数 4/3/5 + 各 1 根符干、VexFlow 自动二度错位与符干方向、手机 390 无横向溢出）。

## 关键实测数据

| 项目 | 方案 A · VexFlow 5.12.0 | 方案 B · 手写 SVG（当前） |
|---|---|---|
| 体积 | `../vendor/vexflow.js` 1,433,112 B（≈1.40 MB，含字体）；另可选 `vexflow-core.js` 641 KB（字体需另配） | 0 额外文件；主页面 `index.html` 全部内联约 77.7 KB，其中五线谱代码约 12 KB |
| 离线 | 已本地 vendor，无 CDN；随附 `../vendor/vexflow-LICENSE.txt` 与字体许可（`../vendor/licenses/`） | 原生单文件离线 |
| 视觉效果 | Bravura 音乐字体矢量字形，谱号/符头/升降号/括号/加线观感最接近正式出版乐谱 | 手写简化风格：谱号用系统音乐符号字体，符头/升降号自定义路径，紧凑并与当前深色 UI 一致 |
| 二度错位 | 内置 `displacementColumn` 自动处理：C D E → notehead x `[209.2, 231.3, 209.2]`（C/E 同列、D 偏右 +22px）；C E G A → `[209.2, 209.2, 209.2, 231.3]`（仅 A 偏旁） | 自写 `staffOffsets`：C4+D4 → [0,+12]；C4+D4+E4 → [0,+12,0]；C4+E4+G4+A4 → [0,0,0,+12]（与 VexFlow 规则一致） |
| 符干 | `autoStem` 自动方向（C D E / C E G A 均 stem up）；跨谱表和弦按谱表分别画符干（Bb7#9 低音一根、高音一根，符合钢琴谱） | 每个和弦一根笔直符干与主列对齐；跨谱表时是一根贯穿上下谱表的长符干（非标准钢琴写法，可改） |
| 加线/升降号 | 自动加线、自动按谱表放置临时升降号（需提前 addModifier 传入 #/b） | 自写加线/升降号错列逻辑，已覆盖重升/重降 |
| 后续维护 | 上游 MIT 活跃项目（v5.12.0，2026-12）；后续还原音、符尾、拍号、连音线等成本低；但引入第三方依赖与许可文件，需按 VexFlow API 定制 | 完全自控、无依赖、纯函数已有 94+ 项测试；但要做完整乐谱记谱（多声部/符尾/拍号/连线）成本高 |

## 初步建议（待老大拍板）

- 若希望观感更专业、后续可能加符尾/拍号/休止符/多小节 → 选 **A（VexFlow）**：1.4 MB 本地文件对离线静态页可以接受；按需可换 `vexflow-core.js`（641 KB）进一步减小体积，但字体要另行本地加载。
- ~~若坚持零依赖单文件 → 保留 B~~（未采用）。
- **最终决定：方案 A（VexFlow）**，主页面已接入；主页面只需与 `../vendor/` 目录一起部署，仍离线可用，无 npm/CDN。

## 文件

```
staff-compare/（VexFlow 本体已移到上级 ../vendor/）
├── index.html              # A/B 对比页（本地直接打开）
├── compare.js              # VexFlow 与手写 SVG 的同组渲染
├── hand-staff.js           # 现有手写 SVG 实现的独立快照（方案 B）
├── verify-compare.mjs      # 无头验收 + 全页截图脚本
└── screenshots/
    ├── compare-1280.png
    ├── compare-390.png
    └── compare-report.json
```
