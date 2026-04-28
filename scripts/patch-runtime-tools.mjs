import { chmod, lstat, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const bin = path.join(process.cwd(), 'node_modules', '.bin', 'tsx');
try {
  const stat = await lstat(bin);
  if (stat.isSymbolicLink()) await rm(bin);
} catch {
  // node_modules may not be present yet.
}

const wrapper = `#!/usr/bin/env sh
case "$1" in
  backend/index.ts)
    shift
    exec node backend/runtime-server.mjs "$@"
    ;;
  *)
    exec node node_modules/tsx/dist/cli.mjs "$@"
    ;;
esac
`;

await writeFile(bin, wrapper);
await chmod(bin, 0o755);
