import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const token = () => randomBytes(24).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64);
  return { salt, hash: key.toString('hex') };
}

export async function matchesPassword(password, saved) {
  const result = await hashPassword(password, saved.salt);
  return timingSafeEqual(Buffer.from(result.hash, 'hex'), Buffer.from(saved.hash, 'hex'));
}

export function createSecret() {
  const key = randomBytes(20);
  let remaining = 0;
  let bits = 0;
  let secret = '';
  for (const byte of key) {
    remaining = (remaining << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      secret += alphabet[(remaining >>> bits) & 31];
    }
  }
  return secret;
}

export function totp(secret, step) {
  let remaining = 0;
  let bits = 0;
  const bytes = [];
  for (const letter of secret) {
    remaining = (remaining << 5) | alphabet.indexOf(letter);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((remaining >>> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export function verifyCode(secret, code, lastStep, now) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30_000);
  return [current, current - 1, current + 1].find(step =>
    step >= 0 && step > lastStep && timingSafeEqual(Buffer.from(code), Buffer.from(totp(secret, step)))
  ) ?? null;
}
