import React, { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { userApi } from '../api/userApi';

const AccountStatusToggle = ({ user, onUpdate }) => {
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const handleToggle = async () => {
    const newStatus = user.accountStatus === 'active' ? 'inactive' : 'active';
    setLoading(true);
    setFeedback({ type: '', message: '' });

    try {
      await userApi.updateAccountStatus(user._id, newStatus);
      setFeedback({
        type: 'success',
        message: `Account successfully ${newStatus === 'active' ? 'activated' : 'deactivated'}.`
      });
      onUpdate(); // Refresh parent data
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to update account status.'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-semibold text-gray-900">Account Status</h4>
          <p className="text-xs text-gray-500">
            Status: <span className={`font-medium ${user.accountStatus === 'active' ? 'text-green-600' : 'text-red-600'}`}>
              {user.accountStatus.toUpperCase()}
            </span>
          </p>
        </div>

        <button
          onClick={handleToggle}
          disabled={loading}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
            user.accountStatus === 'active' ? 'bg-indigo-600' : 'bg-gray-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              user.accountStatus === 'active' ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {feedback.message && (
        <div className={`mt-3 flex items-center gap-2 p-2 rounded-md text-xs animate-in fade-in slide-in-from-top-1 ${
          feedback.type === 'success' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
          {feedback.message}
        </div>
      )}
    </div>
  );
};

export default AccountStatusToggle;
