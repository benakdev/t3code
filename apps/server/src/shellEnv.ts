/**
 * Shell environment resolution utilities.
 *
 * When the app is launched from a GUI (e.g., AppImage, Dock, file manager)
 * rather than from a terminal, `process.env.PATH` is often a minimal system
 * PATH that does not include paths added by shell initialization scripts such
 * as `~/.bashrc`, `~/.zprofile`, or the hooks installed by Node version
 * managers like `fnm`, `nvm`, or `n`.
 *
 * This means that `codex`, which is typically installed as an npm package
 * under a version-manager-managed Node, cannot be found – even when the user
 * provides its full absolute path, because the npm wrapper script contains a
 * `#!/usr/bin/env node` shebang that will also fail to locate `node`.
 *
 * The standard remedy (used by VS Code and similar tools) is to spawn a short-
 * lived login shell and capture the PATH it produces.  The result is cached so
 * the shell is only started once per server process lifetime.
 *
 * @module shellEnv
 */
import { spawnSync } from "node:child_process";

const LOGIN_SHELL_TIMEOUT_MS = 5_000;

let _resolved = false;
let _cachedPath: string | undefined;

/**
 * Returns the PATH that the user's login shell would produce.
 *
 * On Windows the current `process.env.PATH` is returned unchanged because
 * Windows does not have a POSIX login-shell convention.
 *
 * On Unix-like systems the function spawns `$SHELL -l -c "echo $PATH"` (or
 * `/bin/sh -l -c "echo $PATH"` when `$SHELL` is unset) and returns its
 * stdout.  If the shell invocation fails for any reason the function falls
 * back to `process.env.PATH`.
 *
 * The result is cached; subsequent calls return the same value without
 * spawning a new shell.
 */
export function resolveLoginShellPath(): string | undefined {
  if (process.platform === "win32") {
    return process.env.PATH;
  }

  if (_resolved) {
    return _cachedPath;
  }

  _resolved = true;

  const shell = process.env.SHELL ?? "/bin/sh";

  try {
    const result = spawnSync(shell, ["-l", "-c", "echo $PATH"], {
      encoding: "utf8",
      timeout: LOGIN_SHELL_TIMEOUT_MS,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout = result.stdout?.trim();
    // Take the last non-empty line to guard against shell init scripts that
    // print text to stdout before our command runs.
    const lastLine = stdout?.split(/\r?\n/).filter(Boolean).pop()?.trim();
    if (result.status === 0 && lastLine) {
      _cachedPath = lastLine;
      return _cachedPath;
    }
  } catch {
    // Fall through to use the current process PATH as a fallback.
  }

  _cachedPath = process.env.PATH;
  return _cachedPath;
}

/**
 * Returns an `env` object suitable for use in `child_process.spawn` /
 * `spawnSync` calls that need access to the user's full shell environment.
 *
 * All variables from `process.env` are preserved.  On Unix the `PATH` entry
 * is replaced with the login shell's PATH so that binaries installed by tools
 * like `fnm` or `nvm` are discoverable.  An optional `extra` object can
 * supply additional overrides (e.g. `CODEX_HOME`).
 */
export function getSpawnEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const shellPath = resolveLoginShellPath();
  return {
    ...process.env,
    ...(shellPath !== undefined ? { PATH: shellPath } : {}),
    ...extra,
  };
}

/**
 * Resets the cached PATH so the next call to `resolveLoginShellPath` will
 * re-query the login shell.  Only intended for use in tests.
 *
 * @internal
 */
export function _resetLoginShellPathCache(): void {
  _resolved = false;
  _cachedPath = undefined;
}
