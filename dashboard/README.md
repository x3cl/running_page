# 运动总览

正式入口由项目根目录的 `index.html` 加载 `dashboard/main.tsx`。手机依次显示概览、轨迹、运动分布、最近活动、攀岩记录、跑步记录和运动趋势。桌面端分布与轨迹并排。月度显示全部分类，年度和全部时段将不超过 10 次的类别合并。攀岩分类和图标与原项目共用。

## 构建和同步

在仓库根目录运行 `pnpm install --frozen-lockfile` 和 `pnpm check`。用 `pnpm dev` 启动本地页面。

- GitHub Pages 通过 `PATH_PREFIX=/running_page pnpm build` 构建。现有定时工作流更新公开活动归档后自动发布。页面只请求本站的文件。
- NAS 通过 `pnpm build:nas` 构建。部署到 `/garmin/` 时增量复制资源，最后替换首页，保留实时数据、摘要、独立用户目录和旧书签跳转。首页打开和每小时刷新时按数据源的起始日期合并 `garmin_recent.json`。源站暂时不可用时显示已有快照。
- 两端都由 `scripts/dashboardData.ts` 读取 `src/static/activities.json`，筛选页面所需字段，并按年份生成轨迹文件。生成文件只存在于构建目录。
- 旧的年报入口和汇总入口分别转到年度视图和历史统计。可在站点入口后加 `#galaxy` 直达轨迹图。
