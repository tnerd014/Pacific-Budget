const { SignJWT, importPKCS8, jwtVerify, importSPKI } = require('jose');

const PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg3afunadIWIeRCIlv
F8ZLg1Pp3GZpnyzKn8VjDBWDDFihRANCAATdqigaGn5GF2PlXrg0WOlNZ9Ky3BNQ
BUvdKd+z2CnFeXQMHtAkXlf8gpK+Osogc2WWPxbE6PWK/BmbSgOqcfOC
-----END PRIVATE KEY-----`;

const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE3aooGhp+Rhdj5V64NFjpTWfSstwT
UAVL3Snfs9gpxXl0DB7QJF5X/IKSvjrKIHNllj8WxOj1ivwZm0oDqnHzgg==
-----END PUBLIC KEY-----`;

async function testBackpackFlow() {
  console.log("1. Generating signed JWT License Key via ES256 PKCS8 Private Key...");
  const privateKey = await importPKCS8(PRIVATE_KEY_PEM, 'ES256');
  const jwt = await new SignJWT({ pro: true, appUserId: 'test-user-123' })
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuedAt()
    .setIssuer('urn:pacific-budget:edge')
    .sign(privateKey);

  console.log("   Generated JWT:", jwt.slice(0, 30) + "...");

  console.log("\n2. Verifying JWT offline using SPKI Public Key...");
  const publicKey = await importSPKI(PUBLIC_KEY_PEM, 'ES256');
  const { payload } = await jwtVerify(jwt, publicKey, { issuer: 'urn:pacific-budget:edge' });
  
  if (payload.pro === true) {
    console.log("   ✅ Offline JWT verification PASSED! Signature is valid.");
  } else {
    throw new Error("   ❌ Offline JWT verification FAILED!");
  }

  console.log("\n3. Testing Excel payload injection structure (_SysSettings tab)...");
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();
  const sysSettings = [{ key: "proLicenseKey", value: jwt }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sysSettings), "_SysSettings");

  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const readWb = XLSX.read(buf, { type: "array" });
  const sysSheet = readWb.Sheets["_SysSettings"];

  if (sysSheet) {
    const rows = XLSX.utils.sheet_to_json(sysSheet);
    const keyRow = rows.find(r => r.key === "proLicenseKey");
    if (keyRow && keyRow.value === jwt) {
      console.log("   ✅ Excel _SysSettings sheet payload injection & extraction PASSED!");
    } else {
      throw new Error("   ❌ SheetJS payload extraction mismatched!");
    }
  } else {
    throw new Error("   ❌ _SysSettings sheet missing!");
  }

  console.log("\n🎉 ALL BACKPACK SYNC VERIFICATION TESTS PASSED SUCCESSFULLY!\n");
}

testBackpackFlow().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
