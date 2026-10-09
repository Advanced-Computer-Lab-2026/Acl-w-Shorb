import React, { useState } from 'react';
import { Search, UserCheck, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { studentApi } from '../api/studentApi';
import { advisorApi } from '../api/advisorApi';

const AssignAdvisorModal = ({ studentId, currentAdvisor, onClose, onSuccess }) => {
  const [email, setEmail] = useState('');
  const [lookedUpAdvisor, setLookedUpAdvisor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const handleLookup = async () => {
    if (!email) return;
    setLoading(true);
    setFeedback({ type: '', message: '' });
    try {
      const advisor = await advisorApi.lookupAdvisor(email);
      setLookedUpAdvisor(advisor);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'No valid advisor found with this email.'
      });
      setLookedUpAdvisor(null);
    } finally {
      setLoading(false);
    }
  };

  const handleAssign = async () => {
    if (!lookedUpAdvisor) return;
    setActionLoading(true);
    setFeedback({ type: '', message: '' });
    try {
      await studentApi.assignAdvisor(studentId, email);
      setFeedback({
        type: 'success',
        message: `Successfully assigned ${lookedUpAdvisor.fullName} as the new advisor.`
      });
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 2000);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to assign advisor.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-xl font-bold text-gray-900">Assign Advisor</h3>
          <p className="text-sm text-gray-500 mt-1">Assign a new academic advisor to this student.</p>
        </div>

        <div className="p-6 space-y-6">
          {/* Current Advisor Info */}
          <div className="p-3 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 uppercase">Current Advisor:</span>
            <span className="text-sm font-semibold text-gray-700">
              {currentAdvisor ? `${currentAdvisor.fullName} (${currentAdvisor.email})` : 'None assigned'}
            </span>
          </div>

          {/* Search Input */}
          <div className="space-y-2">
            <label className="text-sm font-semibold text-gray-700 block">Advisor Email</label>
            <div className="relative group">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
                <Search className="w-5 h-5" />
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="advisor@guc.edu.eg"
                className="block w-full pl-10 pr-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
              <button
                onClick={handleLookup}
                disabled={loading || !email}
                className="absolute right-2 top-2 bottom-2 px-3 bg-gray-100 text-gray-600 text-xs font-bold rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50 flex items-center gap-1"
              >
                {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Verify'}
              </button>
            </div>
          </div>

          {/* Lookup Result */}
          {lookedUpAdvisor && (
            <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-between animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 rounded-full text-indigo-600">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-indigo-900">{lookedUpAdvisor.fullName}</p>
                  <p className="text-xs text-indigo-700">{lookedUpAdvisor.email}</p>
                </div>
              </div>
              <button
                onClick={handleAssign}
                disabled={actionLoading}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-all disabled:bg-indigo-400"
              >
                {actionLoading ? 'Assigning...' : 'Assign'}
              </button>
            </div>
          )}

          {feedback.message && (
            <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
              feedback.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {feedback.message}
            </div>
          )}
        </div>

        <div className="p-6 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default AssignAdvisorModal;
