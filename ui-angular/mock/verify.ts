import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { WebSocket } from 'ws';
import { buildDeviceAuthPayloadV3 } from '../../packages/gateway-client/src/device-auth.ts';
import { PROTOCOL_VERSION } from '../../packages/gateway-protocol/src/version.ts';

const { values: options } = parseArgs({
  options: {
    url: { type: 'string', default: 'ws://127.0.0.1:18989' },
    origin: { type: 'string', default: 'http://127.0.0.1:4200' },
    'token-file': { type: 'string' },
  },
});
const token = options['token-file']
  ? (await readFile(options['token-file'], 'utf8')).trim()
  : undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const client = { id: 'openclaw-control-ui', version: '0.0.0', platform: 'web', mode: 'webchat' };
const role = 'operator';
const scopes = ['operator.admin', 'operator.read', 'operator.write'];

function signDevice(nonce: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const rawKey = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const id = createHash('sha256').update(rawKey).digest('hex');
  const signedAt = Date.now();
  const payload = buildDeviceAuthPayloadV3({
    deviceId: id,
    clientId: client.id,
    clientMode: client.mode,
    platform: client.platform,
    role,
    scopes,
    signedAtMs: signedAt,
    token,
    nonce,
  });
  return {
    id,
    publicKey: rawKey.toString('base64url'),
    signature: sign(null, Buffer.from(payload), privateKey).toString('base64url'),
    signedAt,
    nonce,
  };
}

const socket = new WebSocket(options.url, { origin: options.origin });
const pending = new Map<string, (frame: Record<string, unknown>) => void>();
const challenge = Promise.withResolvers<string>();
const closed = Promise.withResolvers<never>();
socket.on('error', closed.reject);
socket.on('close', (code, reason) => {
  closed.reject(new Error(`socket closed: ${code} ${reason.toString()}`));
});
socket.on('message', (data) => {
  const frame: unknown = JSON.parse(data.toString());
  if (!isRecord(frame)) {
    return;
  }
  if (frame.event === 'connect.challenge' && isRecord(frame.payload)) {
    challenge.resolve(String(frame.payload.nonce));
  }
  if (frame.type === 'res' && typeof frame.id === 'string') {
    pending.get(frame.id)?.(frame);
    pending.delete(frame.id);
  }
});

async function request(method: string, params: unknown): Promise<Record<string, unknown>> {
  const id = randomUUID();
  const response = Promise.withResolvers<Record<string, unknown>>();
  pending.set(id, response.resolve);
  socket.send(JSON.stringify({ type: 'req', id, method, params }));
  const frame = await Promise.race([response.promise, closed.promise]);
  if (frame.ok !== true || !isRecord(frame.payload)) {
    throw new Error(`${method} failed: ${JSON.stringify(frame.error)}`);
  }
  return frame.payload;
}

function count(payload: Record<string, unknown>, key: string): number {
  const list = payload[key];
  if (!Array.isArray(list)) {
    throw new Error(`Expected an array in "${key}".`);
  }
  return list.length;
}

const timeout = setTimeout(() => {
  closed.reject(new Error('timed out'));
}, 20_000);
try {
  const nonce = await Promise.race([challenge.promise, closed.promise]);
  const hello = await request('connect', {
    minProtocol: PROTOCOL_VERSION,
    maxProtocol: PROTOCOL_VERSION,
    client,
    role,
    scopes,
    caps: [],
    device: signDevice(nonce),
    ...(token ? { auth: { token } } : {}),
  });
  console.log(`connect: ${String(hello.type)}, protocol ${String(hello.protocol)}`);
  console.log(`sessions.list: ${count(await request('sessions.list', {}), 'sessions')} sessions`);
  const config = await request('config.get', {});
  if (typeof config.hash !== 'string' || !isRecord(config.config)) {
    throw new Error('config.get returned no config snapshot.');
  }
  console.log(`config.get: ${Object.keys(config.config).length} top-level keys`);
  console.log(`models.list: ${count(await request('models.list', {}), 'models')} models`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
  socket.terminate();
}
