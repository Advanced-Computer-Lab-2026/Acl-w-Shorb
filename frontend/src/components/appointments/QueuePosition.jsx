// A student's live place in the advisor's queue. Updates over Socket.io; onChange(status) lets the page reload
// once the appointment moves on (e.g. completed), so its actions stay right.
import { useEffect, useRef, useState } from 'react';
import { getSocket, SOCKET_EVENTS } from '../../utils/socket';
import AppointmentStatus from './AppointmentStatus';

const DETAILS = {
  booked: 'Check in at the office door with your QR code. Check-in opens 30 minutes before the start time.',
  serving: 'Your advisor is ready to see you now.',
  completed: 'This appointment is complete.',
  cancelled: 'This appointment was cancelled.',
  no_show: 'You were marked as a no-show.',
};

export default function QueuePosition({ appointmentId, initialStatus, initialQueuePosition, onChange }) {
  const [status, setStatus] = useState(initialStatus || 'booked');
  const [queuePosition, setQueuePosition] = useState(initialQueuePosition);
  const [connected, setConnected] = useState(() => getSocket().connected);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!appointmentId) return undefined;
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.JOIN_APPOINTMENT, appointmentId);

    const handleStatusUpdate = (data) => {
      if (String(data.appointmentId) !== String(appointmentId)) return;
      if (data.queuePosition !== undefined) setQueuePosition(data.queuePosition);
      if (data.status !== undefined) {
        setStatus(data.status);
        onChangeRef.current?.(data.status);
      }
    };
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    socket.on(SOCKET_EVENTS.APPOINTMENT_STATUS, handleStatusUpdate);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off(SOCKET_EVENTS.APPOINTMENT_STATUS, handleStatusUpdate);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.emit(SOCKET_EVENTS.LEAVE_QUEUE, appointmentId);
    };
  }, [appointmentId]);

  const live = ['booked', 'checked_in', 'serving'].includes(status);
  const detail = status === 'checked_in'
    ? (queuePosition ? `You are number ${queuePosition} in the queue.` : 'You are in the queue.')
    : DETAILS[status];

  return (
    <div aria-live="polite" className="space-y-1">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
        <AppointmentStatus status={status} />
        {status === 'checked_in' && queuePosition && (
          <span className="text-sm font-normal tabular-nums text-muted">Queue position <b className="text-base font-semibold text-indigo-600">{queuePosition}</b></span>
        )}
      </p>
      {detail && <p className="text-sm text-muted">{detail}</p>}
      {live && (
        <p className="text-xs text-muted">{connected ? 'Updates live' : 'Reconnecting… refresh the page if this persists'}</p>
      )}
    </div>
  );
}
