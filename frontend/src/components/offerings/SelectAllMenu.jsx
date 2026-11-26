// Gmail-style "select all" for the offerings list (Req 27 bulk actions): the box toggles this page,
// the ▾ opens a menu to pick this page, every offering in the list, or none.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121752]';

export default function SelectAllMenu({
  checked, indeterminate, total, onTogglePage, onSelectPage, onSelectAll, onSelectNone,
}) {
  const [menu, setMenu] = useState(null); // { top, left } while open
  const trigger = useRef(null);
  const list = useRef(null);

  const close = (refocus) => {
    setMenu(null);
    if (refocus) trigger.current?.focus();
  };

  const open = () => {
    const r = trigger.current.parentElement.getBoundingClientRect();
    // Fixed position so the table's horizontal scroll container doesn't clip the menu.
    setMenu({ top: r.bottom + 4, left: r.left });
  };

  useEffect(() => {
    if (!menu) return undefined;
    list.current?.querySelector('[role=menuitem]')?.focus();
    const onPointer = (e) => {
      if (!list.current?.contains(e.target) && !trigger.current?.contains(e.target)) close(false);
    };
    const onScroll = () => close(false);
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [menu]);

  const onMenuKey = (e) => {
    const items = [...list.current.querySelectorAll('[role=menuitem]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  };

  const choose = (action) => () => { action(); close(true); };
  const items = [
    { label: 'This page', run: onSelectPage },
    { label: `All ${total}`, run: onSelectAll },
    { label: 'None', run: onSelectNone },
  ];

  return (
    // No box around it: the checkbox lines up with the row checkboxes below, the ▾ sits right next to it.
    <div className="inline-flex h-8 items-center gap-0.5">
      <label className="grid h-full cursor-pointer place-items-center">
        <input
          type="checkbox"
          checked={checked}
          ref={(el) => { if (el) el.indeterminate = indeterminate; }}
          onChange={onTogglePage}
          aria-label={checked ? 'Deselect all offerings' : 'Select the offerings on this page'}
          className={`h-4 w-4 cursor-pointer rounded accent-[#121752] ${focusRing}`}
        />
      </label>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        aria-label="Selection options"
        title="Selection options"
        onClick={() => (menu ? close(false) : open())}
        className={`grid h-6 w-6 place-items-center rounded text-[#121752] transition-colors hover:bg-[#e3e4ec] ${menu ? 'bg-[#e3e4ec]' : ''} ${focusRing}`}
      >
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${menu ? 'rotate-180' : ''}`} />
      </button>

      {menu && (
        <ul
          ref={list}
          role="menu"
          aria-label="Select offerings"
          onKeyDown={onMenuKey}
          style={{ top: menu.top, left: menu.left }}
          className="fixed z-50 min-w-40 animate-fade-in rounded-md border border-[#e3e4ec] bg-white py-1 text-sm font-normal normal-case tracking-normal text-[#20272e] shadow-lg"
        >
          {items.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={choose(item.run)}
                className="block w-full px-3.5 py-2 text-left hover:bg-indigo-50 focus:bg-indigo-50 focus:outline-none"
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
