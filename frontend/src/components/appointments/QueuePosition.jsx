import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, Clock, UserCheck } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import { getSocket, SOCKET_EVENTS } from '../../utils/socket';

const STATUS_ICONS = {
  booked: Clock,
  checked_in: AlertCircle,
  serving: UserCheck,
  completed: CheckCircle,
  no_show: AlertCircle,
  cancelled: AlertCircle,
};

const STATUS_COLORS = {
  booked: 'bg-blue-100 text-blue-800',
  checked_in: 'bg-yellow-100 text-yellow-800',
  serving: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-green-100 text-green-800',
  no_show: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-100 text-gray-800',
};

const STATUS_LABELS = {
  booked: 'Booked',
  checked_in: 'Checked In',
  serving: 'Now Serving',
  completed: 'Completed',
  no_show: 'No Show',
  cancelled: 'Cancelled',
};

/**
 * Real-time queue position indicator for students.
 * Connects to Socket.io for live updates.
 */
export default function QueuePosition({ appointmentId, initialStatus, initialQueuePosition }) {
  const [status, setStatus] = useState(initialStatus || 'booked');
  const [queuePosition, setQueuePosition] = useState(initialQueuePosition);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!appointmentId) return;

    let active = true;
    const socket = getSocket();
    const updateStatus = (data) => {
      if (String(data.appointmentId) !== String(appointmentId)) return;
      if (data.status) setStatus(data.status);
      if (data.queuePosition !== undefined) setQueuePosition(data.queuePosition);
    };
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on(SOCKET_EVENTS.APPOINTMENT_STATUS, updateStatus);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    const pollInterval = setInterval(async () => {
      try {
        const response = await appointmentApi.getAppointmentDetails(appointmentId);
        const data = response.data;
        if (!active) return;
        setStatus(data.status);
        setQueuePosition(data.queuePosition);
      } catch (err) {
        console.warn('Queue position poll failed:', err.message);
      }
    }, 10000); // Poll every 10 seconds

    return () => {
      active = false;
      clearInterval(pollInterval);
      socket.off(SOCKET_EVENTS.APPOINTMENT_STATUS, updateStatus);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [appointmentId]);

  const Icon = STATUS_ICONS[status] || Clock;
  const statusColor = STATUS_COLORS[status] || STATUS_COLORS.booked;
  const statusLabel = STATUS_LABELS[status] || 'Unknown';

  if (status === 'completed' || status === 'cancelled' || status === 'no_show') {
    return (
      <div className="flex items-center gap-3 p-4 rounded-lg border" style={{ borderColor: statusColor.replace('bg-', 'border-').replace('text-', 'border-') }}>
        <div className={`flex items-center justify-center h-10 w-10 rounded-full ${statusColor}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-gray-900">{statusLabel}</p>
          {status === 'completed' && <p className="text-sm text-gray-500">Thank you for your visit</p>}
          {status === 'cancelled' && <p className="text-sm text-gray-500">This appointment was cancelled</p>}
          {status === 'no_show' && <p className="text-sm text-gray-500">Marked as no-show</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 p-4 rounded-lg border border-gray-200 bg-white">
      <div className={`flex items-center justify-center h-10 w-10 rounded-full ${statusColor}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="flex-1">
        <p className="font-semibold text-gray-900">{statusLabel}</p>
        {status === 'checked_in' && queuePosition && (
          <p className="text-sm text-gray-600">Your queue position: <span className="font-mono font-bold text-lg text-indigo-600">{queuePosition}</span></p>
        )}
        {status === 'serving' && (
          <p className="text-sm text-gray-600">Your advisor is ready to see you now!</p>
        )}
        {status === 'booked' && (
          <p className="text-sm text-gray-500">Check in when you arrive at the office</p>
        )}
      </div>
      <div className="flex items-center gap-2 text-xs text-gray-400">
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-green-500' : 'bg-gray-400'}`} aria-hidden="true" />
        <span>{connected ? 'Live' : 'Polling'}</span>
      </div>
    </div>
  );
}