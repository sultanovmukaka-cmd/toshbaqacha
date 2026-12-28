// GENERATED from packages/contracts/src/sdk.ts by scripts/build-sdk.mjs — do not edit.
// Classic script: defines window.TezcodeSdk. Copy it into your game next to index.html.
(function (global) {
  'use strict';
  /**
   * Game SDK: lifecycle (ready / start / pause / resume / game over) and local progress save/load.
   *
   * Runs inside the game iframe, speaks protocol v1 only (GAME_READY, GAME_EVENT, ROOM; and, from the
   * shell, SHELL_PAUSE / SHELL_RESUME / SHELL_SAVE_REQUEST / SHELL_ROOM) and keeps progress in the game origin's own storage
   * (MVP 1.0). It never throws and degrades gracefully: without a parent
   * window the messages are dropped, without storage the save/load calls report why.
   *
   * Self-contained on purpose (no imports): `scripts/build-sdk.mjs` turns this file into the classic
   * script `examples/sdk/tezcode-sdk.js` that games copy into their ZIP. Edit this file, then run
   * `pnpm sdk:build`.
   */
  /** Version of this SDK, reported in GAME_READY. */
  const SDK_VERSION = '1.4.0';
  /** Protocol version spoken by the SDK (kept equal to GAME_PROTOCOL_VERSION by a test). */
  const SDK_PROTOCOL_VERSION = 1;
  /** Messages above this size are refused by the shell, so the SDK does not send them (= 16 KiB). */
  const SDK_MAX_MESSAGE_BYTES = 16 * 1024;
  /** Upper bound for one local save. A starting default, revisit with real games. */
  const SDK_MAX_SAVE_BYTES = 256 * 1024;
  /**
   * Launch parameter the shell adds to the game URL with the language chosen on the platform
   * (ADR-0019; equal to LAUNCH_LANG_PARAM and PLATFORM_LANGS in the contracts, kept by a test).
   */
  const SDK_LANG_PARAM = 'tz_lang';
  const SDK_LANGS = ['uz', 'ru', 'en'];
  /**
   * Launch parameter with what the site can do for a game, comma-separated (ADR-0022 §1; equal to
   * LAUNCH_FEATURES_PARAM and PLATFORM_FEATURES in the contracts, kept by a test).
   */
  const SDK_FEATURES_PARAM = 'tz_features';
  const SDK_FEATURES = ['rooms'];
  /** Launch parameter of a launch that is a room (ADR-0022 §1): no id and no pass in it. */
  const SDK_ROOM_PARAM = 'tz_room';
  const SHELL_TYPES = ['SHELL_PAUSE', 'SHELL_RESUME', 'SHELL_SAVE_REQUEST'];
  /** As the server takes from the host in one answer, and as much of its error as it reads. */
  const MAX_ROOM_COMMANDS = 32;
  const MAX_ROOM_ERROR = 300;
  const EVENT_NAME = /^[a-z][a-z0-9_.-]*$/;
  const DEFAULT_STORAGE_KEY = 'tezcode.progress';
  const encoder = new TextEncoder();
  const isPlainObject = (v) =>
    typeof v === 'object' &&
    v !== null &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
  function byteLength(text) {
    return encoder.encode(text).length;
  }
  /** JSON.stringify that returns null instead of throwing (cycles, BigInt) or losing data silently. */
  function toJson(value) {
    try {
      const text = JSON.stringify(value);
      // Round trip catches values JSON would silently alter (NaN -> null, undefined, Date -> string).
      if (typeof text !== 'string') return null;
      return stable(JSON.parse(text)) === stable(value) ? text : null;
    } catch {
      return null;
    }
  }
  /** Canonical form for the round-trip comparison; undefined/NaN/Infinity/Date stay distinguishable. */
  function stable(value) {
    if (value === undefined) return 'undefined';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : `bad:${value}`;
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'bad';
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (!isPlainObject(value)) return 'bad:object';
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(',')}}`;
  }
  function warn(...what) {
    globalThis.console?.warn(...what);
  }
  /** The toolbox of the rules: every call is one command for the server. */
  function roomServer(commands) {
    const add = (cmd, fields = {}) => void commands.push({ cmd, ...fields });
    return {
      turn: (seat) => add('turn', { seat }),
      timer: (seconds) => add('timer', { seconds }),
      roll: (sides, count = 1) => add('roll', { sides, count }),
      // Copies: what the rules change afterwards is not what they asked for.
      deck: (name, cards) => add('deck', { name, cards: cards.slice() }),
      deal: (name, seat, count) => add('deal', { name, seat, count }),
      flip: (name, count) => add('flip', { name, count }),
      clearTable: () => add('clearTable'),
      tell: (seat, data) => add('tell', { seat, data }),
      ask: (seats, seconds) => add('ask', { seats: seats.slice(), seconds }),
      finish: (result) => add('finish', { result }),
    };
  }
  function defaultStorage() {
    try {
      const storage = globalThis.localStorage;
      if (!storage) return null;
      const probe = '__tezcode_probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    } catch {
      // Blocked by privacy settings, sandbox, or quota.
      return null;
    }
  }
  function defaultPost() {
    const w = globalThis;
    const self = globalThis;
    if (!w.parent || w.parent === self) return null;
    // The game does not know the shell's origin; messages carry no secrets.
    return (message) => w.parent.postMessage(message, '*');
  }
  function defaultShell() {
    const w = globalThis;
    if (!w.parent || w.parent === globalThis) return null;
    return typeof w.addEventListener === 'function' ? w : null;
  }
  function defaultPointer() {
    return globalThis.document ?? null;
  }
  /** A launch parameter of the game URL (`search`, or the page's own); null when there is none. */
  function readLaunchParam(search, name) {
    try {
      const query = search === undefined ? globalThis.location?.search : search;
      return new URLSearchParams(query ?? '').get(name);
    } catch {
      return null;
    }
  }
  function createGameSdk(options = {}) {
    const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
    const storage = options.storage === undefined ? defaultStorage() : options.storage;
    const post = options.post === undefined ? defaultPost() : options.post;
    const shell = options.shell === undefined ? defaultShell() : options.shell;
    const pointer = options.pointer === undefined ? defaultPointer() : options.pointer;
    const languageParam = readLaunchParam(options.search, SDK_LANG_PARAM);
    const platformLanguage = SDK_LANGS.find((lang) => lang === languageParam) ?? null;
    // Names this SDK does not know (a newer site) are left out.
    const announced = readLaunchParam(options.search, SDK_FEATURES_PARAM)?.split(',') ?? [];
    const platformFeatures = SDK_FEATURES.filter((feature) => announced.includes(feature));
    let state = 'loading';
    let pausedByShell = false;
    /** The shell asked to pause and has not taken it back: a round started meanwhile waits too. */
    let shellAway = false;
    /** One per `autoPause`, run again at `start()`: a page already hidden fires no event. */
    const pageChecks = new Set();
    let cleared = false;
    /** What this instance last saw in its save slot; `undefined` until it reads or writes it. */
    let lastSeen;
    let disconnectShell = null;
    const roomActive =
      platformFeatures.includes('rooms') && readLaunchParam(options.search, SDK_ROOM_PARAM) === '1';
    let roomHandle = null;
    /** The callbacks of the game; only in a launch that is a room. */
    let roomGame = null;
    /** Counts `seconds` of the last view down: the server sends nothing for a running timer. */
    let countdown = null;
    const capabilities = { lifecycle: true, localProgress: storage !== null };
    function send(type, payload) {
      if (!post) return false;
      const message = { protocolVersion: SDK_PROTOCOL_VERSION, type, payload };
      const json = toJson(message);
      if (json === null || byteLength(json) > SDK_MAX_MESSAGE_BYTES) return false;
      try {
        post(message);
        return true;
      } catch {
        return false;
      }
    }
    /** Sends a game event. Returns false if the name/data are invalid or too large, or nobody listens. */
    function track(eventName, data = {}) {
      if (eventName.length > 64 || !EVENT_NAME.test(eventName)) return false;
      if (!isPlainObject(data)) return false;
      return send('GAME_EVENT', { eventName, data });
    }
    function move(from, to, eventName, data = {}) {
      if (!from.includes(state)) return false;
      const previous = state;
      state = to;
      track(eventName, data);
      options.onStateChange?.(to, previous);
      return true;
    }
    function shellMessageType(data) {
      if (!isPlainObject(data) || data.protocolVersion !== SDK_PROTOCOL_VERSION) return null;
      if (typeof data.type !== 'string' || !SHELL_TYPES.includes(data.type)) return null;
      return isPlainObject(data.payload) && Object.keys(data.payload).length === 0
        ? data.type
        : null;
    }
    /** A message to the room. A JSON copy: the site takes no object that appears twice. */
    function sendRoom(payload) {
      if (!post) return false;
      try {
        const json = JSON.stringify({
          protocolVersion: SDK_PROTOCOL_VERSION,
          type: 'ROOM',
          payload,
        });
        if (byteLength(json) > SDK_MAX_MESSAGE_BYTES) return false;
        post(JSON.parse(json));
        return true;
      } catch {
        return false;
      }
    }
    /** A callback of the game: its mistake is reported and breaks nothing here. */
    function call(callback) {
      try {
        callback();
      } catch (error) {
        warn('TezcodeSdk room:', error);
      }
    }
    function stopCountdown() {
      if (countdown !== null) clearInterval(countdown);
      countdown = null;
    }
    /** A view of the match: the SDK starts and ends the round itself. */
    function showView(view) {
      const game = roomGame;
      stopCountdown();
      const over = view.result !== null && view.result !== undefined;
      if (!over) start();
      call(() => game.render(view));
      if (over) gameOver();
      else if (typeof view.seconds === 'number' && view.seconds > 0) {
        let left = view.seconds;
        countdown = setInterval(() => {
          left -= 1;
          if (left <= 0) stopCountdown();
          call(() => game.render({ ...view, seconds: Math.max(0, left) }));
        }, 1000);
      }
    }
    /** The host's part: run the rules for one request of the server and answer it. */
    function runRules(request) {
      const { id } = request;
      if (typeof id !== 'number') return;
      const fail = (error) => {
        warn('TezcodeSdk room rules:', error);
        sendRoom({ kind: 'answer', id, error: error.slice(0, MAX_ROOM_ERROR) });
      };
      const commands = [];
      let next;
      try {
        const server = roomServer(commands);
        const game = roomGame;
        next =
          request.call === 'create'
            ? game.createGame(request.players, server)
            : game.applyAction(request.state, request.action, server);
      } catch (error) {
        return fail(String(error));
      }
      if (next === null) return void sendRoom({ kind: 'answer', id, refused: true });
      if (next === undefined) return fail('the rules returned no state');
      if (commands.length > MAX_ROOM_COMMANDS) return fail('more than 32 commands in one action');
      if (!sendRoom({ kind: 'answer', id, state: next, commands })) {
        fail('the state and commands are over 16 KiB or not plain JSON');
      }
    }
    /** What the room says. The sender has already been checked. */
    function onRoomMessage(payload) {
      const game = roomGame;
      if (!game) return;
      if (payload.kind === 'view' && isPlainObject(payload.view)) {
        showView(payload.view);
      } else if (payload.kind === 'rules' && isPlainObject(payload.request)) {
        runRules(payload.request);
      } else if (payload.kind === 'error' && typeof payload.code === 'string') {
        const { code, reason } = payload;
        if (typeof reason === 'string') warn(`TezcodeSdk room: ${code}: ${reason}`);
        call(() => game.onError?.(code));
      } else if (payload.kind === 'closed' && typeof payload.reason === 'string') {
        const { reason } = payload;
        stopCountdown();
        gameOver();
        call(() => game.onClosed?.(reason));
      }
    }
    function onShellMessage(event) {
      // The game cannot pin the shell's origin, so the sender must be exactly the parent window.
      if (!shell || event.source !== shell.parent) return;
      const { data } = event;
      if (
        isPlainObject(data) &&
        data.protocolVersion === SDK_PROTOCOL_VERSION &&
        data.type === 'SHELL_ROOM'
      ) {
        // Larger and deeper than other messages may be: the ROOM limits do not apply to it.
        if (isPlainObject(data.payload)) onRoomMessage(data.payload);
        return;
      }
      switch (shellMessageType(event.data)) {
        case 'SHELL_PAUSE':
          shellAway = true;
          pauseForShell();
          break;
        case 'SHELL_RESUME':
          shellAway = false;
          // Only undo a pause the shell caused; a pause the player or the game chose stays.
          if (pausedByShell) {
            pausedByShell = false;
            resume();
          }
          break;
        case 'SHELL_SAVE_REQUEST': {
          // A window left behind (minimized, another tab) must not undo what a newer one saved.
          if (savedElsewhere()) break;
          let result;
          try {
            result = options.onSaveRequest?.();
          } catch {
            result = { ok: false, reason: 'WRITE_FAILED' };
          }
          if (result)
            track('progress.save', result.ok ? { ok: true } : { ok: false, reason: result.reason });
          break;
        }
      }
    }
    /**
     * A message the shell posts while the player is leaving never arrives (the frame is gone before it
     * is delivered), so the game saves on its own `pagehide`. Not from a hidden tab: it was saved when
     * it was hidden, and writing its old state now could undo progress made since in another tab. Not
     * after `clearProgress()` either, or a "reset and reload" would bring the old progress back. Not
     * over a save made elsewhere (a second window of the game) since this instance last saw the slot.
     */
    function onPageHide() {
      if (cleared || shell?.document?.hidden || savedElsewhere()) return;
      try {
        options.onSaveRequest?.();
      } catch {
        // Nobody is left to tell.
      }
    }
    function savedElsewhere() {
      if (!storage || lastSeen === undefined) return false;
      try {
        return storage.getItem(storageKey) !== lastSeen;
      } catch {
        return false;
      }
    }
    /** Starts listening to the shell (done by `ready()`); returns a function that stops it. */
    function connectShell() {
      if (!shell) return () => {};
      if (disconnectShell) return disconnectShell;
      shell.addEventListener('message', onShellMessage);
      shell.addEventListener('pagehide', onPageHide);
      disconnectShell = () => {
        shell.removeEventListener('message', onShellMessage);
        shell.removeEventListener('pagehide', onPageHide);
        shellAway = false; // no SHELL_RESUME will be heard any more
        stopCountdown();
        disconnectShell = null;
      };
      return disconnectShell;
    }
    /** Announces the game to the shell. Call once, when the game can accept input. */
    function ready() {
      if (state !== 'loading') return false;
      const previous = state;
      state = 'ready';
      send('GAME_READY', {
        sdkVersion: SDK_VERSION,
        capabilities: capabilities.localProgress ? ['lifecycle', 'local-progress'] : ['lifecycle'],
      });
      options.onStateChange?.(state, previous);
      connectShell();
      if (roomGame) sendRoom({ kind: 'hello' });
      return true;
    }
    /**
     * The room of this launch (ADR-0022 §7). Call once, before `ready()`. Outside a room nothing is
     * called and every method returns false.
     */
    function room(game) {
      if (roomHandle) return roomHandle;
      if (roomActive) roomGame = game;
      const act = (payload) => roomGame !== null && state !== 'loading' && sendRoom(payload);
      roomHandle = {
        active: roomActive,
        move: (data) => data !== undefined && act({ kind: 'move', data }),
        playCard: (card) => act({ kind: 'play', card }),
        showCard: (card, seat) => act({ kind: 'show', card, seat }),
        choose: (value) => value !== undefined && act({ kind: 'choose', value }),
      };
      if (roomGame && state !== 'loading') {
        connectShell();
        sendRoom({ kind: 'hello' });
      }
      return roomHandle;
    }
    /**
     * Starts a round (from ready, or again after game over). A round started while the player is away
     * (a countdown or a load that ends in a hidden tab) is paused at once: `game.start`, then
     * `game.pause`.
     */
    const start = (data = {}) => {
      if (!move(['ready', 'over'], 'running', 'game.start', data)) return false;
      pageChecks.forEach((check) => check());
      if (shellAway) pauseForShell();
      return true;
    };
    const pause = () => move(['running'], 'paused', 'game.pause');
    const resume = () => {
      pausedByShell = false;
      return move(['paused'], 'running', 'game.resume');
    };
    function pauseForShell() {
      if (pause()) pausedByShell = true;
    }
    /**
     * Frees a captured cursor: the screen the site shows over a finished round cannot. The browser lets
     * a game take it again after its own release, so the next round captures it as before.
     */
    function releasePointer() {
      try {
        pointer?.exitPointerLock?.();
      } catch {
        // Esc still frees it.
      }
    }
    /**
     * Ends the round; `data` (e.g. `{ score }`) goes into the `game.over` event. A captured cursor is
     * freed first.
     */
    const gameOver = (data = {}) => {
      if (state !== 'running' && state !== 'paused') return false;
      releasePointer();
      return move(['running', 'paused'], 'over', 'game.over', data);
    };
    /**
     * Pauses when the page is hidden and resumes when it is visible again — but only a pause the SDK
     * made itself. That covers a page already hidden now or when a round starts. Returns a function
     * that removes the listener.
     */
    function autoPause(doc) {
      let pausedByPage = false;
      const listener = () => {
        if (doc.hidden) {
          if (pause()) pausedByPage = true;
        } else if (pausedByPage) {
          pausedByPage = false;
          resume();
        }
      };
      doc.addEventListener('visibilitychange', listener);
      pageChecks.add(listener);
      listener();
      return () => {
        pageChecks.delete(listener);
        doc.removeEventListener('visibilitychange', listener);
      };
    }
    /** Stores `data` (a plain JSON object) in the game origin's storage. Never throws. */
    function saveProgress(data, schemaVersion = 1) {
      if (!storage) return { ok: false, reason: 'NO_STORAGE' };
      if (!isPlainObject(data) || !Number.isInteger(schemaVersion) || schemaVersion < 1) {
        return { ok: false, reason: 'NOT_SERIALIZABLE' };
      }
      const json = toJson({ schemaVersion, data });
      if (json === null) return { ok: false, reason: 'NOT_SERIALIZABLE' };
      if (byteLength(json) > SDK_MAX_SAVE_BYTES) return { ok: false, reason: 'TOO_LARGE' };
      try {
        storage.setItem(storageKey, json);
        lastSeen = json;
        cleared = false;
        return { ok: true };
      } catch {
        return { ok: false, reason: 'WRITE_FAILED' };
      }
    }
    /** Reads and validates the save. Never throws; a bad save is reported, not returned. */
    function loadProgress(loadOptions = {}) {
      if (!storage) return { ok: false, reason: 'NO_STORAGE' };
      const expected = loadOptions.schemaVersion ?? 1;
      let raw;
      try {
        raw = storage.getItem(storageKey);
      } catch {
        return { ok: false, reason: 'NO_STORAGE' };
      }
      lastSeen = raw;
      if (raw === null) return { ok: false, reason: 'EMPTY' };
      if (byteLength(raw) > SDK_MAX_SAVE_BYTES) return { ok: false, reason: 'CORRUPT' };
      let saved;
      try {
        saved = JSON.parse(raw);
      } catch {
        return { ok: false, reason: 'CORRUPT' };
      }
      if (
        !isPlainObject(saved) ||
        !Number.isInteger(saved.schemaVersion) ||
        saved.schemaVersion < 1 ||
        !isPlainObject(saved.data)
      ) {
        return { ok: false, reason: 'CORRUPT' };
      }
      const version = saved.schemaVersion;
      if (version > expected) return { ok: false, reason: 'NEWER_VERSION' };
      if (version === expected) return { ok: true, schemaVersion: version, data: saved.data };
      if (!loadOptions.migrate) return { ok: false, reason: 'OUTDATED' };
      try {
        const migrated = loadOptions.migrate(saved.data, version);
        if (!isPlainObject(migrated)) return { ok: false, reason: 'CORRUPT' };
        return { ok: true, schemaVersion: expected, data: migrated };
      } catch {
        return { ok: false, reason: 'CORRUPT' };
      }
    }
    /** Removes the save. Returns false if there is no storage or removal failed. */
    function clearProgress() {
      if (!storage) return false;
      try {
        storage.removeItem(storageKey);
        lastSeen = null;
        cleared = true;
        return true;
      } catch {
        return false;
      }
    }
    return {
      version: SDK_VERSION,
      capabilities,
      /**
       * Language chosen on the platform, known before the first screen. null when the game is opened
       * on its own or by an older shell: keep your own choice (saved, then browser) then.
       */
      platformLanguage,
      /**
       * What the site can do for a game, known before the first screen. Empty on an older site or
       * outside the platform: treat what is not listed as unavailable.
       */
      platformFeatures,
      state: () => state,
      room,
      ready,
      start,
      pause,
      resume,
      gameOver,
      autoPause,
      connectShell,
      track,
      saveProgress,
      loadProgress,
      clearProgress,
    };
  }

  global.TezcodeSdk = {
    SDK_VERSION,
    SDK_PROTOCOL_VERSION,
    SDK_MAX_MESSAGE_BYTES,
    SDK_MAX_SAVE_BYTES,
    SDK_LANG_PARAM,
    SDK_LANGS,
    SDK_FEATURES_PARAM,
    SDK_FEATURES,
    SDK_ROOM_PARAM,
    createGameSdk,
  };
})(globalThis);
