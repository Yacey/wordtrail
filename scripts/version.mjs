// Keep npm / Git SemVer separate from the browser's numeric build version.
export function versions(project) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(project.version)) {
    throw new Error("项目版本须使用三段数字格式，例如 1.1.1。");
  }
  const parts = project.version.split(".").map(Number), buildNumber = project.wordtrail?.buildNumber;
  if (parts.some(part => part > 65535) || !Number.isInteger(buildNumber) || buildNumber < 1 || buildNumber > 65535) {
    throw new Error("浏览器版本各段须在 0–65535 内，构建号须为 1–65535 的整数。");
  }
  const channel = project.wordtrail?.channel || "development";
  if (!["development", "release"].includes(channel)) throw new Error("版本渠道须为 development 或 release。");
  return { releaseVersion: project.version, buildNumber, channel,
    extensionVersion: channel === "release" ? project.version : `${project.version}.${buildNumber}` };
}
