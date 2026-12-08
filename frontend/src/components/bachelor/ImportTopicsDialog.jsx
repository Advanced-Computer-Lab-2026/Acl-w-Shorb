// Sprint 3 B3 (Bachleor.md): import topics from Excel. Download the template (it lists the active supervisors and
// the course codes), fill one row per topic, upload it. All or nothing: if any row has a problem, nothing is saved
// and every problem is listed by row and column, the same way as the course catalogue's CSV import.
import { useEffect, useId, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Alert from '../ui/Alert';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import errorMessage from '../../utils/errorMessage';
import { blobErrorMessage, saveBlobResponse } from '../../utils/downloadFile';

const MAX_BYTES = 2 * 1024 * 1024;

export default function ImportTopicsDialog({ cycleId, onClose, onImported }) {
  const fileId = useId();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('draft');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null); // { message, rows: [{ row, column, message }] }
  const [templateError, setTemplateError] = useState('');
  const problemRef = useRef(null);
  // The problems sit below the form; bring them into view so a failed import never looks like nothing happened.
  useEffect(() => { if (problem) problemRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [problem]);

  const pick = (event) => {
    const chosen = event.target.files?.[0] || null;
    event.target.value = ''; // the same corrected file can be picked again
    setProblem(null);
    if (!chosen) return;
    if (!/\.xlsx$/i.test(chosen.name)) { setFile(null); setProblem({ message: 'Choose an Excel file (.xlsx).', rows: [] }); return; }
    if (chosen.size > MAX_BYTES) { setFile(null); setProblem({ message: 'Files must be 2 MB or smaller.', rows: [] }); return; }
    setFile(chosen);
  };
  const template = async () => {
    setTemplateError('');
    try { saveBlobResponse(await bachelorApi.importTemplate(), 'bachelor-topics-template.xlsx'); } catch (err) { setTemplateError(await blobErrorMessage(err, 'Could not download the template.')); }
  };
  const submit = async () => {
    if (!file) { setProblem({ message: 'Choose the file to import.', rows: [] }); return; }
    setBusy(true);
    setProblem(null);
    try {
      const result = await bachelorApi.importTopics(cycleId, file, status);
      onImported(result.message);
    } catch (err) {
      setProblem({ message: errorMessage(err, 'The file could not be imported.'), rows: Array.isArray(err.response?.data?.details) ? err.response.data.details : [] });
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size={problem?.rows.length ? 'xl' : 'lg'}
      appearance="record"
      title="Import topics from Excel"
      description="One row per topic. If any row has a problem, nothing is imported and every problem is listed."
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={busy || !file} className={primaryButtonClass}><Upload aria-hidden="true" className="h-4 w-4" />{busy ? 'Importing…' : 'Import topics'}</button>
        </>
      )}
    >
      <div className="space-y-5">
        <ol className="list-decimal space-y-1 pl-5 text-ink">
          <li>
            Download the template. Its other sheets list the active supervisors and the course codes to copy from.{' '}
            <button type="button" onClick={template} className={`${textLinkClass} !min-h-0`}><Download aria-hidden="true" className="h-4 w-4" />Download template</button>
          </li>
          <li>Replace the example row with your topics (columns with * are required).</li>
          <li>Choose the file and how to add the topics, then import.</li>
        </ol>
        {templateError && <Alert>{templateError}</Alert>}
        <div className="space-y-2">
          <label htmlFor={fileId} className="block text-sm font-semibold text-ink">File (.xlsx, up to 2 MB)</label>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={input} id={fileId} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={pick} className="sr-only" />
            <button type="button" onClick={() => input.current?.click()} disabled={busy} className={secondaryButtonClass}>Choose file</button>
            <span className="text-sm text-muted">{file ? file.name : 'No file chosen'}</span>
          </div>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold text-ink">Add the topics</legend>
          {[['draft', 'As drafts, to check them first (students can\'t see drafts)'], ['open', 'Published to students straight away']].map(([value, text]) => (
            <label key={value} className="flex min-h-10 cursor-pointer items-center gap-2 text-[15px] text-ink">
              <input type="radio" name="import-status" value={value} checked={status === value} onChange={() => setStatus(value)} className="h-4 w-4 accent-[#121752]" />
              {text}
            </label>
          ))}
        </fieldset>
        {problem && (
          <div ref={problemRef} className="scroll-mt-4 space-y-2">
            <Alert>{problem.message}</Alert>
            {problem.rows.length > 0 && (
              <div className="overflow-x-auto rounded-sm border border-gray-200">
                <table className="w-full table-fixed text-left text-sm">
                  <caption className="sr-only">Rows with problems</caption>
                  <thead className="bg-[#f3f4f9] text-indigo-600">
                    <tr className="border-b-2 border-indigo-600">
                      <th scope="col" className="w-12 px-3 py-2 font-semibold sm:w-16">Row</th>
                      <th scope="col" className="w-24 px-3 py-2 font-semibold sm:w-40">Column</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Problem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {problem.rows.map((issue, i) => (
                      <tr key={i} className="align-top">
                        <td className="px-3 py-2 tabular-nums">{issue.row}</td>
                        <td className="px-3 py-2">{issue.column}</td>
                        <td className="px-3 py-2 [overflow-wrap:anywhere]">{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
