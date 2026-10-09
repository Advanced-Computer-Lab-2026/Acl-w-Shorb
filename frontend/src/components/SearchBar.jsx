import React, { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import { userApi } from '../api/userApi'; // 👈 Import your user API

export default function StudentSearchBar({ onSelectStudent, placeholder = "Search by name, ID (e.g. 58-1234), or email..." }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const data = await userApi.searchStudents(query);
        setResults(data.students || []);
      } catch (err) {
        console.error('Failed to search students:', err);
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (student) => {
    onSelectStudent(student);
    setQuery('');
    setResults([]);
  };

  return (
    <div className="relative max-w-2xl">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm outline-none"
        />
      </div>

      {results.length > 0 && (
        <div className="absolute z-20 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden max-h-60 overflow-y-auto">
          {results.map((student) => (
            <button
              key={student._id}
              onClick={() => handleSelect(student)}
              className="w-full text-left px-4 py-3 hover:bg-indigo-50 flex items-center justify-between transition-colors border-b last:border-0 border-gray-100"
            >
              <div>
                <div className="font-medium text-gray-800 text-sm">{student.fullName}</div>
                <div className="text-xs text-gray-500">
                  ID: {student.studentId} • {student.email}
                </div>
              </div>
              {student.isAdvising && (
                <span className="text-xs bg-amber-100 text-amber-800 font-medium px-2 py-0.5 rounded-full">
                  Advising Student
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}