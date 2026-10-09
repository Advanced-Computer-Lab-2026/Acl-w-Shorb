// Loads one course for the details page and handles deleting and restoring it (Reqs 19, 21).
import { useCallback, useEffect, useState } from 'react';
import * as catalogueApi from '../api/courseCatalogueApi';
import errorMessage from '../utils/errorMessage';

export default function useCourseDetails(id, { onDeleted }) {
  const [result, setResult] = useState({ id: null, course: null, error: '', notFound: false });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [restoredMessage, setRestoredMessage] = useState('');

  useEffect(() => {
    let ignore = false;
    catalogueApi.getCourse(id)
      .then((data) => { if (!ignore) setResult({ id, course: data.course, error: '', notFound: false }); })
      .catch((err) => {
        if (ignore) return;
        // 404 = no such course; 400 = not a valid id (e.g. /admin/courses/abc). Both mean "not found" to the user.
        const status = err.response?.status;
        setResult({ id, course: null, error: errorMessage(err, 'Could not load this course.'), notFound: status === 404 || status === 400 });
      });
    return () => { ignore = true; };
  }, [id]);

  const openDelete = () => {
    setDeleteError('');
    setConfirmOpen(true);
  };
  const closeDelete = useCallback(() => setConfirmOpen(false), []);

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await catalogueApi.deleteCourse(id);
      onDeleted(res.message); // the page navigates away, so there is nothing to reset
    } catch (err) {
      setDeleteError(errorMessage(err, 'Could not delete this course.')); // e.g. "CSEN 301 is a prerequisite of CSEN 401..."
      setDeleting(false);
    }
  };

  // Undo a delete. The page stays open and shows the restored course.
  const restore = async () => {
    setRestoring(true);
    setRestoreError('');
    try {
      const res = await catalogueApi.restoreCourse(id);
      setResult({ id, course: res.course, error: '', notFound: false });
      setRestoredMessage(res.message);
    } catch (err) {
      setRestoreError(errorMessage(err, 'Could not restore this course.')); // e.g. "...requires CSEN 202, which is also deleted"
    } finally {
      setRestoring(false);
    }
  };

  return {
    course: result.course,
    loading: result.id !== id,
    error: result.error,
    notFound: result.notFound,
    confirmOpen,
    openDelete,
    closeDelete,
    deleting,
    deleteError,
    confirmDelete,
    restore,
    restoring,
    restoreError,
    restoredMessage,
  };
}
