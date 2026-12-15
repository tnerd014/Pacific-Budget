/**
 * gradle-build.cjs
 *
 * Runs Gradle assembleRelease / assembleDebug with JAVA_HOME always pointing
 * to Android Studio's bundled JBR, so builds work even in terminals that
 * haven't reloaded environment variables yet.
 *
 * Usage:
 *   node scripts/gradle-build.cjs release   → assembleRelease
 *   node scripts/gradle-build.cjs debug     → assembleDebug
 */

const { spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");

// ── Resolve JAVA_HOME ────────────────────────────────────────────────────────
const JAVA_CANDIDATES = [
  "C:\\Program Files\\Android\\Android Studio\\jbr",
  "C:\\Program Files\\Android\\Android Studio\\jre",
  process.env.JAVA_HOME,
].filter(Boolean);

const javaHome = JAVA_CANDIDATES.find((p) => fs.existsSync(path.join(p, "bin", "java.exe")));

if (!javaHome) {
  console.error("[gradle-build] ❌ Could not find a valid Java installation.");
  console.error("   Tried:", JAVA_CANDIDATES);
  console.error("   Please install Android Studio or set JAVA_HOME manually.");
  process.exit(1);
}

console.log(`[gradle-build] ✔ Using JAVA_HOME: ${javaHome}`);

// ── Resolve build variant ────────────────────────────────────────────────────
const variant = (process.argv[2] || "debug").toLowerCase();
const task = variant === "release" ? "assembleRelease" : "assembleDebug";

// ── Resolve paths ────────────────────────────────────────────────────────────
const androidDir = path.resolve(__dirname, "..", "android");
const gradlew = path.join(androidDir, "gradlew.bat");

if (!fs.existsSync(gradlew)) {
  console.error(`[gradle-build] ❌ gradlew.bat not found at: ${gradlew}`);
  process.exit(1);
}

// ── Run Gradle ───────────────────────────────────────────────────────────────
console.log(`[gradle-build] Running: gradlew ${task}`);

const result = spawnSync(gradlew, [task, "--no-daemon"], {
  cwd: androidDir,
  stdio: "inherit",
  env: {
    ...process.env,
    JAVA_HOME: javaHome,
    PATH: `${path.join(javaHome, "bin")};${process.env.PATH || ""}`,
  },
  shell: true,
});

if (result.status !== 0) {
  console.error(`[gradle-build] ❌ Gradle build failed (exit code ${result.status})`);
  process.exit(result.status || 1);
}

// ── Report APK location ──────────────────────────────────────────────────────
const apkDir = path.join(androidDir, "app", "build", "outputs", "apk", variant);
if (fs.existsSync(apkDir)) {
  const apks = fs.readdirSync(apkDir).filter((f) => f.endsWith(".apk"));
  if (apks.length) {
    console.log("\n[gradle-build] ✅ Build successful! APK(s) located at:");
    apks.forEach((apk) => console.log(`   ${path.join(apkDir, apk)}`));
  }
}
