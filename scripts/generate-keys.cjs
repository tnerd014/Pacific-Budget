const { generateKeyPair, exportPKCS8, exportSPKI } = require('jose');

async function main() {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  const pkcs8 = await exportPKCS8(privateKey);
  const spki = await exportSPKI(publicKey);

  console.log('\n=== PRO_PRIVATE_KEY (Add to Supabase Edge Function Secrets) ===');
  console.log(pkcs8);

  console.log('\n=== PRO_PUBLIC_KEY (Update in src/lib/crypto-verify.ts) ===');
  console.log(spki);
}

main().catch(console.error);
