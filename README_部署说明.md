# 115 电影大包查询 — 数据注入版

> 访问地址：**https://liyucs-liyucs.github.io/query-movie-in-115-big-pack-inject/**
> 仓库：https://github.com/liyucs-liyucs/query-movie-in-115-big-pack-inject
> 页面版本：inject-v1.00

## 这是什么

这是一个**空壳查询页**：GitHub 仓库和页面里只有程序，**没有任何大包数据**。
数据文件放在 QQ 群文件里，用户下载后点页面上的 **LOAD 数据** 按钮选择文件，
数据在当前浏览器页面内解析，解析完即可搜索。

与原来的 GitHub Pages 版 **完全隔离**：

- 独立 GitHub 仓库、独立访问 URL；
- 不下载、不读取旧版的 `manifest.json` / `chunk-*.json` / `meta-*.json`；
- 不写浏览器 Cache API / IndexedDB，不与旧版共享任何缓存或状态；
- 刷新页面后数据消失，需要再次 LOAD。

## 用户怎么用

1. 从 QQ 群文件下载 **`data.json.gz`**（不要解压）；
2. 打开本页，点上方 **LOAD 数据**；
3. 选择刚下载的 `data.json.gz`；
4. 等进度条到 100%，搜索框变为可用后即可查询；
5. 如需换数据，再点 **重新 LOAD** 选择新文件即可。

也可以直接把数据文件拖到页面上。若浏览器提示不支持 gzip，请把
`data.json.gz` 解压成 `data.json` 后再 LOAD。

## 数据文件格式

LOAD 接受标准 `data.json` 或其 gzip 压缩版，核心字段：

```json
{
  "pkgs": { "...": "..." },
  "groups": [ { "topdir": "...", "samples": [] } ],
  "version": "v20261211-173112",
  "exported_at": "2026-12-11 17:31:12"
}
```

字段不匹配会给出明确错误提示，不会静默加载旧版数据。

## 维护方怎么更新数据

1. 运行 `D:\115ED\tools\make_inject_data.py` 生成最新 `data.json.gz`；
2. 把新文件上传到 QQ 群文件，替换旧文件；
3. 无需改 GitHub 仓库（页面是空壳，永远不用动）。

## 部署/重新构建

```bat
python D:\115ED\tools\build_inject.py
```

输出目录：`D:\115大包解析\115电影大包索引\发布区\数据注入版`
目录中**不应出现** data.json / manifest.json / chunk-*.json / meta-*.json。

---

by: 网上小虫  邮箱 1085638@qq.com
