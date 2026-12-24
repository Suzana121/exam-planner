import { useId, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useOwnExams } from '../shell/AppShell';
import { analyzeDocument, type DocumentAnalysis } from '../api/documents';
import {
  LIMITS,
  previewImport,
  saveImport,
  type ImportPreview,
  type ImportSource,
} from '../api/exams';
import { FormError } from '../components/FormError';
import { DocumentReview } from '../documents/DocumentReview';
import { useFormAction } from '../hooks/useFormAction';
import { addCardsLabel, addedText, duplicatesText, foundText, rowErrorsText } from '../lib/format';
import { examPath } from '../lib/paths';

const PASTE_EXAMPLE =
  'פוטוסינתזה – התהליך שבו צמחים הופכים אור לאנרגיה\nתא – יחידת החיים הקטנה ביותר';

interface Checked {
  /** What to send again on save: the same text, or the same file. */
  source: ImportSource;
  preview: ImportPreview;
}

/**
 * /exams/:examId/import: paste a list or upload a spreadsheet, see what would be added
 * (a dry run on the server), then add it. A PDF or Word document opens DocumentReview instead.
 */
export function ImportCards() {
  const examId = useParams().examId ?? '';
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<Checked | null>(null);
  const [reviewing, setReviewing] = useState<{
    fileName: string;
    analysis: DocumentAnalysis;
  } | null>(null);

  async function check(source: ImportSource) {
    setChecked({ source, preview: await previewImport(examId, source) });
  }

  const [pasteState, checkPaste, checkingPaste] = useFormAction(() => check({ text }));
  const [fileState, checkFile, checkingFile] = useFormAction(async (form) => {
    // The input is required, and the server answers if the file is missing anyway.
    const upload = new FormData();
    upload.append('file', form.get('file') ?? '');
    await check(upload);
  });
  const [documentState, readDocument, readingDocument] = useFormAction(async (form) => {
    const file = form.get('file');
    const upload = new FormData();
    upload.append('file', file ?? '');
    const analysis = await analyzeDocument(examId, upload);
    setReviewing({ fileName: file instanceof File ? file.name : '', analysis });
  });

  if (reviewing) {
    return (
      <DocumentReview
        examId={examId}
        fileName={reviewing.fileName}
        analysis={reviewing.analysis}
        onBack={() => setReviewing(null)}
      />
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <Link to={examPath(examId)} className="back-link">
          חזרה למבחן
        </Link>
        <h1 id="import-title">ייבוא כרטיסיות</h1>
        {checked ? null : (
          <p className="lede">
            כל שורה היא כרטיסייה: מושג, מקף, ואז ההגדרה. אפשר גם להעתיק שתי עמודות מ-Excel, או
            להעלות סיכום ולמצוא בו מושגים. לפני ההוספה תראו מה נמצא.
          </p>
        )}
      </header>

      {checked ? (
        <Preview examId={examId} checked={checked} onBack={() => setChecked(null)} />
      ) : (
        <div className="import-grid">
          <form
            action={checkPaste}
            className="panel form import-paste"
            aria-labelledby="paste-title"
          >
            <h2 id="paste-title">הדבקת רשימה</h2>
            <PasteBox value={text} onChange={setText} />
            <FormError message={pasteState.error} />
            <button type="submit" className="button" disabled={checkingPaste || !text.trim()}>
              {checkingPaste ? 'בודקים…' : 'בדיקת הרשימה'}
            </button>
          </form>

          <form action={checkFile} className="panel form" aria-labelledby="file-title">
            <h2 id="file-title">או העלאת קובץ</h2>
            <FileField
              label="קובץ CSV או Excel"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hint={
                <>
                  עמודה ראשונה: מושג. עמודה שנייה: הגדרה. עד 2,000 שורות.{' '}
                  <a href="/sample-cards.csv" download>
                    הורדת קובץ לדוגמה
                  </a>
                </>
              }
            />
            <FormError message={fileState.error} />
            <button type="submit" className="button" disabled={checkingFile}>
              {checkingFile ? 'בודקים…' : 'בדיקת הקובץ'}
            </button>
          </form>

          <form action={readDocument} className="panel form" aria-labelledby="document-title">
            <h2 id="document-title">או ממסמך (PDF או Word)</h2>
            <FileField
              label="סיכום, מצגת או דף עבודה"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              hint={`נחפש בו מושגים והגדרות, ותוכלו לסמן עוד בעצמכם. עד ${LIMITS.documentMaxMb}MB ו-${LIMITS.documentMaxPages} עמודים. הקובץ לא נשמר.`}
            />
            <FormError message={documentState.error} />
            <button type="submit" className="button" disabled={readingDocument}>
              {readingDocument ? 'קוראים את המסמך…' : 'חיפוש מושגים במסמך'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function PasteBox({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>שורה לכל כרטיסייה</label>
      <textarea
        id={id}
        name="text"
        rows={8}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={PASTE_EXAMPLE}
        spellCheck={false}
      />
      <p className="field-hint">
        אפשר להפריד במקף (–), בטאב או בפסיק. רק המפריד הראשון בשורה נחשב.
      </p>
    </div>
  );
}

function FileField({ label, accept, hint }: { label: string; accept: string; hint: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name="file"
        type="file"
        required
        className="file-input"
        accept={accept}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="field-hint">
        {hint}
      </p>
    </div>
  );
}

function Preview({
  examId,
  checked: { source, preview },
  onBack,
}: {
  examId: string;
  checked: Checked;
  onBack: () => void;
}) {
  const navigate = useNavigate();
  const { refresh } = useOwnExams();
  const count = preview.cards.length;
  const [state, save, saving] = useFormAction(async () => {
    const { added } = await saveImport(examId, source);
    refresh();
    navigate(examPath(examId), {
      replace: true,
      state: { notice: addedText(added) },
    });
  });

  return (
    <div className="panel preview">
      <p className="lede" role="status">
        {foundText(count)} {duplicatesText(preview.duplicates.length)}
      </p>

      {preview.errors.length > 0 ? (
        <div className="row-errors">
          <h2>{rowErrorsText(preview.errors.length)}</h2>
          <p className="field-hint">
            {preview.errors.length === 1 ? 'תקנו אותה' : 'תקנו אותן'} בקובץ או ברשימה ובדקו שוב, או
            הוסיפו בלעדיהן.
          </p>
          <ul>
            {preview.errors.map((error) => (
              <li key={error.row}>{error.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {count > 0 ? (
        <table className="preview-table">
          <thead>
            <tr>
              <th scope="col">שורה</th>
              <th scope="col">מושג</th>
              <th scope="col">הגדרה</th>
            </tr>
          </thead>
          <tbody>
            {preview.cards.map((card) => (
              <tr key={card.row}>
                <td className="preview-row">{card.row}</td>
                {/* <bdi>: an English term or "7 × 8" keeps its own direction. */}
                <td>
                  <bdi>{card.front}</bdi>
                </td>
                <td>
                  <bdi>{card.back}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <form action={save} className="actions preview-actions">
        {count > 0 ? (
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'מוסיפים…' : addCardsLabel(count)}
          </button>
        ) : null}
        <button type="button" className="button button-quiet" onClick={onBack}>
          חזרה לתיקון
        </button>
      </form>
      <FormError message={state.error} />
    </div>
  );
}
