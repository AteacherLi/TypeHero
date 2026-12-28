# TypeHero 打字英雄

<p align="center"><strong>面向中小学信息科技课堂的打字游戏平台</strong></p>
<p align="center">练打字、玩游戏、管班级，一个 Windows PC 平台就能开始。</p>

<p align="center">
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest/download/TypeHero-Windows-PC.zip"><img src="docs/screenshots/readme-cover.jpg" alt="点击下载 TypeHero Windows 免安装包" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest/download/TypeHero-Windows-PC.zip"><strong>⬇ 点击下载 Windows 免安装包（v5.2.5）</strong></a>
  &nbsp; · &nbsp;
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest/download/TypeHero-Windows7-PC.zip"><strong>Windows 7 兼容版</strong></a>
  &nbsp; · &nbsp;
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest">版本与更新</a>
</p>

## 三步启动

1. 点击上方下载链接，保存 Windows 压缩包。
2. 在电脑上右键压缩包，选择「全部解压」。
3. 打开解压后的文件夹，双击 **`start-game.bat`**。学生主页会自动在浏览器中打开。

教师打开 **`start-teacher.bat`** 进入工作台。两种启动方式都会在程序文件夹生成 **「学生端」和「教师端」快捷方式**，地址自动填写本机局域网 IP 和端口，将「学生端」快捷方式发给同一局域网的学生即可。

教师端默认密码为 **`teacherli`**。

## 平台里有什么

| 学生可以玩 | 教师可以管理 |
| --- | --- |
| 语文词语与英语单词练习，进度自动记录 | 班级、学生账号、年级与课程词库 |
| 打字赛车、词语跑酷、农场经营和推塔对战 | 课堂游戏开放状态、比赛、奖品与积分 |
| 单人挑战和同学联机，游戏里收集金币 | 熊猫网吧游戏库与兑换时长 |
| 学生主页查看课程、积分和个人成长 | 分别启动教师工作台和学生端 |

## 实机画面

<p align="center"><strong>从学生主页进入课程和游戏</strong></p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home.jpg" alt="TypeHero 学生主页" width="100%"><p><strong>学生主页</strong><br>课程、游戏和成长进度集中展示。</p></td>
    <td width="50%"><img src="docs/screenshots/practice.jpg" alt="小学语文词语练习" width="100%"><p><strong>语文与英语练习</strong><br>按年级使用词库，边练边记录进度。</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/race.jpg" alt="打字赛车" width="100%"><p><strong>打字赛车</strong><br>正确输入让赛车加速，完成赛道挑战。</p></td>
    <td width="50%"><img src="docs/screenshots/tower.jpg" alt="推塔对战地图选择" width="100%"><p><strong>推塔对战</strong><br>选择地图和模式，单人或联机挑战。</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/farm.jpg" alt="打字农场" width="100%"><p><strong>打字农场</strong><br>种植、收获、扩建土地并照料宠物。</p></td>
    <td width="50%"><img src="docs/screenshots/arcade.jpg" alt="熊猫网吧游戏列表" width="100%"><p><strong>熊猫网吧</strong><br>教师导入 HTML 游戏，学生使用兑换时长游玩。</p></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/teacher.jpg" alt="教师工作台" width="100%"><p><strong>教师工作台</strong><br>管理班级与账号，安排课程、课堂活动和奖品。</p></td>
  </tr>
</table>

## 教师快速开始

积分规则分为「每日首次」和「常规完成」。词语训练所有年级、汉字和英语每天共用一次首次奖励；赛车和推塔分别计算。农场和跑酷通过金币兑换积分，不发常规练习积分。

1. 在教师工作台导入班级名单，并为班级设置年级。
2. 选择课程词库，设置积分奖励和可玩的游戏。
3. 启动学生端，把页面地址发给学生即可开始。

## 教师端在线升级

在教师工作台首页打开「版本更新」，点击「检查更新」和「升级到最新版」即可完成升级。

开启「自动升级」后，每 6 小时检查一次，下载完成会等学生离线再安装。GitHub 连接失败时会自动切换内置镜像，也可以填写自己的 GitHub 镜像站。课堂账号、进度和设置会保留，更新包校验通过后才安装，启动失败会恢复原版本。

从 5.2.0 开始提供在线升级。旧版先下载上方免安装包更新一次，即可使用此功能。

## 版本更新

| 版本 | 更新内容 |
| --- | --- |
| **5.2.5** | 教师可设置打字速度和准确率门槛；修复局域网教师积分操作与 5.2.4 在线升级清单校验；新增 Win7 兼容包及首页独立下载入口。 |
| **5.2.4** | 学生账号单设备登录，支持新设备顶替旧设备、教师查看/踢下线在线设备，并限制设备短时频繁换号；网吧预置作品统一清除作者姓名，教师端和学生端显示「春蕾学校学生作品」，游戏目录迁移到用户数据目录后可跨版本保留。 |
| **5.2.3** | 统一积分规则，并清除旧页面残留的「首次收获」「首次获胜」设置。 |
| **5.2.2** | 修复在线更新超时，增加内置镜像自动切换；单个 HTML 游戏支持 100 MB 上传，教师列表匿名显示学生作者，并清理带姓名的 HTML 启动路径。 |
| **5.2.1** | 教师端默认密码统一为 `teacherli`，完善启动说明与登录验证。 |
| **5.2.0** | 农场新增免费牧草，教师端支持自动升级、手动升级及镜像站，优化年级与班级界面。 |
| **5.1.1** | 教师端默认支持局域网访问，启动自动生成教师端、学生端快捷方式。 |
| **5.1.0** | 批量升年级、班级与学生账号管理、成绩查看和本地数据打包优化。 |
| **5.0.1** | 优化中英文输入规则和练习完成反馈。 |
| **5.0.0** | 增加年级班级管理、分年级奖品、作者积分分成和用户数据集中迁移。 |
| **4.9.1** | 增加熊猫网吧、教师游戏上传管理和学生游玩时长兑换。 |

## 联系交流

AI+教育资源分享、参赛指导、课题申报、学校合作与教育交流，欢迎通过以下方式联系。

<table>
  <tr>
    <td align="center"><a href="teacher/contact.jpg"><img src="teacher/contact.jpg" alt="小红书联系卡片，点击查看大图" width="132"></a><br><strong>小红书</strong></td>
    <td align="center"><a href="teacher/wechat.png"><img src="teacher/wechat.png" alt="微信联系二维码，点击查看大图" width="132"></a><br><strong>微信</strong></td>
  </tr>
</table>

**作者：四川省科学城春蕾学校 信息科技李老师** · 项目代码采用 [Zlib 许可证](LICENSE)。

第三方库、字体、音效和美术素材的来源与授权说明见 [OPEN_SOURCE.md](OPEN_SOURCE.md)。问题反馈请使用 [GitHub Issues](https://github.com/AteacherLi/TypeHero/issues)。

