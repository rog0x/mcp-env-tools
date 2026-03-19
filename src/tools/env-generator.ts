import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

export function generateExampleFromEnv(filePath: string): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }

  const content = readFileSync(absPath, "utf-8");
  const lines = content.split(/\r?\n/);
  const outputLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Keep blank lines and comments as-is
    if (trimmed === "" || trimmed.startsWith("#")) {
      outputLines.push(line);
      continue;
    }

    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)/);
    if (match) {
      const key = match[1];
      const value = match[2];

      // Provide helpful placeholder hints based on key name patterns
      let placeholder = "";
      const keyLower = key.toLowerCase();
      if (keyLower.includes("port")) {
        placeholder = "3000";
      } else if (keyLower.includes("host") || keyLower.includes("hostname")) {
        placeholder = "localhost";
      } else if (keyLower.includes("url") || keyLower.includes("uri")) {
        placeholder = "https://example.com";
      } else if (keyLower.includes("secret") || keyLower.includes("key") || keyLower.includes("token") || keyLower.includes("password")) {
        placeholder = "your-secret-here";
      } else if (keyLower.includes("database") || keyLower.includes("db_name")) {
        placeholder = "mydb";
      } else if (keyLower.includes("email")) {
        placeholder = "user@example.com";
      } else if (value === "true" || value === "false") {
        placeholder = value;
      } else if (/^\d+$/.test(value)) {
        placeholder = value;
      }

      outputLines.push(`${key}=${placeholder}`);
    } else {
      outputLines.push(line);
    }
  }

  const generatedContent = outputLines.join("\n");

  return JSON.stringify({
    sourceFile: absPath,
    generatedContent,
    description: "Generated .env.example content with values stripped and placeholders added",
  }, null, 2);
}

export function detectEnvVarsFromPackageJson(filePath: string): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }

  const content = readFileSync(absPath, "utf-8");
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return JSON.stringify({ error: "Invalid JSON in package.json" });
  }

  const envVars = new Set<string>();
  const envPattern = /\bprocess\.env\.([A-Za-z_][A-Za-z0-9_]*)\b/g;
  const shellEnvPattern = /\$([A-Za-z_][A-Za-z0-9_]*)\b|\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

  // Scan scripts for environment variable references
  const scripts = pkg.scripts as Record<string, string> | undefined;
  if (scripts && typeof scripts === "object") {
    for (const [scriptName, scriptCmd] of Object.entries(scripts)) {
      if (typeof scriptCmd !== "string") continue;

      // Match $VAR and ${VAR} patterns
      let shellMatch;
      while ((shellMatch = shellEnvPattern.exec(scriptCmd)) !== null) {
        const varName = shellMatch[1] || shellMatch[2];
        if (varName && !isCommonShellVar(varName)) {
          envVars.add(varName);
        }
      }

      // Match process.env.VAR patterns
      let nodeMatch;
      while ((nodeMatch = envPattern.exec(scriptCmd)) !== null) {
        if (nodeMatch[1]) envVars.add(nodeMatch[1]);
      }

      // Detect cross-env style: cross-env VAR=value
      const crossEnvPattern = /cross-env\s+((?:[A-Za-z_][A-Za-z0-9_]*=[^\s]+\s*)+)/g;
      let crossMatch;
      while ((crossMatch = crossEnvPattern.exec(scriptCmd)) !== null) {
        const assignments = crossMatch[1].trim().split(/\s+/);
        for (const assignment of assignments) {
          const eqIdx = assignment.indexOf("=");
          if (eqIdx > 0) {
            envVars.add(assignment.substring(0, eqIdx));
          }
        }
      }

      void scriptName;
    }
  }

  const sorted = [...envVars].sort();
  const generatedLines = [
    "# Environment variables detected from package.json scripts",
    "",
    ...sorted.map((v) => `${v}=`),
  ];

  return JSON.stringify({
    sourceFile: absPath,
    detectedVariables: sorted,
    count: sorted.length,
    generatedContent: generatedLines.join("\n"),
  }, null, 2);
}

export function detectEnvVarsFromDockerCompose(filePath: string): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }

  const content = readFileSync(absPath, "utf-8");
  const envVars = new Set<string>();

  // Match ${VAR} and ${VAR:-default} patterns in docker-compose
  const interpolationPattern = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::?[-+]?[^}]*)?\}/g;
  let match;
  while ((match = interpolationPattern.exec(content)) !== null) {
    if (match[1]) envVars.add(match[1]);
  }

  // Match $VAR references (not inside braces)
  const simpleVarPattern = /\$([A-Za-z_][A-Za-z0-9_]*)\b/g;
  while ((match = simpleVarPattern.exec(content)) !== null) {
    if (match[1] && !isCommonShellVar(match[1])) {
      envVars.add(match[1]);
    }
  }

  // Match environment: section entries like - VAR=value or - VAR
  const envSectionPattern = /^\s*-\s*([A-Za-z_][A-Za-z0-9_]*)(?:=.*)?$/gm;
  // Only grab lines that look like env var assignments under environment blocks
  const envBlockPattern = /environment:\s*\n((?:\s+-\s*[A-Za-z_].*\n?)*)/g;
  let blockMatch;
  while ((blockMatch = envBlockPattern.exec(content)) !== null) {
    const block = blockMatch[1];
    let lineMatch;
    const linePattern = /^\s*-\s*([A-Za-z_][A-Za-z0-9_]*)/gm;
    while ((lineMatch = linePattern.exec(block)) !== null) {
      if (lineMatch[1]) envVars.add(lineMatch[1]);
    }
  }

  // Also match key: value style environment blocks
  const envMapPattern = /environment:\s*\n((?:\s+[A-Za-z_][A-Za-z0-9_]*:.*\n?)*)/g;
  while ((blockMatch = envMapPattern.exec(content)) !== null) {
    const block = blockMatch[1];
    const kvPattern = /^\s+([A-Za-z_][A-Za-z0-9_]*):/gm;
    let kvMatch;
    while ((kvMatch = kvPattern.exec(block)) !== null) {
      if (kvMatch[1]) envVars.add(kvMatch[1]);
    }
  }

  const sorted = [...envVars].sort();
  const generatedLines = [
    "# Environment variables detected from docker-compose",
    "",
    ...sorted.map((v) => `${v}=`),
  ];

  return JSON.stringify({
    sourceFile: absPath,
    detectedVariables: sorted,
    count: sorted.length,
    generatedContent: generatedLines.join("\n"),
  }, null, 2);
}

function isCommonShellVar(name: string): boolean {
  const common = new Set([
    "HOME", "USER", "SHELL", "PATH", "PWD", "OLDPWD", "TERM",
    "LANG", "LC_ALL", "EDITOR", "VISUAL", "PAGER", "TMPDIR",
    "HOSTNAME", "LOGNAME", "MAIL", "SHLVL", "IFS",
  ]);
  return common.has(name);
}
