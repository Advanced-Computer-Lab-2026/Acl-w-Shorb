// Req 10: Administrator activates or deactivates an account. Deactivation only blocks login; the
// user's academic, scheduling and audit history is kept. Asks for confirmation first.
import { useState } from 'react';
import { Power, PowerOff } from 'lucide-react';
import { userApi } from '../api/userApi';
import ConfirmDialog from './ui/ConfirmDialog';
import errorMessage from '../utils/errorMessage';

const ACTIVE = 'active';

// account: { id, fullName, email, accountStatus }. onChanged(updatedStatus, message) runs after a save.
export default function AccountStatusToggle({ account, onChanged, disabled = false, compact = false }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isActive = account.accountStatus === ACTIVE;
  const nextStatus = isActive ? 'inactive' : ACTIVE;
  const actionLabel = isActive ? 'Deactivate' : 'Activate';
  const Icon = isActive ? PowerOff : Power;

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const data = await userApi.updateAccountStatus(account.id, nextStatus);
      setOpen(false);
      onChanged?.(nextStatus, `${account.fullName}: ${data.message || `Account ${isActive ? 'deactivated' : 'activated'}`}.`);
    } catch (err) {
      setError(errorMessage(err, 'The account status could not be updated.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {compact ? (
        // In a table row (User accounts): a text link, maroon when it takes access away.
        <button
          type="button"
          onClick={() => { setError(''); setOpen(true); }}
          disabled={disabled}
          aria-label={`${actionLabel} account of ${account.fullName}`}
          className={`whitespace-nowrap text-sm font-semibold underline decoration-1 underline-offset-4 hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
            isActive ? 'text-maroon' : 'text-indigo-600'
          }`}
        >
          {actionLabel}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => { setError(''); setOpen(true); }}
          disabled={disabled}
          aria-label={`${actionLabel} account of ${account.fullName}`}
          className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
            isActive ? 'border-red-200 bg-white text-red-700 hover:bg-red-50' : 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
        >
          <Icon aria-hidden="true" className="h-4 w-4" />
          {actionLabel}
        </button>
      )}
      <ConfirmDialog
        open={open}
        title={`${actionLabel} ${account.fullName}'s account?`}
        confirmLabel={`${actionLabel} account`}
        confirmVariant={isActive ? 'danger' : 'primary'}
        icon={Icon}
        compact={compact}
        loading={saving}
        error={error}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      >
        {isActive
          ? <>{account.email} can no longer log in, and any open session ends. Their records are kept.</>
          : <>{account.email} can log in again with their existing password.</>}
      </ConfirmDialog>
    </>
  );
}
