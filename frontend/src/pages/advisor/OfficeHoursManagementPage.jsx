import { useEffect, useState } from 'react';
import { Plus, Calendar, Edit, Trash2, Eye, Send, X, Loader2 } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import useAuth from '../../context/useAuth';
import errorMessage from '../../utils/errorMessage';
import Button from '../../components/ui/Button';
import Dialog from '../../components/ui/Dialog';
import PageShell from '../../components/PageShell';
import EmptyState from '../../components/ui/EmptyState';
import './OfficeHoursManagementPage.css';

const DAYS = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI'];
const DAY_LABELS = { SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday' };

function formatTime(minutes) {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function SlotRow({ slot, onEdit, onPublish, onCancel, onView, publishing, cancelling }) {
  const isDraft = slot.status === 'draft';
  const isPublished = slot.status === 'published';

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50">
      <td className="px-4 py-3">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
          {DAY_LABELS[slot.day]}
        </span>
      </td>
      <td className="px-4 py-3 font-mono text-sm text-gray-900">
        {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)}
      </td>
      <td className="px-4 py-3 text-sm text-gray-600">{slot.location || '—'}</td>
      <td className="px-4 py-3 text-sm text-gray-600 text-center">{slot.capacity}</td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
          isDraft ? 'bg-gray-100 text-gray-700' :
          isPublished ? 'bg-green-100 text-green-700' :
          'bg-red-100 text-red-700'
        }`}>
          {slot.status}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {isDraft && (
            <>
              <Button variant="secondary" size="sm" onClick={onEdit} aria-label="Edit slot">
                <Edit className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="primary" size="sm" onClick={onPublish} loading={publishing} aria-label="Publish slot">
                <Send className="h-4 w-4" aria-hidden="true" />
                Publish
              </Button>
            </>
          )}
          {isPublished && (
            <>
              <Button variant="secondary" size="sm" onClick={onView} aria-label="View queue">
                <Eye className="h-4 w-4" aria-hidden="true" />
                View Queue
              </Button>
              <Button variant="danger" size="sm" onClick={onCancel} loading={cancelling} aria-label="Cancel slot">
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </Button>
            </>
          )}
          {slot.status === 'cancelled' && (
            <span className="text-xs text-gray-400">Cancelled</span>
          )}
        </div>
      </td>
    </tr>
  );
}

function SlotFormDialog({ open, onClose, onSubmit, slot, term, loading }) {
  const [formData, setFormData] = useState({
    day: 'MON',
    startTime: '10:00',
    endTime: '12:00',
    location: '',
    capacity: 1,
  });

  useEffect(() => {
    if (slot) {
      setFormData({
        day: slot.day,
        startTime: formatTime(slot.startMinute),
        endTime: formatTime(slot.endMinute),
        location: slot.location || '',
        capacity: slot.capacity,
      });
    } else {
      setFormData({ day: 'MON', startTime: '10:00', endTime: '12:00', location: '', capacity: 1 });
    }
  }, [slot, open]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: name === 'capacity' ? parseInt(value) || 1 : value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={slot ? 'Edit Office Hour Slot' : 'Create Office Hour Slot'}
      description={term ? `For term: ${term.name}` : 'Select a term first'}
      size="md"
      busy={loading}
      onSubmit={handleSubmit}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={loading}>
            {slot ? 'Save Changes' : 'Create Slot'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="day" className="block text-sm font-medium text-gray-700 mb-1">Day</label>
            <select
              id="day"
              name="day"
              value={formData.day}
              onChange={handleChange}
              className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
              required
            >
              {DAYS.map(day => (
                <option key={day} value={day}>{DAY_LABELS[day]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="capacity" className="block text-sm font-medium text-gray-700 mb-1">Capacity per slot</label>
            <input
              type="number"
              id="capacity"
              name="capacity"
              value={formData.capacity}
              onChange={handleChange}
              min="1"
              max="20"
              className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="startTime" className="block text-sm font-medium text-gray-700 mb-1">Start Time</label>
            <input
              type="time"
              id="startTime"
              name="startTime"
              value={formData.startTime}
              onChange={handleChange}
              className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
              required
            />
          </div>
          <div>
            <label htmlFor="endTime" className="block text-sm font-medium text-gray-700 mb-1">End Time</label>
            <input
              type="time"
              id="endTime"
              name="endTime"
              value={formData.endTime}
              onChange={handleChange}
              className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="location" className="block text-sm font-medium text-gray-700 mb-1">Location (Office/Room)</label>
          <input
            type="text"
            id="location"
            name="location"
            value={formData.location}
            onChange={handleChange}
            placeholder="e.g., Building A, Room 205"
            className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
          />
        </div>
      </form>
    </Dialog>
  );
}

export default function OfficeHoursManagementPage() {
  const { user } = useAuth();
  const { terms, loading: termsLoading } = useAcademicTerms();
  const currentTerm = terms.find(t => t.isCurrent);
  const [selectedTermId, setSelectedTermId] = useState(currentTerm?._id || '');
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [publishingId, setPublishingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  // Load slots when term changes
  useEffect(() => {
    if (!selectedTermId) return;
    setLoading(true);
    setError('');
    appointmentApi.getMySlots({ termId: selectedTermId })
      .then(res => setSlots(res.data))
      .catch(err => setError(errorMessage(err, 'Failed to load office hour slots')))
      .finally(() => setLoading(false));
  }, [selectedTermId]);

  const handleCreate = () => {
    setEditingSlot(null);
    setFormOpen(true);
  };

  const handleEdit = (slot) => {
    setEditingSlot(slot);
    setFormOpen(true);
  };

  const handleSubmit = async (data) => {
    setSubmitting(true);
    try {
      if (editingSlot) {
        await appointmentApi.updateSlot(editingSlot._id, data);
      } else {
        await appointmentApi.createSlot({ ...data, term: selectedTermId });
      }
      setFormOpen(false);
      setEditingSlot(null);
      // Reload
      const res = await appointmentApi.getMySlots({ termId: selectedTermId });
      setSlots(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to save slot'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublish = async (slotId) => {
    setPublishingId(slotId);
    try {
      await appointmentApi.publishSlot(slotId);
      const res = await appointmentApi.getMySlots({ termId: selectedTermId });
      setSlots(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to publish slot'));
    } finally {
      setPublishingId(null);
    }
  };

  const handleCancel = async (slotId) => {
    if (!window.confirm('Cancel this slot? Any booked appointments will be cancelled and students notified.')) return;
    setCancellingId(slotId);
    try {
      await appointmentApi.cancelSlot(slotId);
      const res = await appointmentApi.getMySlots({ termId: selectedTermId });
      setSlots(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to cancel slot'));
    } finally {
      setCancellingId(null);
    }
  };

  const handleView = (slot) => {
    // Navigate to Now Serving page for this slot
    window.location.href = `/advisor/now-serving?slotId=${slot._id}&termId=${selectedTermId}`;
  };

  const termOptions = terms.map(t => (
    <option key={t._id} value={t._id}>{t.name} {t.isCurrent && '(Current)'}</option>
  ));

  return (
    <PageShell title="Office Hours" description="Manage your office-hour slots and view live queues">
      <div className="space-y-6">
        {/* Term Selector */}
        <div className="flex items-center gap-4 flex-wrap">
          <label htmlFor="term-select" className="text-sm font-medium text-gray-700">Term:</label>
          <select
            id="term-select"
            value={selectedTermId}
            onChange={e => setSelectedTermId(e.target.value)}
            disabled={termsLoading}
            className="rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 min-w-[280px]"
          >
            {termOptions}
          </select>
          {termsLoading && <Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-hidden="true" />}
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4" role="alert">
            <p className="text-red-800">{error}</p>
          </div>
        )}

        {/* Slots Table */}
        <section className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900">Your Office Hour Slots</h2>
            <Button variant="primary" onClick={handleCreate} disabled={!selectedTermId}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Slot
            </Button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-gray-500">Loading slots…</div>
          ) : slots.length === 0 ? (
            <EmptyState
              title="No office hour slots yet"
              description="Create your first slot to let advising students book appointments with you."
              action={<Button variant="primary" onClick={handleCreate} disabled={!selectedTermId}>Create Slot</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full" role="table">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Day</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Time</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Location</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Capacity</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map(slot => (
                    <SlotRow
                      key={slot._id}
                      slot={slot}
                      onEdit={() => handleEdit(slot)}
                      onPublish={() => handlePublish(slot._id)}
                      onCancel={() => handleCancel(slot._id)}
                      onView={() => handleView(slot)}
                      publishing={publishingId === slot._id}
                      cancelling={cancellingId === slot._id}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <SlotFormDialog
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingSlot(null); }}
        onSubmit={handleSubmit}
        slot={editingSlot}
        term={terms.find(t => t._id === selectedTermId)}
        loading={submitting}
      />
    </PageShell>
  );
}