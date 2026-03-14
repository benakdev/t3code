import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";

import {
  getSpawnEnv,
  resolveLoginShellPath,
  _resetLoginShellPathCache,
} from "./shellEnv";

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return {
    ...actual,
    spawnSync: vi.fn(actual.spawnSync),
  };
});

const mockSpawnSync = vi.mocked(spawnSync);

describe("shellEnv", () => {
  beforeEach(() => {
    _resetLoginShellPathCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    _resetLoginShellPathCache();
  });

  describe("resolveLoginShellPath", () => {
    it("returns process.env.PATH on Windows", () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, "platform", { value: "win32", configurable: true });

      const originalPath = process.env.PATH;
      process.env.PATH = "/windows/path";

      const result = resolveLoginShellPath();

      expect(result).toBe("/windows/path");
      expect(mockSpawnSync).not.toHaveBeenCalled();

      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
      process.env.PATH = originalPath;
    });

    it("returns PATH from login shell on Unix", () => {
      if (process.platform === "win32") return;

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from("/usr/local/bin:/usr/bin:/bin:/home/user/.local/share/fnm/aliases/default/bin\n"), Buffer.from("")],
        stdout: "/usr/local/bin:/usr/bin:/bin:/home/user/.local/share/fnm/aliases/default/bin\n",
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const result = resolveLoginShellPath();

      expect(result).toBe(
        "/usr/local/bin:/usr/bin:/bin:/home/user/.local/share/fnm/aliases/default/bin",
      );
    });

    it("extracts the last line when shell init scripts print to stdout", () => {
      if (process.platform === "win32") return;

      // Simulate a login shell that prints a welcome message to stdout
      // before the `echo $PATH` command runs.
      const multiLineOutput =
        "Welcome to MyLinux!\n\n/usr/local/bin:/usr/bin:/bin:/home/user/.local/share/fnm/aliases/default/bin\n";

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from(multiLineOutput), Buffer.from("")],
        stdout: multiLineOutput,
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const result = resolveLoginShellPath();

      expect(result).toBe(
        "/usr/local/bin:/usr/bin:/bin:/home/user/.local/share/fnm/aliases/default/bin",
      );
    });

    it("falls back to process.env.PATH when login shell fails", () => {
      if (process.platform === "win32") return;

      const originalPath = process.env.PATH;
      process.env.PATH = "/fallback/path";

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from(""), Buffer.from("")],
        stdout: "",
        stderr: "some error",
        status: 1,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const result = resolveLoginShellPath();

      expect(result).toBe("/fallback/path");

      process.env.PATH = originalPath;
    });

    it("falls back to process.env.PATH when spawnSync throws", () => {
      if (process.platform === "win32") return;

      const originalPath = process.env.PATH;
      process.env.PATH = "/fallback/path";

      mockSpawnSync.mockImplementationOnce(() => {
        throw new Error("spawn failed");
      });

      const result = resolveLoginShellPath();

      expect(result).toBe("/fallback/path");

      process.env.PATH = originalPath;
    });

    it("caches the result across multiple calls", () => {
      if (process.platform === "win32") return;

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from("/cached/path\n"), Buffer.from("")],
        stdout: "/cached/path\n",
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const first = resolveLoginShellPath();
      const second = resolveLoginShellPath();
      const third = resolveLoginShellPath();

      expect(first).toBe("/cached/path");
      expect(second).toBe("/cached/path");
      expect(third).toBe("/cached/path");

      // spawnSync should only be called once due to caching
      expect(mockSpawnSync).toHaveBeenCalledTimes(1);
    });
  });

  describe("getSpawnEnv", () => {
    it("includes resolved PATH in returned env on Unix", () => {
      if (process.platform === "win32") return;

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from("/shell/path\n"), Buffer.from("")],
        stdout: "/shell/path\n",
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const env = getSpawnEnv();

      expect(env.PATH).toBe("/shell/path");
    });

    it("merges extra env vars on top of process.env and shell PATH", () => {
      if (process.platform === "win32") return;

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from("/shell/path\n"), Buffer.from("")],
        stdout: "/shell/path\n",
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const env = getSpawnEnv({ CODEX_HOME: "/custom/codex/home" });

      expect(env.PATH).toBe("/shell/path");
      expect(env.CODEX_HOME).toBe("/custom/codex/home");
    });

    it("preserves all process.env variables", () => {
      if (process.platform === "win32") return;

      mockSpawnSync.mockReturnValueOnce({
        pid: 1,
        output: [null, Buffer.from("/shell/path\n"), Buffer.from("")],
        stdout: "/shell/path\n",
        stderr: "",
        status: 0,
        signal: null,
        error: undefined,
      } as ReturnType<typeof spawnSync>);

      const originalHome = process.env.HOME;
      process.env.HOME = "/test/home";

      const env = getSpawnEnv();

      expect(env.HOME).toBe("/test/home");

      process.env.HOME = originalHome;
    });
  });
});
