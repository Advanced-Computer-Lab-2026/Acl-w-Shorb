import { useId, useLayoutEffect, useRef, useState } from 'react';
import './CaseFiles.css';

export default function CaseFiles({ files, label, emptyMessage, renderRow, animated = false }) {
  const id = useId();
  const [selectedKey, setSelectedKey] = useState(() => (files.find(({ records }) => records.length) || files[0]).key);
  const [hasChanged, setHasChanged] = useState(false);
  const buttonsRef = useRef(null);
  const highlightRef = useRef(null);
  const selected = files.find(({ key }) => key === selectedKey);
  const preview = (selected.previewRecords ?? selected.records).slice(0, 3);

  useLayoutEffect(() => {
    if (!animated) return undefined;
    const container = buttonsRef.current;
    const highlight = highlightRef.current;
    const button = container.querySelector('[aria-pressed="true"]');
    if (!button) return undefined;

    function positionHighlight() {
      highlight.style.width = `${button.offsetWidth}px`;
      highlight.style.height = `${button.offsetHeight}px`;
      highlight.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop}px)`;
    }
    positionHighlight();
    const observer = new ResizeObserver(positionHighlight);
    observer.observe(container);
    container.querySelectorAll('button').forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [animated, selectedKey]);

  return (
    <div className="case-desk" data-animated={animated || undefined} data-changed={hasChanged || undefined}>
      <div className="case-files" ref={buttonsRef} role="group" aria-label={label}>
        {animated && <span className="case-file-highlight" ref={highlightRef} aria-hidden="true" />}
        {files.map(({ key, label: name, records }) => (
          <button key={key} type="button" aria-pressed={key === selectedKey} aria-controls={id} onClick={() => {
            if (key === selectedKey) return;
            setHasChanged(true);
            setSelectedKey(key);
          }}>
            <span>{name}</span><strong>{records.length}</strong>
          </button>
        ))}
      </div>
      <div className="case-file" id={id} role="region" aria-labelledby={`${id}-title`}>
        <div key={selectedKey} className="case-file-content">
        <h3 className="record-heading" id={`${id}-title`}>{selected.label}</h3>
        {preview.length ? (
          <ul>{preview.map((record) => renderRow(record, selected))}</ul>
        ) : <p className="case-file-empty record-muted">{emptyMessage}</p>}
        </div>
      </div>
    </div>
  );
}
