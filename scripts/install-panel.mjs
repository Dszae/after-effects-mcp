#!/usr/bin/env node
// Installs the AE Agent panel into After Effects. Run with `npm run install-panel` (it builds first).
import { installPanel } from '../dist/agent/panel-install.js';

const LABELS = { 'claude-code': 'Claude Code (claude)', codex: 'Codex (codex)', antigravity: 'Antigravity (agy)' };

try {
  const { files, apps } = installPanel();
  console.log('Installed the AE Agent panel:');
  for (const file of files) console.log(`  ${file}`);
  console.log('\nSign-in apps the panel can use:');
  for (const [engine, where] of Object.entries(apps)) console.log(`  ${LABELS[engine]}: ${where}`);
  console.log(
    '\nRestart After Effects, then open Window > AE Agent.jsx. In its Settings tab pick Claude, ChatGPT (Codex) or Antigravity.' +
      '\nIf you install one of these apps later, sign in to it once in a terminal and run npm run install-panel again.'
  );
} catch (err) {
  console.error(`Could not install the panel: ${err.message}`);
  process.exit(1);
}
//cristiano suiii
