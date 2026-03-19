import { execSync } from "child_process";
import { platform, arch, cpus, totalmem, freemem, hostname, release, userInfo, homedir } from "os";

function tryExec(cmd: string): string {
  try {
    return execSync(cmd, { encoding: "utf-8", timeout: 10000, stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let value = bytes;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(2)} ${units[i]}`;
}

export function getSystemInfo(): string {
  const cpuInfo = cpus();
  const totalMemory = totalmem();
  const freeMemory = freemem();
  const usedMemory = totalMemory - freeMemory;

  // Gather version info
  const nodeVersion = tryExec("node --version");
  const npmVersion = tryExec("npm --version");
  const pythonVersion = tryExec("python --version 2>&1") || tryExec("python3 --version 2>&1");
  const gitVersion = tryExec("git --version");
  const dockerVersion = tryExec("docker --version");

  // Disk info (platform-dependent)
  let diskInfo: Array<{ filesystem: string; size: string; used: string; available: string; mountpoint: string }> = [];
  const os = platform();
  if (os === "win32") {
    const wmicOutput = tryExec("wmic logicaldisk get size,freespace,caption /format:csv");
    if (wmicOutput) {
      const lines = wmicOutput.split("\n").filter((l) => l.trim() && !l.startsWith("Node"));
      for (const line of lines) {
        const parts = line.trim().split(",");
        if (parts.length >= 4) {
          const drive = parts[1];
          const freeSpace = parseInt(parts[2], 10);
          const totalSize = parseInt(parts[3], 10);
          if (!isNaN(totalSize) && totalSize > 0) {
            diskInfo.push({
              filesystem: drive || "unknown",
              size: formatBytes(totalSize),
              used: formatBytes(totalSize - freeSpace),
              available: formatBytes(freeSpace),
              mountpoint: drive || "unknown",
            });
          }
        }
      }
    }
  } else {
    const dfOutput = tryExec("df -h / /home 2>/dev/null");
    if (dfOutput) {
      const lines = dfOutput.split("\n").slice(1);
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 6) {
          diskInfo.push({
            filesystem: parts[0],
            size: parts[1],
            used: parts[2],
            available: parts[3],
            mountpoint: parts[5],
          });
        }
      }
    }
  }

  // Deduplicate disk entries by mountpoint
  const seenMounts = new Set<string>();
  diskInfo = diskInfo.filter((d) => {
    if (seenMounts.has(d.mountpoint)) return false;
    seenMounts.add(d.mountpoint);
    return true;
  });

  const info = {
    os: {
      platform: os,
      release: release(),
      arch: arch(),
      hostname: hostname(),
      homeDir: homedir(),
      user: userInfo().username,
    },
    cpu: {
      model: cpuInfo[0]?.model || "unknown",
      cores: cpuInfo.length,
      speed: cpuInfo[0]?.speed ? `${cpuInfo[0].speed} MHz` : "unknown",
    },
    memory: {
      total: formatBytes(totalMemory),
      used: formatBytes(usedMemory),
      free: formatBytes(freeMemory),
      usagePercent: `${((usedMemory / totalMemory) * 100).toFixed(1)}%`,
    },
    disk: diskInfo,
    runtimeVersions: {
      node: nodeVersion || "not installed",
      npm: npmVersion || "not installed",
      python: pythonVersion || "not installed",
      git: gitVersion || "not installed",
      docker: dockerVersion || "not installed",
    },
  };

  return JSON.stringify(info, null, 2);
}
