/**
 * The two tools files bring: `search_files` (look again in the large
 * files, with other words) and `sql_query` (numbers from spreadsheets).
 * They are offered by the files provider only in chats that have such
 * files, and registered with upstream's talent registry so the tool loop
 * can run them.
 */
import type {TalentEngine, TalentResult} from '../../../services/talents/types';
import type {EmbedderProvider} from '../memory/embeddings/types';
import type {ToolDefinition} from '../prompt/types';
import {citeRule, where} from './cite';
import {newestVersions, type FilesStore} from './FilesStore';
import type {FileBudget} from './limits';
import {retrieveChunks} from './retrieval';
import {SqlRejected, runSelect} from './sql';

export const SEARCH_FILES = 'search_files';
export const SQL_QUERY = 'sql_query';

export const SEARCH_FILES_DEFINITION: ToolDefinition = {
  type: 'function',
  function: {
    name: SEARCH_FILES,
    description:
      'Search the text of the files attached to this chat. Call it when the excerpts you were given do not contain the answer; use different keywords.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Keywords or a short question, for example "notice period".',
        },
      },
      required: ['query'],
    },
  },
};

export const SQL_QUERY_DEFINITION: ToolDefinition = {
  type: 'function',
  function: {
    name: SQL_QUERY,
    description:
      'Run one read-only SQLite SELECT on the tables of the attached spreadsheets and get the result. Use it for every count, sum, average, minimum, maximum or ranking.',
    parameters: {
      type: 'object',
      properties: {
        sql: {
          type: 'string',
          description:
            'One SELECT statement, for example "SELECT AVG(units) FROM orders".',
        },
      },
      required: ['sql'],
    },
  },
};

const text = (summary: string): TalentResult => ({type: 'text', summary});

const firstString = (
  args: Record<string, any>,
  keys: string[],
): string | undefined => {
  for (const key of keys) {
    const value = Array.isArray(args?.[key]) ? args[key][0] : args?.[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
};

export interface FileToolsOptions {
  store: FilesStore;
  currentSessionId: () => string | null | undefined;
  budget: () => FileBudget;
  /** The tool runs while the chat model is busy: usually keywords only. */
  embedder?: EmbedderProvider;
  /** Told about every query that ran (dev run, UI "ran a query" row). */
  onSql?: (event: {sql: string; ok: boolean; text: string}) => void;
}

export function createSearchFilesTool(options: FileToolsOptions): TalentEngine {
  return {
    name: SEARCH_FILES,
    toToolDefinition: () => SEARCH_FILES_DEFINITION,
    async execute(args) {
      const query = firstString(args, ['query', 'q', 'keywords', 'text']);
      if (!query) {
        return text('No query given.');
      }
      const files = (
        await options.store.list(options.currentSessionId() ?? null)
      )
        .filter(file => file.status === 'ready' && file.mode !== 'table')
        .filter(file => file.mode !== 'vision' || file.data.pages?.length);
      if (files.length === 0) {
        return text('This chat has no files to search.');
      }
      const {chunks} = await retrieveChunks(
        options.store,
        query,
        files.map(file => file.id),
        {limit: options.budget().retrievedChunks, embedder: options.embedder},
      );
      if (chunks.length === 0) {
        return text(
          'Nothing in the files matches those words. Try other keywords, or tell the user the files do not say.',
        );
      }
      const byId = new Map(files.map(file => [file.id, file]));
      return text(
        chunks
          .map(chunk => {
            const file = byId.get(chunk.fileId)!;
            return `[${file.name}, ${where(file, chunk.pageStart, chunk.pageEnd)}]\n${chunk.text}`;
          })
          .join('\n\n') + `\n\n${citeRule(files)}`,
      );
    },
  };
}

/** Column letters and headers of a sheet as the names the table has. */
const byName = (sql: string, columns: string[]): string =>
  columns
    .filter(name => name.includes('_'))
    .reduce(
      // "Per day" as the header says it; the table has per_day.
      (text, name) =>
        text.replace(
          new RegExp(
            `["\`\\[]?\\b${name.split('_').filter(Boolean).join('[^\\p{L}\\p{N}]{1,3}')}\\b["\`\\]]?`,
            'giu',
          ),
          `"${name}"`,
        ),
      sql,
    )
    .replace(/'[^']*'|"[^"]*"|\b[A-Z]\b/g, part => {
      const name =
        part.length === 1 ? columns[part.charCodeAt(0) - 65] : undefined;
      return name ? `"${name}"` : part;
    });

export function createSqlQueryTool(options: FileToolsOptions): TalentEngine {
  return {
    name: SQL_QUERY,
    toToolDefinition: () => SQL_QUERY_DEFINITION,
    async execute(args) {
      const sql = firstString(args, ['sql', 'query', 'statement', 'q']);
      if (!sql) {
        return text('No SQL given. Pass one SELECT statement in "sql".');
      }
      const files = await options.store.list(
        options.currentSessionId() ?? null,
      );
      // An older version has a table of the same name, with the old figures.
      const tables = await options.store.tables(
        newestVersions(files).map(file => file.id),
      );
      if (tables.length === 0) {
        return text('This chat has no spreadsheet tables.');
      }
      try {
        const run = (query: string) =>
          runSelect(
            options.store.db,
            query,
            tables,
            options.budget().sqlResultRows,
          );
        const result = await run(sql).catch(error => {
          // "SELECT MAX(D)": the model means the fourth column.
          const asked = tables.filter(table =>
            new RegExp(`\\b${table.name}\\b`, 'i').test(sql),
          );
          const named =
            asked.length === 1 &&
            /no such column|syntax error/i.test(String(error?.message ?? error))
              ? byName(
                  sql,
                  asked[0].columns.map(column => column.name),
                )
              : sql;
          if (named === sql) {
            throw error;
          }
          return run(named);
        });
        options.onSql?.({sql, ok: true, text: result.text});
        return text(
          `${result.text}\n\nThis is the exact result. Give the user the figure as it is.`,
        );
      } catch (error) {
        const message =
          error instanceof SqlRejected
            ? error.message
            : `SQLite error: ${String((error as Error)?.message ?? error)}`;
        options.onSql?.({sql, ok: false, text: message});
        return text(
          `${message}\nTables: ${tables
            .map(
              table =>
                `${table.name}(${table.columns.map(c => c.name).join(', ')})`,
            )
            .join(
              '; ',
            )}. Use these column names, never cells like B2: SELECT SUM(amount) FROM sales WHERE region = 'North'. Correct the query and call sql_query again.`,
        );
      }
    },
  };
}
