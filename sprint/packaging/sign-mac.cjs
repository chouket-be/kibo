// Apple Silicon refuses to run an application whose seal is broken. Without an Apple developer
// account, an "ad hoc" signature restores it; the student still has to allow the first launch.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

module.exports = async (context) => {
  if (context.electronPlatformName !== 'darwin') return;
  const tool = join(__dirname, '../build/cache/apple-codesign-0.29.0-x86_64-unknown-linux-musl/rcodesign');
  execFileSync(tool, ['sign', join(context.appOutDir, 'Sprint.app')], { stdio: ['ignore', 'ignore', 'inherit'] });
};
