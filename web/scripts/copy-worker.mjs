import { copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
copyFileSync(join(root, 'worker.js'), join(root, 'site-build', '_worker.js'));
console.log('Copied worker.js -> site-build/_worker.js');
