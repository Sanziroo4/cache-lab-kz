import { spawn } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    host: { type: "string", default: "127.0.0.1" },
    port: { type: "string", default: "3000" },
    strictPort: { type: "boolean" },
  },
});

const server = spawn("python3", ["-m", "http.server", values.port, "--bind", values.host, "--directory", "public"], { stdio: "inherit" });
server.on("exit", code => { process.exitCode = code ?? 1; });
