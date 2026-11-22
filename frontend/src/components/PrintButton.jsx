// components/PrintButton.jsx
import { useReactToPrint } from 'react-to-print';
import { Printer } from 'lucide-react';

export default function PrintButton({ targetRef, documentTitle = "Document", className }) {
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
      className={className ?? 'inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors shadow-sm'}
    >
      <Printer aria-hidden="true" className="w-4 h-4" />
      Print / Save PDF
    </button>
  );
}
