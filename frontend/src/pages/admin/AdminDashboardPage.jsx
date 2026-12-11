import useAcademicTerms from '../../hooks/useAcademicTerms';
import CurrentTermPanel from '../../components/dashboard/CurrentTermPanel';
import OfferingStatus from './OfferingStatus';
import SummerStatus from './SummerStatus';
import AdminStamp from './AdminStamp';
import '../RecordView.css';
import './AdminDashboardPage.css';

export default function AdminDashboardPage() {
  const { terms, loading, error, retry } = useAcademicTerms();
  const current = terms.find(({ isCurrent }) => isCurrent);
  return (
    <div className="record-view admin-dashboard">
      <CurrentTermPanel term={current} loading={loading} error={error} retry={retry} />
      <div className="admin-offerings-row">
        <div className="admin-offerings-column">
          {current && <OfferingStatus term={current} key={current._id} />}
          <SummerStatus />
        </div>
        <AdminStamp />
      </div>
    </div>
  );
}
