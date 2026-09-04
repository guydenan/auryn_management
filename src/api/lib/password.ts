import { scrypt } from "@noble/hashes/scrypt";
import { toHex, fromHex } from "./hex";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, dkLen: 32 };

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = scrypt(new TextEncoder().encode(password), salt, SCRYPT_PARAMS);
  return `${toHex(salt)}:${toHex(derived)}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const salt = fromHex(saltHex);
  const derived = scrypt(new TextEncoder().encode(password), salt, SCRYPT_PARAMS);
  const derivedHex = toHex(derived);
  if (derivedHex.length !== hashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < derivedHex.length; i++) {
    diff |= derivedHex.charCodeAt(i) ^ hashHex.charCodeAt(i);
  }
  return diff === 0;
}
