// Keep startup checks independent of the DOM so packaging failures can be tested.
export function installationIssue(runtime) {
  const manifest = runtime.getManifest?.();
  if (!manifest) return "";
  const background = manifest.background || {};
  const firefox = typeof runtime.getBrowserInfo === "function";
  if (!firefox && background.scripts?.length && !background.service_worker) {
    return "当前加载的是 Firefox 安装包，Edge / Chrome 无法启动它的后台。请使用 Chrome / Edge 安装包，在原安装文件夹替换文件后，到扩展管理页点击「重新加载」。";
  }
  if (firefox && background.service_worker && !background.scripts?.length) {
    return "当前加载的是 Chrome / Edge 安装包。请在 Firefox 中使用 Firefox 安装包，然后重新载入附加组件。";
  }
  return "";
}

export function connectionError(error) {
  const message = error?.message || String(error);
  if (/receiving end does not exist|could not establish connection/i.test(message)) {
    return new Error("拾词后台未启动。请确认 Edge / Chrome 加载的是 Chrome / Edge 安装包，然后到扩展管理页点击「重新加载」，再打开插件。已有单词无需删除。", { cause: error });
  }
  if (/extension context invalidated/i.test(message)) {
    return new Error("插件已经更新，请刷新当前网页或重新打开拾词。", { cause: error });
  }
  if (/message (?:port|channel) closed|message channel closed|channel closed before a response/i.test(message)) {
    return new Error("拾词后台连接中断，请重新打开单词本核对操作结果后再试。", { cause: error });
  }
  return error instanceof Error ? error : new Error(message);
}

export function createSender(api) {
  return async function send(type, payload = {}) {
    if (!api?.runtime?.id) throw new Error("请从浏览器扩展中打开拾词。");
    let reply;
    try {
      const issue = installationIssue(api.runtime);
      if (issue) throw new Error(issue);
      reply = await api.runtime.sendMessage({ ...payload, channel: "wordtrail", type });
    } catch (error) { throw connectionError(error); }
    if (!reply?.ok) throw new Error(reply?.error || "连接中断，请重新打开拾词。");
    return reply.data;
  };
}
