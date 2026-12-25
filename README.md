# 局域网视频素材管理与预览系统（lan-video-library）

一个可在内网部署的轻量素材库：浏览器访问，账号登录，按类目 / 品牌 / 状态 / 标签筛选检索，**悬停即播**、点开完整播放器，素材可直接读取本地硬盘 / 文件夹，也支持上传入库。复刻原素材站的核心使用体验。

## 功能

- **账号与权限**：管理员 / 普通用户；普通用户可浏览、上传、编辑元数据、批注和移入回收站；目录扫描、彻底删除、磁盘重命名、跨库移动、系统设置与账号管理仅管理员开放。修改密码、禁用或删除账号后旧令牌立即失效。
- **成片库 / 素材库**：顶部两个独立视图；按所在目录归属，不按文件类型。管理员可在详情页移动单个素材的所属库。
- **系统设置（管理员）**：右上角用户菜单 →「系统设置」，维护片库名称、目录、回收站保留期和数据库备份；保存目录后启动后台扫描。
- **数据安全**：每天自动备份 SQLite，保留最近 14 份，也可手动备份与下载；回收站可设 7/30/90 天或永久保留。
- **操作记录**：管理员可查看素材编辑、上传、删除、扫描、账号与系统设置变更，并按操作类型和关键词筛选。
- **素材入库两种方式**
  - 目录索引：扫描配置的硬盘 / 文件夹（可多目录），不复制原文件，元数据挂在相对路径上；
  - 上传入库：点「上传入库」网页选文件，字节流复制到当前视图对应的目标库目录（成片库→成片目录，素材库→素材目录），原文件保留在原处不删除。
- **列表预览**：视频与图片统一生成小封面并懒加载，鼠标悬停预览视频；列表标签批量查询，支持图片 / 音频 / 文档类型卡片。
- **详情播放器**：进度、静音、倍速、全屏、上一个/下一个；非浏览器兼容编码自动生成 H.264/AAC 预览副本，原始文件不变且下载仍取原件。
- **素材维护**：类目 / 品牌 / 状态 / 作者 / 备注 / 标签与时间戳批注；管理员改名会同步重命名磁盘文件，跨库移动会移动实际文件。
- **检索筛选**：类型、类目、品牌、状态、标签、关键词搜索；全局选项由管理员维护，状态显示与排序按账号保存。
- **后台任务**：目录扫描、元数据、封面和兼容预览异步执行，扫描期间页面仍可操作，前端可查看任务阶段。

## 技术栈

- 后端：Node.js 20+ / Express / better-sqlite3 / JWT + bcrypt
- 前端：Vue 3 / Vite / Vue Router / Element Plus
- 存储：SQLite 单文件（`data/library.sqlite`），素材本体留在原目录或上传目录
- 流媒体：HTTP Range 分片输出，支持拖动进度

## 目录结构

```
lan-video-library/
├── server/
│   ├── index.js            # 服务入口、静态托管、启动扫描
│   ├── config.js           # 环境配置加载
│   ├── db.js               # SQLite 表结构、初始管理员
│   ├── lib/
│   │   ├── auth.js         # JWT 签发与权限中间件
│   │   ├── scan.js         # 目录遍历 / 入库 / 元数据富化
│   │   ├── media.js         # ffprobe / ffmpeg 封面
│   │   ├── types.js         # 扩展名与类型判定
│   └── routes/
│       ├── auth.js         # 登录 / 改密
│       ├── accounts.js     # 账号管理（管理员）
│       └── materials.js    # 素材列表 / 详情 / 流 / 批注 / 上传
├── web/                    # Vue3 + Vite 前端
│   ├── src/views/          # 登录、素材库、账号管理、布局
│   ├── src/components/     # 素材卡片
│   └── src/api/           # axios 封装
├── scripts/prepare-runtime.ps1 # 首次运行自动下载便携 Node 运行时
├── scripts/prepare-ffmpeg.ps1  # 探测并按需下载便携 FFmpeg（ffmpeg/ffprobe）
├── runtime/node/           # 便携 Node 运行时（首次运行自动生成，已 gitignore）
├── runtime/ffmpeg/        # 便携 FFmpeg（首次运行自动生成，已 gitignore）
├── data/                   # 数据库 / 上传 / 封面 / 兼容预览 / 备份（已 gitignore）
├── tests/                  # 权限、数据安全、路径与真实转码测试
├── start.bat               # Windows 启动器（双击启动）
├── stop.bat                # Windows 停止脚本
├── install-autostart.bat   # 安装开机自启
├── uninstall-autostart.bat # 取消开机自启
├── .env.example            # 配置模板
└── package.json
```

## 本地启动

### 1. 安装依赖

> 双击 `start.bat` 首次运行会自动下载运行时并安装依赖，无需手动执行下面命令；这里仅用于开发模式。

```bash
npm install
cd web && npm install && cd ..
```

### 2. 配置

复制 `.env.example` 为 `.env`，按实际修改：

- `FINAL_ROOT`：成片库扫描目录，可填硬盘根或文件夹，多目录用 `;` 分隔；留空则不扫描成片目录（后台「目录设置」保存后会覆盖此项）。
- `RAW_ROOT`：素材库扫描目录，多目录用 `;` 分隔；未设置时兼容旧配置 `MEDIA_ROOT`（后台「目录设置」保存后会覆盖此项）。
- 每个库在页面上有独立的「重新扫描」按钮，只扫描本库配置的目录；已入库素材的所属库不会因重扫被改判。
- `PORT` / `HOST`：服务端口与监听地址，`0.0.0.0` 允许局域网访问。
- `FFMPEG_PATH` / `FFPROBE_PATH`：工具路径；留空则在系统 PATH 查找。
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`：首次启动写入的初始管理员。

### 3. 开发模式（前后端分离）

```bash
# 终端 1：后端 :8080
npm run dev:server

# 终端 2：前端 :5173（已代理 /api 到 8080）
npm run web
```

浏览器打开 `http://127.0.0.1:5173`。

### 4. 生产模式（单服务托管前端）

```bash
npm run build:web
npm start
```

- 本机：`http://127.0.0.1:8080`
- 局域网：`http://<本机IP>:8080`（启动日志会打印局域网 IP）

### 5. 日常重启与开机自启（Windows 部署机）

项目根目录自带启动脚本，部署后无需敲命令：

| 脚本 | 作用 |
| --- | --- |
| `start.bat` | **启动系统**。双击即可；首次运行自动装依赖、构建前端，之后直接拉起服务。启动后自动打开浏览器。 |
| `stop.bat` | **停止系统**。按端口 8080 结束服务进程。 |
| `install-autostart.bat` | **安装开机自启**：把启动器快捷方式放入系统启动文件夹，下次登录系统后最小化启动。 |
| `uninstall-autostart.bat` | **取消开机自启**：删除启动文件夹里的快捷方式。 |

**每次关机 / 重启后怎么做**：

1. 回到项目目录，双击 `start.bat`，等待出现访问地址即可；
2. 想停止服务：关闭黑色窗口，或双击 `stop.bat`；
3. 希望开机不用手动点：运行一次 `install-autostart.bat` 即可；改主意了运行 `uninstall-autostart.bat`。

注意事项：

- `start.bat` 首次运行会自动准备环境：下载便携 Node 运行时到 `runtime/node`、安装后端/前端依赖、构建前端；**只需联网一次**，之后可离线启动。运行时缺失时才回退到系统 PATH、常见安装目录或其他备用 Node。
- 目标电脑要求 Windows x64；无需手动安装 Node.js。依赖安装优先走国内镜像 `registry.npmmirror.com`。
- `start.bat` 的窗口关闭后服务就停止；自启项只在**用户登录后**拉起（未登录的后台状态不会运行）。
- 自启快捷方式记录的是脚本所在目录路径，移动项目文件夹后需要重新运行一次 `install-autostart.bat`。

### 6. 交付到其他电脑

**方式 A：轻量源码包（默认，仓库内容）**

仓库只含源码，不含运行时和依赖。把源码文件夹（或 Git 克隆）拷到目标 Windows x64 电脑后，双击 `start.bat`：首次联网自动下载 Node 运行时、装依赖、构建，完成后离线可用。

**方式 B：离线包（目标机不能联网时）**

先在一台能联网的电脑上双击 `start.bat` 把环境跑起来，让 `runtime/node/`、`node_modules/`、`web/dist/` 生成好，再把整个文件夹打包拷走。需要带上：

- `runtime/`：便携 Node 运行时与便携 FFmpeg（`runtime/node`、`runtime/ffmpeg`）；
- `node_modules/`、`web/node_modules/`：已安装的依赖（含原生数据库模块）；
- `web/dist/`：前端构建产物；
- `server/`、`web/src/`、`scripts/`、`*.bat`、`README.md`、`.env.example`；
- `data/`、`.env`：按需携带（含本机数据库、素材目录配置和初始账号）。

- 原生模块 `better-sqlite3` 按 Windows x64 + Node 22 编译；若目标是其他 CPU 架构或操作系统，需要在那台机器上重新执行 `npm install`。
- `runtime/`、`node_modules/`、`data/` 均已在 `.gitignore` 排除，不进 Git。

## 自动化检查

```bash
npm test                 # 后端权限、令牌、备份、扫描、回收站与真实转码测试（使用临时目录）
npm run lint:web         # 前端 ESLint
npm run build:web        # 按需组件与页面拆包构建
```

## 数据库备份与恢复

- 服务启动后按日期自动备份，之后每 6 小时检查；自动与手动备份合计保留最近 14 份，位于 `data/backups/`。
- 管理员可在「系统设置 → 数据库备份」立即备份或下载最新备份。
- 恢复时先双击 `stop.bat`，再执行 `node scripts/restore-backup.js <备份文件名>`。脚本会先保留当前数据库，再恢复指定备份，完成后重新运行 `start.bat`。

## 默认账号

首次启动自动创建：`admin / admin123`，登录后请在右上角「修改密码」更换。

### 忘记管理员密码

如果还有其他管理员，可在「账号管理」中重置密码。如果唯一的管理员忘记密码，在**项目所在电脑**上双击根目录的 `重置管理员密码.bat`，按提示选择管理员并输入两次新密码即可。工具不会显示或保存原密码，成功后旧登录令牌全部失效；无需先登录网页，服务运行中也可使用。

## 已验收（本机实测）

- 登录 / 退出 / 改密；管理员可新增、编辑、禁用、重置密码、删除账号（普通用户登录后看不到账号管理入口）。
- 目录扫描入库；视频/图片/音频/文档分类筛选生效。
- 扫描自动跳过回收站与系统目录（`360RecycleBin`、`$RECYCLE.BIN`、`System Volume Information`、`Program Files`、`node_modules` 及隐藏目录），避免损坏残留文件入库。
- 改目录后重新扫描会自动对账：清理已不在当前配置目录下的旧记录、按物理文件去除重复行，并按所在目录重新归属成片/素材库；图片卡片使用 320px 缩略图并懒加载，每页 60 条分页渲染。
- 卡片默认封面，鼠标悬停加载视频自动播放、移出回收；详情弹窗内完整播放器可拖动进度。
- 详情页维护状态/类目/品牌/作者/标签/备注并保存；提交批注；下载素材；视频走 HTTP Range 分片流，支持拖动。
- 局域网监听 `0.0.0.0`，同网段机器可通过 `http://<本机IP>:8080` 访问。

## 已知限制 / 后续可扩展

- 素材版本管理、批注回复、投放数据看板、达人 CRM、任务协作、下载记录与更细权限（编辑/访客）尚在路线图。
- 首次扫描后，元数据、封面和兼容预览由后台任务生成；目录很大时需要一些时间，期间卡片可先显示占位图。
- 视频与下载均通过 HTTP Range 分片输出；大文件上传中断后仍需重新上传，断点续传在后续路线图中。
- 剪映等剪辑软件未提供网页接口，本程序无法一键把素材送入其素材池；目前通过「复制路径 / 打开文件夹」辅助导入，且「打开文件夹」仅在后端所在电脑有效。要实现一键入草稿需另接剪映 MCP 连接器。
- `MEDIA_ROOT` 支持多个目录（分号分隔），同一相对路径在不同根目录下不会冲突。

## 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | 登录，返回 token |
| GET | `/api/auth/me` | 当前用户 |
| POST | `/api/auth/change-password` | 修改密码 |
| GET | `/api/materials` | 素材列表（`library=final/raw` 及类型/类目/品牌/状态/标签/关键词筛选、分页） |
| GET | `/api/materials/:id` | 详情（含批注、版本） |
| PUT | `/api/materials/:id` | 维护元数据与标签 |
| POST | `/api/materials/:id/comments` | 添加批注 |
| POST | `/api/materials/scan` | 启动后台扫描（管理员） |
| GET | `/api/materials/scan/status` | 查询后台扫描与预览任务阶段 |
| POST | `/api/materials/upload` | 上传入库 |
| GET | `/api/materials/stream/:id` | 原始视频 / 图片 / 音频分片输出 |
| GET | `/api/materials/preview/:id` | H.264/AAC 兼容预览分片输出 |
| POST | `/api/materials/:id/preview` | 重新生成兼容预览（管理员） |
| GET | `/api/materials/poster/:id` | 封面图 |
| GET | `/api/materials/:id/path` | 素材在后端电脑上的完整路径 |
| POST | `/api/materials/:id/open-folder` | 在资源管理器中定位该文件（仅后端本机） |
| GET/POST/PUT/DELETE | `/api/accounts/users...` | 账号管理（管理员） |
| GET | `/api/activity` | 操作记录（管理员） |
| GET/POST | `/api/settings/backups` | 查询或创建数据库备份（管理员） |

## 推送到 GitHub

- `data/`、`node_modules/`、`.env`、上传与封面目录均已在 `.gitignore` 排除，**仓库不含真实素材与密钥**。
- 克隆后需执行 `npm install`、`cd web && npm install`，并复制 `.env.example` 为 `.env` 配置素材目录。

## 后续可扩展（路线图）

- 素材版本管理、批注回复、多类型混库检索优化、断点续传与更进一步的增量索引
- 投放数据看板、达人 CRM、任务协作
- 下载记录、权限细化（编辑 / 访客）

## 许可证

本项目基于 [MIT License](LICENSE) 开源。
