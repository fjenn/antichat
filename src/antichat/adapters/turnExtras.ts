/**
 * What tools leave beside an answer: the web sources it can cite, the files
 * it made, and the Connect card of a connector that is not connected yet.
 *
 * The tool engine reports results as events while the model's turn runs;
 * the message they belong to exists as a row only once the turn is over.
 * This store collects them per turn and files them under the newest
 * assistant message when generation ends. Sources are kept (AsyncStorage,
 * newest 300 answers) so an old chat still shows them. Files are kept by the
 * files engine with the id of their answer, so none is ever forgotten.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {reaction, runInAction} from 'mobx';

import {chatSessionStore} from '../../store';
import {derivedText} from '../../utils/chat';
import type {MessageType} from '../../utils/types';
import type {ModelView} from '../contracts';
import type {CitationView} from '../contracts/chat';
import {tidySteps, withoutDenials} from '../engine/documents/tidy';
import {getFilesEngine} from '../engine/files/install';
import type {FileRow} from '../engine/files/FilesStore';
import {installEngine} from '../engine/install';
import {newestMessage} from '../engine/prompt/postTurn';
import type {ConnectAppCard, FileCard} from '../engine/tools/cards';
import {subscribeToolEvents} from '../engine/tools/events';
import {translate} from '../locales';

export interface TurnExtras {
  citations: CitationView[];
  connect?: ConnectAppCard;
  /** Files made or changed in this answer, in order. */
  files?: MadeFileView[];
}

export interface MadeFileView {
  id: string;
  name: string;
  version: number;
  rootId: string;
  /** The version "undo" goes back to; 0 when there is none. */
  undoTo: number;
}

const KEY = 'antichat.turnExtras.v1';
const KEEP = 300;
const EMPTY: TurnExtras = Object.freeze({citations: []}) as TurnExtras;

/** An undo after an undo goes one further back, not forth again. */
const undoTo = (version: number, changes: string[] = []): number =>
  Number(/^back to version (\d+)$/.exec(changes[0] ?? '')?.[1] ?? version) - 1;

const viewOf = (file: FileRow): MadeFileView => ({
  id: file.id,
  name: file.name,
  version: file.version,
  rootId: file.rootId,
  undoTo: undoTo(file.version, file.data?.changes),
});

const byMessage = new Map<string, TurnExtras>();
const listeners = new Set<() => void>();
let pending: TurnExtras = {citations: []};
/** Every file the running turn wrote (older versions too). */
let made: string[] = [];
let started = false;

const emit = () => listeners.forEach(listener => listener());

const siteOf = (url: string): string => {
  const host = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1] ?? url;
  return host.replace(/^www\./, '');
};

function save(): void {
  const entries = [...byMessage.entries()]
    .filter(([, extras]) => extras.citations.length > 0)
    .slice(-KEEP)
    .map(([id, extras]) => [id, extras.citations]);
  AsyncStorage.setItem(KEY, JSON.stringify(entries)).catch(() => undefined);
}

/** Called once by the app root (real backend only). */
export function startTurnExtras(): () => void {
  if (started) {
    return () => undefined;
  }
  started = true;
  AsyncStorage.getItem(KEY)
    .then(raw => {
      for (const [id, citations] of JSON.parse(raw ?? '[]') as Array<
        [string, CitationView[]]
      >) {
        byMessage.set(id, {...byMessage.get(id), citations});
      }
      emit();
    })
    .catch(() => undefined);

  installEngine()
    .then(() => getFilesEngine()?.engine.store.made())
    .then(files => {
      for (const file of files ?? []) {
        addFiles(file.messageId!, [file]);
      }
      emit();
    })
    .catch(() => undefined);

  const offTools = subscribeToolEvents(event => {
    if (event.type !== 'result') {
      return;
    }
    for (const source of event.sources ?? []) {
      if (!pending.citations.some(known => known.url === source.url)) {
        pending.citations.push({
          id: `${event.callId}:${pending.citations.length}`,
          title: source.title || siteOf(source.url),
          url: source.url,
          source: source.site || siteOf(source.url),
        });
      }
    }
    const card = event.card as {type?: string} | undefined;
    if (card?.type === 'connect_app') {
      pending.connect = card as ConnectAppCard;
    }
    if (card?.type === 'file') {
      const {fileId, rootId, name, version, changes} = card as FileCard;
      // Two changes in one answer: the newest version is the one to open.
      pending.files = [
        ...(pending.files ?? []).filter(file => file.name !== name),
        {id: fileId, name, version, rootId, undoTo: undoTo(version, changes)},
      ];
      made.push(fileId);
    }
  });

  const offGenerating = reaction(
    () => chatSessionStore.isGenerating,
    (generating, wasGenerating) => {
      if (generating) {
        pending = {citations: []};
        made = [];
        return;
      }
      if (!wasGenerating) {
        return;
      }
      const collected = pending;
      const ids = made;
      pending = {citations: []};
      made = [];
      const session = chatSessionStore.sessions.find(
        item => item.id === chatSessionStore.activeSessionId,
      );
      const last = newestMessage(session?.messages);
      if (!session || !last || last.type !== 'assistant_turn') {
        return;
      }
      if (
        collected.citations.length > 0 ||
        collected.connect ||
        collected.files
      ) {
        byMessage.set(last.id, collected);
        save();
        emit();
      }
      const documents = getFilesEngine()?.engine;
      if (!documents) {
        return;
      }
      if (ids.length > 0) {
        documents.store.attachTo(last.id, ids).catch(() => undefined);
      }
      tidyAnswer(
        session.id,
        last,
        collected.files?.[0]?.name,
        (collected.files ?? []).map(file => file.name),
      );
      // A stopped or failed answer is not a finished document.
      const meta = (last as {metadata?: Record<string, unknown>}).metadata;
      if (meta?.interrupted || meta?.truncationLikely || meta?.error) {
        return;
      }
      documents.documents
        .completeTurn(session.id, derivedText(last), ids.length > 0)
        .then(result => {
          const steps = (last as MessageType.AssistantTurn).steps ?? [];
          if (typeof result === 'string') {
            showSteps(
              session.id,
              last,
              steps.map((step, i) => ({
                ...step,
                content:
                  i === steps.length - 1
                    ? translate(
                        `files.result.${hasLargerModel() ? (`${result}Here` as const) : result}`,
                      )
                    : '',
              })),
            );
          } else if (result) {
            showMadeFile(last.id, result.file);
            // "I can't make a Word file", above the Word file the app made.
            const kept = steps.map(step => ({
              ...step,
              content: step.content && withoutDenials(step.content),
            }));
            if (kept.some((step, i) => step.content !== steps[i].content)) {
              showSteps(session.id, last, kept);
            }
          }
        })
        .catch(error =>
          console.warn('[antichat] the answer was not saved as a file', error),
        );
    },
  );
  return () => {
    offTools();
    offGenerating();
    started = false;
  };
}

/** A model that changes spreadsheets and slides, and that fits this phone. */
export const larger = (model: ModelView): boolean =>
  model.supported &&
  !model.heldBack &&
  (model.fit === 'great' || model.fit === 'ok') &&
  !!model.measured &&
  !model.id.startsWith('lfm3');

export function hasLargerModel(): boolean {
  try {
    const {getPorts} = require('.') as typeof import('.');
    const {models, notices} = getPorts().model;
    // Not the one this phone just had no free memory for.
    const refused = notices.flatMap(notice =>
      notice.kind === 'load_fell_back' ? [notice.from] : [],
    );
    return models.some(model => larger(model) && !refused.includes(model.id));
  } catch {
    return false;
  }
}

/** The model's own notes about the file tools are not for the user. */
function tidyAnswer(
  sessionId: string,
  message: MessageType.Any,
  name = '',
  made: string[] = [],
) {
  const steps = tidySteps(
    (message as MessageType.AssistantTurn).steps ?? [],
    result =>
      translate(
        `files.result.${result === 'tooHard' && hasLargerModel() ? 'tooHardHere' : result}`,
        {name},
      ),
    made,
  );
  if (steps) {
    showSteps(sessionId, message, steps);
  }
}

/**
 * New steps for an answer, changed in place: the chat on screen shows this
 * very list (as while streaming); a new list was saved but only shown once
 * the chat was opened again.
 */
function showSteps(
  sessionId: string,
  message: MessageType.Any,
  steps: MessageType.AssistantTurn['steps'],
) {
  const shown = (message as MessageType.AssistantTurn).steps;
  if (shown) {
    runInAction(() => shown.splice(0, shown.length, ...steps));
  }
  chatSessionStore
    .updateMessage(message.id, sessionId, {steps: shown ?? steps})
    .catch(() => undefined);
}

function addFiles(messageId: string, files: FileRow[]): void {
  const extras = byMessage.get(messageId) ?? {citations: []};
  const names = new Set(files.map(file => file.name));
  byMessage.set(messageId, {
    ...extras,
    files: [
      ...(extras.files ?? []).filter(file => !names.has(file.name)),
      ...files.map(viewOf),
    ],
  });
}

/** Puts the card of a file under an answer ("Save as…"), and keeps it there. */
export function showMadeFile(messageId: string, file: FileRow): void {
  addFiles(messageId, [file]);
  getFilesEngine()
    ?.engine.store.attachTo(messageId, [file.id])
    .catch(() => undefined);
  emit();
}

export function turnExtrasFor(messageId: string): TurnExtras {
  return byMessage.get(messageId) ?? EMPTY;
}

/** False for the card of a version that was changed again since. */
export function isNewestVersion(file: MadeFileView): boolean {
  for (const extras of byMessage.values()) {
    if (
      extras.files?.some(
        other => other.rootId === file.rootId && other.version > file.version,
      )
    ) {
      return false;
    }
  }
  return true;
}

/** The Connect card was used or closed: it goes. */
export function clearConnectCard(messageId: string): void {
  const extras = byMessage.get(messageId);
  if (extras?.connect) {
    const rest = {...extras};
    delete rest.connect;
    byMessage.set(messageId, rest);
    emit();
  }
}

export function subscribeTurnExtras(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
