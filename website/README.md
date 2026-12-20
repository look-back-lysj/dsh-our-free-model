# OFM 海上列车

这是 [look-back-lysj 的预览站](https://look-back-lysj.github.io/dsh-our-free-model/)。[项目主页](../README.md)和[设置速查](../docs/ofm-guide.md)提供正文与搜索内容。版本号来自根目录的 `package.json`，安装面板沿用项目主页指向的发行版。

## 写作和发布

- 改说明、链接、命令或贡献者名单时，直接编辑对应的 Markdown 文件。在个人仓库的 `main` 分支更新这些文件后，[站点工作流](../.github/workflows/website.yml)会重新生成站点。也可以在 Actions 中手动运行 OFM Sea Railway。
- 站点按二级标题划分章节。新增章节默认配夜读室，可在 `build.py` 的 `KNOWN` 里选择场景。改动安装标题时，请同步更新安装导航。赞助商须保留在第一节。
- 构建会核对两份手册的代码块、赞助商链接、静态资源和本地锚点。发布仅上传生成的目录。工作流限定在这个个人仓库，不发布软件包。
- `cover.html` 和 `layout.html` 管理页面。海港底图在 `static/art/bay.webp`。列车、海鸟和灯塔光束由 `static/port.js` 绘制。`scenes/` 放分层像素图与关键帧，`static/window.js` 和 `static/trip.js` 负责车窗。`static/story.js` 与 `static/desk.js` 负责阅读和旅行。

## 旅行交互

- 首页的「开始旅行」从灯塔湾出发，之后可以「继续旅行」。点首页驶过的列车仍可直接坐车看海。
- 车票只有八站。选站、两端的箭头、横滑、左右方向键和盖章后的下一站共用一个顺序，最后一站与第一站相连。跟随星鲸下潜时仍在第 4 站。缺少印章不会改变车站顺序。
- 「旅行地图」分成八岛集章和自由看景。自由看景没有站号，也不会覆盖上一次的岛屿。点「回到…」可以回到刚才的岛。旅行中使用地图，切换选项只需返回一次。退出旅行时回到原先的首页或手册位置。
- 「我的收藏」展示印章、行李和纪念曲印。点「去地图集章」可选择目的地。三件行李在首页、沿海车厢等场景中可以找到。集齐后能从收藏里搭夜班列车。
- 集齐八枚印章可以在星轨合奏。按提示点星星、琴键或数字键 1 至 8。每天的短曲由设备日期决定，音效关闭时可看示范。演奏完成后，当天导出的明信片会附带一枚曲印。
- 候车厅的四个地标对应手册目录、开始或继续旅行、旅行地图和我的收藏。原来的插画目录在手册目录中。候车厅和地图按需加载，图片尚未到达时仍可用文字操作。
- `static/station.js` 绘制候车厅和地图。`static/waybill.js` 管理八站顺序、票根与印章，`static/score.js` 管理合奏，`static/navigation.js` 处理返回。旅行界面样式见 `static/voyage.css`。

## 本地预览

在仓库根目录运行下列命令。依赖按 Linux x86-64 和 Python 3.12 的预编译包校验。Windows 可在 WSL 中运行。输出目录需为空或尚未创建，第二次构建可换一个目录。

```sh
python3.12 -m venv /tmp/ofm-rail
/tmp/ofm-rail/bin/python -m pip install --require-hashes --only-binary=:all: -r website/requirements.txt
/tmp/ofm-rail/bin/python website/build.py --out /tmp/ofm-preview/dsh-our-free-model
/tmp/ofm-rail/bin/python -m http.server 8020 --bind 127.0.0.1 --directory /tmp/ofm-preview
```

在浏览器打开 [本地预览](http://127.0.0.1:8020/dsh-our-free-model/)。检查下载链接、手册跳转、复制命令、地图、键盘方向键和触屏滑动。按 `/` 打开搜索，按 Escape 返回。

## 数据边界

路由体验仅使用两条虚拟线路，无需密钥。印章、最近一次合奏完成日期、行李、旅行地点、昼夜与动画偏好保存在当前浏览器的 `ofm:searail:v1` 中。分享一站仅分享链接，明信片在本地生成。头像、版本徽章和 Star 趋势图沿用项目文档的外部图片源。
