/**
 * When Claude Code starts this server, its environment carries that session's own variables
 * (CLAUDECODE, a local proxy in ANTHROPIC_BASE_URL, session tokens). After Effects launched from here,
 * and any agent CLI started from After Effects, must not inherit them: a nested `claude` refuses to run
 * or talks to a proxy that is gone.
 */
const SESSION_VAR = /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$|ANTHROPIC_BASE_URL$)/;
// User configuration that shares the prefix.
const USER_CONFIG = new Set(['CLAUDE_CODE_GIT_BASH_PATH', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']);

export function withoutAgentSessionEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  // Without CLAUDECODE these variables were set by the user, so keep them.
  if (!env.CLAUDECODE) return { ...env };
  return Object.fromEntries(Object.entries(env).filter(([key]) => USER_CONFIG.has(key) || !SESSION_VAR.test(key)));
}
