/** What the app says about a file: its type, its size, why it was refused. */
import type {DraftAttachment} from '../../contracts';
import {translate, type MessageKey} from '../../locales';

export type FileFamily =
  | 'pdf'
  | 'word'
  | 'excel'
  | 'slides'
  | 'page'
  | 'image'
  | 'text';

const extensionOf = (name: string): string =>
  /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() ?? '';

export function familyOf(name: string): FileFamily {
  const extension = extensionOf(name);
  if (extension === 'pdf') {
    return 'pdf';
  }
  if (/^(docx?|rtf|odt)$/.test(extension)) {
    return 'word';
  }
  if (/^(xlsx?|csv|tsv|ods)$/.test(extension)) {
    return 'excel';
  }
  if (/^(pptx?|odp)$/.test(extension)) {
    return 'slides';
  }
  if (/^(jpe?g|png|heic|heif|webp|gif)$/.test(extension)) {
    return 'image';
  }
  if (/^html?$/.test(extension)) {
    return 'page';
  }
  return 'text';
}

/** "PDF", "DOCX": the label people know a file by. */
export const typeLabel = (name: string): string =>
  (extensionOf(name) || 'file').toUpperCase();

const NEW_FORMAT: Record<string, string> = {
  doc: '.docx',
  xls: '.xlsx',
  ppt: '.pptx',
};

interface Reason {
  short: string;
  why: string;
}

/** Why a file was refused, in a few words and in full. */
export function reasonFor(draft: DraftAttachment, max: number): Reason | null {
  if (draft.state.status !== 'failed') {
    return null;
  }
  const say = (
    short: MessageKey,
    why: MessageKey,
    params?: Record<string, string | number>,
  ): Reason => ({short: translate(short), why: translate(why, params)});
  const {name, kind} = draft.attachment;
  const newer = NEW_FORMAT[extensionOf(name)];
  switch (draft.state.error.detail) {
    case 'too_many_files':
      return max === 1
        ? say('files.short.tooMany', 'files.why.tooManyOne')
        : say('files.short.tooMany', 'files.why.tooMany', {max});
    case 'chat_file_limit':
      return say('files.short.tooMany', 'files.why.chatLimit', {
        max: draft.state.error.params?.max ?? max,
      });
    case 'file_too_large':
      return say('files.short.tooLarge', 'files.why.tooLarge', {
        max: Math.round(
          Number(draft.state.error.params?.maxBytes ?? 0) / (1024 * 1024),
        ),
      });
    case 'encrypted':
      return say('files.short.locked', 'files.why.locked');
    case 'no_text_found':
      return say(
        'files.short.noText',
        kind === 'image' || familyOf(name) === 'image'
          ? 'files.why.noTextImage'
          : 'files.why.noText',
      );
    case 'audio_unavailable':
      return say('files.short.unsupported', 'files.why.audio');
    case 'unsupported_type':
      return newer
        ? say('files.short.oldFormat', 'files.why.oldFormat', {format: newer})
        : say('files.short.unsupported', 'files.why.unsupported');
    default:
      return say('files.short.failed', 'files.why.failed');
  }
}

/** The small line under a file's name. */
export function statusLine(draft: DraftAttachment, max: number): string {
  const {state, attachment} = draft;
  if (state.status === 'processing') {
    return translate('files.reading');
  }
  if (state.status === 'failed') {
    return reasonFor(draft, max)!.short;
  }
  const label = typeLabel(attachment.name);
  const count = state.pageCount ?? 0;
  const family = familyOf(attachment.name);
  if (!count || family === 'text' || /^(CSV|TSV)$/.test(label)) {
    return label;
  }
  const [one, many]: [MessageKey, MessageKey] =
    family === 'slides'
      ? ['files.slide', 'files.slides']
      : family === 'excel'
        ? ['files.sheet', 'files.sheets']
        : ['files.page', 'files.pages'];
  // A Word file has no fixed pages until it is laid out.
  return family === 'word'
    ? label
    : `${label} · ${translate(count === 1 ? one : many, {count})}`;
}
