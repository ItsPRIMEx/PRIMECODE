import { app } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const CLIENT_ID = "1582763097884463206";
const BUTTONS = [
  { label: "Download", url: "https://getprimecode.pages.dev/api/downloads/desktop" },
  { label: "Discord Server", url: "https://discord.gg/syj7VbRSyh" },
];
const LOG_PATH = process.env.PRIMECODE_RPC_LOG || "";

function log(message) {
  if (!LOG_PATH) return;
  try {
    fs.appendFileSync(LOG_PATH, `${new Date().toISOString()} [rpc] ${message}\n`);
  } catch {}
}

function ipcPaths() {
  const paths = [];
  if (process.platform === "win32") {
    for (let i = 0; i < 10; i += 1) {
      paths.push(`\\\\?\\pipe\\discord-ipc-${i}`);
      paths.push(`\\\\.\\pipe\\discord-ipc-${i}`);
    }
    return paths;
  }
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || os.tmpdir();
  const dirs = [
    base,
    path.join(base, "app", "com.discordapp.Discord"),
    path.join(base, "app", "com.discordapp.DiscordCanary"),
    path.join(base, "snap.discord"),
  ];
  for (const dir of dirs) for (let i = 0; i < 10; i += 1) paths.push(path.join(dir, `discord-ipc-${i}`));
  return paths;
}

function makeFrame(op, body) {
  const frame = Buffer.allocUnsafe(8 + body.length);
  frame.writeInt32LE(op, 0);
  frame.writeInt32LE(body.length, 4);
  body.copy(frame, 8);
  return frame;
}

function frameFor(op, payload) {
  return makeFrame(op, Buffer.from(JSON.stringify(payload), "utf8"));
}

function tryPipe(pipePath) {
  return new Promise((resolve) => {
    let socket;
    try {
      socket = net.createConnection(pipePath);
    } catch {
      resolve(null);
      return;
    }
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(null);
    };
    socket.setTimeout(2000, fail);
    socket.once("error", fail);
    socket.once("connect", () => {
      if (settled) {
        socket.destroy();
        return;
      }
      settled = true;
      socket.setTimeout(0);
      socket.removeListener("error", fail);
      socket.on("error", () => {});
      resolve(socket);
    });
  });
}

let socket = null;
let buffer = Buffer.alloc(0);
let ready = false;
let connecting = false;
let stopped = true;
let started = false;
let attempt = 0;
let activeSince = Date.now();
let lastNonce = "";
let reconnectTimer = null;
let activityTimer = null;
let readyTimer = null;

const READY_TIMEOUT_MS = 10000;

function sendRawFrame(op, body) {
  if (!socket || socket.destroyed || !socket.writable) return false;
  try {
    socket.write(makeFrame(op, body));
    return true;
  } catch (error) {
    log(`write failed: ${error.message}`);
    return false;
  }
}

function sendFrame(op, payload) {
  return sendRawFrame(op, Buffer.from(JSON.stringify(payload), "utf8"));
}

function clearReadyTimer() {
  if (!readyTimer) return;
  clearTimeout(readyTimer);
  readyTimer = null;
}

function clearActivityTimer() {
  if (!activityTimer) return;
  clearTimeout(activityTimer);
  activityTimer = null;
}

function scheduleActivityRetry() {
  if (stopped || activityTimer) return;
  activityTimer = setTimeout(() => {
    activityTimer = null;
    if (ready) setActivity();
  }, 15000);
  activityTimer.unref?.();
}

function setActivity() {
  if (stopped || !ready) return;
  const nonce = crypto.randomUUID();
  lastNonce = nonce;
  const ok = sendFrame(1, {
    cmd: "SET_ACTIVITY",
    args: {
      pid: process.pid,
      activity: {
        details: "Prime Code",
        state: "AI coding agent",
        timestamps: { start: activeSince },
        buttons: BUTTONS,
      },
    },
    nonce,
  });
  log(`SET_ACTIVITY sent nonce=${nonce} ok=${ok}`);
  if (!ok) scheduleActivityRetry();
}

function handleFrame(op, body, source) {
  if (op === 3) {
    if (socket === source && !source.destroyed) {
      try {
        source.write(makeFrame(4, body));
      } catch (error) {
        log(`pong failed: ${error.message}`);
      }
    }
    return;
  }
  if (op === 2) {
    log("received CLOSE");
    source.destroy();
    return;
  }
  if (op !== 1) return;

  let message;
  try {
    message = JSON.parse(body.toString("utf8"));
  } catch (error) {
    log(`bad JSON: ${error.message}`);
    return;
  }

  if (message.cmd === "DISPATCH" && message.evt === "READY") {
    log("READY");
    clearReadyTimer();
    ready = true;
    attempt = 0;
    setActivity();
    return;
  }

  if (message.cmd === "SET_ACTIVITY" && message.nonce === lastNonce) {
    if (message.evt === "ERROR") {
      log(`SET_ACTIVITY error: ${JSON.stringify(message.data)}`);
      scheduleActivityRetry();
    } else {
      log(`SET_ACTIVITY response: ${JSON.stringify(message.data)}`);
    }
  }
}

function handleData(chunk, source) {
  if (socket !== source) return;
  buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
  while (buffer.length >= 8) {
    const op = buffer.readInt32LE(0);
    const length = buffer.readInt32LE(4);
    if (length < 0 || length > 16 * 1024 * 1024) {
      log(`invalid frame length ${length}`);
      source.destroy();
      return;
    }
    if (buffer.length < 8 + length) return;
    const body = buffer.subarray(8, 8 + length);
    buffer = buffer.subarray(8 + length);
    handleFrame(op, body, source);
    if (socket !== source) return;
  }
}

async function connect() {
  if (stopped || connecting || socket) return;
  connecting = true;
  let found = null;
  try {
    for (const pipePath of ipcPaths()) {
      if (stopped) break;
      const candidate = await tryPipe(pipePath);
      if (candidate) {
        found = { socket: candidate, path: pipePath };
        break;
      }
    }
  } catch (error) {
    log(`connect failed: ${error.message}`);
  } finally {
    connecting = false;
  }
  if (stopped) {
    found?.socket.destroy();
    return;
  }
  if (!found) {
    scheduleReconnect("no Discord IPC pipe");
    return;
  }

  const source = found.socket;
  socket = source;
  buffer = Buffer.alloc(0);
  ready = false;
  log(`connected ${found.path}`);
  readyTimer = setTimeout(() => {
    readyTimer = null;
    if (socket === source && !ready) {
      log("handshake timed out");
      source.destroy();
    }
  }, READY_TIMEOUT_MS);
  readyTimer.unref?.();
  source.on("data", (chunk) => handleData(chunk, source));
  source.on("error", (error) => {
    if (socket === source) log(`socket error: ${error.message}`);
  });
  source.on("close", () => {
    if (socket !== source) return;
    socket = null;
    buffer = Buffer.alloc(0);
    ready = false;
    clearReadyTimer();
    clearActivityTimer();
    log("socket closed");
    scheduleReconnect("socket closed");
  });
  sendFrame(0, { v: 1, client_id: CLIENT_ID });
}

function scheduleReconnect(reason) {
  if (stopped || reconnectTimer) return;
  const delays = [5000, 10000, 20000, 30000];
  const delay = delays[Math.min(attempt, delays.length - 1)];
  attempt += 1;
  log(`reconnect in ${delay}ms (${reason})`);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
  reconnectTimer.unref?.();
}

export function startRpc() {
  if (started) return;
  started = true;
  stopped = false;
  attempt = 0;
  activeSince = Date.now();
  log(`starting pid=${process.pid} client=${CLIENT_ID}`);
  connect();
}

export function stopRpc() {
  if (!started) return;
  started = false;
  stopped = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  clearReadyTimer();
  clearActivityTimer();
  const source = socket;
  socket = null;
  ready = false;
  buffer = Buffer.alloc(0);
  if (source) {
    try {
      if (!source.destroyed && source.writable) {
        const frame = frameFor(1, {
          cmd: "SET_ACTIVITY",
          args: { pid: process.pid, activity: null },
          nonce: crypto.randomUUID(),
        });
        source.end(frame);
        log("clearing activity");
      } else {
        source.destroy();
      }
    } catch (error) {
      log(`stop error: ${error.message}`);
      try {
        source.destroy();
      } catch {}
    }
    const timer = setTimeout(() => {
      try {
        source.destroy();
      } catch {}
    }, 500);
    timer.unref?.();
  }
  log("stopped");
}

if (app && typeof app.whenReady === "function") {
  app.whenReady().then(startRpc, (error) => log(`whenReady failed: ${error?.message ?? error}`));
  app.on("before-quit", stopRpc);
  app.on("will-quit", stopRpc);
}
