const { spawn, execSync } = require("child_process");
const http = require("http");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");

// 1. Check if Vite dev server is already listening on port 5173
function isViteRunning() {
  return new Promise((resolve) => {
    const req = http.get("http://127.0.0.1:5173", () => {
      resolve(true);
    });
    req.on("error", () => {
      resolve(false);
    });
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

// 2. Poll until Vite server responds
function waitForVite(timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const interval = setInterval(async () => {
      if (await isViteRunning()) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error("Timeout waiting for Vite dev server on http://127.0.0.1:5173"));
      }
    }, 400);
  });
}

async function main() {
  console.log("[electron:dev] Compiling Electron main/preload...");
  try {
    execSync("npm run electron:compile", { cwd: rootDir, stdio: "inherit" });
  } catch (err) {
    console.error("[electron:dev] Compilation failed:", err);
    process.exit(1);
  }

  const runningProcesses = [];

  const cleanup = () => {
    for (const proc of runningProcesses) {
      try {
        if (!proc.killed) {
          if (process.platform === "win32" && proc.pid) {
            execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: "ignore" });
          } else {
            proc.kill("SIGINT");
          }
        }
      } catch {}
    }
  };

  process.on("SIGINT", () => {
    cleanup();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(0);
  });
  process.on("exit", cleanup);

  // Watch Electron TS
  const tscProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["tsc", "-p", "tsconfig.electron.json", "--watch", "--preserveWatchOutput"],
    { cwd: rootDir, stdio: "inherit", shell: true }
  );
  runningProcesses.push(tscProc);

  // Check if Vite is already running in another terminal
  const viteAlreadyUp = await isViteRunning();
  if (viteAlreadyUp) {
    console.log("[electron:dev] Detected Vite server already running on port 5173. Reusing existing server.");
  } else {
    console.log("[electron:dev] Starting Vite dev server...");
    const viteProc = spawn(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["vite", "dev"],
      { cwd: rootDir, stdio: "inherit", shell: true }
    );
    runningProcesses.push(viteProc);
    await waitForVite();
  }

  console.log("[electron:dev] Launching Electron app...");
  const electronProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["electron", ".", "--no-sandbox"],
    { cwd: rootDir, stdio: "inherit", shell: true }
  );
  runningProcesses.push(electronProc);

  electronProc.on("close", (code) => {
    console.log(`[electron:dev] Electron process closed (exit code: ${code}). Cleaning up...`);
    cleanup();
    process.exit(code || 0);
  });
}

main().catch((err) => {
  console.error("[electron:dev] Error:", err);
  process.exit(1);
});
