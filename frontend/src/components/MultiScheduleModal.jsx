// Modal pop-up to pick among multiple draft/processed schedules for advising students.
import React from 'react';
import { X, ChevronRight } from 'lucide-react';

export default function ScheduleVersionModal({
  isOpen,
  onClose,
  schedules = [],
  selectedSchedule,
  onSelectSchedule,
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 border border-gray-200 space-y-4">
        <div className="flex items-center justify-between border-b pb-3 border-gray-100">
          <h3 className="font-semibold text-gray-800 text-md">Select Schedule Version</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-gray-500">
          This student has multiple schedule versions on record. Choose a schedule to view:
        </p>

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {schedules.map((sch) => (
            <button
              key={sch._id}
              onClick={() => onSelectSchedule(sch)}
              className={`w-full text-left p-3 rounded-lg border transition flex items-center justify-between ${
                selectedSchedule?._id === sch._id
                  ? 'border-indigo-500 bg-indigo-50/50'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold capitalize text-gray-800">
                    {sch.state?.replace('_', ' ')}
                  </span>
                  {sch.isCurrent && (
                    <span className="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.2 rounded font-medium">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-gray-500">
                  Updated: {new Date(sch.updatedAt || sch.createdAt).toLocaleDateString()}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}