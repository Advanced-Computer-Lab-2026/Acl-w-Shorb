import React, { useState, useEffect } from 'react';
import { X, User, Mail, Hash, BookOpen, Clock, AlertCircle } from 'lucide-react';
import { fetchStudentById } from '../../api/userApi';
import StatusBadge from './statusBadge';

const StudentDetailsModal = ({ studentId, onClose }) => {
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadStudentDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchStudentById(studentId);
        // Map to response.data based on your getStudentById controller
        setStudent(response.data || response.student || response);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load student details.');
      } finally {
        setLoading(false);
      }
    };

    if (studentId) {
      loadStudentDetails();
    }
  }, [studentId]);

  // Lock background scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = 'unset'; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-gray-900/60 backdrop-blur-sm p-4 md:p-8 overflow-y-auto animate-fade-in">
      
      {/* Modal Container */}
      <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl overflow-hidden animate-pop-in relative my-auto">
        
        {/* Close Button */}
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {loading ? (
          <div className="p-12 text-center text-gray-500">Loading student details...</div>
        ) : error ? (
          <div className="p-12 flex flex-col items-center">
            <div className="p-4 bg-red-50 text-red-700 border border-red-200 rounded-lg flex items-center mb-4">
              <AlertCircle className="w-5 h-5 mr-3" />
              {error}
            </div>
            <button onClick={onClose} className="text-indigo-600 font-medium hover:underline">Close</button>
          </div>
        ) : student ? (
          <>
            {/* Card Header */}
            <div className="bg-indigo-900 px-6 py-8 text-white flex items-center gap-6">
              <div className="h-20 w-20 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
                <User className="h-10 w-10 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-2xl font-bold">{student.fullName}</h1>
                <p className="text-indigo-300 mt-1 flex items-center">
                  <Mail className="w-4 h-4 mr-2" /> {student.email}
                </p>
              </div>
            </div>

            {/* Card Body */}
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
              
              {/* Academic Information Section */}
              <div className="space-y-6">
                <h2 className="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">Academic Profile</h2>
                
                <div className="space-y-4">
                  <div className="flex items-start">
                    <Hash className="w-5 h-5 text-gray-400 mr-3 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wider font-medium">Student ID</p>
                      <p className="text-gray-900 font-medium">{student.studentId}</p>
                    </div>
                  </div>

                  <div className="flex items-start">
                    <BookOpen className="w-5 h-5 text-gray-400 mr-3 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wider font-medium">Major & Semester</p>
                      <p className="text-gray-900 font-medium">{student.major} • Semester {student.currentSemester}</p>
                    </div>
                  </div>

                  <div className="flex items-start">
                    <User className="w-5 h-5 text-gray-400 mr-3 mt-0.5" />
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wider font-medium">Assigned Advisor</p>
                      <p className="text-gray-900 font-medium">
                        {/* Handle both populated object and plain ID string securely */}
                        {student.assignedAdvisor?.fullName || student.assignedAdvisor || <span className="text-gray-400 italic">Unassigned</span>}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Workflow & Status Section */}
              <div className="space-y-6">
                <h2 className="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">Workflow Status</h2>
                
                <div className="space-y-4 bg-gray-50 p-4 rounded-lg border border-gray-100">
                  
                  <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-medium mb-1">Current State</p>
                    <StatusBadge status={student.calculatedStatus} type={student.studentType} />
                  </div>

                  <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-medium mb-1">Student Type</p>
                    <p className="text-gray-900">{student.studentType === 'advising' ? 'Advising' : 'Normal'} Student</p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-500 uppercase tracking-wider font-medium mb-1">Blocking Step</p>
                    <p className={`font-medium ${student.calculatedBlockingStep ? 'text-red-700' : 'text-gray-900'}`}>
                      {student.calculatedBlockingStep || 'None'}
                    </p>
                  </div>

                  <div className="flex items-center pt-2">
                    <Clock className="w-4 h-4 text-gray-400 mr-2" />
                    <p className="text-xs text-gray-500">
                      {/* Safely check for date existence to prevent Invalid Date */}
                      Last Updated: {student.workflow?.updatedAt 
                        ? new Date(student.workflow.updatedAt).toLocaleString() 
                        : 'No updates yet'}
                    </p>
                  </div>

                </div>
              </div>

            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default StudentDetailsModal;