import { mkdirSync, rmSync } from 'node:fs';

const outputDir = 'dist-electron';

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });
console.log(`Cleaned Electron build output: ${outputDir}`);
