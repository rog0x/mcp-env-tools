import { execSync } from "child_process";
import { createServer, AddressInfo } from "net";
import { platform } from "os";

function tryExec(cmd: string): string {
  try {
    return execSync(cmd, { encoding: "utf-8", timeout: 10000, stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

export async function checkPort(port: number): Promise<string> {
  const result = await new Promise<{ inUse: boolean; process?: string }>((resolvePromise) => {
    const server = createServer();
    server.once("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        const proc = getProcessOnPort(port);
        resolvePromise({ inUse: true, process: proc || undefined });
      } else {
        resolvePromise({ inUse: false });
      }
    });
    server.once("listening", () => {
      server.close(() => {
        resolvePromise({ inUse: false });
      });
    });
    server.listen(port, "127.0.0.1");
  });

  return JSON.stringify({
    port,
    inUse: result.inUse,
    process: result.process || null,
  }, null, 2);
}

export async function findAvailablePorts(startPort: number, endPort: number, count: number): Promise<string> {
  const available: number[] = [];
  const checked: number[] = [];

  for (let port = startPort; port <= endPort && available.length < count; port++) {
    checked.push(port);
    const isAvailable = await isPortAvailable(port);
    if (isAvailable) {
      available.push(port);
    }
  }

  return JSON.stringify({
    range: { start: startPort, end: endPort },
    requestedCount: count,
    portsChecked: checked.length,
    availablePorts: available,
    foundEnough: available.length >= count,
  }, null, 2);
}

export function listProcessesOnPorts(ports: number[]): string {
  const results = ports.map((port) => {
    const proc = getProcessOnPort(port);
    return {
      port,
      inUse: !!proc,
      process: proc || null,
    };
  });

  return JSON.stringify({
    ports,
    results,
    portsInUse: results.filter((r) => r.inUse).length,
    portsFree: results.filter((r) => !r.inUse).length,
  }, null, 2);
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const server = createServer();
    server.once("error", () => {
      resolvePromise(false);
    });
    server.once("listening", () => {
      server.close(() => {
        resolvePromise(true);
      });
    });
    server.listen(port, "127.0.0.1");
  });
}

function getProcessOnPort(port: number): string | null {
  const os = platform();
  let output = "";

  if (os === "win32") {
    output = tryExec(`netstat -ano | findstr :${port}`);
    if (output) {
      const lines = output.split("\n").filter((l) => l.includes("LISTENING"));
      if (lines.length > 0) {
        const parts = lines[0].trim().split(/\s+/);
        const pid = parts[parts.length - 1];
        if (pid) {
          const taskInfo = tryExec(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`);
          if (taskInfo) {
            const name = taskInfo.split(",")[0]?.replace(/"/g, "");
            return `PID ${pid} (${name || "unknown"})`;
          }
          return `PID ${pid}`;
        }
      }
    }
  } else {
    // Linux/macOS
    output = tryExec(`lsof -i :${port} -t 2>/dev/null`);
    if (output) {
      const pid = output.split("\n")[0];
      const procName = tryExec(`ps -p ${pid} -o comm= 2>/dev/null`);
      return `PID ${pid} (${procName || "unknown"})`;
    }
  }

  return null;
}
