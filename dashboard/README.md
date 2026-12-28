# 运动总览

正式入口由项目根目录的 `index.html` 加载 `dashboard/main.tsx`。手机依次显示概览、轨迹、运动分布、最近活动、攀岩记录、跑步记录和运动趋势。桌面端分布与轨迹并排。月度显示全部分类，年度和全部时段将不超过 10 次的类别合并。攀岩分类和图标与原项目共用。

## 统计规则

- 佳明和高驰分别在自己的归档与实时数据中去重。活动 ID 或完整记录重复时只计一次。高驰不使用佳明的匹配规则。
- 佳明历史数据中，FIT 与活动摘要可能记录同一次运动。优先匹配名称、非零距离、平均心率和开始时间。距离不同时核对按顺序重合的 GPS 采样点，旧版游泳另核对运动名、心率和时间。每条记录最多配对一次。优先采用摘要并保留另一份独有的轨迹。仅存于构建产物的 `matchingTrack` 用于离线核实轨迹配对，只有两条记录都存在时才生效。
- 去重后，只有室外野攀的零爬升按 100 米计，零时长按 5 小时计，两项独立处理。详情标注估算项。室内攀岩、室内抱石及其他运动不受影响。原始记录不变。
- 使用支持直接运行 TypeScript 的 Node 版本运行 `node --test tests/climbing.test.mjs tests/activityRules.test.mjs`，验证分类、去重和估算。

## 构建和同步

在仓库根目录运行 `pnpm install --frozen-lockfile` 和 `pnpm check`。用 `pnpm dev` 启动本地页面。

- GitHub Pages 通过 `PATH_PREFIX=/running_page pnpm build` 构建。现有定时工作流更新公开活动归档后自动发布。页面只请求本站的文件。
- NAS 通过 `pnpm build:nas` 构建。部署到 `/garmin/` 时增量复制资源，最后替换首页，保留实时数据、摘要、独立用户目录和旧书签跳转。首页打开和每小时刷新时按数据源的起始日期合并 `garmin_recent.json`。源站暂时不可用时显示已有快照。
- 两端都由 `scripts/dashboardData.ts` 读取 `src/static/activities.json`，筛选页面所需字段，并按年份生成轨迹文件。生成文件只存在于构建目录。
- 旧的年报入口和汇总入口分别转到年度视图和历史统计。可在站点入口后加 `#galaxy` 直达轨迹图。

## 高驰 COROS

高驰与佳明共用组件和构建流程，数据互相独立。高驰默认展示最新年度，月度没有 GPS 的活动用运动标记显示。路跑、越野跑和室内跑各自统计，跑步记录汇总三类。

- GitHub Pages 先构建佳明首页，再运行 `PATH_PREFIX=/running_page/coros pnpm run build:coros`，将高驰放入 `dist/coros/`。两站随同一个 Pages 部署发布。
- NAS 运行 `pnpm run build:coros:nas`，只将 `dist/coros/` 的内容增量复制到 `/volume2/web/coros/`，最后替换首页。保留 NAS 维护的 `coros_recent.json` 和 `coros_summary.txt`。
- 高驰接口提供完整日历。NAS 每小时同步活动和轨迹，页面首次打开及此后每小时读取最新日历，失败时使用已有快照。GitHub 每小时通过 `run_page/public_coros_feed.py` 更新 `src/static/coros.json`，按活动 ID 保留已发布的轨迹与心率。
- 新轨迹由 NAS 按佳明的隐私设置裁去起终点附近及隐私区域内的坐标，再将轨迹包围盒中心移到原点。每条有轨迹的活动用 `route_format: "relative-v1"` 标记，用 `summary_polyline` 保存精度为 5 位小数的标准 polyline。GitHub 合并时校验编码、坐标范围和包围盒中心，纬度与经度均允许偏差一个编码单位。标记缺失、校验失败或没有 GPS 时仍保留活动，不新增轨迹。
