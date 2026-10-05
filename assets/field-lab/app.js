const $ = selector => document.querySelector(selector);

const dialog = $('#exhibit'), menu = $('#menu-panel');

const questNames = [
  '2D Static',
  'Animated',
  'Interactive',
  'Particles',
  'Deformation',
  '3D Mesh',
  'Volumetric',
  'Ray Tracing',
  'Shading',
  'Acceleration',
  'Fire & Water',
  'Virtual Art Gallery'
];

const link = (url, title, primary = false) =>
  `<a href="${url}" ${
    /^(https:|.*\.pdf)/.test(url)
      ? 'target="_blank" rel="noopener"'
      : ''
  } class="${primary ? 'primary-link' : ''}">${title} ↗</a>`;

const projectItems = {
  projects: {
    name: 'Projects',
    tags: 'Graphics / Interactive / Virtual Environments',
    description: 'Twelve projects and experiments.',

    body: () =>
      `<ul class="experiment-list">${
        questNames.map((name, i) => {
          const n = i + 1;

          const url =
            n === 1
              ? 'quest1/index.html'
              : n === 11
                ? 'FinalProject/'
                : n === 12
                  ? 'https://virtualartgalleryv2.web.app/'
                  : `quest${n}/quest${n}.html`;

          return `<li>${link(
            url,
            `${String(n).padStart(2, '0')} / ${name}`
          )}</li>`;
        }).join('')
      }</ul>`
  }
};

function projectDetail(id) {
  const p = projectItems[id];

  return `
    <div class="specs">${p.tags}</div>
    <h3>${p.name}</h3>
    <p>${p.description}</p>
    ${p.body()}
  `;
}

function projectBrowser() {
  return `
    <div class="project-terminal single-project-list">
      <section id="project-detail" tabindex="0">
        ${projectDetail('projects')}
      </section>
    </div>

    <p class="project-status">
      PROJECTS / LOCAL BROWSER
      <span>12 ENTRIES</span>
    </p>
  `;
}

function selectProject(id) {
  if (!projectItems[id]) return;

  const pane = $('#project-detail');

  if (!pane) return;

  pane.innerHTML = projectDetail(id);
}

const exhibits = {
  hub: {
    code: 'TITUS-PC / DESKTOP',
    title: 'FIELD OS',

    body: `
      <div class="os-icons">
        <button data-exhibit="resume">
          <span>▤</span>
          Resume.pdf
        </button>

        <button data-exhibit="about">
          <span>▣</span>
          About Me
        </button>

        <button data-exhibit="contact">
          <span>✉</span>
          Reach Me
        </button>
      </div>

      <div class="os-shortcuts">
        ${link(
          'https://github.com/Skywalker174',
          'GitHub'
        )}

        ${link(
          'https://linkedin.com/in/titus-weng',
          'LinkedIn'
        )}

        <a href="#index" id="os-index">
          Index ↗
        </a>
      </div>

      <p class="os-status">
        UNIT 174 / LOCAL SESSION
      </p>
    `
  },

  resume: {
    code: 'FIELD OS / RESUME.PDF',
    title: 'Titus Weng / Resume',

    body: `
      <div class="resume-actions">
        ${link(
          'resume.pdf',
          'View resume',
          true
        )}

        <a
          href="resume.pdf"
          download
          class="primary-link"
        >
          Download PDF ↓
        </a>
      </div>
    `
  },

  contact: {
    code: 'FIELD OS / REACH ME',
    title: 'Reach Me',
    body: ''
  },

  work: {
    code: 'WHITEBOARD / 06',
    title: 'Work / notes',

    body: `
      <p>
        <b>2024</b>
        — Sign2Sign. SVR, 2nd Best Paper Award.
      </p>

      <p>
        <b>2025</b>
        — Graphics exercises. WebGPU / WGSL, CSCI 379.
      </p>

      <p>
        <b>2025–present</b>
        — Operating Systems teaching assistant, CSCI 315.
      </p>

      <div class="hub-links">
        <button data-exhibit="vision">
          Sign2Sign →
        </button>

        <button data-exhibit="graphics">
          Projects →
        </button>

        <button data-exhibit="hardware">
          Robot →
        </button>
      </div>
    `
  },

  guitar: {
    code: 'GUITAR / 07',
    title: 'Fingerstyle',

    body: `
      <p class="personal-note">
        Learning fingerstyle guitar.
      </p>

      <button
        class="primary-link"
        id="pluck"
      >
        Pluck a string ♪
      </button>
    `
  },

  vision: {
    code: 'RESEARCH DESK / 01',
    title: 'Sign2Sign',

    body: `
      <div class="specs">
        COMPUTER VISION · SVR 2024
      </div>

      <p>
        Hand sign recognition research.
        “Sign2Sign—A First Attempt,”
        26th Symposium on Virtual and Augmented Reality.
        2nd Best Paper Award.
      </p>

      <p>
        Web demo: webcam-based recognition of digits 1–10,
        with 11 as an exception.
        Trained on a small dataset;
        accuracy varies with hand orientation.
      </p>

      ${link(
        'https://websign2sign.web.app/',
        'Open demo',
        true
      )}

      <div class="row-links">
        ${link(
          'https://sol.sbc.org.br/index.php/svr_estendido/article/view/30447',
          'Paper'
        )}

        ${link(
          'Sign2Signproject.pdf',
          'Research poster'
        )}
      </div>
    `
  },

  graphics: {
    code: 'PROJECTS / GRAPHICS MONITOR',
    title: 'PROJECTS',
    body: projectBrowser()
  },

  systems: {
    code: 'COMPUTER / SYSTEMS',
    title: 'Operating Systems',

    body: `
      <div class="specs">
        CSCI 315 · TEACHING ASSISTANT
      </div>

      <p>
        Assisting students with processor management
        and memory allocation at Bucknell University.
      </p>

      <div class="row-links">
        ${link(
          'resume.pdf',
          'Resume'
        )}

        ${link(
          'https://github.com/Skywalker174',
          'GitHub'
        )}
      </div>
    `
  },

  hardware: {
    code: 'ELECTRONICS / 05',
    title: 'Line-tracking robot',

    body: `
      <div class="specs">
        HARDWARE / SYSTEMS
      </div>

      <p>
        Operating Systems teaching assistant,
        CSCI 315.
        Processor management and memory allocation.
      </p>

      <h3>
        Line-tracking robot
      </h3>

      <p>
        An autonomous robotic car programmed
        to follow a line and stop at designated positions.
      </p>

      <video
        controls
        playsinline
        preload="metadata"
        aria-label="Line-tracking robot demonstration"
      >
        <source
          src="cart.mp4"
          type="video/mp4"
        >
      </video>

      <div class="row-links">
        ${link(
          'cart.mp4',
          'Open video'
        )}
      </div>
    `
  },

  about: {
    code: 'BACKPACK / ABOUT',
    title: 'Titus Weng',

    body: `
      <p>
        M.S. Computer Engineering,
        Columbia University · 2028
        <br>
        B.S. Computer Science & Engineering,
        Bucknell University · 2026
      </p>

      <p>
        Computer vision · interactive graphics ·
        virtual environments · systems
      </p>

      ${link(
        'resume.pdf',
        'Resume',
        true
      )}

      <div class="row-links">
        ${link(
          'https://github.com/Skywalker174',
          'GitHub'
        )}

        ${link(
          'https://linkedin.com/in/titus-weng',
          'LinkedIn'
        )}

        ${link(
          'mailto:TiduoWeng@gmail.com',
          'Email'
        )}
      </div>
    `
  }
};

let room;
let loadingPromise;
let activeView = 'world';
let returnFocus;
let osMode = false;
let panelTimer;

const contactForm =
  'https://docs.google.com/forms/d/e/1FAIpQLScndedwpIUy9N6pk5Wd-WS0nmIlnXjbHAedVgsrq6z7-fEZyQ/viewform';

function setMenu(open) {
  menu.hidden = !open;

  $('#menu-toggle')
    .setAttribute(
      'aria-expanded',
      String(open)
    );

  $('#menu-toggle')
    .setAttribute(
      'aria-label',
      open
        ? 'Close menu'
        : 'Open menu'
    );

  room?.setPaused(
    open ||
    activeView !== 'world' ||
    dialog.open
  );
}


/*
  Movement always has priority.

  If an exhibit / computer / project panel / focused camera
  is active and the user tries to walk, close it immediately.

  world.js calls this synchronously before it registers
  the movement input, so the same key press starts walking.
*/
function exitInteractionForMovement() {
  if (activeView !== 'world') return;

  clearTimeout(panelTimer);

  if (dialog.open) {
    dialog.close();
  }

  if (!menu.hidden) {
    setMenu(false);
  }

  room?.setFocus(null);
  room?.setPaused(false);

  $('#scene').focus({
    preventScroll: true
  });
}


$('#menu-toggle')
  .addEventListener(
    'click',
    () => setMenu(menu.hidden)
  );


document.addEventListener(
  'pointerdown',
  e => {
    if (
      !menu.hidden &&
      !e.target.closest('.corner-menu')
    ) {
      setMenu(false);
    }
  }
);


function openExhibit(id) {
  const entry = exhibits[id];

  if (!entry) return;

  if (!dialog.open) {
    returnFocus = document.activeElement;
  }

  if (id === 'hub') {
    osMode = true;
  }
  else if (
    id === 'graphics' ||
    !dialog.open
  ) {
    osMode = false;
  }

  setMenu(false);

  clearTimeout(panelTimer);

  $('#exhibit-code').textContent =
    entry.code;

  let content = entry.body;


  if (id === 'contact') {
    content = `
      <p>
        ${link(
          contactForm,
          'Open contact form',
          true
        )}
      </p>
    `;

    if (
      !matchMedia(
        '(max-width: 650px)'
      ).matches
    ) {
      content += `
        <iframe
          class="contact-frame"
          title="Contact Titus Google Form"
          src="${contactForm}?embedded=true"
          loading="lazy"
          referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
      `;
    }
  }


  const back =
    osMode &&
    id !== 'hub'
      ? `
        <button
          class="os-back"
          data-exhibit="hub"
        >
          ← FIELD OS
        </button>
      `
      : '';


  $('#exhibit-body').innerHTML =
    back +
    `<h2 id="exhibit-title">${entry.title}</h2>` +
    content;


  dialog.classList.toggle(
    'field-os',
    osMode
  );

  dialog.classList.toggle(
    'project-screen',
    id === 'graphics'
  );


  room?.setFocus(
    osMode
      ? 'hub'
      : id
  );

  room?.setPaused(true);


  const reveal = () => {
    if (!dialog.open) {
      dialog.showModal();
    }

    dialog.scrollTop = 0;
  };


  if (
    !dialog.open &&
    (
      id === 'graphics' ||
      (
        id === 'hub' &&
        !matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
      )
    )
  ) {
    panelTimer = setTimeout(
      reveal,
      id === 'graphics'
        ? 650
        : 450
    );
  }
  else {
    reveal();
  }
}


$('#close-exhibit')
  .addEventListener(
    'click',
    () => dialog.close()
  );


dialog.addEventListener(
  'click',
  event => {
    if (event.target === dialog) {
      const r =
        dialog.getBoundingClientRect();

      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      ) {
        dialog.close();
      }
    }
  }
);


dialog.addEventListener(
  'close',
  () => {
    clearTimeout(panelTimer);

    dialog
      .querySelectorAll('video')
      .forEach(
        v => v.pause()
      );

    dialog
      .querySelectorAll('iframe')
      .forEach(
        f => f.remove()
      );

    osMode = false;

    dialog
      .classList
      .remove('project-screen');

    room?.setFocus(null);

    room?.setPaused(
      activeView !== 'world'
    );

    if (activeView === 'world') {
      $('#scene').focus({
        preventScroll: true
      });
    }
    else {
      returnFocus?.focus({
        preventScroll: true
      });
    }
  }
);


document.addEventListener(
  'click',
  e => {
    const project =
      e.target.closest(
        '[data-project]'
      );

    if (project) {
      selectProject(
        project.dataset.project
      );
    }

    const b =
      e.target.closest(
        '[data-exhibit]'
      );

    if (b) {
      openExhibit(
        b.dataset.exhibit
      );
    }
  }
);


function notify(text) {
  $('#notice').textContent = text;
  $('#notice').hidden = false;

  setTimeout(
    () => {
      $('#notice').hidden = true;
    },
    7000
  );
}


async function showView(view) {
  activeView = view;

  document.body.dataset.view = view;

  $('#world-view').hidden =
    view !== 'world';

  $('#index-view').hidden =
    view !== 'index';

  setMenu(false);

  room?.setPaused(
    view !== 'world' ||
    dialog.open
  );


  if (
    view === 'world' &&
    !room
  ) {
    try {
      loadingPromise ||=
        import('./world.js')
          .then(
            ({createRoom}) =>
              createRoom({
                container:
                  $('#scene'),

                labels:
                  $('#world-labels'),

                openExhibit,

                onReady() {
                  $('#loading').hidden =
                    true;
                },

                onStatus(text) {
                  $('#unit-state')
                    .textContent =
                    text;
                },

                onNearby(
                  id,
                  name,
                  verb
                ) {
                  if (
                    id === 'graphics' &&
                    (
                      matchMedia(
                        '(pointer: coarse)'
                      ).matches ||
                      innerWidth < 651
                    )
                  ) {
                    verb =
                      'EXPLORE PROJECTS';
                  }

                  const b =
                    $('#interact');

                  b.disabled =
                    !id;

                  b.dataset.target =
                    id || '';

                  b.querySelector('span')
                    .innerHTML =
                    id
                      ? `<small>${name}</small>${verb}`
                      : 'USE';
                },

                onQuality(mode) {
                  $('#quality')
                    .textContent =
                    `Graphics: ${mode}`;

                  $('#quality')
                    .setAttribute(
                      'aria-pressed',
                      String(
                        mode === 'light'
                      )
                    );
                },

                onEntry(stage) {
                  document.body.dataset.stage =
                    stage;

                  $('#peel-button').hidden =
                    stage === 'room';

                  $('#peel-assist').hidden =
                    true;

                  $('#peel-button').disabled =
                    [
                      'detaching',
                      'opening',
                      'entering'
                    ].includes(stage);

                  $('#peel-hint')
                    .textContent =
                    stage === 'sealed'
                      ? (
                        matchMedia(
                          '(pointer: coarse)'
                        ).matches
                          ? 'Touch the sticker · swipe right →\nPeel it off to open the room'
                          : 'Hold the sticker · drag right →\nPeel it off to open the room'
                      )
                      : stage === 'peeling'
                        ? 'Keep dragging right →'
                        : (
                          stage === 'entering'
                            ? 'ENTERING THE ROOM'
                            : 'UNSEALED / OPENING'
                        );

                  if (stage === 'room') {
                    document.body
                      .classList
                      .add('first-play');

                    setTimeout(
                      () =>
                        document.body
                          .classList
                          .remove('first-play'),
                      6500
                    );
                  }
                },

                onMoveIntent() {
                  exitInteractionForMovement();
                },

                onPeel(progress) {
                  $('#peel-progress').hidden =
                    progress === 0;

                  $('#peel-progress').value =
                    progress;

                  $('#peel-assist').hidden =
                    progress < .03 ||
                    progress >= 1;

                  $('#peel-hint')
                    .textContent =
                    progress > 0 &&
                    progress < 1
                      ? `${Math.floor(progress * 100)}% peeled · keep dragging right →`
                      : progress === 0
                        ? (
                          matchMedia(
                            '(pointer: coarse)'
                          ).matches
                            ? 'Touch the sticker · swipe right →\nPeel it off to open the room'
                            : 'Hold the sticker · drag right →\nPeel it off to open the room'
                        )
                        : 'UNSEALED / OPENING';
                },

                onSecondary(value) {
                  $('#secondary-interact')
                    .hidden =
                    !value;
                },

                onFailure() {
                  showView('index');

                  notify(
                    '3D is unavailable on this device. The project index is open.'
                  );
                }
              })
          );


      room =
        await loadingPromise;


      room.setPaused(
        activeView !== 'world' ||
        dialog.open ||
        !menu.hidden
      );
    }
    catch (error) {
      console.error(
        'Room could not start:',
        error
      );

      loadingPromise = null;

      showView('index');

      notify(
        '3D could not load. The project index is open.'
      );
    }
  }
}


function route() {
  showView(
    [
      '#index',
      '#work',
      '#about'
    ].includes(location.hash)
      ? 'index'
      : 'world'
  );

  if (
    [
      '#work',
      '#about'
    ].includes(location.hash)
  ) {
    requestAnimationFrame(
      () =>
        $(location.hash)
          .scrollIntoView()
    );
  }
}


window.addEventListener(
  'hashchange',
  route
);


menu
  .querySelectorAll('a')
  .forEach(
    a =>
      a.addEventListener(
        'click',
        () => setMenu(false)
      )
  );


$('#reset')
  .addEventListener(
    'click',
    () => {
      room?.reset();

      setMenu(false);

      $('#scene').focus({
        preventScroll: true
      });
    }
  );


$('#quality')
  .addEventListener(
    'click',
    e => {
      const b =
        e.currentTarget;

      const low =
        b.getAttribute(
          'aria-pressed'
        ) !== 'true';

      b.setAttribute(
        'aria-pressed',
        String(low)
      );

      b.textContent =
        low
          ? 'Graphics: light'
          : 'Graphics: auto';

      room?.setQuality(
        low
          ? 'light'
          : 'auto'
      );
    }
  );


$('#interact')
  .addEventListener(
    'click',
    e => {
      const id =
        e.currentTarget
          .dataset.target;

      if (
        !room?.interact(id)
      ) {
        openExhibit(id);
      }
    }
  );


const peelButton =
  $('#peel-button');

let peelGesture = null;


peelButton
  .addEventListener(
    'pointerdown',
    e => {
      if (
        !room ||
        peelButton.disabled ||
        e.button > 0
      ) {
        return;
      }

      e.preventDefault();

      peelGesture = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        progress:
          room.getPeelProgress(),
        moved: false
      };

      peelButton
        .setPointerCapture(
          e.pointerId
        );
    }
  );


peelButton
  .addEventListener(
    'pointermove',
    e => {
      if (
        e.pointerId !==
        peelGesture?.id
      ) {
        return;
      }

      const dx =
        e.clientX -
        peelGesture.x;

      const dy =
        peelGesture.y -
        e.clientY;

      if (
        Math.hypot(
          dx,
          dy
        ) > 6
      ) {
        peelGesture.moved =
          true;
      }

      const length =
        Math.max(
          140,
          Math.min(
            440,
            innerWidth * .56
          )
        );

      const lift =
        Math.max(
          160,
          Math.min(
            350,
            innerHeight * .36
          )
        );

      room.peel(
        peelGesture.progress +
        Math.max(
          0,
          dx / length,
          dy / lift
        )
      );
    }
  );


function endPeelGesture(e) {
  if (
    e.pointerId !==
    peelGesture?.id
  ) {
    return;
  }

  if (!peelGesture.moved) {
    room.peel(
      Math.min(
        1,
        room.getPeelProgress() +
        .08
      )
    );
  }

  peelGesture = null;
}


peelButton
  .addEventListener(
    'pointerup',
    endPeelGesture
  );


peelButton
  .addEventListener(
    'pointercancel',
    () =>
      peelGesture = null
  );


peelButton
  .addEventListener(
    'lostpointercapture',
    () =>
      peelGesture = null
  );


peelButton
  .addEventListener(
    'keydown',
    e => {
      if (
        !room ||
        peelButton.disabled
      ) {
        return;
      }

      if (
        (
          e.key === 'Enter' ||
          e.key === ' '
        ) &&
        !e.repeat
      ) {
        e.preventDefault();

        if (
          room.getPeelProgress() <
          .03
        ) {
          room.peel(.12);
        }
        else {
          room.assistPeel();
        }
      }
    }
  );


peelButton
  .addEventListener(
    'click',
    e => {
      if (
        e.detail === 0 &&
        room &&
        !peelButton.disabled
      ) {
        if (
          room.getPeelProgress() <
          .03
        ) {
          room.peel(.12);
        }
        else {
          room.assistPeel();
        }
      }
    }
  );


$('#peel-assist')
  .addEventListener(
    'click',
    () =>
      room?.assistPeel()
  );


document.addEventListener(
  'click',
  e => {
    if (
      e.target.id ===
      'os-index'
    ) {
      dialog.close();

      location.hash =
        'index';
    }
  }
);


$('#help')
  .addEventListener(
    'click',
    () => {
      returnFocus =
        document.activeElement;

      setMenu(false);

      $('#exhibit-code')
        .textContent =
        'UNIT 174 / CONTROLS';

      $('#exhibit-body')
        .innerHTML = `
          <h2 id="exhibit-title">
            Controls
          </h2>

          <div class="help-keys">
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd>
            / arrows — move
          </div>

          <div class="help-keys">
            <kbd>E</kbd>
            nearby exhibit
          </div>

          <p>
            Click or tap room objects to interact directly.
            Use WASD on desktop, or the left joystick on touch screens.
            Tap the contextual button to use, sit, sleep,
            stand up or wake up.
            Floating crystals mark portfolio objects.
          </p>

          <div class="help-keys">
            <kbd>R</kbd>
            reset unit
          </div>

          <p>
            Index in the corner menu provides
            direct project and contact links.
          </p>
        `;

      room?.setPaused(true);

      dialog
        .classList
        .remove('field-os');

      dialog.showModal();
    }
  );


window.addEventListener(
  'keydown',
  e => {
    if (
      e.key === 'Escape' &&
      !menu.hidden
    ) {
      setMenu(false);

      $('#scene').focus({
        preventScroll: true
      });
    }
  }
);


let soundContext;


document.addEventListener(
  'click',
  event => {
    if (
      event.target.id !==
      'pluck'
    ) {
      return;
    }

    const Audio =
      window.AudioContext ||
      window.webkitAudioContext;

    if (!Audio) return;

    try {
      soundContext ||=
        new Audio();

      soundContext.resume();

      const oscillator =
        soundContext
          .createOscillator();

      const gain =
        soundContext
          .createGain();

      const t =
        soundContext
          .currentTime;

      oscillator.type =
        'triangle';

      oscillator.frequency
        .setValueAtTime(
          146.83,
          t
        );

      gain.gain
        .setValueAtTime(
          .0001,
          t
        );

      gain.gain
        .exponentialRampToValueAtTime(
          .12,
          t + .01
        );

      gain.gain
        .exponentialRampToValueAtTime(
          .0001,
          t + 1.15
        );

      oscillator.connect(gain);

      gain.connect(
        soundContext.destination
      );

      oscillator.start();

      oscillator.stop(
        t + 1.2
      );

      oscillator.onended =
        () => {
          oscillator.disconnect();
          gain.disconnect();
        };
    }
    catch {
      event.target.textContent =
        'Audio unavailable';
    }
  }
);


route();