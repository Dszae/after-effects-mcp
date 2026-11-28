#!/usr/bin/env node
/**
 * Started by the AE Agent panel with `node panel-cli.js <jobId>`.
 * After Effects is frozen until this returns, so it re-launches itself in the background and exits at once.
 */
import { spawn } from 'node:child_process';
import { JOB_ID, runPanelJob } from './panel-job.js';

const [first, second] = process.argv.slice(2);

if (first === '--run' && second && JOB_ID.test(second)) {
  await runPanelJob(second);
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
