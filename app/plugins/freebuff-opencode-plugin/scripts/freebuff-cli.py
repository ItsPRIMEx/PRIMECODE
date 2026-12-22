#!/usr/bin/env python3
"""Ask the installed official Freebuff CLI one question and return its answer.

The CLI is the supported way to use Freebuff free mode. This helper drives its
real terminal UI through a PTY, then reads the CLI's own local chat transcript.
It never calls Freebuff's chat API directly.

On Windows the PTY is provided by pywinpty (ConPTY), so install it with
`python -m pip install pywinpty`. On Linux/macOS the standard library `pty`
module is used, with no extra dependencies.

Progress is printed as newline-delimited JSON while the CLI works:

    {"type":"reasoning","text":"..."}   chain of thought
    {"type":"activity","text":"..."}    tool call / command being executed
    {"type":"content","text":"..."}     user-facing answer text as it grows
    {"type":"result","ok":true,...}     final result

Diagnostics go to stderr only when FREEBUFF_CLI_DEBUG=1.
"""

import argparse
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from pathlib import Path

IS_WINDOWS = os.name == "nt"

if IS_WINDOWS:
    import msvcrt
    from winpty import PtyProcess
else:
    import fcntl
    import pty
    import select
    import signal

DEBUG = os.environ.get("FREEBUFF_CLI_DEBUG") == "1"

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except Exception:
        pass


def debug(message):
    if DEBUG:
        print(f"[freebuff-cli] {message}", file=sys.stderr, flush=True)


def emit(event):
    print(json.dumps(event, ensure_ascii=False), flush=True)


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


@contextmanager
def config_lock(lock_path):
    """Cross-process lock around the shared CLI settings file."""
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(lock_path), os.O_RDWR | os.O_CREAT, 0o600)
    try:
        if IS_WINDOWS:
            if os.fstat(fd).st_size == 0:
                os.write(fd, b"0")
            while True:
                try:
                    os.lseek(fd, 0, os.SEEK_SET)
                    msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    time.sleep(0.1)
            try:
                yield
            finally:
                try:
                    os.lseek(fd, 0, os.SEEK_SET)
                    msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
                except OSError:
                    pass
        else:
            fcntl.flock(fd, fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


class PosixTerminal:
    def __init__(self, command, cwd, env):
        master, slave = pty.openpty()
        self.master = master
        self.process = subprocess.Popen(
            command,
            stdin=slave,
            stdout=slave,
            stderr=slave,
            env=env,
            cwd=cwd,
            close_fds=True,
            start_new_session=True,
        )
        self.pid = self.process.pid
        os.close(slave)

    def write_bytes(self, data, timeout=60):
        """Write to a PTY in small chunks, waiting for the CLI to drain its buffer."""
        view = memoryview(data)
        deadline = time.time() + timeout
        while view:
            remaining = deadline - time.time()
            if remaining <= 0:
                raise TimeoutError("timed out writing the prompt to the Freebuff CLI")
            _, writable, _ = select.select([], [self.master], [], min(1.0, remaining))
            if not writable:
                continue
            written = os.write(self.master, view[:1024])
            view = view[written:]

    def pump(self, seconds, raw, deadline):
        end = min(time.time() + seconds, deadline)
        while time.time() < end:
            readable, _, _ = select.select([self.master], [], [], 0.2)
            if not readable:
                continue
            try:
                data = os.read(self.master, 65536)
            except OSError:
                return
            if not data:
                return
            raw.extend(data)

    def stop(self, raw, deadline):
        try:
            self.write_bytes(b"/exit\r")
        except OSError:
            pass
        self.pump(3, raw, deadline)
        try:
            self.write_bytes(b"\x03")
        except OSError:
            pass
        self.pump(1, raw, deadline)
        self.kill()

    def kill(self):
        """Stop the CLI wrapper and every process it spawned."""
        try:
            os.killpg(self.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            self.process.wait(timeout=3)
        except Exception:
            pass
        # The wrapper can exit while its real CLI binary is still alive. Always
        # follow up with SIGKILL on the whole group before settings are restored.
        try:
            os.killpg(self.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        try:
            self.process.wait(timeout=1)
        except Exception:
            pass

    def exit_code(self):
        return self.process.returncode

    def close(self):
        try:
            os.close(self.master)
        except OSError:
            pass


class WindowsTerminal:
    def __init__(self, command, cwd, env):
        self.process = PtyProcess.spawn(
            command,
            cwd=cwd,
            env=env,
            dimensions=(40, 160),
        )
        self.pid = self.process.pid
        self.chunks = queue.Queue()
        self.reader = threading.Thread(target=self._read_loop, daemon=True)
        self.reader.start()

    def _read_loop(self):
        try:
            while True:
                data = self.process.read(4096)
                if data:
                    self.chunks.put(data.encode("utf-8"))
        except Exception:
            pass
        finally:
            self.chunks.put(None)

    def write_bytes(self, data, timeout=60):
        text = data.decode("utf-8") if isinstance(data, bytes) else str(data)
        deadline = time.time() + timeout
        index = 0
        while index < len(text):
            if time.time() > deadline:
                raise TimeoutError("timed out writing the prompt to the Freebuff CLI")
            chunk = text[index:index + 512]
            try:
                written = self.process.write(chunk)
            except EOFError:
                raise
            except Exception:
                written = 0
            if isinstance(written, int) and written > 0:
                index += len(chunk)
                time.sleep(0.003)
            else:
                time.sleep(0.05)

    def pump(self, seconds, raw, deadline):
        end = min(time.time() + seconds, deadline)
        while True:
            remaining = end - time.time()
            if remaining <= 0:
                break
            try:
                chunk = self.chunks.get(timeout=min(0.1, remaining))
            except queue.Empty:
                continue
            if chunk is None:
                time.sleep(max(0.0, min(0.05, end - time.time())))
                break
            raw.extend(chunk)

    def stop(self, raw, deadline):
        for sequence, wait_seconds in ((b"/exit\r", 3), (b"\x03", 1)):
            try:
                self.write_bytes(sequence)
            except Exception:
                pass
            self.pump(wait_seconds, raw, deadline)
        self.kill()

    def kill(self):
        """Stop the CLI and every process it spawned."""
        if self.pid:
            try:
                subprocess.run(
                    ["taskkill", "/PID", str(self.pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=10,
                )
            except Exception:
                pass
        try:
            if self.process.isalive():
                self.process.terminate(force=True)
        except Exception:
            pass

    def exit_code(self):
        try:
            return self.process.exitstatus
        except Exception:
            return None

    def close(self):
        try:
            self.process.close(force=False)
        except Exception:
            pass


def describe_tool(block):
    """Turn a transcript tool block into one readable activity line."""
    name = str(block.get("toolName") or "tool")
    payload = block.get("input")
    detail = ""
    if isinstance(payload, dict):
        for key in ("command", "cmd", "path", "paths", "query", "pattern"):
            if key in payload:
                value = payload[key]
                detail = " ".join(map(str, value)) if isinstance(value, list) else str(value)
                break
        if not detail:
            detail = json.dumps(payload, ensure_ascii=False)[:200]
    elif payload:
        detail = str(payload)[:200]
    line = f"? {name}"
    if detail:
        line += f" - {detail}"
    output = str(block.get("output") or "").strip()
    if output:
        preview = output[:200].replace("\n", " ")
        line += f"\n? {preview}"
    return line + "\n"


def block_text(block):
    return str(block.get("content") or "")


def resolve_cli(config):
    configured = os.environ.get("FREEBUFF_CLI")
    if configured:
        candidate = Path(configured).expanduser()
        if candidate.exists():
            return str(candidate)
        return shutil.which(configured) or configured
    if IS_WINDOWS:
        native = config / "freebuff.exe"
        if native.exists():
            return str(native)
    else:
        native = config / "freebuff"
        if native.exists() and os.access(native, os.X_OK):
            return str(native)
    return shutil.which("freebuff")


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--model-key", required=True)
    parser.add_argument("--cwd", required=True)
    parser.add_argument("--timeout", type=int, default=180000)
    parser.add_argument("--continue", dest="conversation_id", default="")
    return parser.parse_args()


def main():
    args = parse_args()
    prompt = args.prompt
    config = Path(os.environ.get("FREEBUFF_CONFIG_DIR", Path.home() / ".config" / "manicode"))
    settings = config / "settings.json"
    projects = config / "projects"
    cli = resolve_cli(config)

    if not cli:
        emit({"type": "result", "ok": False, "text": "", "error": "freebuff CLI not found in PATH"})
        return

    config.mkdir(parents=True, exist_ok=True)
    lock_path = config / ".freebuff-integration.lock"
    with config_lock(lock_path):
        original_raw = settings.read_bytes() if settings.exists() else None
        original_text = original_raw.decode("utf-8-sig") if original_raw is not None else ""
        original = json.loads(original_text) if original_text.strip() else {}
        modified = dict(original)
        modified["freebuffModelKey"] = args.model_key
        write_json(settings, modified)
        debug(f"temporarily selected model {args.model_key}")

        baseline = set()
        if projects.exists():
            baseline = {str(path) for path in projects.glob("*/chats/*/chat-messages.json")}

        # A continued chat is updated in place, so it must not be treated as a
        # pre-existing conversation to skip. If the id is stale, fall back to a
        # fresh chat and report the new id in the result.
        active_conversation = args.conversation_id
        target = None
        if active_conversation:
            matches = list(projects.glob(f"*/chats/{active_conversation}/chat-messages.json")) if projects.exists() else []
            if matches:
                target = str(matches[0])
                baseline.discard(target)
                debug(f"continuing Freebuff chat {active_conversation}")
            else:
                debug(f"Freebuff chat {active_conversation} not found; starting a new chat")
                active_conversation = ""

        env = os.environ.copy()
        env["TERM"] = "xterm-256color"
        command = [cli, "--cwd", args.cwd, "--trust-agents"]
        if active_conversation:
            command += ["--continue", active_conversation]
        terminal = WindowsTerminal(command, args.cwd, env) if IS_WINDOWS else PosixTerminal(command, args.cwd, env)

        raw = bytearray()
        started = time.time()
        deadline = started + max(10, args.timeout / 1000)

        def pump(seconds):
            terminal.pump(seconds, raw, deadline)

        def restore():
            if original_raw is None:
                settings.unlink(missing_ok=True)
            else:
                settings.write_bytes(original_raw)

        answer = ""
        error = ""
        emitted = {}
        try:
            # Wait until the CLI's input box is on screen before typing.
            while time.time() < min(started + 30, deadline):
                pump(0.2)
                lower = bytes(raw[-200000:]).lower()
                if (
                    b"coding task" in lower
                    or b"current task" in lower
                    or b"enter a" in lower
                    or b"session active" in lower
                ):
                    break
            pump(0.5)
            debug(f"cli input ready after {time.time() - started:.1f}s")

            # The CLI paints a legacy model chip first, then swaps in the account
            # catalog and applies freebuffModelKey. Typing before the swap submits
            # the legacy default and trips its usage gate, so wait for the catalog
            # tier label ("Balanced"/"Efficient"/"Powerful") before sending.
            catalog_deadline = min(started + 20, deadline)
            while time.time() < catalog_deadline:
                pump(0.2)
                tail = bytes(raw[-200000:])
                if b"Balanced" in tail or b"Efficient" in tail or b"Powerful" in tail:
                    break
            pump(0.8)
            debug(f"catalog ready after {time.time() - started:.1f}s")

            terminal.write_bytes(prompt.encode("utf-8") + b"\r")

            while time.time() < deadline and not answer:
                pump(0.25)
                if not projects.exists():
                    continue
                candidates = (
                    [Path(target)]
                    if target
                    else [
                        path for path in sorted(projects.glob("*/chats/*/chat-messages.json"))
                        if str(path) not in baseline
                    ]
                )
                for path in candidates:
                    try:
                        messages = json.loads(path.read_text(encoding="utf-8"))
                    except Exception:
                        continue
                    indices = [
                        index for index, message in enumerate(messages)
                        if message.get("variant") == "user" and message.get("content") == prompt
                    ]
                    if not indices:
                        continue
                    for message in messages[indices[-1] + 1:]:
                        if message.get("variant") != "ai":
                            continue
                        identifier = str(message.get("id") or path.name)
                        blocks = message.get("blocks") or []
                        for position, block in enumerate(blocks):
                            if not isinstance(block, dict):
                                continue
                            key = (identifier, position, block.get("type"))
                            kind = block.get("type")
                            if kind == "text":
                                text = block_text(block)
                                sent = emitted.get(key, 0)
                                if len(text) > sent:
                                    delta = text[sent:]
                                    emitted[key] = len(text)
                                    if block.get("textType") == "reasoning":
                                        emit({"type": "reasoning", "text": delta})
                                    else:
                                        emit({"type": "content", "text": delta})
                            elif kind == "tool":
                                line = describe_tool(block)
                                if emitted.get(key) != line:
                                    emitted[key] = line
                                    emit({"type": "activity", "text": line})
                        if not message.get("isComplete"):
                            continue
                        visible = [
                            block_text(block) for block in blocks
                            if isinstance(block, dict)
                            and block.get("type") == "text"
                            and block.get("textType") != "reasoning"
                            and block_text(block).strip()
                        ]
                        answer = "".join(visible).strip()
                        if not answer:
                            answer = "".join(
                                block_text(block) for block in blocks
                                if isinstance(block, dict) and block.get("type") == "text"
                            ).strip()
                        if answer:
                            active_conversation = active_conversation or path.parent.name
                            debug(f"answer found in {path}")
                            break
                    if answer:
                        break

            if not answer:
                error = "official Freebuff CLI did not return an answer before the timeout"
        except Exception as exc:
            error = f"official Freebuff CLI helper failed: {exc}"
            debug(error)
        finally:
            try:
                terminal.stop(raw, deadline)
            finally:
                restore()
                if DEBUG:
                    (config / f".freebuff-cli-raw-{os.getpid()}.log").write_bytes(bytes(raw[-200000:]))
                try:
                    terminal.close()
                except Exception:
                    pass

        emit({
            "type": "result",
            "ok": bool(answer),
            "text": answer,
            "error": error,
            "conversationId": active_conversation,
            "exitCode": terminal.exit_code(),
        })


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit({"type": "result", "ok": False, "text": "", "error": str(exc)})
