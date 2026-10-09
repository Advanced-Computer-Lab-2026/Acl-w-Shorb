import React from 'react';
import { User, Mail } from 'lucide-react';

const AdvisorCard = ({ advisor }) => {
  if (!advisor) {
    return (
      <div className="p-6 bg-gray-50 border border-dashed border-gray-300 rounded-2xl text-center">
        <div className="mx-auto w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center text-gray-400 mb-3">
          <User className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-gray-600">No advisor assigned yet</p>
        <p className="text-xs text-gray-400 mt-1">Your coordinator will assign one soon.</p>
      </div>
    );
  }

  return (
    <div className="p-6 bg-white border border-gray-200 rounded-2xl shadow-sm hover:shadow-md transition-shadow group">
      <div className="flex items-center gap-4">
        <div className="p-3 bg-indigo-50 rounded-xl text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
          <User className="w-6 h-6" />
        </div>
        <div className="flex-1">
          <p className="text-xs font-semibold text-indigo-500 uppercase tracking-wider">My Academic Advisor</p>
          <h3 className="text-lg font-bold text-gray-900 leading-tight">{advisor.fullName}</h3>
          <div className="flex items-center gap-2 mt-1 text-gray-500">
            <Mail className="w-3.5 h-3.5" />
            <span className="text-sm">{advisor.email}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdvisorCard;
