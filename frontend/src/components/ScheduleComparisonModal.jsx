import React from 'react';
import { X, ArrowRightLeft } from 'lucide-react';
import ScheduleGrid from './ScheduleGrid'; 

export default function ScheduleComparisonModal({ 
  isOpen, 
  onClose, 
  currentEvents, // We now pass the pre-mapped events array directly!
  targetGroup 
}) {
  if (!isOpen || !targetGroup) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 backdrop-blur-sm animate-fade-in p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-7xl max-h-[90vh] flex flex-col animate-pop-in">
        
        {/* Header */}
        <div className="flex justify-between items-center p-6 border-b border-gray-100">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Compare Schedules</h2>
            <p className="text-sm text-gray-500">Review the changes before confirming your swap request.</p>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            <X size={24} />
          </button>
        </div>

        {/* Content - Side by Side Comparison */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-50">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 relative">
            
            {/* Current Schedule */}
            <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                <span className="w-2 h-2 rounded-full bg-gray-400 mr-2"></span>
                Your Current Schedule
              </h3>
              
              {/* Simply pass the currentEvents array */}
              <div className="w-full overflow-hidden rounded">
                <ScheduleGrid events={currentEvents} />
              </div>
            </div>

            {/* Visual Separator for Desktop */}
            <div className="hidden lg:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 bg-indigo-100 text-indigo-600 rounded-full items-center justify-center border-4 border-gray-50 z-10 shadow-sm">
              <ArrowRightLeft size={20} />
            </div>

            {/* Target Schedule */}
            <div className="bg-white p-4 rounded-lg shadow-sm border border-indigo-200 ring-1 ring-indigo-50">
              <h3 className="text-lg font-semibold text-indigo-900 mb-4 flex items-center">
                <span className="w-2 h-2 rounded-full bg-indigo-600 mr-2"></span>
                Target Group {targetGroup.groupNumber}
              </h3>

              {/* The backend attached the mapped array to targetGroup.events! */}
              <div className="w-full overflow-hidden rounded">
                <ScheduleGrid events={targetGroup.events} />
              </div>
            </div>

          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-gray-100 flex justify-end gap-3 bg-white rounded-b-xl">
          <button 
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={() => {/* Trigger Swap API */}}
            className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
          >
            Request Swap to Group {targetGroup.groupNumber}
          </button>
        </div>

      </div>
    </div>
  );
}