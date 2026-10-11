// Live list of password rules; each turns green once the password meets it.
import { CheckCircle2, Circle } from 'lucide-react';
import { PASSWORD_RULES } from '../../utils/validation';

export default function PasswordChecklist({ password }) {
  return (
    <ul id="reset-password-rules" className="reset-password-rules">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className={met ? 'reset-rule-met' : ''}>
            {met ? <CheckCircle2 size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
            <span className="login-sr-only">{met ? 'Met: ' : 'Not met: '}</span>
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
