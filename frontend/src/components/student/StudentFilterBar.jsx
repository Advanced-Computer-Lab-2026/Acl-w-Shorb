import { useState } from 'react';
import { Filter, ChevronDown, ChevronUp } from 'lucide-react';

const StudentFilterBar = ({ filters, updateFilter, advisingOnly = false }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // Key names updated to match the state keys in useStudentList.js
  const filterConfigs = [
    { key: 'studentType', label: 'Student Type', options: [
      { label: 'Normal', value: 'normal' },
      { label: 'Advising', value: 'advising' }
    ]},
    { key: 'major', label: 'Major', options: [
      { label: 'CS', value: 'CS' },
      { label: 'DMET', value: 'DMET' },
      { label: 'Undeclared', value: 'UNDECLARED' }
    ]},
    { key: 'semester', label: 'Semester', options: [
      { label: '1', value: '1' }, { label: '2', value: '2' }, { label: '3', value: '3' }, 
      { label: '4', value: '4' }, { label: '5', value: '5' }, { label: '6', value: '6' }, 
      { label: '7', value: '7' }, { label: '8', value: '8' }, { label: '9', value: '9' }, { label: '10', value: '10' }
    ]},
    { key: 'standing', label: 'Standing', options: [
      { label: 'Good', value: 'good' },
      { label: 'Probation', value: 'probation' }
    ]},
    { key: 'status', label: 'Workflow Status', options: [
      { label: 'Not Started', value: 'not_started' },
      { label: 'Draft', value: 'draft' },
      { label: 'Ready for Review', value: 'ready_for_student_review' },
      { label: 'Schedule Assigned', value: 'schedule_assigned' },
      { label: 'Processed', value: 'processed' }
    ]},
    { key: 'blockingStep', label: 'Blocking Step', options: [
      { label: 'Advisor Build Draft', value: 'advisor_build_draft' },
      { label: 'Student Review', value: 'student_review' },
      { label: 'Payment Completion', value: 'payment_completion' },
      { label: 'Processing', value: 'processing' }
    ]},
    { key: 'accountStatus', label: 'Account Status', options: [
      { label: 'Active', value: 'active' },
      { label: 'Inactive', value: 'inactive' }
    ]}
  ];

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-6">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="student-filters"
        className="flex w-full items-center justify-between rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span className="flex items-center text-gray-900 font-medium">
          <Filter className="w-5 h-5 mr-2 text-indigo-600" />
          Advanced Filters
        </span>
        {isExpanded ? <ChevronUp className="w-5 h-5 text-gray-500" /> : <ChevronDown className="w-5 h-5 text-gray-500" />}
      </button>
      
      {isExpanded && (
        <div id="student-filters" className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-4 animate-step-in">
          {filterConfigs.filter((config) => !advisingOnly || config.key !== 'studentType').map((config) => (
            <div key={config.key} className="flex min-w-0 flex-col">
              <label htmlFor={`student-filter-${config.key}`} className="text-xs font-medium text-gray-700 mb-1">{config.label}</label>
              <select
                id={`student-filter-${config.key}`}
                className="w-full bg-white border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                /* FALLBACK: Guarantee a string value to prevent undefined */
                value={filters[config.key] || ''}
                onChange={(e) => updateFilter(config.key, e.target.value)}
              >
                <option value="">All</option>
                {config.options.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          ))}
          <div className="flex flex-col">
            <label htmlFor="student-filter-advisor" className="text-xs font-medium text-gray-700 mb-1">Assigned Advisor</label>
            <input
              id="student-filter-advisor"
              type="text"
              placeholder="Advisor Name..."
              className="w-full bg-white border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
              /* FALLBACK: Check both possible key names and fallback to empty string */
              value={filters.advisor || ''}
              onChange={(e) => updateFilter('advisor', e.target.value)}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentFilterBar;
