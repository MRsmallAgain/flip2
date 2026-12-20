// Profile resolver for the Flip2 manager.
// Fetches ../profiles.json (wizard/profiles.json, byte-identical to
// pipeline/deploy/profiles.json). Managed extends base by concatenation.
// Secure stays visible and is not selectable.
//
// catalogIds() is the only list Apply and the download gate should use.
// neutron is never an Apply id.

var COMPONENT_META = {
  navoverlay: { label: 'Nav overlay', kind: 'module', moduleId: 'flip2_nav_overlay' },
  keypad: { label: 'Keypad backspace', kind: 'module', moduleId: 'flip2_keypad_backspace' },
  flip2burn_mouse: { label: 'flip2burnMouse', kind: 'module', moduleId: 'flip2burnMouse' },
  tagdrawer: { label: 'Tag Drawer', kind: 'module', moduleId: 'flip2_pixel_tag_drawer' },
  launcher_overlay: { label: 'Launcher overlay', kind: 'module', moduleId: 'flip2_launcher_overlay' },
  launcher4: {
    label: 'Launcher4',
    kind: 'apk',
    packageName: 'com.tim.flip2.launcher4',
    extraConfirm: 'Removing Launcher4 makes Home fall back to the stock launcher.'
  },
  ime: {
    label: 'Null Keyboard',
    kind: 'apk',
    packageName: 'com.tim.flip2.nullkeyboard',
    extraConfirm: 'Removing Null Keyboard makes the keyboard fall back to the stock input method.'
  },
  forkgram: { label: 'Forkgram', kind: 'apk', packageName: 'org.forkgram.classic' },
  fluffychat: { label: 'FluffyChat', kind: 'apk', packageName: 'chat.fluffy.fluffychat' },
  materialfiles: { label: 'Material Files', kind: 'apk', packageName: 'me.zhanghai.android.files' },
  intertune: { label: 'Intertune', kind: 'apk', packageName: 'dev.skye.intertune' },
  bouncy: { label: 'Bouncy', kind: 'apk', packageName: 'com.dozingcatsoftware.bouncy' },
  astro_loop: { label: 'Astro Loop', kind: 'apk', packageName: 'com.astroloop.game' },
  scummvm: { label: 'ScummVM', kind: 'apk', packageName: 'org.scummvm.scummvm' },
  shattered_pd: { label: 'Shattered PD', kind: 'apk', packageName: 'com.shatteredpixel.shatteredpixeldungeon' },
  appshelf: { label: 'AppShelf', kind: 'apk', packageName: 'io.github.xtratter.appshelf' },
  fdroid_basic: { label: 'F-Droid Basic', kind: 'apk', packageName: 'org.fdroid.basic' },
  newpipe: { label: 'NewPipe', kind: 'apk', packageName: 'org.schabi.newpipe' },
  vlc: { label: 'VLC', kind: 'apk', packageName: 'org.videolan.vlc' },
  home_keys: { label: 'Home keys', kind: 'settings' },
  display: { label: 'Display 321\u00d7428', kind: 'settings' },
  wallpaper: { label: 'Wallpaper', kind: 'settings' },
  'sherpa-en': { label: 'Sherpa STT (EN)', kind: 'settings' },
  'sherpa-uk': { label: 'Sherpa STT (UK)', kind: 'settings' },
  headwind: { label: 'Headwind MDM', kind: 'apk', packageName: 'com.hmdm.launcher' },
  where: { label: 'Where', kind: 'apk', packageName: 'net.af0.where' }
};

// Component id -> catalog file ids. installer-full covers every component that
// lives in that zip (modules, launcher4, Null Keyboard, and the settings).
var CATALOG_FOR = {
  navoverlay: ['installer-full'],
  keypad: ['installer-full'],
  flip2burn_mouse: ['installer-full'],
  launcher_overlay: ['installer-full'],
  launcher4: ['installer-full'],
  ime: ['installer-full'],
  home_keys: ['installer-full'],
  display: ['installer-full'],
  wallpaper: ['installer-full'],
  tagdrawer: ['tagdrawer'],
  forkgram: ['forkgram'],
  fluffychat: ['fluffychat'],
  materialfiles: ['materialfiles'],
  intertune: ['intertune'],
  bouncy: ['bouncy'],
  astro_loop: ['astro-loop'],
  scummvm: ['scummvm'],
  shattered_pd: ['shattered-pd'],
  appshelf: ['appshelf'],
  fdroid_basic: ['fdroid-basic'],
  newpipe: ['newpipe'],
  vlc: ['vlc'],
  'sherpa-en': ['sherpa-en'],
  'sherpa-uk': ['sherpa-uk'],
  headwind: ['headwind-launcher'],
  where: ['where-app']
};

var PROFILES = {
  data: null,
  selectedId: 'base',
  // Arcade experimental: user must check the acceptance box before Start setup.
  arcadeAccepted: false,
  // flagId -> true when the user checked it. Defaults come from profiles.json.
  flagState: {},
  // componentId -> false when user unchecked an optional bundled row (default on).
  componentInclude: {},
  // Confirmed from the pinned 15400 APK. The Companion handler ignores any
  // other component the page might send and uses this same string.
  deviceOwnerComponent: 'com.hmdm.launcher/.AdminReceiver',
  _listeners: [],

  onChange: function (fn) {
    this._listeners.push(fn);
  },

  load: function () {
    return fetch('../profiles.json').then(function (r) {
      if (!r.ok) throw new Error('profiles.json HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || !data.profiles || !data.profiles.length) {
        throw new Error('profiles.json has no profiles');
      }
      PROFILES.data = data;
      var base = PROFILES.byId('base');
      if (!base || !base.components || !base.components.length) {
        throw new Error('profiles.json has no base components');
      }
      if (PROFILES.byId('base').enabled === false) {
        throw new Error('base profile is disabled');
      }
      PROFILES.selectedId = 'base';
      PROFILES.initFlags();
      PROFILES.initComponentInclude('base');
      return data;
    });
  },

  initFlags: function () {
    var list = this.list();
    var i, j, flags, f;
    for (i = 0; i < list.length; i++) {
      flags = list[i].flags || [];
      for (j = 0; j < flags.length; j++) {
        f = flags[j];
        if (!f || !f.id) continue;
        if (!Object.prototype.hasOwnProperty.call(this.flagState, f.id)) {
          this.flagState[f.id] = f.default !== false;
        }
      }
    }
  },

  setFlag: function (flagId, on) {
    this.flagState[flagId] = !!on;
    for (var i = 0; i < this._listeners.length; i++) this._listeners[i](this.selectedId);
  },

  isComponentIncluded: function (componentId) {
    return this.componentInclude[componentId] !== false;
  },

  setComponentInclude: function (componentId, on) {
    this.componentInclude[componentId] = !!on;
    for (var i = 0; i < this._listeners.length; i++) this._listeners[i](this.selectedId);
  },

  componentDefaultInclude: function (componentId) {
    var defs = this.data && this.data.componentDefaults;
    if (defs && Object.prototype.hasOwnProperty.call(defs, componentId)) {
      return defs[componentId] !== false;
    }
    return true;
  },

  initComponentInclude: function (id) {
    var comps = this.profileComponentIds(id || this.selectedId);
    var i;
    for (i = 0; i < comps.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(this.componentInclude, comps[i])) {
        this.componentInclude[comps[i]] = this.componentDefaultInclude(comps[i]);
      }
    }
  },

  list: function () {
    return (this.data && this.data.profiles) || [];
  },

  byId: function (id) {
    var list = this.list();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  },

  select: function (id) {
    var p = this.byId(id);
    if (!p) throw new Error('unknown profile: ' + id);
    if (p.enabled === false) throw new Error('profile is not selectable: ' + id);
    this.selectedId = id;
    if (id !== 'arcade') this.arcadeAccepted = false;
    this.initComponentInclude(id);
    if (id === 'messaging') this.setComponentInclude('fluffychat', true);
    for (var i = 0; i < this._listeners.length; i++) this._listeners[i](id);
    return id;
  },

  selected: function () {
    return this.byId(this.selectedId);
  },

  needsArcadeAcceptance: function () {
    return this.selectedId === 'arcade' && !!(this.byId('arcade') && this.byId('arcade').experimental);
  },

  startSetupAllowed: function () {
    if (!this.needsArcadeAcceptance()) return true;
    return this.arcadeAccepted === true;
  },

  setArcadeAccepted: function (on) {
    this.arcadeAccepted = !!on;
    for (var i = 0; i < this._listeners.length; i++) this._listeners[i](this.selectedId);
  },

  // Profile template list (no user toggles). Managed is base + adds.
  profileComponentIds: function (id) {
    var p = this.byId(id || this.selectedId);
    if (!p) throw new Error('unknown profile: ' + (id || this.selectedId));
    if (p.components) return p.components.slice();
    if (p.extends) {
      var base = this.profileComponentIds(p.extends);
      var adds = p.adds || [];
      for (var i = 0; i < adds.length; i++) {
        if (base.indexOf(adds[i]) < 0) base.push(adds[i]);
      }
      return base;
    }
    return [];
  },

  // Included components for Apply / profile.list (respects bundled-app toggles).
  componentIds: function (id) {
    var comps = this.profileComponentIds(id || this.selectedId);
    var out = [];
    var i;
    for (i = 0; i < comps.length; i++) {
      if (this.isComponentIncluded(comps[i])) out.push(comps[i]);
    }
    return out;
  },

  // Catalog ids the download gate and Apply must have verified.
  // neutron is intentionally absent.
  catalogIds: function (id) {
    var pid = id || this.selectedId;
    var comps = this.componentIds(pid);
    var installerCat = pid === 'slim' ? 'installer-slim' : 'installer-full';
    var out = [];
    for (var i = 0; i < comps.length; i++) {
      var mapped = CATALOG_FOR[comps[i]];
      if (!mapped) throw new Error('no catalog mapping for component: ' + comps[i]);
      for (var j = 0; j < mapped.length; j++) {
        var cat = mapped[j];
        if (cat === 'neutron') continue;
        if (cat === 'installer-full') cat = installerCat;
        if (out.indexOf(cat) < 0) out.push(cat);
      }
    }
    return out;
  },

  // Managed flags are not components. A checked flag writes the block id;
  // an unchecked flag writes the matching enable id so the next Apply undoes it.
  flagLines: function (id) {
    var p = this.byId(id || this.selectedId);
    var flags = (p && p.flags) || [];
    var lines = [];
    var i, f, on;
    for (i = 0; i < flags.length; i++) {
      f = flags[i];
      if (!f || !f.id) continue;
      on = this.flagState[f.id] !== false;
      if (f.id === 'block_camera') lines.push(on ? 'block_camera' : 'enable_camera');
      else if (f.id === 'block_browser') lines.push(on ? 'block_browser' : 'enable_browser');
    }
    return lines;
  },

  // One component id per line, then any managed flags, trailing newline.
  profileText: function (id) {
    return this.componentIds(id).concat(this.flagLines(id)).join('\n') + '\n';
  },

  rows: function (id) {
    var comps = this.profileComponentIds(id);
    var out = [];
    for (var i = 0; i < comps.length; i++) {
      var meta = COMPONENT_META[comps[i]];
      if (!meta) throw new Error('no row for component: ' + comps[i]);
      var row = { id: comps[i] };
      for (var k in meta) {
        if (Object.prototype.hasOwnProperty.call(meta, k)) row[k] = meta[k];
      }
      out.push(row);
    }
    return out;
  }
};
