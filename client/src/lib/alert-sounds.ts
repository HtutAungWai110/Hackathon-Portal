export type AlertSound = 'message' | 'notification';

const SOUND_FILES: Record<AlertSound, string> = {
  message: 'assets/sounds/message_alert.wav',
  notification: 'assets/sounds/notification_alert.wav',
};

/**
 * Message alert spam guard. More than ten message alerts inside a short burst
 * window start a two-second silence so a flood of chat messages does not turn
 * into a wall of overlapping alerts. The first ten still play normally.
 */
const MESSAGE_SPAM_LIMIT = 10;
const MESSAGE_SPAM_WINDOW_MS = 5_000;
const MESSAGE_SPAM_MUTE_MS = 2_000;

let recentMessageAlerts: number[] = [];
let messageAlertsMutedUntil = 0;

function allowMessageAlert(now: number): boolean {
  if (now < messageAlertsMutedUntil) {
    return false;
  }
  recentMessageAlerts = recentMessageAlerts.filter(
    (at) => now - at <= MESSAGE_SPAM_WINDOW_MS,
  );
  if (recentMessageAlerts.length >= MESSAGE_SPAM_LIMIT) {
    messageAlertsMutedUntil = now + MESSAGE_SPAM_MUTE_MS;
    recentMessageAlerts = [];
    return false;
  }
  recentMessageAlerts.push(now);
  return true;
}

/**
 * Play one of the bundled alert sounds. Browsers can reject playback before
 * the user has interacted with the page; a rejected or unavailable sound must
 * never stop the toast from appearing, so failures are intentionally ignored.
 */
export function playAlertSound(sound: AlertSound): void {
  if (typeof Audio === 'undefined') {
    return;
  }
  if (sound === 'message' && !allowMessageAlert(Date.now())) {
    return;
  }
  try {
    const audio = new Audio(`${import.meta.env.BASE_URL}${SOUND_FILES[sound]}`);
    audio.preload = 'auto';
    audio.volume = 0.85;
    const playback = audio.play();
    if (playback !== undefined) {
      void playback.catch(() => {
        // Autoplay is blocked until the browser allows audio; the toast still shows.
      });
    }
  } catch {
    // Audio is a progressive enhancement only.
  }
}
