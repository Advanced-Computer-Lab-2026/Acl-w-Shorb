import WhatsAppConnection from '../components/layout/WhatsAppConnection';
import './RecordView.css';

export default function WhatsAppPage() {
  return (
    <section className="record-view space-y-4" aria-labelledby="whatsapp-heading">
      <header className="record-header">
        <h1 id="whatsapp-heading" className="record-title">WhatsApp</h1>
      </header>
      <WhatsAppConnection />
    </section>
  );
}
