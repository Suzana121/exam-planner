import { Worker } from 'node:worker_threads';
import { AppError } from '../../../http/errors.js';

/** One text piece as pdf.js reports it, in page coordinates with y growing downwards. */
export interface PdfItem {
  str: string;
  x: number;
  y: number;
  width: number;
  /** Font size in points. */
  size: number;
  bold: boolean;
}

export type RawDocument =
  | {
      kind: 'pdf';
      pages: PdfItem[][];
      /** All the pages in the file; more than `pages.length` when reading stopped early. */
      numPages: number;
    }
  | { kind: 'docx'; html: string };

export interface ReadLimits {
  maxPages: number;
  /** Stop collecting text after this many characters, so the answer stays small. */
  maxChars: number;
}

type WorkerReply =
  | { ok: true; value: RawDocument | { kind: 'tooManyPages'; numPages: number } }
  | { ok: false; reason: 'password' | 'unreadable' };

/**
 * The worker's code. It runs pdf.js or mammoth on the file and posts back plain data; all the
 * interpretation happens in pure, tested modules on the main thread. Module URLs come in
 * `workerData`, never pasted into this text.
 *
 * pdf.js runs with eval off (fonts cannot run code), no font faces, no system fonts, nothing
 * fetched, and images never decoded (maxImageSize 1). `fontExtraProperties` exposes font names,
 * which is how bold is seen. mammoth may not read files the document links to, ignores style
 * maps embedded in the document, and drops images.
 */
const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const { kind, bytes, urls, limits } = workerData;
const BOLD_FONT = /bold|black|heavy|demi|,b$/i;
// Fonts are shared by the whole document, so each is looked up once.
const bold = new Map();

async function readPdf() {
  const pdfjs = await import(urls.pdfjs);
  const task = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    fontExtraProperties: true,
    maxImageSize: 1,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > limits.maxPages) return { kind: 'tooManyPages', numPages: doc.numPages };
    const pages = [];
    let chars = 0;
    for (let n = 1; n <= doc.numPages && chars <= limits.maxChars; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = content.items.filter((item) => typeof item.str === 'string' && item.str !== '');
      const unseen = new Set(
        items.filter((item) => item.str.trim() !== '' && !bold.has(item.fontName)).map((item) => item.fontName),
      );
      if (unseen.size > 0) {
        // Fonts reach commonObjs only through the operator list, so it is built only for pages
        // that bring a new font.
        await page.getOperatorList();
        for (const name of unseen) {
          try {
            const font = page.commonObjs.get(name);
            bold.set(name, font.bold === true || BOLD_FONT.test(font.name || ''));
          } catch {
            bold.set(name, false);
          }
        }
      }
      pages.push(
        items.map((item) => {
          // Device space: y grows downwards and page rotation is applied.
          const t = pdfjs.Util.transform(viewport.transform, item.transform);
          chars += item.str.length;
          return {
            str: item.str,
            x: t[4],
            y: t[5],
            width: item.width,
            size: Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 1,
            bold: bold.get(item.fontName) === true,
          };
        }),
      );
      page.cleanup();
    }
    return { kind: 'pdf', pages, numPages: doc.numPages };
  } finally {
    await task.destroy();
  }
}

async function readDocx() {
  const mammoth = (await import(urls.mammoth)).default;
  const result = await mammoth.convertToHtml(
    { buffer: Buffer.from(bytes) },
    {
      externalFileAccess: false,
      includeEmbeddedStyleMap: false,
      ignoreEmptyParagraphs: true,
      convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
    },
  );
  return { kind: 'docx', html: result.value };
}

(kind === 'pdf' ? readPdf() : readDocx()).then(
  (value) => parentPort.postMessage({ ok: true, value }),
  (err) =>
    parentPort.postMessage({
      ok: false,
      reason: err && err.name === 'PasswordException' ? 'password' : 'unreadable',
    }),
);
`;

const PROTECTED = 'הקובץ מוגן בסיסמה. פתחו אותו, שמרו עותק בלי סיסמה ונסו שוב.';
export const UNREADABLE_DOCUMENT =
  'לא הצלחנו לקרוא את הקובץ. פתחו אותו, שמרו אותו מחדש (PDF או Word) ונסו שוב.';
const TOO_HEAVY =
  'המסמך כבד מדי לעיבוד. נסו לשמור רק את העמודים עם החומר למבחן, או לחלק אותו לכמה קבצים.';
const BUSY = 'השרת מעבד עכשיו מסמכים אחרים. נסו שוב בעוד דקה.';

function tooManyPages(numPages: number, maxPages: number): AppError {
  return new AppError(
    400,
    `במסמך יש ${numPages.toLocaleString('en')} עמודים, ואפשר עד ${maxPages}. שמרו רק את העמודים עם החומר למבחן ונסו שוב.`,
  );
}

export interface DocumentReaderOptions {
  limits: ReadLimits;
  /** A file that takes longer is given up on. */
  timeoutMs: number;
  /** Files read at the same time; each gets its own worker. */
  maxRunning: number;
  /** Files waiting for a free worker; past this the request is turned away. */
  maxWaiting: number;
  /** Heap of each worker. */
  maxHeapMb: number;
}

/** Text returned for reading in the browser; beyond it the rest of the document is left out. */
export const MAX_DOCUMENT_CHARS = 300_000;

export const DEFAULT_READER_OPTIONS: DocumentReaderOptions = {
  limits: { maxPages: 200, maxChars: MAX_DOCUMENT_CHARS },
  timeoutMs: 20_000,
  maxRunning: 2,
  maxWaiting: 6,
  maxHeapMb: 512,
};

export interface DocumentReader {
  read(kind: 'pdf' | 'docx', bytes: Uint8Array): Promise<RawDocument>;
}

const moduleUrls = () => ({
  pdfjs: import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'),
  mammoth: import.meta.resolve('mammoth'),
});

/**
 * Reads documents in worker threads: pdf.js and mammoth are CPU-heavy and parse untrusted
 * bytes, so they get their own heap limit and a deadline, and never block the server's event
 * loop. A few run at once; a short queue waits; anything beyond gets "busy" (503).
 */
export function createDocumentReader(
  options: DocumentReaderOptions = DEFAULT_READER_OPTIONS,
): DocumentReader {
  const urls = moduleUrls();
  let running = 0;
  const waiting: (() => void)[] = [];

  async function slot(): Promise<() => void> {
    if (running >= options.maxRunning) {
      if (waiting.length >= options.maxWaiting) throw new AppError(503, BUSY);
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      running++;
    }
    // A freed slot passes straight to the next in line, so `running` only drops when no one waits.
    return () => {
      const next = waiting.shift();
      if (next) next();
      else running--;
    };
  }

  function run(kind: 'pdf' | 'docx', bytes: Uint8Array): Promise<RawDocument> {
    return new Promise((resolve, reject) => {
      // A copy of just these bytes (an upload may share a larger buffer), moved to the worker.
      const copy = new Uint8Array(bytes);
      const worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: { kind, bytes: copy, urls, limits: options.limits },
        transferList: [copy.buffer],
        resourceLimits: { maxOldGenerationSizeMb: options.maxHeapMb },
      });
      let settled = false;
      const finish = (outcome: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        outcome();
      };
      const timer = setTimeout(
        () => finish(() => reject(new AppError(400, TOO_HEAVY))),
        options.timeoutMs,
      );

      worker.on('message', (reply: WorkerReply) =>
        finish(() => {
          if (!reply.ok) {
            if (reply.reason === 'password') reject(new AppError(400, PROTECTED));
            else reject(new AppError(400, UNREADABLE_DOCUMENT));
            return;
          }
          if (reply.value.kind === 'tooManyPages') {
            reject(tooManyPages(reply.value.numPages, options.limits.maxPages));
          } else {
            resolve(reply.value);
          }
        }),
      );
      worker.on('error', (err: Error & { code?: string }) =>
        finish(() => {
          if (err.code === 'ERR_WORKER_OUT_OF_MEMORY') reject(new AppError(400, TOO_HEAVY));
          else reject(err);
        }),
      );
      worker.on('exit', () => finish(() => reject(new AppError(400, UNREADABLE_DOCUMENT))));
    });
  }

  return {
    async read(kind, bytes) {
      const release = await slot();
      try {
        return await run(kind, bytes);
      } finally {
        release();
      }
    },
  };
}
