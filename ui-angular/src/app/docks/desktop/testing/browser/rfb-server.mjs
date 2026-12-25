// A small remote machine for desktop.mjs: RFB 3.8 over WebSocket, as the gateway forwards it. It
// shows a test picture in which a square moves, and keeps what a viewer sends. Raw encoding only.
import { createCipheriv, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { constants, deflateSync, inflateSync } from "node:zlib";

const mock = path.resolve(import.meta.dirname, "../../../../../../mock/package.json");
const { WebSocketServer } = createRequire(mock)("ws");

const DESKTOP_SIZE = -223;
const EXTENDED_DESKTOP_SIZE = -308;
const EXTENDED_CLIPBOARD = 0xc0a1e5ce | 0;
const TEXT = 1;
const [CAPS, REQUEST, PEEK, NOTIFY, PROVIDE] = [24, 25, 26, 27, 28].map((bit) => 1 << bit);

const BAND = { top: 40, height: 48 };
const SQUARE = [240, 240, 60];
/** The colours of the four quarters, clockwise from the top left. */
export const QUARTERS = [
  [24, 180, 160],
  [210, 60, 80],
  [60, 90, 210],
  [120, 170, 60],
];
const TRACK = [30, 30, 40];

/** What a password makes of the challenge: DES with the bits of each byte of the key reversed. */
function answerTo(challenge, password) {
  const key = Buffer.alloc(8);
  key.write(password.slice(0, 8), "latin1");
  for (let index = 0; index < 8; index += 1) {
    const bits = key[index].toString(2).padStart(8, "0");
    key[index] = Number.parseInt([...bits].reverse().join(""), 2);
  }
  // Three times the same key is plain DES, which OpenSSL no longer offers.
  const cipher = createCipheriv("des-ede3-ecb", Buffer.concat([key, key, key]), null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(challenge), cipher.final()]);
}

/** Bytes that arrive in any portions, read by a generator that asks for the next `n`. */
function createReader(program) {
  let waiting = Buffer.alloc(0);
  let { value: wanted } = program.next();
  return (data) => {
    waiting = Buffer.concat([waiting, data]);
    while (wanted !== undefined && waiting.length >= wanted) {
      const bytes = waiting.subarray(0, wanted);
      waiting = waiting.subarray(wanted);
      ({ value: wanted } = program.next(bytes));
    }
  };
}

/**
 * `machine.settings` may change between connections: `size`, `resizable`, `password`, `unicode` (the
 * extended clipboard), `paint` (false: connects, but draws nothing) and `stall` (never answers).
 */
export async function startMachine(given = {}) {
  const settings = {
    size: { width: 800, height: 600 },
    resizable: true,
    unicode: false,
    paint: true,
    stall: false,
    password: undefined,
    ...given,
  };
  const machine = {
    settings,
    size: { ...settings.size },
    tick: 0,
    viewers: [],
    /** The viewers that are connected now. */
    get open() {
      return machine.viewers.filter(({ closed }) => !closed);
    },
    get latest() {
      return machine.viewers.at(-1);
    },
    /** Someone on the machine copies this text. */
    copy(text) {
      machine.open.forEach((viewer) => viewer.copy(text));
    },
    /** The machine changes its size by itself. */
    resize(width, height) {
      machine.size = { width, height };
      machine.open.forEach((viewer) => viewer.resized(0));
    },
    async stop() {
      clearInterval(clock);
      machine.viewers.forEach((viewer) => viewer.cut());
      await new Promise((resolve) => server.close(resolve));
    },
  };

  const squareAt = () => {
    const room = Math.max(1, machine.size.width - BAND.height);
    const step = (machine.tick * 12) % (room * 2);
    return step < room ? step : room * 2 - step;
  };

  /** The colour of a point, and with it the whole picture. */
  function colorAt(x, y, square) {
    const { width, height } = machine.size;
    if (y >= BAND.top && y < BAND.top + BAND.height) {
      return x >= square && x < square + BAND.height ? SQUARE : TRACK;
    }
    const right = x >= width / 2;
    const color = QUARTERS[y < height / 2 ? Number(right) : 3 - Number(right)];
    // A line each 50 points shows when the picture is stretched.
    return x % 50 === 0 || y % 50 === 0 ? color.map((part) => part >> 1) : color;
  }

  function connect(socket) {
    const viewer = {
      closed: false,
      authenticated: false,
      keys: [],
      pointer: [],
      pasted: [],
      sizes: [],
      errors: [],
      close: (code, reason) => socket.close(code, reason),
      cut: () => socket.terminate(),
      copy(text) {
        if (extended) {
          copied = text;
          sendClipboard(NOTIFY | TEXT);
          return;
        }
        const bytes = Buffer.from(text, "latin1");
        const header = Buffer.alloc(8);
        header[0] = 3;
        header.writeUInt32BE(bytes.length, 4);
        send(header, bytes);
      },
      /** Sends a text that nobody asked for, which a viewer without control must skip. */
      provide(text) {
        const bytes = Buffer.from(`${text}\0`);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(bytes.length);
        sendClipboard(PROVIDE | TEXT, deflateSync(Buffer.concat([size, bytes])));
      },
      resized(reason, status = 0) {
        changed = { reason, status };
        whole = whole || status === 0;
        update();
      },
    };
    machine.viewers.push(viewer);
    let format = { red: 16, green: 8, blue: 0 };
    let encodings = [];
    let requested = false;
    let whole = true;
    let changed;
    let drawn = -1;
    let extended = false;
    let copied = "";

    const send = (...parts) => {
      if (socket.readyState === socket.OPEN) socket.send(Buffer.concat(parts));
    };
    const sendClipboard = (flags, ...parts) => {
      const body = Buffer.concat([Buffer.alloc(4), ...parts]);
      body.writeInt32BE(flags);
      const header = Buffer.alloc(8);
      header[0] = 3;
      header.writeInt32BE(-body.length, 4);
      send(header, body);
    };
    const rectangle = (x, y, width, height, encoding) => {
      const header = Buffer.alloc(12);
      [x, y, width, height].forEach((value, index) => header.writeUInt16BE(value, index * 2));
      header.writeInt32BE(encoding, 8);
      return header;
    };
    const pixels = (top, height) => {
      const { width } = machine.size;
      const square = squareAt();
      const data = Buffer.alloc(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const [red, green, blue] = colorAt(x, top + y, square);
          const value =
            ((red << format.red) | (green << format.green) | (blue << format.blue)) >>> 0;
          data.writeUInt32LE(value, (y * width + x) * 4);
        }
      }
      return [rectangle(0, top, width, height, 0), data];
    };

    /** Answers a request once something has changed since the last answer. */
    function update() {
      if (!requested || (!whole && !changed && drawn === machine.tick)) return;
      const { width, height } = machine.size;
      const parts = [];
      let count = 0;
      if (changed) {
        const { reason, status } = changed;
        if (encodings.includes(EXTENDED_DESKTOP_SIZE) && settings.resizable) {
          const screen = Buffer.alloc(20);
          screen[0] = 1;
          screen.writeUInt32BE(1, 4);
          screen.writeUInt16BE(width, 12);
          screen.writeUInt16BE(height, 14);
          parts.push(rectangle(reason, status, width, height, EXTENDED_DESKTOP_SIZE), screen);
        } else {
          parts.push(rectangle(0, 0, width, height, DESKTOP_SIZE));
        }
        count += 1;
        changed = undefined;
      }
      if (settings.paint) {
        const band = Math.max(0, Math.min(BAND.height, height - BAND.top));
        parts.push(...(whole ? pixels(0, height) : pixels(BAND.top, band)));
        count += 1;
        whole = false;
      }
      if (count === 0) return;
      requested = false;
      drawn = machine.tick;
      const header = Buffer.alloc(4);
      header.writeUInt16BE(count, 2);
      send(header, ...parts);
    }
    viewer.update = update;

    function* program() {
      const version = yield 12;
      if (version.toString("latin1") !== "RFB 003.008\n") viewer.errors.push("version");
      const security = settings.password === undefined ? 1 : 2;
      send(Buffer.from([1, security]));
      if ((yield 1)[0] !== security) viewer.errors.push("security");
      if (security === 2) {
        const challenge = randomBytes(16);
        send(challenge);
        const answer = yield 16;
        if (!answer.equals(answerTo(challenge, settings.password))) {
          const reason = Buffer.from("password check failed!");
          const failed = Buffer.alloc(8);
          failed.writeUInt32BE(1);
          failed.writeUInt32BE(reason.length, 4);
          send(failed, reason);
          socket.close(1000);
          return;
        }
      }
      send(Buffer.alloc(4));
      yield 1;
      viewer.authenticated = true;
      const name = Buffer.from("test machine");
      const init = Buffer.alloc(24);
      init.writeUInt16BE(machine.size.width, 0);
      init.writeUInt16BE(machine.size.height, 2);
      init.set([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 16, 8, 0], 4);
      init.writeUInt32BE(name.length, 20);
      send(init, name);
      while (true) yield* message();
    }

    function* message() {
      const [type] = yield 1;
      if (type === 0) {
        const body = yield 19;
        format = { red: body[13], green: body[14], blue: body[15] };
      } else if (type === 2) {
        const count = (yield 3).readUInt16BE(1);
        const body = count > 0 ? yield count * 4 : Buffer.alloc(0);
        encodings = Array.from({ length: count }, (_, index) => body.readInt32BE(index * 4));
        if (settings.resizable && encodings.includes(EXTENDED_DESKTOP_SIZE)) {
          changed = { reason: 0, status: 0 };
        }
        if (settings.unicode && encodings.includes(EXTENDED_CLIPBOARD)) {
          extended = true;
          sendClipboard(CAPS | REQUEST | PEEK | NOTIFY | PROVIDE | TEXT, Buffer.alloc(4));
        }
      } else if (type === 3) {
        const body = yield 9;
        requested = true;
        whole ||= body[0] === 0;
        update();
      } else if (type === 4) {
        const body = yield 7;
        viewer.keys.push({ down: body[0] === 1, keysym: body.readUInt32BE(3) });
      } else if (type === 5) {
        const body = yield 5;
        viewer.pointer.push({
          buttons: body[0],
          x: body.readUInt16BE(1),
          y: body.readUInt16BE(3),
        });
      } else if (type === 6) {
        const length = (yield 7).readInt32BE(3);
        const body = length === 0 ? Buffer.alloc(0) : yield Math.abs(length);
        if (length >= 0) viewer.pasted.push(body.toString("latin1"));
        else extendedClipboard(body);
      } else if (type === 251) {
        const header = yield 7;
        const width = header.readUInt16BE(1);
        const height = header.readUInt16BE(3);
        yield header[5] * 16;
        viewer.sizes.push({ width, height });
        machine.size = { width, height };
        for (const other of machine.open) other.resized(other === viewer ? 1 : 2);
      } else {
        viewer.errors.push(`message ${type}`);
        socket.close(1002, `message ${type}`);
        yield Infinity;
      }
    }

    function extendedClipboard(body) {
      const flags = body.readInt32BE(0);
      if (flags & CAPS) return;
      if (flags & NOTIFY) {
        if (flags & TEXT) sendClipboard(REQUEST | TEXT);
      } else if (flags & REQUEST) {
        viewer.provide(copied);
      } else if (flags & PROVIDE) {
        const data = inflateSync(body.subarray(4), { finishFlush: constants.Z_SYNC_FLUSH });
        const text = data.subarray(4, 4 + data.readUInt32BE(0)).toString();
        viewer.pasted.push(text.replace(/\0$/u, ""));
      }
    }

    socket.on("close", (code) => {
      viewer.closed = true;
      viewer.code = code;
    });
    socket.on("error", (error) => viewer.errors.push(error.message));
    if (settings.stall) return;
    const read = createReader(program());
    socket.on("message", (data) => read(data));
    send(Buffer.from("RFB 003.008\n"));
  }

  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  server.on("connection", connect);
  const clock = setInterval(() => {
    machine.tick += 1;
    machine.open.forEach((viewer) => viewer.update?.());
  }, 100);
  machine.url = `ws://127.0.0.1:${server.address().port}/desktop/observe`;
  return machine;
}
