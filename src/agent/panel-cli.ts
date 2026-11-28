#!/usr/bin/env node
/**
 * Started by the AE Agent panel with `node panel-cli.js <jobId>`.
 * After Effects is frozen until this returns, so it re-launches itself in the background and exits at once.
 * `node panel-cli.js --paste <name>` saves the clipboard's picture as <name>.png in the jobs folder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { JOB_ID, panelJobsDir, runPanelJob } from './panel-job.js';
import { saveClipboardImage } from './clipboard-image.js';

const [first, second] = process.argv.slice(2);

if (first === '--run' && second && JOB_ID.test(second)) {
  await runPanelJob(second);
} else if (first === '--paste' && second && JOB_ID.test(second)) {
  // The panel reads stdout only, so errors go there too.
  try {
    fs.mkdirSync(panelJobsDir(), { recursive: true });
    console.log(saveClipboardImage(path.join(panelJobsDir(), `${second}.png`)) ? 'AE_AGENT_PASTED' : 'AE_AGENT_NO_IMAGE');
  } catch (err: any) {
    console.log(err?.message || String(err));
  }
} else if (first && JOB_ID.test(first)) {
  spawn(process.execPath, [...process.execArgv, process.argv[1], '--run', first], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  }).unref();
  console.log('AE_AGENT_STARTED'); // the panel checks for this
} else {
  console.error('Usage: panel-cli <jobId>   (started by the AE Agent panel inside After Effects)');
  process.exit(1);
}
