<div align="center">

<img src="logo-display.svg" width="104" alt="星启课表 Logo">

# 星启课表 Web

**BetterTimetable Web · 让课表不再受设备限制。**

面向 iPhone 和 iPad 用户的轻量在线课表工具。<br>
在浏览器中导入、查看、保存课表，无需下载安装包，也无需注册账号。

![Beta](https://img.shields.io/badge/Version-0.1.0_Beta-2C6BE4?style=flat-square)
![Platform](https://img.shields.io/badge/Platform-iOS%20%7C%20Web-171717?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-Local%20First-2C6BE4?style=flat-square)
[![License](https://img.shields.io/badge/License-MITNC--1.0-64748B?style=flat-square)](LICENSE)

[星启课表官网](https://bettertimetable.top) · [Android 版](https://github.com/Leiou1939/BetterTimetable) · [问题反馈](https://github.com/Leiou1939/BetterTimetable-Web/issues)

</div>

> **0.1.0 Beta · 当前处于测试阶段。** 优先完善 iOS 设备上的课表导入、查看、滑动翻周、本地保存和主屏幕安装体验，正式在线入口将在验证通过后公布。

## 为什么选择 Web 版？

延续星启课表轻量、纯粹、无广告的产品理念，Web 版以浏览器为载体，优先服务 iOS 用户，同时兼容其他现代浏览器。

| 本地优先 | 无需安装 | 离线查看 |
| :---: | :---: | :---: |
| 课表由浏览器解析、保存在本机 | 通过 Safari 打开网页，即可使用 | 首次成功缓存后，可离线打开页面并查看已保存课表 |

## 核心功能

| 功能 | Beta 阶段能力 |
| :--- | :--- |
| **课表导入** | 优先支持沈阳师范大学、沈阳航空航天大学的文字层 PDF 课表（实验性）；JSON 用于备份与恢复，ICS 用于 Android 迁移。 |
| **周课表** | 课程自动配色、切换周次、返回当前周、查看日期及课程时间。 |
| **课程详情** | 查看教师、教室、周次、节次等文件中包含的信息，单独列出无固定节次的课程。 |
| **本地保存** | 使用 localStorage 与 IndexedDB 双重保存；支持持久存储申请、JSON 文件备份及恢复。 |
| **学期配置** | 调整开学第一周的星期一及学期总周数，逐节设置上下课时间。 |
| **主屏幕入口** | 支持网页应用清单及 Service Worker，可按浏览器能力添加到主屏幕。 |

## 快速开始

### 在 iPhone 上使用

1. 用 Safari 打开已部署的星启课表 Web 页面。
2. 在学校教务系统导出文字层 PDF，保存到 iPhone「文件」App。
3. 点击「导入课表」，选择高校与 PDF 文件。浏览器本地解析并展示课程清单。
4. 核对原文件、确认开学第一周的星期一和学期总周数后导入。PDF 使用默认的 11 节作息时间，可在「设置 → 作息」逐节修改或恢复默认值。请按学校实际作息调整。

### PDF 高校适配

| 高校 | 文件格式 | 阶段 |
| :--- | :--- | :--- |
| 沈阳师范大学 | 原始文字层 PDF | 实验性，已验证一份真实教务 PDF，待 iOS 真机验证 |
| 沈阳航空航天大学 | 原始文字层 PDF | 实验性，共用解析方案，待真实课表与 iOS 验证 |

PDF 解析在设备本地完成，支持常见文字层、Flate 压缩、Unicode 字体映射、旋转横版、跨页课表及单双周。无固定节次的其他课程单独列出；若原文件将课程名与教师连写且无法可靠分隔，则保留原文并提醒核对。暂不支持扫描件、加密 PDF、对象流和其他教务版式。导入限制 12 MB，解析失败不会覆盖当前课表。

### 从 Android 版迁移课表（可选）

在 [星启课表 Android 版](https://github.com/Leiou1939/BetterTimetable) 中导出日历文件（`.ics`），通过隔空投送（若发送设备支持）、聊天文件传输或其他文件共享方式传给 iOS 设备，再在 Web 版中导入。

| 文件类型 | 支持情况 |
| :--- | :--- |
| 星启课表 JSON（`.json`，schemaVersion 1） | 支持，亦用于 Web 版备份与恢复 |
| 星启课表 Android 版导出的专用 ICS（`.ics`） | 支持，Beta 阶段需验证兼容性 |
| 普通第三方日历 ICS | 暂不支持 |
| 两校教务原始文字层 PDF | 实验性支持 |
| XLS、DOCX、其他版式 PDF 及扫描件 | 暂不支持 |

**ICS 导入注意事项：** Android 版日历导出可能只包含导出日期之后的课程（最多 800 条事件），不包含无固定节次的课程。Web 版根据事件还原节次、周次及上课时间，并尝试推断学期设置。因此迁移后请核对课表完整性，学期总周数可手动设置。JSON 备份可保留更完整的课程字段。

### 添加到 iPhone 主屏幕

在 Safari 中打开通过 HTTPS 部署的页面，导入课表后将收到一次主屏幕安装引导，也可随时点击「添加到主屏幕」查看步骤。使用 Safari 的分享菜单选择「添加到主屏幕」，如有「作为 Web App 打开」则开启，再点击添加。该步骤必须由用户手动完成；支持原生安装提示的浏览器可通过安装按钮请求系统确认。独立主屏幕模式若未继承浏览器中的课表，可通过 JSON 备份迁移。

## 隐私与数据

- 课表文件在设备端读取、解析，不需要上传至服务器。
- 不使用用户账号、云端数据库、第三方 CDN 或访问统计脚本。
- 浏览器只需下载页面及静态资源，日常课程处理无需后端计算服务。
- 静态网页缓存与课表存储独立。设置中可清理网页缓存而不删除课表，若离线资源已清除，需要联网重新加载。浏览器的持久存储授权可减少自动清理风险，但清除全部网站数据、无痕浏览或更换设备仍可能丢失课表；可将 JSON 备份保存在「文件」中并恢复。
- 离线访问依赖浏览器支持、HTTPS（或本地开发环境）与首次成功缓存，不保证浏览器永久保存数据。

## 开发进度

- [x] 基础周课表与课程详情
- [x] 兼容格式 JSON / 专用 ICS 导入
- [x] 两校 PDF 解析初版及导入预览（合成测试）
- [x] 沈阳师范大学旋转横版、跨页和无固定节次课程样本验证
- [x] 本地存储及 JSON 备份
- [x] 响应式布局与基础 PWA 支持
- [x] 修复网页、数据模型和清单的中文编码异常
- [ ] 真实高校 PDF 样本回归与真机 Safari 测试
- [ ] 独立的课程编辑功能
- [ ] 更多高校 PDF、XLS / DOCX 解析
- [ ] 系统日历同步与课程提醒（待评估可行性）

PDF 导入已通过人工构造的无个人信息测试样本及一份沈阳师范大学真实教务文件验证，样本不公开。尚未验证沈阳航空航天大学真实教务文件和 iOS Safari 真机。后续功能以实际测试进度为准。

## 开发与部署

<details>
<summary>展开开发指南</summary>

### 技术栈

原生 HTML、CSS 与 JavaScript，无前端框架、无需安装第三方运行依赖。

### 本地运行

需要 Node.js 18+。克隆仓库后，在项目目录执行：

```bash
git clone https://github.com/Leiou1939/BetterTimetable-Web.git
cd BetterTimetable-Web
npm start
```

打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。

也可以直接打开 `index.html` 体验基础界面，但需使用本地服务器或 HTTPS 才能完整测试 Service Worker。

### 测试

```bash
npm test
```

### 项目结构

| 文件 | 职责 |
| :--- | :--- |
| `index.html`、`style.css` | 页面结构与响应式界面 |
| `model.js` | 课表数据模型、格式解析与布局计算 |
| `pdf.js` | 浏览器本地 PDF 文字提取、字体解码和课程识别 |
| `app.js` | 导入、交互、设置和本地存储 |
| `manifest.webmanifest` | 网页应用清单 |
| `sw.js` | 静态资源离线缓存 |
| `logo.webp`、`logo-display.svg`、`logo-*.png` | 官方原始 Logo、透明圆角展示资源及主屏幕图标 |
| `serve.js`、`tests/` | 本地开发服务器及测试 |

### 静态部署

将 `index.html`、`style.css`、`model.js`、`pdf.js`、`app.js`、`logo.webp`、`logo-display.svg`、`logo-180.png`、`logo-192.png`、`logo-512.png`、`manifest.webmanifest`、`sw.js` 放在同一静态网站目录，通过 HTTPS 提供访问即可使用。无需部署 Node.js 后端或数据库。

测试环境与正式环境应独立，验证通过后再发布到正式站点。不同域名的浏览器本地课表不会自动共享，请通过 JSON 备份迁移。

</details>

## 反馈与贡献

欢迎在 [Issues](https://github.com/Leiou1939/BetterTimetable-Web/issues) 提交问题或建议。请注明设备型号、系统和浏览器版本、操作步骤，并在涉及课表文件时提供脱敏样本。

## 许可证

本项目采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)，具体使用、修改、发布等授权条件以许可证原文为准。官方 Logo 沿用星启课表 Android 版的正式资源。

<div align="center">

**星启课表 · BetterTimetable**

让每一节课，都井然有序。

</div>
