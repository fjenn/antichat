/** A chat with the real files engine, SQLite and files on this computer. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {createFilesEngine} from '../../../files/engine';
import type {FileIo} from '../../../files/native';
import {registerFilesMigrations} from '../../../files/schema';
import type {DeviceClass} from '../../../prompt/types';
import {openNodeSqlite} from '../../../store/__tests__/support/nodeDriver';
import {Db} from '../../../store/driver';
import {migrate} from '../../../store/schema';

/** Text of the PDFs a test uses, by file name. */
export const pdfText = new Map<string, string[]>();

export function diskIo(dir: string): FileIo & {printed: string[]} {
  let n = 0;
  const at = (uri: string) => uri.replace(/^file:\/\//, '');
  const io: FileIo & {printed: string[]} = {
    printed: [],
    size: async uri => fs.statSync(at(uri)).size,
    readBytes: async (uri, max) => {
      const bytes = new Uint8Array(fs.readFileSync(at(uri)));
      return max ? bytes.subarray(0, max) : bytes;
    },
    pdfPages: async (uri, start, count) => {
      const name = path.basename(at(uri)).replace(/^\d+-/, '');
      const pages = pdfText.get(name) ?? [
        'A page with enough text to be read.',
      ];
      return {
        pageCount: pages.length,
        pages: pages.slice(start, start + count),
      };
    },
    ocrImage: async () => ({text: '', lines: 0, confidence: 0}),
    ocrPdfPage: async () => ({text: '', lines: 0, confidence: 0}),
    keep: async (uri, name) => {
      const target = path.join(dir, `${n++}-${name}`);
      fs.copyFileSync(at(uri), target);
      return `file://${target}`;
    },
    writeBytes: async (name, bytes) => {
      const target = path.join(dir, `${n++}-${name}`);
      fs.writeFileSync(target, bytes);
      return `file://${target}`;
    },
    printPdf: async html => {
      io.printed.push(html);
      const {PDFDocument} = require('@cantoo/pdf-lib');
      const doc = await PDFDocument.create();
      doc.addPage();
      return new Uint8Array(await doc.save());
    },
    remove: async uri => fs.rmSync(at(uri), {force: true}),
  };
  return io;
}

export async function openChat(
  options: {deviceClass?: DeviceClass; nCtx?: number} = {},
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'antichat-docs-'));
  const sqlite = openNodeSqlite();
  const db = new Db(sqlite);
  registerFilesMigrations();
  await migrate(db);
  const io = diskIo(dir);
  const engine = createFilesEngine({
    db,
    io,
    deviceClass: () => options.deviceClass ?? 'C',
    nCtx: () => options.nCtx ?? 8192,
    currentSessionId: () => 's1',
    locale: () => 'de-DE',
  });
  const attach = async (name: string, bytes: Uint8Array | string) => {
    const source = path.join(dir, name);
    fs.writeFileSync(source, bytes);
    const {file} = await engine.add({
      uri: `file://${source}`,
      name,
      sessionId: 's1',
      keep: true,
    });
    await engine.store.markFilesSent([file.id]);
    return file;
  };
  return {
    dir,
    db,
    io,
    engine,
    attach,
    service: engine.documents.service,
    close: () => {
      sqlite.close();
      fs.rmSync(dir, {recursive: true, force: true});
    },
  };
}
