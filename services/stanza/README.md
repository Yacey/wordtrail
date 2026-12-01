# 拾词 Stanza 本地服务

这是可选的真实 Stanford Stanza 英语依存与成分句法服务，Python 程序在本机或你自己的服务器运行。浏览器扩展通过接口调用，不把 Python、PyTorch 或模型打进浏览器安装包。模型初次下载需要联网；下载完成后分析可离线进行，阅读原文不保存到服务中。

需要 Python 3.10+。在项目根目录执行：

```sh
python3 -m venv services/stanza/.venv
services/stanza/.venv/bin/python -m pip install -r services/stanza/requirements.txt
services/stanza/.venv/bin/python services/stanza/server.py --download-models
```

首次需下载英文模型，可能耗时数分钟并占用数百 MB 磁盘。看到 `READY http://127.0.0.1:8765` 后，在扩展「复习与设置 → 句子语法分析」选择 Stanza，地址填 `http://127.0.0.1:8765`，保存并检查连接。以后启动省略 `--download-models`，程序只读取已下载模型；模型缺失时需重新执行下载步骤。停止服务按 Ctrl+C。

Windows 可使用 `py -m venv services/stanza/.venv` 创建环境，将后两条命令中的 Python 路径改为 `services/stanza/.venv/Scripts/python.exe`。本次实际验证平台为 macOS arm64 / Python 3.12.10，Stanza 固定为 1.15.1，英文模型资源版本为 v1.15.0；模型约 432 MiB，运行环境另需占用空间。

模型网络连接失败时可重新运行下载步骤。可通过 `--models-dir /自己的模型目录` 指定位置，首次下载与后续启动需保持相同目录；不要将模型或虚拟环境提交 Git。服务启动后再划选句子并主动点击「分析句子」，不需要开启在线翻译。

默认只监听本机 127.0.0.1，并拒绝普通网页来源的请求。可通过环境变量 `WORDTRAIL_STANZA_TOKEN` 设置访问令牌，然后在插件中填写相同令牌；不要将令牌写入代码或分享词本。若部署到远程，使用自己的 HTTPS 反向代理并设置访问控制，插件中填写服务根地址。

接口：`GET /health` 返回是否就绪；`POST /analyze` 接收 `{"text":"English sentence."}`，返回词元、依存关系和成分树。文本最多 2,000 字符、300 个词。若设置令牌，请求需带 `Authorization: Bearer …`。

Stanza 源码许可及模型相关许可由上游项目决定，参见 [Stanford Stanza](https://github.com/stanfordnlp/stanza)。本项目不重新分发模型权重；解析结果属于模型输出，复杂句仍可能误判。
