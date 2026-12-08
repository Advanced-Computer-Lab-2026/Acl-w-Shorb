import { io } from 'socket.io-client';

const apiUrl = new URL(import.meta.env.VITE_API_URL || 'http://localhost:5000', window.location.origin);
const SOCKET_URL = `${apiUrl.protocol}//${apiUrl.host}`;

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(SOCKET_URL, {
      withCredentials: true,
      auth: {
        // Token will be sent via cookie automatically
      },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      console.log('Socket connected:', socket.id);
    });

    socket.on('connect_error', (err) => {
      console.error('Socket connection error:', err.message);
    });

    socket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
    });
  }
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

// Event names
export const SOCKET_EVENTS = {
  // Queue events
  QUEUE_UPDATED: 'queue:updated',
  APPOINTMENT_STATUS: 'appointment:status',
  NOW_SERVING: 'now_serving',

  // Room events
  JOIN_QUEUE: 'join:queue',
  LEAVE_QUEUE: 'leave:queue',
  JOIN_APPOINTMENT: 'join:appointment',
};

export default { getSocket, disconnectSocket, SOCKET_EVENTS };