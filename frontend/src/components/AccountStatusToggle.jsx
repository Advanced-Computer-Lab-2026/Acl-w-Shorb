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
      <button
        type="button"
        onClick={() => { setError(''); setOpen(true); }}
        disabled={disabled}
        aria-label={`${actionLabel} account of ${account.fullName}`}
        className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${compact ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5 text-sm'} ${
          isActive ? 'border-red-200 bg-white text-red-700 hover:bg-red-50' : 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
        }`}
      >
        <Icon aria-hidden="true" className="h-4 w-4" />
        {actionLabel}
      </button>
      <ConfirmDialog
        open={open}
        title={`${actionLabel} ${account.fullName}'s account?`}
        confirmLabel={`${actionLabel} account`}
        confirmVariant={isActive ? 'danger' : 'primary'}
        icon={Icon}
        loading={saving}
        error={error}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      >
        {isActive
          ? <>{account.email} will no longer be able to log in, and any open session ends. Their academic, scheduling and audit history is kept.</>
          : <>{account.email} will be able to log in again with their existing password.</>}
      </ConfirmDialog>
    </>
  );
}
