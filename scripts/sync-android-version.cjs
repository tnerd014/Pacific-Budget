/**
 * sync-android-version.cjs
 *
 * Automatically keeps android/app/build.gradle version (versionName & versionCode)
 * in sync with package.json version.
 */

const fs = require("fs");
const path = require("path");

const pkgPath = path.resolve(__dirname, "..", "package.json");
const gradlePath = path.resolve(__dirname, "..", "android", "app", "build.gradle");

if (!fs.existsSync(pkgPath) || !fs.existsSync(gradlePath)) {
  console.log("[sync-android-version] package.json or build.gradle not found, skipping.");
  process.exit(0);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const version = pkg.version || "1.0.0";

// Compute versionCode from semver: MAJOR * 10000 + MINOR * 100 + PATCH
// e.g. 1.1.3 -> 10103
const parts = version.split(".").map((n) => parseInt(n, 10) || 0);
const major = parts[0] || 1;
const minor = parts[1] || 0;
const patch = parts[2] || 0;
const versionCode = major * 10000 + minor * 100 + patch;

let gradleContent = fs.readFileSync(gradlePath, "utf8");

const oldVersionNameMatch = gradleContent.match(/versionName\s+["']([^"']+)["']/);
const oldVersionCodeMatch = gradleContent.match(/versionCode\s+(\d+)/);

const oldVersionName = oldVersionNameMatch ? oldVersionNameMatch[1] : null;
const oldVersionCode = oldVersionCodeMatch ? oldVersionCodeMatch[1] : null;

gradleContent = gradleContent.replace(/versionName\s+["']([^"']+)["']/, `versionName "${version}"`);
gradleContent = gradleContent.replace(/versionCode\s+(\d+)/, `versionCode ${versionCode}`);

fs.writeFileSync(gradlePath, gradleContent, "utf8");

console.log(
  `[sync-android-version] Android version synced: versionName "${oldVersionName}" → "${version}", versionCode ${oldVersionCode} → ${versionCode}`
);
