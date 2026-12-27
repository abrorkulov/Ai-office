/**
 * Текст из файла, который прислал человек. Excel в России и Узбекистане сохраняет CSV в windows-1251:
 * если прочитать его как UTF-8, вместо имён будут знаки вопроса.
 */
export function decodeText(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1251").decode(b);
  }
}
