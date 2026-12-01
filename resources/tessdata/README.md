# 本地 OCR 语言模型

这里的 `chi_sim.traineddata.gz` 与 `eng.traineddata.gz` 会被 `electron-builder`
复制到安装包的 `resources/tessdata`。素材库的「识别图片里的文字」优先使用这里的
模型，装机后第一次识别也不需要联网。

`npm run package:win` 会先执行 `npm run prepare:ocr`：已存在就跳过，缺了才下载，
保证打出来的安装包一定带着模型。单独预置可以运行：

```bash
npm run prepare:ocr
```

模型合计约 31 MB（中文 19 MB 左右，英文 10 MB 左右），已经加入 `.gitignore`，
属于本地构建资源，不进 Git 仓库。下载源是 `tessdata.projectnaptha.com`，与
tesseract.js 官方默认源一致。

如果构建机没网、也没有预置模型，打包会在第一步直接报错提示，而不是悄悄打出一个
客户首次识别会失败的安装包。
