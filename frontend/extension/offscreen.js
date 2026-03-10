/**
 * Offscreen document for persistent ambient audio playback.
 * This document stays alive across tab navigations so music never stops
 * until the user explicitly pauses.
 */

let audio = null;
let currentSound = null;

function ensureAudio() {
  if (!audio) {
    audio = new Audio();
    audio.loop = true;
  }
  return audio;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'offscreen-audio') return;

  const action = message.action;

  switch (action) {
    case 'play': {
      const a = ensureAudio();
      const soundSrc = message.src;
      const volume = message.volume !== undefined ? message.volume / 100 : a.volume;

      // If the sound source changed, update it
      if (soundSrc && a.src !== soundSrc) {
        a.src = soundSrc;
        currentSound = message.soundKey || null;
      }

      a.volume = volume;

      a.play()
        .then(() => {
          sendResponse({ success: true, playing: true });
        })
        .catch((err) => {
          console.error('Offscreen audio play error:', err);
          sendResponse({ success: false, error: err.message });
        });

      return true; // async response
    }

    case 'pause': {
      if (audio) {
        audio.pause();
      }
      sendResponse({ success: true, playing: false });
      break;
    }

    case 'setVolume': {
      if (audio) {
        audio.volume = (message.volume || 50) / 100;
      }
      sendResponse({ success: true });
      break;
    }

    case 'setSound': {
      const a = ensureAudio();
      const wasPlaying = !a.paused;

      if (message.src && a.src !== message.src) {
        a.src = message.src;
        currentSound = message.soundKey || null;

        if (wasPlaying) {
          a.play().catch((err) => console.error('Offscreen audio play error after sound change:', err));
        }
      }
      sendResponse({ success: true });
      break;
    }

    case 'getStatus': {
      const a = audio;
      sendResponse({
        playing: a ? !a.paused : false,
        sound: currentSound,
        volume: a ? Math.round(a.volume * 100) : 50
      });
      break;
    }

    case 'stop': {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      sendResponse({ success: true, playing: false });
      break;
    }

    default:
      sendResponse({ success: false, error: 'Unknown action' });
  }
});

console.log('Offscreen audio document ready');
