import { useState, useEffect, useCallback } from 'react';
import { fetchStudents } from '../api/userApi';

export const useStudentList = () => {
    const [students, setStudents] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');

    const [filters, setFilters] = useState({
        studentType: '',
        advisor: '',
        major: '',
        semester: '',
        standing: '',
        status: '',
        blockingStep: '',
        accountStatus: '',
    });
    // frontend/src/hooks/useStudentList.js
    const loadStudents = useCallback(async (currentSearch, currentFilters) => {
    setLoading(true);
    setError(null);
    try {
        const params = { search: currentSearch, ...currentFilters };
        
        // Clean up empty parameters (falsy values)
        Object.keys(params).forEach(key => {
        if (params[key] === '' || params[key] === null || params[key] === undefined) {
            delete params[key];
        }
        });

        const response = await fetchStudents(params);

        const studentList = response.data || [];
        setStudents(studentList);
    } catch (err) {
        setError(err.response?.data?.message || 'Failed to fetch students');
        setStudents([]);
    } finally {
        setLoading(false);
    }
    }, []);

    // Debounce effect for search and filters
    useEffect(() => {
        const timer = setTimeout(() => {
        loadStudents(searchQuery, filters);
        }, 400);

        return () => clearTimeout(timer);
    }, [searchQuery, filters, loadStudents]);

    const updateFilter = (key, value) => {
        setFilters(prev => ({ ...prev, [key]: value }));
    };

    return {
        students,
        loading,
        error,
        searchQuery,
        setSearchQuery,
        filters,
        updateFilter,
        refresh: () => loadStudents(searchQuery, filters)
    };
};