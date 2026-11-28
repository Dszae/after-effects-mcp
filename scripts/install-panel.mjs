#!/usr/bin/env node
// Installs the AE Agent panel into After Effects. Run with `npm run install-panel` (it builds first).
import { installPanel } from '../dist/agent/panel-install.js';

try {
  const installed = installPanel();
  console.log('Installed the AE Agent panel:');
  for (const file of installed) console.log(`  ${file}`);
  console.log('\nRestart After Effects, then open Window > AE Agent.jsx and add your API key in its Settings tab.');
} catch (err) {
  console.error(`Could not install the panel: ${err.message}`);
  process.exit(1);
}
