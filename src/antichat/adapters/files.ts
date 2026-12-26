/**
 * FilesPort for the app. The UI builds its ports before `installEngine()`
 * has opened antichat.db, so this stands in front of the files engine: it
 * answers "no files" until the engine is there, and waits for it when the
 * user picks one.
 */
import {Emitter, type AttachmentRef} from '../contracts/common';
import type {DraftAttachment, FilesPort, PickSource} from '../contracts/files';
import {installEngine} from '../engine/install';
import {getFilesEngine} from '../engine/files/install';
import type {AntichatFilesPort} from '../engine/files/port';

const NONE: readonly DraftAttachment[] = Object.freeze([]);

class Port extends Emitter implements FilesPort {
  private inner: AntichatFilesPort | null = null;

  /** The engine's port, once it is installed. */
  private get port(): AntichatFilesPort | null {
    if (!this.inner) {
      this.inner = getFilesEngine()?.port ?? null;
      this.inner?.subscribe(() => this.emit());
    }
    return this.inner;
  }

  private async ready(): Promise<AntichatFilesPort> {
    if (!this.port) {
      await installEngine();
    }
    if (!this.port) {
      throw new Error('The files engine is not available');
    }
    return this.port;
  }

  get maxPerMessage(): number {
    return this.port?.maxPerMessage ?? 1;
  }

  drafts = (conversationId: string | null): readonly DraftAttachment[] =>
    this.port?.drafts(conversationId) ?? NONE;

  pick = async (conversationId: string | null, source: PickSource) =>
    (await this.ready()).pick(conversationId, source);

  add = async (conversationId: string | null, attachment: AttachmentRef) =>
    (await this.ready()).add(conversationId, attachment);

  remove = (conversationId: string | null, attachmentId: string): void =>
    this.port?.remove(conversationId, attachmentId);

  clear = (conversationId: string | null): void =>
    this.port?.clear(conversationId);

  markSent = (conversationId: string | null): void =>
    this.port?.markSent(conversationId);

  restore = async (
    conversationId: string | null,
    attachments: readonly AttachmentRef[],
  ): Promise<void> => this.port?.restore(conversationId, attachments);

  recentPhotos = async (limit: number) =>
    (await this.ready()).recentPhotos(limit);
}

let shared: Port | null = null;

export const filesPort = (): FilesPort => (shared ??= new Port());
