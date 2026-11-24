import { Children } from 'react';
import './FilterBar.css';

export default function FilterBar({ label, search, children, secondaryControls, onClear }) {
  return (
    <div className="filter-bar" role="group" aria-label={label}>
      <div className="filter-bar__fields">
        {search && <div className="filter-bar__search">{search}</div>}
        {Children.count(children) > 0 && <div className="filter-bar__criteria">{children}</div>}
      </div>
      {(secondaryControls || onClear) && (
        <div className="filter-bar__actions">
          {secondaryControls}
          {onClear && (
            <button type="button" className="filter-bar__clear" onClick={onClear}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
