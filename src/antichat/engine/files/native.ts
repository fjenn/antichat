/**
 * The phone side of the files engine: reading bytes, PDF pages and OCR.
 * Everything above talks to the `FileIo` interface, so Jest runs the
 * pipeline with Node's file system and scripted pages.
 *
 * Native modules: `AntiChatPdf` (PDFKit / PDFium) and `AntiChatOcr`
 * (Apple Vision / ML Kit), in `ios/AntiChat/` and
 * `android/.../antichat/`.
 */
import {NativeModules} from 'react-native';

export interface OcrResult {
  text: string;
  lines: number;
  confidence: number;
}

export interface FileIo {
  /** Size in bytes, or null when unknown. */
  size(uri: string): Promise<number | null>;
  readBytes(uri: string, maxBytes?: number): Promise<Uint8Array>;
  /** Text of `count` PDF pages from `start` (0-based) and the page count. */
  pdfPages(
    uri: string,
    start: number,
    count: number,
  ): Promise<{pageCount: number; pages: string[]}>;
  ocrImage(uri: string): Promise<OcrResult>;
  ocrPdfPage(uri: string, index: number): Promise<OcrResult>;
  /** Copies a picked file into the app's own storage; returns the new URI. */
  keep?(uri: string, name: string): Promise<string>;
  remove?(uri: string): Promise<void>;
  writeText?(name: string, text: string): Promise<string>;
  writeBytes?(name: string, bytes: Uint8Array): Promise<string>;
  /** Lays out a page of HTML and writes it as a PDF; sizes in points. */
  printPdf?(
    html: string,
    page: {width: number; height: number; margin: number},
  ): Promise<Uint8Array>;
  /** Draws one PDF page (0-based) as a picture, `width` pixels wide. */
  renderPdfPage?(uri: string, index: number, width: number): Promise<string>;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
let lookup: Uint8Array | null = null;

export function base64ToBytes(base64: string): Uint8Array {
  if (!lookup) {
    lookup = new Uint8Array(128);
    for (let i = 0; i < B64.length; i++) {
      lookup[B64.charCodeAt(i)] = i;
    }
  }
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = i + 2 < clean.length ? lookup[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < clean.length ? lookup[clean.charCodeAt(i + 3)] : 0;
    out[o++] = (a << 2) | (b >> 4);
    if (i + 2 < clean.length) {
      out[o++] = ((b & 15) << 4) | (c >> 2);
    }
    if (i + 3 < clean.length) {
      out[o++] = ((c & 3) << 6) | d;
    }
  }
  return out.subarray(0, o);
}

export function bytesToBase64(bytes: Uint8Array): string {
  const out: string[] = [];
  // In pieces: one string grown by the letter is slow for a large file.
  for (let start = 0; start < bytes.length; start += 12288) {
    let part = '';
    const end = Math.min(start + 12288, bytes.length);
    for (let i = start; i < end; i += 3) {
      const a = bytes[i];
      const b = i + 1 < end ? bytes[i + 1] : 0;
      const c = i + 2 < end ? bytes[i + 2] : 0;
      part += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
      part += i + 1 < end ? B64[((b & 15) << 2) | (c >> 6)] : '=';
      part += i + 2 < end ? B64[c & 63] : '=';
    }
    out.push(part);
  }
  return out.join('');
}

const FOLDER = '/antichat-files/';

/**
 * Where a kept file is now: iOS moves the app's folder with every update, so
 * a stored address keeps only its last part.
 */
export function currentUri(uri: string): string {
  const at = uri.lastIndexOf(FOLDER);
  if (at < 0) {
    return uri;
  }
  const {DocumentDirectoryPath} = require('@dr.pogodin/react-native-fs');
  return `file://${DocumentDirectoryPath}${uri.slice(at)}`;
}

export const localPath = (uri: string) => {
  const now = currentUri(uri);
  // A percent sign that is part of a name must not break the address.
  const plain = now.startsWith('file://') ? now.slice(7) : now;
  try {
    return now.startsWith('file://') ? decodeURIComponent(plain) : plain;
  } catch {
    return plain;
  }
};

/** The real thing. Loaded lazily so Jest never touches native modules. */
export function createNativeFileIo(): FileIo {
  const RNFS = require('@dr.pogodin/react-native-fs');
  const dir = `${RNFS.DocumentDirectoryPath}/antichat-files`;
  const pdf = NativeModules.AntiChatPdf;
  const ocr = NativeModules.AntiChatOcr;
  const need = <T>(module: T | undefined, name: string): T => {
    if (!module) {
      throw new Error(`${name} is not in this build`);
    }
    return module;
  };
  let written = 0;
  /** A new address in the app's own folder. */
  const fresh = async (name: string): Promise<string> => {
    await RNFS.mkdir(dir);
    const safe = name.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'file';
    return `${dir}/${Date.now().toString(36)}${(written++ % 36).toString(36)}-${safe}`;
  };
  return {
    async size(uri) {
      try {
        return Number((await RNFS.stat(localPath(uri))).size);
      } catch {
        return null;
      }
    },
    async readBytes(uri, maxBytes) {
      const base64 = maxBytes
        ? await RNFS.read(localPath(uri), maxBytes, 0, 'base64')
        : await RNFS.readFile(localPath(uri), 'base64');
      return base64ToBytes(base64);
    },
    pdfPages: (uri, start, count) =>
      need(pdf, 'AntiChatPdf').pages(localPath(uri), start, count),
    ocrImage: uri => need(ocr, 'AntiChatOcr').image(localPath(uri)),
    ocrPdfPage: (uri, index) =>
      need(ocr, 'AntiChatOcr').pdfPage(localPath(uri), index),
    async keep(uri, name) {
      const target = await fresh(name);
      await RNFS.copyFile(localPath(uri), target);
      return `file://${target}`;
    },
    async remove(uri) {
      if (localPath(uri).startsWith(dir)) {
        await RNFS.unlink(localPath(uri)).catch(() => undefined);
        // The pictures of its pages (`renderPdfPage`) go with it.
        const name = localPath(uri).split('/').pop();
        const cached = await RNFS.readDir(RNFS.CachesDirectoryPath).catch(
          () => [],
        );
        for (const item of cached) {
          if (item.name.startsWith(`${name}-`) && item.name.endsWith('.png')) {
            await RNFS.unlink(item.path).catch(() => undefined);
          }
        }
      }
    },
    async writeText(name, text) {
      const target = await fresh(name);
      await RNFS.writeFile(target, text, 'utf8');
      return `file://${target}`;
    },
    async writeBytes(name, bytes) {
      const target = await fresh(name);
      await RNFS.writeFile(target, bytesToBase64(bytes), 'base64');
      return `file://${target}`;
    },
    async printPdf(html, page) {
      const target = `${RNFS.CachesDirectoryPath}/print-${Date.now().toString(36)}.pdf`;
      try {
        await need(pdf, 'AntiChatPdf').print(
          html,
          target,
          page.width,
          page.height,
          page.margin,
        );
        return base64ToBytes(await RNFS.readFile(target, 'base64'));
      } finally {
        await RNFS.unlink(target).catch(() => undefined);
      }
    },
    async renderPdfPage(uri, index, width) {
      const name = localPath(uri).split('/').pop();
      const target = `${RNFS.CachesDirectoryPath}/${name}-${index}-${Math.round(width)}.png`;
      if (!(await RNFS.exists(target))) {
        await need(pdf, 'AntiChatPdf').render(
          localPath(uri),
          index,
          width,
          target,
        );
      }
      return `file://${target}`;
    },
  };
}
