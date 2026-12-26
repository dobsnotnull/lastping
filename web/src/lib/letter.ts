import { bytesToBigInt, bytesToHex, hexToBytes, numberToBytes, type Hex } from 'viem';

/**
 * Last words. The letter is encrypted here with a fresh AES key, and only that key is encrypted
 * with FHE. The text is padded to a fixed size, and a will without a letter stores an empty one, so
 * the chain shows neither its length nor whether there is one at all.
 */
const PADDED = 1024;
const IV = 12;
export const MAX_LETTER = PADDED - 2;

export const letterBytes = (text: string) => new TextEncoder().encode(text).length;

const aes = (key: bigint, use: KeyUsage) =>
  crypto.subtle.importKey('raw', numberToBytes(key, { size: 16 }) as BufferSource, 'AES-GCM', false, [use]);

export async function sealLetter(text: string): Promise<{ letter: Hex; key: bigint }> {
  const body = new TextEncoder().encode(text);
  if (body.length > MAX_LETTER) throw new Error('That letter is too long.');
  const plain = new Uint8Array(PADDED);
  new DataView(plain.buffer).setUint16(0, body.length);
  plain.set(body, 2);

  const key = bytesToBigInt(crypto.getRandomValues(new Uint8Array(16)));
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), plain));
  const out = new Uint8Array(IV + sealed.length);
  out.set(iv);
  out.set(sealed, IV);
  return { letter: bytesToHex(out), key };
}

export async function openLetter(letter: Hex, key: bigint): Promise<string> {
  const data = hexToBytes(letter);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: data.slice(0, IV) },
      await aes(key, 'decrypt'),
      data.slice(IV),
    ),
  );
  return new TextDecoder().decode(plain.slice(2, 2 + new DataView(plain.buffer).getUint16(0)));
}
