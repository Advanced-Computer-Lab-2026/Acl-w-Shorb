const preferenceKey = (userId) => `usms:notification-sound:${userId}`;
const fallback = new Map();
let audioContext;

export function isNotificationSoundEnabled(userId) {
  if (!userId) return false;
  try { return (window.localStorage.getItem(preferenceKey(userId)) ?? fallback.get(userId)) === 'true'; }
  catch { return fallback.get(userId) === 'true'; }
}

export function setNotificationSoundEnabled(userId, enabled) {
  if (!userId) return;
  const value = String(Boolean(enabled));
  fallback.set(userId, value);
  try { window.localStorage.setItem(preferenceKey(userId), value); } catch { /* Session-only preference when storage is unavailable. */ }
  window.dispatchEvent(new Event('notifications:sound-preference'));
}

export function subscribeNotificationSound(listener) {
  window.addEventListener('notifications:sound-preference', listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener('notifications:sound-preference', listener);
    window.removeEventListener('storage', listener);
  };
}

// Call during a click/key gesture: browsers may suspend audio until the user interacts.
export async function prepareNotificationAudio() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    audioContext ??= new Context();
    if (audioContext.state === 'suspended') await audioContext.resume();
    return audioContext.state === 'running';
  } catch { return false; }
}

export function playNotificationSound(userId, notificationId) {
  if (!isNotificationSoundEnabled(userId) || audioContext?.state !== 'running') return false;
  try {
    // Other open tabs can observe the same arrival. Share the last audible ID when storage permits.
    if (notificationId) {
      try {
        const key = `${preferenceKey(userId)}:last-arrival`;
        if (window.localStorage.getItem(key) === String(notificationId)) return false;
        window.localStorage.setItem(key, String(notificationId));
      } catch { /* Sound remains available when browser storage is restricted. */ }
    }
    // A brief, quiet two-note chime, generated locally without an audio download.
    const start = audioContext.currentTime;
    [660, 880].forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const at = start + index * 0.16;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.08, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(at);
      oscillator.stop(at + 0.27);
    });
    return true;
  } catch { return false; }
}

// Counts alone miss arrivals when another notification is read at the same time.
export function createNotificationArrivalTracker() {
  let initialized = false;
  let newest = null;
  return (notification) => {
    const first = !initialized;
    initialized = true;
    if (!notification) return false;
    const time = Date.parse(notification.createdAt);
    if (!Number.isFinite(time)) return false;
    const next = { time, id: String(notification.id) };
    const advanced = !newest || next.time > newest.time || (next.time === newest.time && next.id > newest.id);
    if (!advanced) return false;
    newest = next;
    return !first && !notification.isRead;
  };
}
