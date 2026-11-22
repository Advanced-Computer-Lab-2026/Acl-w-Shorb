// R94: open a payment receipt / deferred-payment confirmation in a dialog, or download it as a PDF.
import { useCallback, useRef, useState } from 'react';
import { extraHoursApi } from '../api/extraHoursApi';
import errorMessage from '../utils/errorMessage';
import { downloadSettlementPdf } from '../utils/settlementDocumentPdf';

const CLOSED = { open: false, loading: false, document: null, error: '', target: null };

export default function useSettlementDocument() {
  const [state, setState] = useState(CLOSED);
  const [downloading, setDownloading] = useState(null); // record id being downloaded
  const [downloadError, setDownloadError] = useState('');
  const latest = useRef(0);

  const open = useCallback(async (requestId, recordId) => {
    const call = latest.current + 1;
    latest.current = call;
    setState({ ...CLOSED, open: true, loading: true, target: { requestId, recordId } });
    try {
      const document = await extraHoursApi.settlementDocument(requestId, recordId);
      if (latest.current === call) setState((current) => ({ ...current, loading: false, document }));
    } catch (error) {
      if (latest.current === call) {
        setState((current) => ({ ...current, loading: false, error: errorMessage(error, 'The document could not be loaded.') }));
      }
    }
  }, []);

  const download = useCallback(async (requestId, recordId) => {
    setDownloading(recordId);
    setDownloadError('');
    try {
      downloadSettlementPdf(await extraHoursApi.settlementDocument(requestId, recordId, true));
    } catch (error) {
      setDownloadError(errorMessage(error, 'The document could not be downloaded. Please try again.'));
    } finally {
      setDownloading(null);
    }
  }, []);

  const close = useCallback(() => {
    latest.current += 1;
    setState(CLOSED);
  }, []);

  return { state, open, close, download, downloading, downloadError };
}
