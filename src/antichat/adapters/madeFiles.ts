/**
 * What the user can do with a file on a card: open it in the system's
 * viewer, keep a copy, share it, go back a version; and turn an answer into
 * a file. The files themselves belong to the files engine.
 */
import {Platform} from 'react-native';

import {chatSessionStore} from '../../store';
import type {CreateFormat} from '../engine/documents/create';
import type {FileRow} from '../engine/files/FilesStore';
import {viewKindOf} from '../engine/documents/view';
import {getFilesEngine} from '../engine/files/install';
import {localPath} from '../engine/files/native';
import {showMadeFile} from './turnExtras';

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

const mimeOf = (name: string): string | undefined =>
  MIME[/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? ''];

/** No app on this phone opens this kind of file (Android only). */
export class NoViewerError extends Error {}

export interface LocalFile {
  name: string;
  uri: string;
}

/**
 * Kept files are stored under an id. Other apps show the name of the file
 * they are given, so they get a copy with the real one.
 */
async function named(file: LocalFile): Promise<string> {
  const RNFS = require('@dr.pogodin/react-native-fs');
  const directory = `${RNFS.CachesDirectoryPath}/antichat-share`;
  await RNFS.mkdir(directory);
  const path = `${directory}/${file.name.replace(/[\\/:*?"<>|]/g, '-')}`;
  if (await RNFS.exists(path)) {
    await RNFS.unlink(path);
  }
  await RNFS.copyFile(localPath(file.uri), path);
  return path;
}

const asUri = (path: string) => `file://${encodeURI(path)}`;

export async function openFile(file: LocalFile): Promise<void> {
  const {viewDocument} = require('@react-native-documents/viewer');
  const path = await named(file);
  try {
    await viewDocument({
      uri: asUri(path),
      mimeType: mimeOf(file.name),
      headerTitle: file.name,
    });
  } catch (error) {
    if (
      Platform.OS === 'android' &&
      /UNABLE_TO_OPEN_FILE_TYPE|no activity|not found/i.test(
        `${(error as {code?: string}).code} ${error}`,
      )
    ) {
      throw new NoViewerError();
    }
    throw error;
  }
}

/** The system's "save to" dialog. False when the user closed it. */
export async function saveFile(file: LocalFile): Promise<boolean> {
  const {
    saveDocuments,
    isErrorWithCode,
    errorCodes,
  } = require('@react-native-documents/picker');
  const path = await named(file);
  try {
    const [saved] = await saveDocuments({
      sourceUris: [asUri(path)],
      mimeType: mimeOf(file.name),
      fileName: file.name,
      copy: true,
    });
    if (saved?.error) {
      throw new Error(saved.error);
    }
    return true;
  } catch (error) {
    if (
      isErrorWithCode(error) &&
      (error as {code: string}).code === errorCodes.OPERATION_CANCELED
    ) {
      return false;
    }
    throw error;
  }
}

export async function shareFile(file: LocalFile): Promise<void> {
  const Share = require('react-native-share').default;
  await Share.open({
    url: asUri(await named(file)),
    type: mimeOf(file.name),
    filename: file.name.replace(/\.[^.]+$/, ''),
    failOnCancel: false,
  });
}

const engine = () => {
  const files = getFilesEngine()?.engine;
  if (!files) {
    throw new Error('The files engine is not available');
  }
  return files;
};

/** The stored file behind a card; null when its chat was cleaned up. */
export const madeFile = (id: string): Promise<FileRow | null> =>
  engine().store.get(id);

/** Enough to read; a longer file is for a real viewer. */
const PREVIEW_CHARS = 200_000;

/** What a file says, in Markdown; an HTML file as it is. */
export async function fileText(file: LocalFile & {id?: string}) {
  const stored = file.id ? await engine().store.get(file.id) : null;
  if (!stored) {
    return '';
  }
  if (viewKindOf(file.name) === 'page') {
    return engine().documents.service.sourceOf(stored);
  }
  const text = (
    viewKindOf(file.name) === 'plain'
      ? await engine().documents.service.sourceOf(stored)
      : await engine().documents.service.markdownOf(stored)
  )
    // A point that starts with "1." is not a list within the list.
    .replace(/^(\s*- \d+)\. /gm, '$1\\. ');
  return text.length > PREVIEW_CHARS
    ? `${text.slice(0, text.lastIndexOf('\n', PREVIEW_CHARS))}\n\n…`
    : text;
}

export async function earlierVersions(id: string): Promise<FileRow[]> {
  const file = await engine().store.get(id);
  return file
    ? (await engine().store.versions(file.rootId)).filter(
        other => other.version < file.version,
      )
    : [];
}

/** An earlier version, saved as the newest. */
export async function undoChange(
  messageId: string,
  id: string,
  version: number,
) {
  const before = (await earlierVersions(id)).find(
    file => file.version === version,
  );
  if (!before) {
    return;
  }
  const {file} = await engine().documents.service.restore(before.id);
  showMadeFile(messageId, file);
}

/** "Save as Word" under an answer. */
export async function saveAnswerAs(
  messageId: string,
  text: string,
  format: CreateFormat,
): Promise<void> {
  const {file} = await engine().documents.fromAnswer(
    chatSessionStore.activeSessionId ?? null,
    text,
    format,
  );
  showMadeFile(messageId, file);
}
