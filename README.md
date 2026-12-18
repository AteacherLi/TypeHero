# TypeHero 打字英雄

<p align="center"><strong>面向中小学信息科技课堂的打字游戏平台</strong></p>
<p align="center">练打字、玩游戏、管班级，一个 Windows PC 平台就能开始。</p>

<p align="center">
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest/download/TypeHero-Windows-PC.zip"><img src="docs/screenshots/readme-cover.jpg" alt="点击下载 TypeHero Windows 免安装包" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest/download/TypeHero-Windows-PC.zip"><strong>⬇ 点击下载 Windows 免安装包（v5.1.0）</strong></a>
  &nbsp; · &nbsp;
  <a href="#三步启动">先看启动方法</a>
  &nbsp; · &nbsp;
  <a href="https://github.com/AteacherLi/TypeHero/releases/latest">版本与更新</a>\r\n  &nbsp; · &nbsp;\r\n  <a href="https://github.com/AteacherLi/TypeHero/issues">问题反馈</a>
</p>

<p align="center">约 55 MB · 无需安装 Node.js · 不包含课堂账号和学生数据</p>

## 三步启动

1. 点击上方下载链接，保存 Windows 压缩包。
2. 在电脑上右键压缩包，选择「全部解压」。
3. 打开解压后的文件夹，双击 **`start-game.bat`**。学生主页会自动在浏览器中打开。

教师打开 **`start-teacher.bat`** 进入工作台。需要让同一教室的电脑连接时，双击 **`start-teacher-lan.bat`**。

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

1. 在教师工作台导入班级名单，并为班级设置年级。
2. 选择课程词库，设置积分奖励和可玩的游戏。
3. 启动学生端，把页面地址发给学生即可开始。

## 版本更新

| 版本 | 更新内容 |
| --- | --- |
| **5.1.0** | 批量升年级、班级与学生账号管理、成绩查看和本地数据打包优化。 |
| **5.0.1** | 优化中英文输入规则和练习完成反馈。 |
| **5.0.0** | 增加年级班级管理、分年级奖品、作者积分分成和用户数据集中迁移。 |
| **4.9.1** | 增加熊猫网吧、教师游戏上传管理和学生游玩时长兑换。 |

## 联系交流

AI+教育资源分享、作品指导、课题申报、学校合作与教育交流，欢迎在评论区交流，也欢迎通过以下方式联系。

<table>
  <tr>
    <td align="center"><a href="teacher/contact.jpg"><img src="teacher/contact.jpg" alt="小红书联系卡片，点击查看大图" width="132"></a><br><strong>小红书</strong></td>
    <td align="center"><a href="teacher/wechat.png"><img src="teacher/wechat.png" alt="微信联系二维码，点击查看大图" width="132"></a><br><strong>微信</strong></td>
  </tr>
</table>

**作者：四川省科学城春蕾学校 信息科技李老师** · 项目代码采用 [Zlib 许可证](LICENSE)。

<details>
  <summary>开发者与源码运行</summary>

需要 Node.js 22 或更新版本。在项目目录运行：

```bash
npm ci
npm start
```

生成不含课堂账号和学生数据的 PC 免安装包：

```powershell
npm run pack
```

课堂数据库保存在本机「用户数据」目录。带数据包包含账号与学生进度，仅用于本机备份，请勿公开分享。

</details>

第三方库、字体、音效和美术素材的来源与授权说明见 [OPEN_SOURCE.md](OPEN_SOURCE.md)。问题反馈请使用 [GitHub Issues](https://github.com/AteacherLi/TypeHero/issues)。

