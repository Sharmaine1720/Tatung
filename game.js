import { maps } from './maps.js';
import { createNavigation, sampleEdge } from './navigation.js';
import { createSpeechSession, isGoStraight, parseMovement, speechErrorMessage } from './speech.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map((element) => [element.id, element]));
const navigation = maps.map(createNavigation);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const imageCache = new Map();
let phase = 'home';
let attempt = 0;
let mission = 0;
let ready = false;
let startTime;
let finalTime;
let position;
let history = [];
let animation;
let transition;

function loadImage(url) {
  if (imageCache.has(url)) return imageCache.get(url);
  const result = new Promise((resolve, reject) => {
    const img = new Image();
    const timeout = setTimeout(() => reject(new Error('Image timed out')), 8000);
    img.onload = () => {
      clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timeout);
      reject(new Error('Image unavailable'));
    };
    img.src = url;
  });
  imageCache.set(url, result);
  result.catch(() => imageCache.delete(url));
  return result;
}

function watchHomeImage() {
  const image = ui['home-image'];
  ui.start.disabled = true;
  ui['home-error'].hidden = true;
  const timeout = setTimeout(() => finish(false), 8000);

  function finish(loaded) {
    clearTimeout(timeout);
    image.onload = image.onerror = null;
    ui.start.disabled = !loaded;
    ui['home-error'].hidden = loaded;
  }

  image.onload = () => finish(true);
  image.onerror = () => finish(false);
  if (image.complete) finish(image.naturalWidth > 0);
}

function prepare(index) {
  const { image, sprite } = maps[index];
  return Promise.all([loadImage(image), loadImage(sprite)]);
}

function reset() {
  attempt++;
  speech.cancel();
  cancelAnimationFrame(animation);
  clearTimeout(transition);
  mission = 0;
  startTime = finalTime = position = undefined;
  history = [];
  ui.time.textContent = '';
  ui.player.classList.remove('walking');
}

function show(screen) {
  ui.home.hidden = screen !== 'home';
  ui.adventure.hidden = screen !== 'adventure';
  ui.results.hidden = screen !== 'results';
}

function speakStatus(message, disabled = false, listening = false) {
  ui.feedback.textContent = message;
  ui.speak.disabled = disabled;
  ui.speak.dataset.listening = String(listening);
  ui.undo.disabled = disabled || history.length === 0;
}

const speech = createSpeechSession({
  onState(state) {
    const messages = {
      starting: 'Starting microphone…',
      listening: 'Listening…',
      recognizing: 'Recognizing…',
    };
    speakStatus(messages[state], true, state === 'listening');
  },
  onError(error) {
    speakStatus('Try again! ' + speechErrorMessage(error));
  },
  onResult(words) {
    ui.heard.textContent = 'Heard: “' + words + '”';
    if (phase === 'test') {
      if (!isGoStraight(words)) {
        speakStatus('Try again! Say “Go straight.”');
        return;
      }
      ready = true;
      loadMission(0);
    } else if (phase === 'play') {
      move(parseMovement(words));
    }
  },
});

function begin() {
  reset();
  show('adventure');
  if (ready) {
    loadMission(0);
    return;
  }
  phase = 'test';
  ui.progress.textContent = 'Before you begin';
  ui.title.textContent = 'Microphone Check';
  ui.title.focus();
  ui.prompt.textContent = 'Tap the microphone and say “Go straight.”';
  ui.heard.textContent = '';
  ui.stage.hidden = ui.retry.hidden = ui.restart.hidden = ui.undo.hidden = ui.vocabulary.hidden = true;
  ui.speak.hidden = false;
  if (!isSecureContext || !speech.supported) {
    speakStatus(isSecureContext
      ? 'Speech recognition is unavailable. Ask your teacher to check Safari on your iPad.'
      : 'Open the HTTPS version to use your microphone.', true);
  } else {
    speakStatus('Tap to speak.');
  }
}

async function loadMission(index) {
  const currentAttempt = attempt;
  const map = maps[index];
  mission = index;
  phase = 'loading';
  ui.progress.textContent = 'Mission ' + (index + 1) + ' of 2';
  ui.title.textContent = 'Go to ' + map.title + '!';
  ui.title.focus();
  ui.heard.textContent = '';
  ui.prompt.textContent = '';
  ui.stage.hidden = ui.retry.hidden = ui.speak.hidden = ui.undo.hidden = ui.vocabulary.hidden = true;
  ui.restart.hidden = false;
  speakStatus('Loading your map…', true);

  try {
    await prepare(index);
  } catch {
    if (currentAttempt !== attempt) return;
    phase = 'load-error';
    ui.retry.hidden = false;
    speakStatus('The map could not load. Check your connection and retry.', true);
    return;
  }
  if (currentAttempt !== attempt) return;

  const { width, height } = map.mapSize;
  ui.stage.style.setProperty('--ratio', width / height);
  ui.map.width = width;
  ui.map.height = height;
  ui.map.alt = 'Map from Ta Tung Elementary School to ' + map.title;
  ui.map.src = map.image;
  ui.sprite.src = map.sprite;
  history = [];
  position = { node: navigation[index].start, facing: map.initialHeading, previous: null };
  paint(map.nodes[position.node], position.facing);
  ui.stage.hidden = ui.speak.hidden = ui.undo.hidden = ui.vocabulary.hidden = false;
  ui.prompt.textContent = 'Say a direction in English.';
  phase = 'play';
  if (index === 0) startTime = performance.now();
  speakStatus('Tap to speak.');
  if (index === 0) prepare(1).catch(() => {}); // A failed preload can be retried at the transition.
}

function paint([x, y], facing) {
  const { width, height } = maps[mission].mapSize;
  ui.player.style.left = (x / width * 100) + '%';
  ui.player.style.top = (y / height * 100) + '%';
  ui.facing.style.setProperty('--heading', facing + 'rad');
  const names = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
  const direction = (Math.round(facing / (Math.PI / 4)) + 8) % 8;
  ui.facing.setAttribute('aria-label', 'Facing ' + names[direction]);
}

function move(command) {
  if (!command) {
    speakStatus('Try again! Say one direction.');
    return;
  }
  const edge = navigation[mission].chooseEdge(position.node, position.facing, command, position.previous);
  if (!edge) {
    speakStatus("You can’t go that way. Try again!");
    return;
  }
  const messages = { straight: 'Go straight!', right: 'Turn right!', left: 'Turn left!' };
  phase = 'moving';
  history.push(position);
  speakStatus(messages[command], true);
  ui.player.classList.add('walking');
  let began;
  const duration = reducedMotion.matches ? 100 : Math.max(1000, Math.min(1750, edge.length * 4));

  function frame(now) {
    began ??= now;
    const fraction = Math.min(1, (now - began) / duration);
    const { point, facing } = sampleEdge(edge, fraction);
    paint(point, facing);
    if (fraction < 1) {
      animation = requestAnimationFrame(frame);
      return;
    }
    ui.player.classList.remove('walking');
    position = { node: edge.to, facing: edge.arrival, previous: edge.from };
    if (edge.to === navigation[mission].destination) completeMission();
    else {
      phase = 'play';
      speakStatus('Tap to speak.');
    }
  }
  animation = requestAnimationFrame(frame);
}

function completeMission() {
  speech.cancel();
  if (mission === 0) {
    phase = 'transition';
    ui.title.textContent = 'Mission 1 Complete!';
    ui.prompt.textContent = 'Let’s go to Map 2!';
    speakStatus('Great job!', true);
    transition = setTimeout(() => loadMission(1), 1000);
    return;
  }
  finalTime = performance.now() - startTime;
  phase = 'results';
  const seconds = Math.floor(finalTime / 1000);
  ui.time.textContent = [Math.floor(seconds / 60), seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
  show('results');
  ui.results.querySelector('h1').focus();
}

function goHome() {
  if (phase !== 'results' && phase !== 'test' && !confirm('End this adventure and return to Home?')) return;
  reset();
  phase = 'home';
  show('home');
  ui.start.focus();
}

ui.start.addEventListener('click', () => { if (phase === 'home') begin(); });
ui.again.addEventListener('click', begin);
ui.return.addEventListener('click', goHome);
ui['home-button'].addEventListener('click', goHome);
ui.restart.addEventListener('click', () => {
  if (confirm('Restart from Map 1 and begin a new adventure?')) begin();
});
ui.retry.addEventListener('click', () => { if (phase === 'load-error') loadMission(mission); });
ui.speak.addEventListener('click', () => {
  if (phase !== 'test' && phase !== 'play') return;
  ui.heard.textContent = '';
  speech.start();
});
ui.undo.addEventListener('click', () => {
  if (phase !== 'play' || !history.length) return;
  position = history.pop();
  paint(maps[mission].nodes[position.node], position.facing);
  ui.heard.textContent = '';
  speakStatus('Move undone. Tap to speak.');
});

function interruptListening() {
  if ((phase === 'test' || phase === 'play') && ui.speak.disabled && speech.supported && isSecureContext) {
    speech.cancel();
    speakStatus('Microphone interrupted. Tap to try again.');
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) interruptListening(); });
window.addEventListener('pagehide', interruptListening);

ui['home-retry'].addEventListener('click', () => {
  const image = ui['home-image'];
  image.src = 'homepage.jpg';
  watchHomeImage();
});
watchHomeImage();
