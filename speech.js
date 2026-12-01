export function createSpeechSession({
  Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition,
  timeoutMs = 9000,
  onState,
  onResult,
  onError,
}) {
  let active = null;

  function finish(session, callback, value) {
    if (active !== session) return;
    active = null;
    clearTimeout(session.timer);
    clearTimeout(session.endTimer);
    const recognition = session.recognition;
    recognition.onstart = recognition.onaudiostart = recognition.onsoundstart = recognition.onspeechend =
      recognition.onresult = recognition.onnomatch = recognition.onerror = recognition.onend = null;
    if (!session.ended) {
      try { recognition.abort(); } catch { /* Already stopped. */ }
    }
    callback?.(value);
  }

  return {
    supported: Boolean(Recognition),
    start() {
      if (active || !Recognition) return false;
      let recognition;
      try {
        recognition = new Recognition();
        recognition.lang = 'en-US';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
      } catch {
        onError('start-failed');
        return false;
      }
      const session = { recognition };
      active = session;
      function listening() {
        if (active !== session || session.listening || session.ended) return;
        session.listening = true;
        onState('listening');
      }
      recognition.onstart = recognition.onaudiostart = listening;
      recognition.onsoundstart = () => {
        listening();
        session.heardSound = true;
      };
      recognition.onspeechend = () => {
        session.heardSound = true;
        if (active === session) onState('recognizing');
      };
      recognition.onresult = (event) => {
        const result = event.results[event.resultIndex ?? 0];
        if (!result?.isFinal) return;
        const words = result[0]?.transcript?.trim();
        if (words) finish(session, onResult, words);
        else finish(session, onError, 'no-speech');
      };
      recognition.onerror = (event) => finish(session, onError, event.error);
      recognition.onnomatch = () => finish(session, onError, 'no-match');
      recognition.onend = () => {
        if (active !== session || session.ended) return;
        session.ended = true;
        // Give the browser a short window to deliver a queued final result.
        session.endTimer = setTimeout(() => {
          const error = !session.listening && !session.heardSound
            ? 'ended-before-listening'
            : session.heardSound ? 'no-match' : 'no-speech';
          finish(session, onError, error);
        }, 300);
      };
      session.timer = setTimeout(() => {
        finish(session, onError, session.heardSound ? 'no-match' : 'timeout');
      }, timeoutMs);
      onState('starting');
      try {
        recognition.start();
        return true;
      } catch (error) {
        finish(session, onError, error.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed');
        return false;
      }
    },
    cancel() {
      if (active) finish(active);
    },
  };
}

const speechErrors = {
  'not-allowed': 'In Safari, open the page menu, choose Website Settings, and allow Microphone access.',
  'service-not-allowed': 'Safari blocked speech recognition. Ask your teacher to check the iPad settings.',
  'audio-capture': 'Safari could not access the microphone. Check microphone access or try without a headset.',
  network: 'Safari could not reach the speech recognition service. Check your Wi-Fi.',
  timeout: 'Safari did not return any words. Tap the microphone and speak when you see Listening.',
  'ended-before-listening': 'Safari ended the session before the microphone reported it was listening. Check this site’s Microphone setting in Safari and reload.',
  'no-speech': 'Safari did not detect speech. Speak close to your iPad after the microphone turns green.',
  'no-match': 'Safari detected sound but could not recognize the words. Try again close to your iPad.',
  'language-not-supported': 'English speech recognition is unavailable. Ask your teacher to check the iPad settings.',
};

export function speechErrorMessage(error) {
  return speechErrors[error] || 'Tap the microphone to start a new listening session.';
}

export function isGoStraight(words) {
  const normalized = words.toLowerCase().replace(/[.!?]+$/u, '').trim().replace(/\s+/gu, ' ');
  return /^(?:please )?go straight(?: ahead)?(?: please)?$/u.test(normalized);
}

export function parseMovement(words) {
  const normalized = words.toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/^please /u, '')
    .replace(/ please$/u, '');
  const patterns = [
    ['straight', /^go straight(?: ahead)?(?: (?:on|along|down|up) .+)?$/u],
    ['left', /^turn left(?: (?:at|on|onto|into) .+)?$/u],
    ['right', /^turn right(?: (?:at|on|onto|into) .+)?$/u],
  ];
  const commands = normalized.match(/\b(?:go straight|turn (?:left|right|around)|cross|(?:make (?:a )?)?u ?turn)\b/gu);
  if (commands?.length !== 1 || /\b(?:and|then|or|dont|not)\b/u.test(normalized)) return null;
  return patterns.find(([, pattern]) => pattern.test(normalized))?.[0] ?? null;
}
