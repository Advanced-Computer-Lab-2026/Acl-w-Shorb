import { useLayoutEffect, useRef } from 'react';
import './TableLoading.css';

// The boundary stays mounted while its contents change, retaining the loaded table's footprint.
export default function TableLoading({ loading = true, initialHeight = 320, label = 'Loading table', children }) {
  const container = useRef(null);

  useLayoutEffect(() => {
    if (loading) return undefined;
    const element = container.current;
    const measure = () => {
      if (!element.querySelector('table')) return;
      const height = element.getBoundingClientRect().height;
      if (height > 0) element.style.setProperty('--table-measured-height', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [loading, children]);

  return (
    <div ref={container} className={loading ? 'table-loading' : 'table-loading-ready'}
      role={loading ? 'status' : undefined} aria-label={loading ? label : undefined}
      aria-busy={loading || undefined} style={{ '--table-initial-height': `${initialHeight}px` }}>
      {loading ? <span className="sr-only">{label}</span> : children}
    </div>
  );
}
