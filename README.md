# TGPlus Local — Telegram Multi-Account Scraper, Sender & Inviter

<p align="left">
  <img src="https://img.shields.io/badge/Manifest-V3-2563eb?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Protocol-MTProto%20(GramJS)-2AABEE?style=flat-square" alt="MTProto" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20%C2%B7%20Zero%20Telemetry-059669?style=flat-square" alt="100% Local" />
  <img src="https://img.shields.io/badge/License-MIT-0f172a?style=flat-square" alt="MIT License" />
</p>

**TGPlus Local** 是一款基于 **Chrome Manifest V3 + React 18 + TypeScript + GramJS (MTProto)** 构建的**纯本地、开源无限制** Telegram 多账号管理、群成员采集、多账号轮询群发与批量邀请浏览器扩展。

所有会话密钥（`auth_key`）、API 凭证与任务记录 **100% 存储在用户本地浏览器中**，仅与 Telegram 官方 WebSocket 数据中心（`*.web.telegram.org`）直接通信，**零第三方服务器中转、零遥测日志上报**。

---

<img width="1101" height="872" alt="TGPlus Preview" src="https://github.com/user-attachments/assets/e278395c-7ac1-4b59-b36f-26bd040d4e94" />

> **⚠️⚠️⚠️活不起了，求老板打赏：USDT · TRC20 == `TPJSPviHoXFsPfnjzmTbAZxpJNYvkVGksR`⚠️⚠️⚠️**

```text
TPJSPviHoXFsPfnjzmTbAZxpJNYvkVGksR
```


## 核心特性 (Key Features)

- **🔐 纯前端 `.session` 协议号二进制解析**
  - 内置纯 TypeScript 实现的只读 SQLite3 B-Tree 解析器（[`src/utils/sqliteSessionParser.ts`](src/utils/sqliteSessionParser.ts)），无需上传任何远程服务器，直接在浏览器内存中解析 **Telethon `.session`**、**Pyrogram `.session`**、**GramJS `StringSession` (`.txt`)** 及 **`.json`** 协议号文件，自动映射浏览器端 WebSocket DC 域名并核验登录态。
- **👤 多账号管理与智能风控核验**
  - 支持全球国际区号检索、手机号验证码直登及 **两步验证 (2FA)** 密码登录；
  - 支持一键复制导出 `StringSession` 备份；
  - 支持通过官方 `@SpamBot` 自动检测账号受限状态与解封时间。
- **🔍 多模式群成员与链接采集**
  - **常规群成员采集**：支持公开群及私有群邀请链接（`t.me/+xxx` 自动进群），支持 24 小时 / 7 天活跃度筛选、过滤群管理员、提取公开手机号；当目标人数 > 4,000 且为万人超级群时，自动启用 `a-z0-9` 36 字符深度搜索突破官方单次 10,000 人接口返回上限；
  - **隐藏群成员采集（发言用户提取）**：针对开启“隐藏群成员列表”的群组，通过回溯扫描历史聊天记录提取所有活跃发言用户；
  - **关键词搜群链接 & GPS 附近采集**：支持自定义多组 Google Custom Search API Key 轮询检索 `t.me/` 群组/频道链接，以及 `contacts.GetLocated` 坐标检索；
  - 支持带 UTF-8 BOM 的 **CSV 导出**、一键复制及一键带入群发面板。
- **✉️ 多账号分组轮询群发 & ➕ 真实进群核验拉人**
  - 自动识别 `@username`、`+国际手机号`（自动临时导入联系人获取 `userId`）与 `t.me/群链接`；
  - **10 号一组取模轮询调度**，按并发账号数动态均摊随机等待间隔；
  - **分级防误杀 `PEER_FLOOD` 判定**：触发 `PEER_FLOOD` 时自动向 `@SpamBot` 核验真伪，区分单目标偶发软拦截与账号全局限流，连续 3 次软拦截自动停号保护；
  - **三重真实进群核验（MTProto Layer 181+）**：自动解析 `messages.InvitedUsers.missingInvitees` 隐私拦截名单，并结合 `channels.GetParticipant` 反查群成员表，精准识破隐私拒拉、原本已在群内与官方静默吞包（假成功）。
- **❐ 独立悬浮窗运行模式**
  - 一键弹出为独立桌面窗口运行长耗时任务，避免点击网页其他区域导致扩展弹窗关闭而中断进程；内置中/英文双语实时切换。

---

## 快速安装 (Installation)

### 方式一：直接加载编译包（普通用户）
1. 前往本仓库右侧的 **[Releases](../../releases)** 下载最新的 `TGPlus-Local-vX.Y.Z.zip` 并解压到固定目录；
2. 打开 Chrome 访问 `chrome://extensions/`（或 Edge 访问 `edge://extensions/`），开启右上角 **开发者模式 (Developer mode)**；
3. 点击左上角 **加载已解压的扩展程序 (Load unpacked)**，选中解压出来的 `TGPlus-Local` 文件夹；
4. 前往 Telegram 官方开发者后台 <https://my.telegram.org/apps> 免费创建应用获取你自己的 `api_id` 与 `api_hash`，在插件右上角 **「API 配置」** 中填入保存即可使用。

### 方式二：从源码本地构建（开发者）
环境要求：**Node.js >= 20.18**

```bash
# 1. 安装依赖
npm install

# 2. 运行本地会话解析与逻辑测试
npm test

# 3. 编译扩展到 dist/ 目录（可直接用 Chrome 加载 dist 文件夹）
npm run build

# 4. 一键生成分发压缩包与签名 CRX3 安装包（输出至 release/ 目录）
npm run pack
```

执行 `npm run pack` 后将在 `release/` 目录下生成三个文件：
- `TGPlus-Local-v1.0.0.zip`：带安装指南的本地解压加载包
- `TGPlus-Store-Upload-v1.0.0.zip`：可直接上传至 Chrome Web Store / Edge Add-ons 后台的商店审核包
- `TGPlus-Local-v1.0.0.crx`：RSA-2048 数字签名的标准 CRX3 扩展包（适用于指纹浏览器批量部署；私钥仅生成在本地 `scripts/.crx-key.pem` 并已被 Git 忽略）

---

## 目录结构 (Project Structure)

```text
├── .github/workflows/       # GitHub Actions 自动测试、构建与 Release 发布流水线
├── public/
│   ├── _locales/            # Chrome 扩展多语言元数据 (zh_CN / en)
│   ├── icons/               # 扩展图标 (48x48 / 128x128)
│   └── manifest.json        # Manifest V3 配置文件
├── scripts/
│   └── pack.mjs             # 纯 Node.js 零依赖 ZIP / CRX3 签名打包脚本
├── src/
│   ├── components/          # React UI 组件（账号管理、采集、群发、拉人、终端看板、矢量图标）
│   ├── data/                # 全球国家/地区电话区号字典
│   ├── services/
│   │   └── telegramService.ts   # MTProto 核心业务与风控调度引擎
│   ├── utils/
│   │   ├── sqliteSessionParser.ts # 纯前端 SQLite3 .session / StringSession 解析器
│   │   └── storage.ts           # chrome.storage.local 封装与缓存清理
│   ├── App.tsx              # 主布局与任务状态管理
│   ├── background.ts        # MV3 Service Worker（独立窗口管理）
│   ├── i18n.ts              # 中英双语词典与 Telegram RPC 错误码翻译表
│   └── styles.css           # 全局样式系统
├── tests/
│   └── sqliteSession.test.ts    # SQLite .session 与会话编解码自动化测试
└── vite.config.ts           # Vite + Node Polyfills 构建配置
```

---

## 免责声明 (Disclaimer)

本项目仅作为浏览器端纯本地 MTProto 协议通信与前端二进制解析的技术学习与个人效率工具开源分享。请严格遵守 [Telegram Terms of Service](https://telegram.org/tos) 及相关法律法规，切勿用于发送垃圾广告或骚扰信息；因不当高频操作导致的账号受限或封禁风险由使用者自行承担。

## License

[MIT License](LICENSE)
