// Req 22, 25: instructors already used in offerings, for name suggestions and same-name warnings.
// If they cannot be loaded the editor still works; the backend makes the same checks on save.
import { useEffect, useState } from 'react';
import { courseOfferingApi } from '../api/courseOfferingApi';

export default function useKnownInstructors(excludeOfferingId) {
  const [known, setKnown] = useState([]);
  useEffect(() => {
    let cancelled = false;
    courseOfferingApi.listInstructors(excludeOfferingId)
      .then((list) => { if (!cancelled) setKnown(list); })
      .catch(() => { if (!cancelled) setKnown([]); });
    return () => { cancelled = true; };
  }, [excludeOfferingId]);
  return known;
}
