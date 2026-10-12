// Six one-digit boxes. Typing moves forward, Backspace moves back, pasting a code fills the boxes.
// `value` is a 6-character string where ' ' marks an empty box.
import { useEffect, useRef } from 'react';

const LENGTH = 6;

export default function OtpInput({ value, onChange, disabled = false, hasError = false }) {
  const boxes = useRef([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => (value[i] && value[i] !== ' ' ? value[i] : ''));

  const focusBox = (i) => boxes.current[Math.min(Math.max(i, 0), LENGTH - 1)]?.focus();

  // When the code is cleared (e.g. after a wrong code), start again from the first box.
  useEffect(() => {
    if (!value && !disabled) boxes.current[0]?.focus();
  }, [value, disabled]);

  const update = (changes) => {
    const next = digits.map((d) => d || ' ');
    Object.entries(changes).forEach(([i, d]) => { next[i] = d || ' '; });
    onChange(next.join('').trimEnd());
  };

  const handleChange = (i, e) => {
    const digit = e.target.value.replace(/\D/g, '').slice(-1);
    if (!digit) return;
    update({ [i]: digit });
    focusBox(i + 1);
  };

  const handleKeyDown = (i, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) {
        update({ [i]: '' });
      } else if (i > 0) {
        update({ [i - 1]: '' });
        focusBox(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      focusBox(i - 1);
    } else if (e.key === 'ArrowRight') {
      focusBox(i + 1);
    }
  };

  const handlePaste = (i, e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH - i);
    if (!pasted) return;
    update(Object.fromEntries([...pasted].map((d, k) => [i + k, d])));
    focusBox(i + pasted.length);
  };

  return (
    <div className="grid grid-cols-6 gap-[clamp(.25rem,1vw,.5rem)]" role="group" aria-labelledby="reset-code-label">
      {digits.map((digit, i) => (
        <input
          key={i} // the boxes never reorder, so the index is a safe key
          ref={(el) => { boxes.current[i] = el; }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={hasError}
          value={digit}
          disabled={disabled}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          onFocus={(e) => e.target.select()}
          className={`auth-code-input h-14 min-w-0 w-full rounded-[.7rem] border bg-auth-input text-center text-2xl font-semibold leading-normal tabular-nums text-auth-ink disabled:opacity-[.65] ${hasError ? 'border-auth-invalid' : 'border-auth-border'}`}
        />
      ))}
    </div>
  );
}
