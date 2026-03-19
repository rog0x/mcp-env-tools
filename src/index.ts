import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import {
  listVariables,
  detectMissingRequired,
  compareEnvFiles,
  findDuplicates,
} from "./tools/env-parser.js";

import {
  generateExampleFromEnv,
  detectEnvVarsFromPackageJson,
  detectEnvVarsFromDockerCompose,
} from "./tools/env-generator.js";

import {
  checkPort,
  findAvailablePorts,
  listProcessesOnPorts,
} from "./tools/port-checker.js";

import { getSystemInfo } from "./tools/system-info.js";

import {
  checkTools,
  checkVersionRequirements,
  verifyPath,
} from "./tools/dependency-checker.js";

const server = new McpServer({
  name: "mcp-env-tools",
  version: "1.0.0",
});

// --- env-parser tools ---

server.tool(
  "env_list_variables",
  "Parse a .env file and list all variable keys with masked values",
  {
    filePath: z.string().describe("Path to the .env file"),
  },
  async ({ filePath }) => ({
    content: [{ type: "text", text: listVariables(filePath) }],
  })
);

server.tool(
  "env_detect_missing",
  "Check if required environment variables are present and populated in a .env file",
  {
    filePath: z.string().describe("Path to the .env file"),
    requiredKeys: z.array(z.string()).describe("List of required variable names"),
  },
  async ({ filePath, requiredKeys }) => ({
    content: [{ type: "text", text: detectMissingRequired(filePath, requiredKeys) }],
  })
);

server.tool(
  "env_compare_files",
  "Compare a .env file against a .env.example to find missing or extra variables",
  {
    envPath: z.string().describe("Path to the .env file"),
    examplePath: z.string().describe("Path to the .env.example file"),
  },
  async ({ envPath, examplePath }) => ({
    content: [{ type: "text", text: compareEnvFiles(envPath, examplePath) }],
  })
);

server.tool(
  "env_find_duplicates",
  "Find duplicate variable keys in a .env file",
  {
    filePath: z.string().describe("Path to the .env file"),
  },
  async ({ filePath }) => ({
    content: [{ type: "text", text: findDuplicates(filePath) }],
  })
);

// --- env-generator tools ---

server.tool(
  "env_generate_example",
  "Generate .env.example content from an existing .env file, stripping values and adding placeholders",
  {
    filePath: z.string().describe("Path to the source .env file"),
  },
  async ({ filePath }) => ({
    content: [{ type: "text", text: generateExampleFromEnv(filePath) }],
  })
);

server.tool(
  "env_detect_from_package_json",
  "Detect environment variables referenced in package.json scripts",
  {
    filePath: z.string().describe("Path to the package.json file"),
  },
  async ({ filePath }) => ({
    content: [{ type: "text", text: detectEnvVarsFromPackageJson(filePath) }],
  })
);

server.tool(
  "env_detect_from_docker_compose",
  "Detect environment variables referenced in a docker-compose YAML file",
  {
    filePath: z.string().describe("Path to the docker-compose.yml file"),
  },
  async ({ filePath }) => ({
    content: [{ type: "text", text: detectEnvVarsFromDockerCompose(filePath) }],
  })
);

// --- port-checker tools ---

server.tool(
  "port_check",
  "Check if a specific port is in use and identify the process using it",
  {
    port: z.number().int().min(1).max(65535).describe("Port number to check"),
  },
  async ({ port }) => ({
    content: [{ type: "text", text: await checkPort(port) }],
  })
);

server.tool(
  "port_find_available",
  "Find available ports within a given range",
  {
    startPort: z.number().int().min(1).max(65535).describe("Start of port range"),
    endPort: z.number().int().min(1).max(65535).describe("End of port range"),
    count: z.number().int().min(1).max(100).default(1).describe("Number of available ports to find"),
  },
  async ({ startPort, endPort, count }) => ({
    content: [{ type: "text", text: await findAvailablePorts(startPort, endPort, count) }],
  })
);

server.tool(
  "port_list_processes",
  "List processes using specific ports",
  {
    ports: z.array(z.number().int().min(1).max(65535)).describe("List of ports to check"),
  },
  async ({ ports }) => ({
    content: [{ type: "text", text: listProcessesOnPorts(ports) }],
  })
);

// --- system-info tool ---

server.tool(
  "system_info",
  "Get system information: OS, CPU, memory, disk, and installed runtime versions (Node, npm, Python, Git, Docker)",
  {},
  async () => ({
    content: [{ type: "text", text: getSystemInfo() }],
  })
);

// --- dependency-checker tools ---

server.tool(
  "deps_check_tools",
  "Check if specified tools/commands are installed and get their versions",
  {
    tools: z.array(z.string()).describe("List of tool/command names to check (e.g. node, npm, python, git, docker)"),
  },
  async ({ tools }) => ({
    content: [{ type: "text", text: checkTools(tools) }],
  })
);

server.tool(
  "deps_check_versions",
  "Check if installed tools meet minimum version requirements",
  {
    requirements: z.array(z.object({
      tool: z.string().describe("Tool name"),
      minVersion: z.string().describe("Minimum required version (e.g. 18.0.0)"),
    })).describe("List of tool version requirements"),
  },
  async ({ requirements }) => ({
    content: [{ type: "text", text: checkVersionRequirements(requirements) }],
  })
);

server.tool(
  "deps_verify_path",
  "Analyze the system PATH and check for common tool directories",
  {},
  async () => ({
    content: [{ type: "text", text: verifyPath() }],
  })
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("Server failed to start:", error);
  process.exit(1);
});
