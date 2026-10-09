const StatusBadge = ({ status: rawStatus, type }) => {
  const status = rawStatus?.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
  const getBadgeStyles = () => {
    if (type?.toLowerCase() === 'normal') {
      switch (status) {
        case 'Schedule Assigned': return 'bg-indigo-100 text-indigo-800 border-indigo-200';
        case 'Swap Request Open': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'Swap Completed': return 'bg-green-100 text-green-800 border-green-200';
        case 'Swap Withdrawn': return 'bg-gray-100 text-gray-800 border-gray-200';
        case 'Swap Expired': return 'bg-red-100 text-red-800 border-red-200';
        default: return 'bg-gray-100 text-gray-800 border-gray-200';
      }
    } else {
      switch (status) {
        case 'Ready for Student Review':
        case 'Ready to Process':
        case 'Pending Approval': 
        case 'Change Request Pending': return 'bg-indigo-600 text-white border-indigo-700'; // Active advising steps
        case 'Processed': return 'bg-green-100 text-green-800 border-green-200';
        case 'Not Started':
        case 'Draft': return 'bg-gray-100 text-gray-600 border-gray-200';
        case 'Awaiting Payment Choice':
        case 'Deferred to Next Installment': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'Reopened': return 'bg-purple-100 text-purple-800 border-purple-200';
        default: return 'bg-gray-100 text-gray-800 border-gray-200';
      }
    }
  };

  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${getBadgeStyles()}`}>
      {status || 'Unknown'}
    </span>
  );
};

export default StatusBadge;
