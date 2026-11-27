// R97 (all records) and the per-request history: loads payment attempts / deferred charges and shows them in
// FinancialRecordsTable, with R94 document actions. `load` returns a promise of records.
import { useEffect, useState } from 'react';
import Alert from '../../ui/Alert';
import Button from '../../ui/Button';
import errorMessage from '../../../utils/errorMessage';
import FinancialRecordsTable from './FinancialRecordsTable';

export default function RecordsSection({
  id, title, description, load, showRequest = false, refreshKey = 0, documents, emptyText, onLoaded,
}) {
  const [state, setState] = useState({ loading: true, records: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    load()
      .then((records) => { if (active) { setState({ loading: false, records, error: '' }); onLoaded?.(records); } })
      .catch((error) => {
        if (active) setState({ loading: false, records: null, error: errorMessage(error, 'The payment history could not be loaded.') });
      });
    return () => { active = false; };
    // `load` and `onLoaded` are recreated each render; the inputs that matter are the keys below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, attempt]);

  return (
    <section aria-labelledby={id} className="space-y-4">
      <div>
        <h2 id={id} className="text-xl font-semibold text-gray-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      </div>
      {state.loading && !state.records ? (
        <div role="status" className="space-y-3 rounded-2xl border border-gray-200 bg-white p-6">
          <p className="text-gray-600">Loading payment history…</p>
          <div aria-hidden="true" className="h-12 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
        </div>
      ) : state.error ? (
        <section role="alert" className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-6">
          <h3 className="text-lg font-semibold text-gray-900">History unavailable</h3>
          <p className="text-red-800">{state.error}</p>
          <Button variant="secondary" onClick={() => { setState({ loading: true, records: null, error: '' }); setAttempt((n) => n + 1); }}>
            Try again
          </Button>
        </section>
      ) : !state.records.length ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-8 text-center text-sm text-gray-500">{emptyText}</p>
      ) : (
        <>
          <Alert>{documents.downloadError}</Alert>
          <FinancialRecordsTable
            records={state.records}
            showRequest={showRequest}
            caption={title}
            onView={documents.open}
            onDownload={documents.download}
            downloading={documents.downloading}
          />
        </>
      )}
    </section>
  );
}
