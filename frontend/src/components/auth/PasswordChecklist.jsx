// Live list of password rules; each turns green once the password meets it.
import { CheckCircle2, Circle } from 'lucide-react';
import { PASSWORD_RULES } from '../../utils/validation';

export default function PasswordChecklist({ password }) {
  return (
    <ul id="reset-password-rules" className="-mt-1 grid gap-2 text-xs leading-normal text-auth-muted">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className={`flex items-center gap-2 ${met ? 'text-auth-success' : ''}`}>
            {met ? <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" /> : <Circle size={16} className="shrink-0" aria-hidden="true" />}
            <span className="sr-only">{met ? 'Met: ' : 'Not met: '}</span>
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
