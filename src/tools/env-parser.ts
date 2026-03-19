import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

interface EnvEntry {
  key: string;
  hasValue: boolean;
  line: number;
}

interface ParseResult {
  entries: EnvEntry[];
  comments: number;
  blankLines: number;
}

function parseEnvContent(content: string): ParseResult {
  const lines = content.split(/\r?\n/);
  const entries: EnvEntry[] = [];
  let comments = 0;
  let blankLines = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "") {
      blankLines++;
      continue;
    }
    if (line.startsWith("#")) {
      comments++;
      continue;
    }
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*)/);
    if (match) {
      entries.push({
        key: match[1],
        hasValue: match[3].trim().length > 0,
        line: i + 1,
      });
    }
  }

  return { entries, comments, blankLines };
}

export function listVariables(filePath: string): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }
  const content = readFileSync(absPath, "utf-8");
  const result = parseEnvContent(content);

  const variables = result.entries.map((e) => ({
    key: e.key,
    value: e.hasValue ? "***" : "(empty)",
    line: e.line,
  }));

  return JSON.stringify({
    file: absPath,
    totalVariables: variables.length,
    totalComments: result.comments,
    variables,
  }, null, 2);
}

export function detectMissingRequired(filePath: string, requiredKeys: string[]): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }
  const content = readFileSync(absPath, "utf-8");
  const result = parseEnvContent(content);
  const presentKeys = new Set(result.entries.map((e) => e.key));

  const missing = requiredKeys.filter((k) => !presentKeys.has(k));
  const emptyValues = result.entries
    .filter((e) => requiredKeys.includes(e.key) && !e.hasValue)
    .map((e) => e.key);

  return JSON.stringify({
    file: absPath,
    requiredKeys,
    missing,
    emptyValues,
    allPresent: missing.length === 0,
    allPopulated: missing.length === 0 && emptyValues.length === 0,
  }, null, 2);
}

export function compareEnvFiles(envPath: string, examplePath: string): string {
  const absEnv = resolve(envPath);
  const absExample = resolve(examplePath);

  if (!existsSync(absEnv)) {
    return JSON.stringify({ error: `File not found: ${absEnv}` });
  }
  if (!existsSync(absExample)) {
    return JSON.stringify({ error: `File not found: ${absExample}` });
  }

  const envContent = readFileSync(absEnv, "utf-8");
  const exampleContent = readFileSync(absExample, "utf-8");

  const envResult = parseEnvContent(envContent);
  const exampleResult = parseEnvContent(exampleContent);

  const envKeys = new Set(envResult.entries.map((e) => e.key));
  const exampleKeys = new Set(exampleResult.entries.map((e) => e.key));

  const missingInEnv = [...exampleKeys].filter((k) => !envKeys.has(k));
  const extraInEnv = [...envKeys].filter((k) => !exampleKeys.has(k));
  const common = [...envKeys].filter((k) => exampleKeys.has(k));

  return JSON.stringify({
    envFile: absEnv,
    exampleFile: absExample,
    envKeyCount: envKeys.size,
    exampleKeyCount: exampleKeys.size,
    missingInEnv,
    extraInEnv,
    commonKeys: common.length,
    inSync: missingInEnv.length === 0 && extraInEnv.length === 0,
  }, null, 2);
}

export function findDuplicates(filePath: string): string {
  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    return JSON.stringify({ error: `File not found: ${absPath}` });
  }
  const content = readFileSync(absPath, "utf-8");
  const result = parseEnvContent(content);

  const seen = new Map<string, number[]>();
  for (const entry of result.entries) {
    const existing = seen.get(entry.key) || [];
    existing.push(entry.line);
    seen.set(entry.key, existing);
  }

  const duplicates: Array<{ key: string; lines: number[] }> = [];
  for (const [key, lines] of seen) {
    if (lines.length > 1) {
      duplicates.push({ key, lines });
    }
  }

  return JSON.stringify({
    file: absPath,
    totalVariables: result.entries.length,
    duplicates,
    hasDuplicates: duplicates.length > 0,
  }, null, 2);
}
