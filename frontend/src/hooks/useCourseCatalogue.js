// State for the course catalogue page (Req 19). Filters live in the URL (?search=csen&courseType=core),
// so a refresh, or a "Back to catalogue" link that carries them, shows the same filtered list.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as catalogueApi from '../api/courseCatalogueApi';
import errorMessage from '../utils/errorMessage';

const FILTER_KEYS = ['search', 'courseType', 'major', 'semester', 'season', 'includeArchived'];

export default function useCourseCatalogue() {
  const [searchParams, setSearchParams] = useSearchParams();
  const listParams = new URLSearchParams(searchParams);
  listParams.delete('page'); // pagination only affects the displayed slice
  const query = listParams.toString();
  const pageNumber = Number(searchParams.get('page'));
  const pageIndex = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber - 1 : 0;
  const urlSearch = searchParams.get('search') || '';
  const [searchText, setSearchText] = useState(urlSearch); // what is typed, before the delay
  const [result, setResult] = useState({ query: null, courses: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0); // bumped to load the same filters again (e.g. after Undo)

  const setFilter = useCallback((key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete('page');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // Search 300ms after the user stops typing, not on every key press.
  useEffect(() => {
    if (searchText.trim() === urlSearch) return undefined;
    const timer = setTimeout(() => setFilter('search', searchText.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchText, urlSearch, setFilter]);

  // Load the courses whenever the filters change. A slower, older response never overwrites a newer one.
  useEffect(() => {
    let ignore = false;
    catalogueApi.listCourses(Object.fromEntries(new URLSearchParams(query)))
      .then((data) => { if (!ignore) setResult({ query, courses: data.courses, error: '' }); })
      .catch((err) => {
        if (!ignore) setResult({ query, courses: [], error: errorMessage(err, 'Could not load the course catalogue.') });
      });
    return () => { ignore = true; };
  }, [query, reloadKey]);

  // Undo a delete from the catalogue, then load the list again so the course reappears.
  // Returns { message, course }; throws the API error for the page to show.
  const restore = async (id) => {
    const res = await catalogueApi.restoreCourse(id);
    setReloadKey((k) => k + 1);
    return res;
  };

  const clearFilters = () => {
    setSearchText('');
    setSearchParams({}, { replace: true });
  };

  const goToPage = (index) => {
    const next = new URLSearchParams(searchParams);
    if (index > 0) next.set('page', String(index + 1));
    else next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) || '']));

  return {
    filters,
    setFilter,
    searchText,
    setSearchText,
    clearFilters,
    pageIndex,
    goToPage,
    restore,
    refresh: () => setReloadKey((k) => k + 1),
    hasFilters: FILTER_KEYS.some((k) => filters[k]),
    courses: result.courses,
    error: result.error,
    loading: result.query !== query, // the shown result is for older filters (or none yet)
    catalogueSearch: searchParams.size ? `?${searchParams}` : '', // preserve filters and page when returning from a course
  };
}
