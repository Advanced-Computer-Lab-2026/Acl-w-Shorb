// Live list of password rules; each turns green once the password meets it.
import { CheckCircle2, Circle } from 'lucide-react';
import { PASSWORD_RULES } from '../../utils/validation';

export default function PasswordChecklist({ password }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className={`flex items-center gap-2 ${met ? 'text-green-600' : 'text-gray-500'}`}>
            {met ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 shrink-0" />}
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
