import { execSync } from "child_process";
import { platform } from "os";

interface ToolCheck {
  name: string;
  installed: boolean;
  version: string | null;
  path: string | null;
}

function tryExec(cmd: string): string {
  try {
    return execSync(cmd, { encoding: "utf-8", timeout: 10000, stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

function findToolPath(name: string): string | null {
  const os = platform();
  const cmd = os === "win32" ? `where ${name} 2>nul` : `which ${name} 2>/dev/null`;
  const result = tryExec(cmd);
  if (result) {
    // 'where' on Windows can return multiple lines; take the first
    return result.split("\n")[0].trim();
  }
  return null;
}

function getToolVersion(name: string): string | null {
  const versionCommands: Record<string, string> = {
    node: "node --version",
    npm: "npm --version",
    npx: "npx --version",
    yarn: "yarn --version",
    pnpm: "pnpm --version",
    python: "python --version 2>&1",
    python3: "python3 --version 2>&1",
    pip: "pip --version 2>&1",
    pip3: "pip3 --version 2>&1",
    git: "git --version",
    docker: "docker --version",
    "docker-compose": "docker-compose --version 2>&1",
    kubectl: "kubectl version --client --short 2>&1",
    terraform: "terraform --version 2>&1",
    go: "go version",
    rustc: "rustc --version",
    cargo: "cargo --version",
    java: "java -version 2>&1",
    javac: "javac -version 2>&1",
    gcc: "gcc --version 2>&1",
    make: "make --version 2>&1",
    cmake: "cmake --version 2>&1",
    curl: "curl --version 2>&1",
    wget: "wget --version 2>&1",
  };

  const cmd = versionCommands[name] || `${name} --version 2>&1`;
  const output = tryExec(cmd);
  if (!output) return null;

  // Extract version number from output
  const versionMatch = output.match(/(\d+\.\d+(?:\.\d+)?(?:[-+][A-Za-z0-9.]+)?)/);
  return versionMatch ? versionMatch[1] : output.split("\n")[0];
}

export function checkTools(toolNames: string[]): string {
  const results: ToolCheck[] = toolNames.map((name) => {
    const toolPath = findToolPath(name);
    const installed = !!toolPath;
    const version = installed ? getToolVersion(name) : null;

    return {
      name,
      installed,
      version,
      path: toolPath,
    };
  });

  const installedCount = results.filter((r) => r.installed).length;
  const missingCount = results.filter((r) => !r.installed).length;

  return JSON.stringify({
    totalChecked: results.length,
    installed: installedCount,
    missing: missingCount,
    allInstalled: missingCount === 0,
    tools: results,
  }, null, 2);
}

export function checkVersionRequirements(requirements: Array<{ tool: string; minVersion: string }>): string {
  const results = requirements.map((req) => {
    const toolPath = findToolPath(req.tool);
    const installed = !!toolPath;
    const currentVersion = installed ? getToolVersion(req.tool) : null;

    let meetRequirement = false;
    if (currentVersion) {
      meetRequirement = compareVersions(currentVersion, req.minVersion) >= 0;
    }

    return {
      tool: req.tool,
      installed,
      currentVersion,
      requiredVersion: req.minVersion,
      meetsRequirement: meetRequirement,
      path: toolPath,
    };
  });

  const allMet = results.every((r) => r.meetsRequirement);

  return JSON.stringify({
    totalChecked: results.length,
    allRequirementsMet: allMet,
    results,
  }, null, 2);
}

export function verifyPath(): string {
  const pathEnv = process.env["PATH"] || "";
  const separator = platform() === "win32" ? ";" : ":";
  const pathDirs = pathEnv.split(separator).filter((p) => p.trim());

  // Check which common tool directories are in PATH
  const commonBinDirs: Record<string, string[]> = {
    win32: [
      "C:\\Program Files\\nodejs",
      "C:\\Program Files\\Git\\cmd",
      "C:\\Program Files\\Docker\\Docker\\resources\\bin",
      "C:\\Program Files\\Python",
    ],
    linux: [
      "/usr/local/bin",
      "/usr/bin",
      "/usr/local/sbin",
      "/snap/bin",
      "/home/*/.local/bin",
    ],
    darwin: [
      "/usr/local/bin",
      "/usr/bin",
      "/opt/homebrew/bin",
      "/Users/*/.local/bin",
    ],
  };

  const os = platform();
  const expectedDirs = commonBinDirs[os] || commonBinDirs["linux"];

  const pathAnalysis = expectedDirs.map((dir) => ({
    directory: dir,
    inPath: pathDirs.some((p) => p.toLowerCase().includes(dir.toLowerCase().replace("*", ""))),
  }));

  return JSON.stringify({
    platform: os,
    totalPathEntries: pathDirs.length,
    pathDirectories: pathDirs.slice(0, 30), // Limit to first 30
    truncated: pathDirs.length > 30,
    commonDirectoryAnalysis: pathAnalysis,
  }, null, 2);
}

function compareVersions(a: string, b: string): number {
  const partsA = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const partsB = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);

  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i++) {
    const numA = partsA[i] || 0;
    const numB = partsB[i] || 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}
