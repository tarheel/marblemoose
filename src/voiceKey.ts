/**
 * How a spoken line is looked up (src/voice.ts) and filed (tools/voice): a line's key is its words in lower case
 * without punctuation, so "Too slow. Add a chute first." and "too slow, add a chute first" are the same clip. The
 * clip's file is named by a short hash of the key.
 */
export const voiceKey = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** FNV-1a, 32 bits, as 8 hex digits: the clip's file name (public/voice/<hash>.mp3). */
export function voiceHash(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
