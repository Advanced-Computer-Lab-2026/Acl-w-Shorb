import { Search } from 'lucide-react';
import { useState } from 'react';
import { useStudentList } from '../hooks/useStudentList';
import StudentFilterBar from '../components/student/StudentFilterBar';
import StudentTable from '../components/student/StudentTable';
import StudentDetailsModal from '../components/student/StudentDetailModal';

const StudentManagementPage = () => {
  const { students, loading, error, searchQuery, setSearchQuery, filters, updateFilter } = useStudentList();
  
  const [selectedStudentId, setSelectedStudentId] = useState(null);

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto bg-white p-6 rounded-xl shadow-sm border border-gray-100 animate-step-in">
        <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Student Management</h1>
            <p className="text-gray-500 text-sm mt-1">Monitor scheduling workflows and manage student advising.</p>
          </div>
          
          <div className="relative w-full md:w-96">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-gray-400" />
            </div>
            <input
              type="text"
              placeholder="Search by ID, Name, or Email..."
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 sm:text-sm transition-shadow"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </header>

        <StudentFilterBar filters={filters} updateFilter={updateFilter} />
        
        <StudentTable 
          students={students} 
          loading={loading} 
          error={error} 
          onRowClick={(id) => setSelectedStudentId(id)}
        />

        {selectedStudentId && (
            <StudentDetailsModal 
            studentId={selectedStudentId} 
            onClose={() => setSelectedStudentId(null)} 
            />
        )}
      </div>
    </div>
  );
};

export default StudentManagementPage;