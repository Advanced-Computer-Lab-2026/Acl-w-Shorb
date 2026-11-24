// components/PrintButton.jsx
import { useReactToPrint } from 'react-to-print';
import { Printer } from 'lucide-react';

export default function PrintButton({ targetRef, documentTitle = "Document" }) {
  const handlePrint = useReactToPrint({
    contentRef: targetRef,
    documentTitle: documentTitle,
    // Optional: Add custom print styles here if needed
    pageStyle: `
      @page { size: landscape; margin: 10mm; }
      @media print {
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
    `,
  });

  return (
    <button
      type="button"
      onClick={handlePrint}
      className="record-action"
    >
      <Printer aria-hidden="true" className="h-4 w-4" />
      Print schedule
    </button>
  );
}
