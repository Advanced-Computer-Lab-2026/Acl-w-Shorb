import React, { useState } from 'react';
import { UserPlus, UserMinus, Search, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { advisorApi } from '../api/advisorApi';

const AdvisorManagement = () => {
  const [advisors, setAdvisors] = useState([]);
  const [email, setEmail] = useState('');
  const [lookedUpAdvisor, setLookedUpAdvisor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Fetch all registered advisors
  const fetchAdvisors = async () => {
    try {
      const data = await advisorApi.getAdvisors();
      setAdvisors(data.data || data);
    } catch (err) {
      console.error('Failed to fetch advisors');
    }
  };

  // Req 14: Lookup advisor name before adding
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
        message: err.response?.data?.message || 'No advisor found with this email.'
      });
      setLookedUpAdvisor(null);
    } finally {
      setLoading(false);
    }
  };

  // Req 14: Add advisor to system
  const handleAdd = async () => {
    if (!lookedUpAdvisor) return;
    setActionLoading(true);
    setFeedback({ type: '', message: '' });
    try {
      await advisorApi.addAdvisor(email);
      setFeedback({ type: 'success', message: `${lookedUpAdvisor.fullName} added successfully!` });
      setEmail('');
      setLookedUpAdvisor(null);
      fetchAdvisors();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to add advisor.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Req 15: Remove advisor from system
  const handleRemove = async (advisorEmail) => {
    if (!window.confirm(`Are you sure you want to remove ${advisorEmail} from the advising system?`)) return;

    setActionLoading(true);
    setFeedback({ type: '', message: '' });
    try {
      await advisorApi.removeAdvisor(advisorEmail);
      setFeedback({ type: 'success', message: 'Advisor removed successfully.' });
      fetchAdvisors();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Failed to remove advisor.'
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      {/* Header Section */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-gray-900">Advisor Management</h2>
          <p className="text-gray-500 mt-1">Manage the staff members authorized to provide academic advising.</p>
        </div>
      </div>

      {/* Add Advisor Section (Req 14) */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-indigo-600" />
          Add New Advisor
        </h3>

        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
              <Search className="w-5 h-5" />
            </div>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter advisor's GUC email..."
              className="block w-full pl-10 pr-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>

          <button
            onClick={handleLookup}
            disabled={loading || !email}
            className="px-6 py-3 bg-gray-100 text-gray-700 font-medium rounded-xl hover:bg-gray-200 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify Email'}
          </button>
        </div>

        {/* Lookup Result Display */}
        {lookedUpAdvisor && (
          <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-between animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-100 rounded-full text-indigo-600">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-indigo-900">{lookedUpAdvisor.fullName}</p>
                <p className="text-xs text-indigo-700">{lookedUpAdvisor.email}</p>
              </div>
            </div>
            <button
              onClick={handleAdd}
              disabled={actionLoading}
              className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-all disabled:bg-indigo-400"
            >
              {actionLoading ? 'Adding...' : 'Add Advisor'}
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

      {/* Advisor List Section (Req 15) */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-lg font-semibold text-gray-800">Current Advisors</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-semibold">Full Name</th>
                <th className="px-6 py-4 font-semibold">Email</th>
                <th className="px-6 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {advisors.length > 0 ? (
                advisors.map((advisor) => (
                  <tr key={advisor._id} className="hover:bg-gray-50 transition-colors group">
                    <td className="px-6 py-4 text-sm font-medium text-gray-900">{advisor.fullName}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{advisor.email}</td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleRemove(advisor.email)}
                        disabled={actionLoading}
                        className="p-2 text-gray-400 hover:text-red-600 transition-colors rounded-md hover:bg-red-50"
                        title="Remove Advisor"
                      >
                        <UserMinus className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="3" className="px-6 py-12 text-center text-gray-500 italic">
                    No advisors currently registered in the system.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdvisorManagement;
