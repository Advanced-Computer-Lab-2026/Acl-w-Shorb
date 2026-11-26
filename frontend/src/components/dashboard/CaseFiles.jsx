import { useId, useState } from 'react';
import './CaseFiles.css';

export default function CaseFiles({ files, label, emptyMessage, describe, renderRow }) {
  const id = useId();
  const [selectedKey, setSelectedKey] = useState(() => (files.find(({ records }) => records.length) || files[0]).key);
  const selected = files.find(({ key }) => key === selectedKey);

  return (
    <div className="case-desk">
      <div className="case-files" role="group" aria-label={label}>
        {files.map(({ key, label: name, records }) => (
          <button key={key} type="button" aria-pressed={key === selectedKey} aria-controls={id} onClick={() => setSelectedKey(key)}>
            <span>{name}</span><strong>{records.length}</strong>
          </button>
        ))}
      </div>
      <div className="case-file" id={id} role="region" aria-labelledby={`${id}-title`}>
        <h3 className="record-heading" id={`${id}-title`}>{selected.label}</h3>
        <p className="record-muted">{describe(selected.records)}</p>
        {selected.records.length ? (
          <ul>{selected.records.map((record) => renderRow(record, selected))}</ul>
        ) : <p className="case-file-empty record-muted">{emptyMessage}</p>}
      </div>
    </div>
  );
}
