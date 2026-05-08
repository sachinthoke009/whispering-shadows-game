/* ════════════════════════════════════════════════════════════
   WHISPERING SHADOWS — Character Stage & Interactive Systems v1
   Animated Sprites • Lip-sync • Expressions • Camera • QTE
   Inventory • Relationships • Hotspots • Interactive Features
   ════════════════════════════════════════════════════════════ */

// ═══════ CHARACTER STAGE STATE ═══════
const CHAR_STAGE = {
  characters: {},       // { id: { element, position, expression, speaking, blinkTimer } }
  activeCharIds: [],    // ordered list of character IDs on stage
  blinkIntervals: {},
  lipSyncInterval: null,
  inventory: [],        // [{ id, name, icon, desc }]
  inventoryVisible: false,
  relationships: {},    // { charId: { name, affinity: -100..100, status, portrait } }
  relationshipsVisible: false,
  qteActive: false,
  qteTimer: null,
  qteCallback: null,
  hotspots: [],
};

// ═══════ CHARACTER DEFINITION MAP ═══════
// Extended info about characters for tooltips, relationships
const CHARACTER_INFO = {
  // Ravencroft
  elias:      { name: 'Elias Blackwood', role: 'The Heir', color: 'c-gold' },
  victor:     { name: 'Victor', role: 'The Caretaker', color: 'c-teal' },
  grandfather:{ name: 'Lord Blackwood', role: 'The Anchor', color: 'c-amber' },
  eleanor:    { name: 'Eleanor Blackwood', role: 'The Mother', color: 'c-purple' },
  aldric:     { name: 'Aldric Blackwood', role: 'First Anchor', color: 'c-red' },
  the_entity: { name: 'The Entity', role: 'Ancient Horror', color: 'c-red' },
  // Neon Requiem
  kai:        { name: 'Kai Chen', role: 'Street Runner', color: 'c-cyan' },
  kira:       { name: 'Kira', role: 'Rebel', color: 'c-pink' },
  ghost:      { name: 'Ghost', role: 'Digital Phantom', color: 'c-purple' },
  voss:       { name: 'Commander Voss', role: 'Authority', color: 'c-amber' },
  aria:       { name: 'Aria', role: 'AI Companion', color: 'c-teal' },
  raven:      { name: 'Raven', role: 'Informant', color: 'c-red' },
  chen:       { name: 'Chen', role: 'The Mechanic', color: 'c-gold' },
  ghost_ceo:  { name: 'Digital Ghost CEO', role: 'Phantom Executive', color: 'c-purple' },
  // Crimson Tide
  mira:       { name: 'Mira Vale', role: 'Investigator', color: 'c-gold' },
  captain:    { name: 'Captain Sterling', role: 'Ship Captain', color: 'c-teal' },
  elena:      { name: 'Elena', role: 'Mysterious Passenger', color: 'c-purple' },
  detective:  { name: 'Detective Frost', role: 'Lead Detective', color: 'c-amber' },
  the_confessor:{ name: 'The Confessor', role: 'Unknown', color: 'c-red' },
  // Echoes
  ora:        { name: 'ORA', role: 'Ship AI', color: 'c-cyan' },
  zara:       { name: 'Dr. Zara Chen', role: 'Xenobiologist', color: 'c-purple' },
  vance:      { name: 'Captain Vance', role: 'Ship Captain', color: 'c-amber' },
  captain_voss:{ name: 'Captain Voss', role: 'Fleet Commander', color: 'c-amber' },
  // Clockwork
  gear:       { name: 'Gear', role: 'Mechanic Rebel', color: 'c-amber' },
  lyra:       { name: 'Lyra', role: 'Timekeeper', color: 'c-purple' },
  chancellor: { name: 'The Chancellor', role: 'Ruler', color: 'c-red' },
  // Realm
  kael:       { name: 'Kael', role: 'Knight-Errant', color: 'c-emerald' },
  aelindra:   { name: 'Queen Aelindra', role: 'Sunken Queen', color: 'c-purple' },
  queen_aelindra:{ name: 'Queen Aelindra', role: 'Sunken Queen', color: 'c-purple' },
  thalion:    { name: 'King Thalion', role: 'Shadow King', color: 'c-red' },
  king_thalion:{ name: 'King Thalion', role: 'Shadow King', color: 'c-red' },
  // Fractured
  elias_f:    { name: 'Dr. Elias', role: 'Patient Zero', color: 'c-pink' },
  lena:       { name: 'Lena', role: 'The Guide', color: 'c-teal' },
  thorne:     { name: 'Dr. Thorne', role: 'Psychiatrist', color: 'c-amber' },
  the_child:  { name: 'The Child', role: 'Memory Fragment', color: 'c-purple' },
  soldier:    { name: 'The Soldier', role: 'Protector', color: 'c-red' },
  librarian:  { name: 'The Librarian', role: 'Knowledge Keeper', color: 'c-gold' },
  judge:      { name: 'The Judge', role: 'Moral Authority', color: 'c-amber' },
  sarah:      { name: 'Sarah', role: 'Lost Memory', color: 'c-pink' },
  sarah_ghost:{ name: 'Sarah (Ghost)', role: 'Lingering Spirit', color: 'c-purple' },
};

// ═══════ CHARACTER SPRITE MANAGEMENT ═══════

function getCharacterPortrait(charId) {
  // Use PORTRAIT_MAP from engine.js
  const filename = typeof PORTRAIT_MAP !== 'undefined' ? PORTRAIT_MAP[charId] : null;
  if (!filename) return null;
  return '../../Assets/images/portraits/' + filename;
}

function createCharacterSprite(charId, position = 'center', expression = 'neutral', enter = 'fade') {
  const stage = document.getElementById('character-stage');
  if (!stage) return null;

  // Don't duplicate
  if (CHAR_STAGE.characters[charId]) {
    updateCharacter(charId, { position, expression });
    return CHAR_STAGE.characters[charId].element;
  }

  const portraitSrc = getCharacterPortrait(charId);
  if (!portraitSrc) return null;

  const info = CHARACTER_INFO[charId] || { name: formatSpeaker(charId), role: 'Character' };

  const sprite = document.createElement('div');
  sprite.className = `character-sprite char-${position} expr-${expression} breathing`;
  sprite.dataset.charId = charId;
  sprite.id = `char-sprite-${charId}`;

  // Add enter animation
  if (enter) {
    sprite.classList.add(`char-enter-${enter}`);
    setTimeout(() => sprite.classList.remove(`char-enter-${enter}`), 900);
  }

  sprite.innerHTML = `
    <img src="${portraitSrc}" alt="${info.name}" 
         onerror="this.parentElement.remove()">
    <div class="blink-overlay"></div>
    <div class="lipsync-overlay"></div>
    <div class="char-tooltip">
      <span class="char-tooltip-name">${info.name}</span>
      <span class="char-tooltip-role">${info.role}</span>
    </div>
  `;

  // Click handler — show character info
  sprite.addEventListener('click', (e) => {
    e.stopPropagation();
    onCharacterClick(charId);
  });

  stage.appendChild(sprite);

  // Store reference
  CHAR_STAGE.characters[charId] = {
    element: sprite,
    position,
    expression,
    speaking: false,
    blinkTimer: null
  };
  if (!CHAR_STAGE.activeCharIds.includes(charId)) {
    CHAR_STAGE.activeCharIds.push(charId);
  }

  // Start blinking
  startBlinking(charId);

  // Init relationship if not exists
  if (!CHAR_STAGE.relationships[charId]) {
    CHAR_STAGE.relationships[charId] = {
      name: info.name,
      affinity: 0,
      status: 'Stranger',
      portrait: portraitSrc,
      role: info.role
    };
  }

  return sprite;
}

function updateCharacter(charId, updates) {
  const charData = CHAR_STAGE.characters[charId];
  if (!charData) return;
  const el = charData.element;

  if (updates.position && updates.position !== charData.position) {
    el.classList.remove(`char-${charData.position}`);
    el.classList.add(`char-${updates.position}`);
    charData.position = updates.position;
  }

  if (updates.expression && updates.expression !== charData.expression) {
    el.classList.remove(`expr-${charData.expression}`);
    el.classList.add(`expr-${updates.expression}`);
    charData.expression = updates.expression;
  }
}

function removeCharacter(charId, exitAnim = 'char-exit') {
  const charData = CHAR_STAGE.characters[charId];
  if (!charData) return;

  const el = charData.element;
  el.classList.add(exitAnim);
  stopBlinking(charId);

  setTimeout(() => {
    el.remove();
    delete CHAR_STAGE.characters[charId];
    CHAR_STAGE.activeCharIds = CHAR_STAGE.activeCharIds.filter(id => id !== charId);
  }, 600);
}

function clearCharacterStage() {
  const stage = document.getElementById('character-stage');
  if (stage) stage.innerHTML = '';
  Object.keys(CHAR_STAGE.characters).forEach(id => stopBlinking(id));
  CHAR_STAGE.characters = {};
  CHAR_STAGE.activeCharIds = [];
  stopLipSync();
}

// ═══════ BLINKING SYSTEM ═══════

function startBlinking(charId) {
  stopBlinking(charId);
  const doBlink = () => {
    const charData = CHAR_STAGE.characters[charId];
    if (!charData) return;
    charData.element.classList.add('blinking');
    setTimeout(() => {
      if (CHAR_STAGE.characters[charId]) {
        charData.element.classList.remove('blinking');
      }
    }, 150);
    // Random interval 2-6 seconds
    CHAR_STAGE.blinkIntervals[charId] = setTimeout(doBlink, 2000 + Math.random() * 4000);
  };
  CHAR_STAGE.blinkIntervals[charId] = setTimeout(doBlink, 1000 + Math.random() * 3000);
}

function stopBlinking(charId) {
  if (CHAR_STAGE.blinkIntervals[charId]) {
    clearTimeout(CHAR_STAGE.blinkIntervals[charId]);
    delete CHAR_STAGE.blinkIntervals[charId];
  }
  const charData = CHAR_STAGE.characters[charId];
  if (charData) charData.element.classList.remove('blinking');
}

// ═══════ LIP-SYNC SYSTEM ═══════

function startLipSync(charId) {
  stopLipSync();
  const charData = CHAR_STAGE.characters[charId];
  if (!charData) return;

  charData.speaking = true;
  charData.element.classList.add('speaking');

  // Pulse the lip-sync at random intervals for natural feel
  let lipState = false;
  CHAR_STAGE.lipSyncInterval = setInterval(() => {
    if (!CHAR_STAGE.characters[charId]) { stopLipSync(); return; }
    lipState = !lipState;
    if (lipState) {
      charData.element.classList.add('speaking');
    } else {
      charData.element.classList.remove('speaking');
    }
  }, 60 + Math.random() * 80);
}

function stopLipSync() {
  if (CHAR_STAGE.lipSyncInterval) {
    clearInterval(CHAR_STAGE.lipSyncInterval);
    CHAR_STAGE.lipSyncInterval = null;
  }
  // Remove speaking from all
  Object.values(CHAR_STAGE.characters).forEach(c => {
    c.speaking = false;
    c.element.classList.remove('speaking');
  });
}

// ═══════ SPEAKER SPOTLIGHT ═══════

function spotlightSpeaker(speakerId) {
  Object.entries(CHAR_STAGE.characters).forEach(([id, charData]) => {
    if (id === speakerId) {
      charData.element.classList.remove('char-dimmed');
      charData.element.classList.add('char-speaking');
    } else {
      charData.element.classList.add('char-dimmed');
      charData.element.classList.remove('char-speaking');
    }
  });
}

function clearSpotlight() {
  Object.values(CHAR_STAGE.characters).forEach(charData => {
    charData.element.classList.remove('char-dimmed', 'char-speaking');
  });
}

// ═══════ CHARACTER CLICK HANDLER ═══════

function onCharacterClick(charId) {
  const info = CHARACTER_INFO[charId] || { name: formatSpeaker(charId), role: 'Character' };
  const rel = CHAR_STAGE.relationships[charId];
  const affinity = rel ? rel.affinity : 0;
  const status = rel ? rel.status : 'Unknown';

  // Show a toast with character info
  if (typeof toast === 'function') {
    toast(`${info.name} — ${info.role} (${status})`);
  }
}

// ═══════ PROCESS NODE CHARACTERS ═══════

function processNodeCharacters(node) {
  // Handle characters array — set up / refresh all characters for this node
  if (node.characters && Array.isArray(node.characters)) {
    // Track which chars should be on stage
    const nodeCharIds = node.characters.map(c => c.id);

    // Remove characters not in this node
    CHAR_STAGE.activeCharIds.forEach(id => {
      if (!nodeCharIds.includes(id)) {
        removeCharacter(id);
      }
    });

    // Add/update characters
    node.characters.forEach(charDef => {
      if (CHAR_STAGE.characters[charDef.id]) {
        updateCharacter(charDef.id, {
          position: charDef.position,
          expression: charDef.expression
        });
      } else {
        createCharacterSprite(
          charDef.id,
          charDef.position || 'center',
          charDef.expression || 'neutral',
          charDef.enter || 'fade'
        );
      }
    });
  }

  // Handle single character update
  if (node.charUpdate) {
    const upd = node.charUpdate;
    if (CHAR_STAGE.characters[upd.id]) {
      updateCharacter(upd.id, upd);
    } else {
      createCharacterSprite(upd.id, upd.position || 'center', upd.expression || 'neutral', upd.enter || 'fade');
    }
  }

  // Handle character exit
  if (node.charExit) {
    const exitIds = Array.isArray(node.charExit) ? node.charExit : [node.charExit];
    exitIds.forEach(id => removeCharacter(id));
  }

  // Handle character add (single quick add)
  if (node.charAdd) {
    const add = node.charAdd;
    createCharacterSprite(add.id, add.position || 'center', add.expression || 'neutral', add.enter || 'slide-left');
  }

  // Spotlight the speaker
  const isAbstract = !node.speaker || ['narrator', 'inner', 'third', 'dramatic', 'whispers', 'reflection'].includes(node.speaker);
  if (!isAbstract && CHAR_STAGE.characters[node.speaker]) {
    spotlightSpeaker(node.speaker);
    // Start lip-sync if we have this character on stage
    startLipSync(node.speaker);
  } else {
    clearSpotlight();
  }

  // Handle auto-show speaker as character (if portrait exists and not on stage)
  if (!isAbstract && !CHAR_STAGE.characters[node.speaker] && !node.characters && !node.charAdd) {
    const portrait = getCharacterPortrait(node.speaker);
    if (portrait) {
      // Auto-add speaker to center if they have a portrait
      createCharacterSprite(node.speaker, 'center', 'neutral', 'fade');
      spotlightSpeaker(node.speaker);
      startLipSync(node.speaker);
    }
  }

  // Handle hotspots
  if (node.hotspots) {
    renderHotspots(node.hotspots);
  } else {
    clearHotspots();
  }

  // Handle camera
  if (node.camera) {
    setCamera(node.camera);
  }

  // Handle inventory pickup
  if (node.pickup) {
    addInventoryItem(node.pickup);
  }

  // Handle relationship changes
  if (node.relationship) {
    updateRelationship(node.relationship.id, node.relationship.change, node.relationship.status);
  }

  // Handle QTE
  if (node.qte) {
    triggerQTE(node.qte);
  }
}

// ═══════ CAMERA SYSTEM ═══════

function setCamera(config) {
  const game = document.getElementById('game-screen');
  if (!game) return;

  if (config.zoom !== undefined) {
    game.style.setProperty('--cam-zoom', config.zoom);
  }
  if (config.panX !== undefined) {
    game.style.setProperty('--cam-pan-x', config.panX + 'px');
  }
  if (config.panY !== undefined) {
    game.style.setProperty('--cam-pan-y', config.panY + 'px');
  }
  if (config.rotate !== undefined) {
    game.style.setProperty('--cam-rotate', config.rotate + 'deg');
  }

  // Vignette intensity
  game.classList.remove('vignette-heavy', 'vignette-light');
  if (config.vignette === 'heavy') game.classList.add('vignette-heavy');
  if (config.vignette === 'light') game.classList.add('vignette-light');

  // DOF
  if (config.dof) {
    game.classList.add('dof-active');
  } else if (config.dof === false) {
    game.classList.remove('dof-active');
  }
}

function resetCamera() {
  const game = document.getElementById('game-screen');
  if (!game) return;
  game.style.setProperty('--cam-zoom', '1');
  game.style.setProperty('--cam-pan-x', '0px');
  game.style.setProperty('--cam-pan-y', '0px');
  game.style.setProperty('--cam-rotate', '0deg');
  game.classList.remove('vignette-heavy', 'vignette-light', 'dof-active');
}

// ═══════ HOTSPOT SYSTEM ═══════

function renderHotspots(hotspots) {
  clearHotspots();
  const layer = document.getElementById('hotspot-layer');
  if (!layer) return;

  hotspots.forEach((hs, i) => {
    const el = document.createElement('div');
    el.className = 'hotspot';
    el.style.left = hs.x + '%';
    el.style.top = hs.y + '%';
    el.innerHTML = `
      <div class="hotspot-icon">${hs.icon || '🔍'}</div>
      <div class="hotspot-label">${hs.label || 'Examine'}</div>
    `;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (hs.action === 'dialogue' && hs.text) {
        if (typeof toast === 'function') toast(hs.text);
      } else if (hs.action === 'pickup' && hs.item) {
        addInventoryItem(hs.item);
        el.remove();
      } else if (hs.action === 'goto' && hs.next) {
        if (typeof showNode === 'function') showNode(hs.next);
      } else if (hs.text) {
        if (typeof toast === 'function') toast(hs.text);
      }
    });
    layer.appendChild(el);
  });

  CHAR_STAGE.hotspots = hotspots;
}

function clearHotspots() {
  const layer = document.getElementById('hotspot-layer');
  if (layer) layer.innerHTML = '';
  CHAR_STAGE.hotspots = [];
}

// ═══════ INVENTORY SYSTEM ═══════

function addInventoryItem(item) {
  if (!item || !item.id) return;
  // Don't duplicate
  if (CHAR_STAGE.inventory.find(i => i.id === item.id)) return;

  CHAR_STAGE.inventory.push(item);
  renderInventory();

  if (typeof toast === 'function') {
    toast(`📦 Picked up: ${item.name || item.id}`);
  }
}

function removeInventoryItem(itemId) {
  CHAR_STAGE.inventory = CHAR_STAGE.inventory.filter(i => i.id !== itemId);
  renderInventory();
}

function hasInventoryItem(itemId) {
  return CHAR_STAGE.inventory.some(i => i.id === itemId);
}

function renderInventory() {
  const bar = document.getElementById('inventory-bar');
  if (!bar) return;

  if (CHAR_STAGE.inventory.length === 0) {
    bar.classList.remove('active');
    bar.innerHTML = '';
    return;
  }

  bar.classList.add('active');
  bar.innerHTML = CHAR_STAGE.inventory.map(item => `
    <div class="inventory-slot has-item" title="${item.name || item.id}: ${item.desc || ''}" onclick="onInventoryClick('${item.id}')">
      ${item.icon || '📦'}
    </div>
  `).join('');
}

function toggleInventory() {
  const bar = document.getElementById('inventory-bar');
  if (!bar) return;
  if (CHAR_STAGE.inventory.length === 0) {
    if (typeof toast === 'function') toast('No items in inventory yet.');
    return;
  }
  CHAR_STAGE.inventoryVisible = !CHAR_STAGE.inventoryVisible;
  bar.classList.toggle('active', CHAR_STAGE.inventoryVisible);
}

function onInventoryClick(itemId) {
  const item = CHAR_STAGE.inventory.find(i => i.id === itemId);
  if (item && typeof toast === 'function') {
    toast(`${item.icon || '📦'} ${item.name}: ${item.desc || 'An interesting item.'}`);
  }
}

// ═══════ RELATIONSHIP SYSTEM ═══════

function updateRelationship(charId, change, status) {
  if (!CHAR_STAGE.relationships[charId]) {
    const info = CHARACTER_INFO[charId] || { name: formatSpeaker(charId), role: 'Character' };
    const portrait = getCharacterPortrait(charId);
    CHAR_STAGE.relationships[charId] = {
      name: info.name,
      affinity: 0,
      status: 'Stranger',
      portrait: portrait,
      role: info.role
    };
  }

  const rel = CHAR_STAGE.relationships[charId];
  if (change) {
    rel.affinity = Math.max(-100, Math.min(100, rel.affinity + change));
    // Auto-set status based on affinity
    if (!status) {
      if (rel.affinity >= 60) status = 'Trusted Ally';
      else if (rel.affinity >= 30) status = 'Friendly';
      else if (rel.affinity >= 10) status = 'Acquaintance';
      else if (rel.affinity >= -10) status = 'Stranger';
      else if (rel.affinity >= -30) status = 'Suspicious';
      else if (rel.affinity >= -60) status = 'Hostile';
      else status = 'Enemy';
    }
  }
  if (status) rel.status = status;

  // Show toast
  if (change && typeof toast === 'function') {
    const icon = change > 0 ? '💚' : '💔';
    toast(`${icon} ${rel.name}: ${change > 0 ? '+' : ''}${change} affinity`);
  }

  renderRelationships();
}

function renderRelationships() {
  const list = document.getElementById('relationship-list');
  if (!list) return;

  const entries = Object.entries(CHAR_STAGE.relationships)
    .filter(([_, rel]) => rel.affinity !== 0 || rel.status !== 'Stranger');

  if (entries.length === 0) {
    list.innerHTML = '<div style="font-family:var(--ff-u);font-size:.7rem;color:var(--txt3);padding:.5rem">No relationships formed yet.</div>';
    return;
  }

  list.innerHTML = entries.map(([id, rel]) => {
    const pct = ((rel.affinity + 100) / 200) * 100;
    const barClass = rel.affinity >= 0 ? 'rel-positive' : 'rel-negative';
    return `
      <div class="rel-card">
        ${rel.portrait ? `<img class="rel-avatar" src="${rel.portrait}" alt="${rel.name}" onerror="this.style.display='none'">` : '<div class="rel-avatar" style="background:var(--bg3);display:flex;align-items:center;justify-content:center;font-size:.8rem">👤</div>'}
        <div class="rel-info">
          <div class="rel-name">${rel.name}</div>
          <div class="rel-status">${rel.status} (${rel.affinity > 0 ? '+' : ''}${rel.affinity})</div>
          <div class="rel-bar"><span class="${barClass}" style="width:${pct}%"></span></div>
        </div>
      </div>
    `;
  }).join('');
}

function toggleRelationships() {
  const panel = document.getElementById('relationship-panel');
  if (!panel) return;

  // Close other panels
  const stats = document.getElementById('stats-panel');
  const journal = document.getElementById('journal-panel');
  if (stats) stats.classList.add('hidden');
  if (journal) journal.classList.add('hidden');

  CHAR_STAGE.relationshipsVisible = !CHAR_STAGE.relationshipsVisible;
  panel.classList.toggle('hidden', !CHAR_STAGE.relationshipsVisible);

  if (CHAR_STAGE.relationshipsVisible) {
    renderRelationships();
  }
}

// ═══════ QUICK-TIME EVENT SYSTEM ═══════

function triggerQTE(config) {
  // config: { instruction, key, icon, timeLimit, successNode, failNode, successEffects, failEffects }
  const overlay = document.getElementById('qte-overlay');
  const instruction = document.getElementById('qte-instruction');
  const keyEl = document.getElementById('qte-key');
  if (!overlay || !instruction || !keyEl) return;

  CHAR_STAGE.qteActive = true;
  instruction.textContent = config.instruction || 'Press quickly!';
  keyEl.textContent = config.icon || '⚡';
  keyEl.className = 'qte-key';
  overlay.classList.add('active');

  const timeLimit = (config.timeLimit || 3) * 1000;

  // Store callback
  CHAR_STAGE.qteCallback = (success) => {
    CHAR_STAGE.qteActive = false;
    clearTimeout(CHAR_STAGE.qteTimer);

    if (success) {
      keyEl.classList.add('qte-success');
      if (config.successEffects && typeof G !== 'undefined') {
        Object.entries(config.successEffects).forEach(([k, v]) => {
          if (k in G.stats) G.stats[k] = Math.max(0, Math.min(100, G.stats[k] + v));
        });
        if (typeof updateStatsUI === 'function') updateStatsUI();
      }
      setTimeout(() => {
        overlay.classList.remove('active');
        if (config.successNode && typeof showNode === 'function') {
          showNode(config.successNode);
        }
      }, 600);
    } else {
      keyEl.classList.add('qte-fail');
      if (config.failEffects && typeof G !== 'undefined') {
        Object.entries(config.failEffects).forEach(([k, v]) => {
          if (k in G.stats) G.stats[k] = Math.max(0, Math.min(100, G.stats[k] + v));
        });
        if (typeof updateStatsUI === 'function') updateStatsUI();
      }
      setTimeout(() => {
        overlay.classList.remove('active');
        if (config.failNode && typeof showNode === 'function') {
          showNode(config.failNode);
        }
      }, 600);
    }
  };

  // Auto-fail timer
  CHAR_STAGE.qteTimer = setTimeout(() => {
    if (CHAR_STAGE.qteCallback) CHAR_STAGE.qteCallback(false);
  }, timeLimit);
}

function handleQTE() {
  if (CHAR_STAGE.qteActive && CHAR_STAGE.qteCallback) {
    CHAR_STAGE.qteCallback(true);
  }
}

// QTE keyboard support
document.addEventListener('keydown', (e) => {
  if (CHAR_STAGE.qteActive && (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E')) {
    e.preventDefault();
    e.stopPropagation();
    handleQTE();
  }
});

// ═══════ INTEGRATION WITH ENGINE ═══════

// Hook into the engine's renderNode to process characters
const _origRenderNode = typeof renderNode === 'function' ? renderNode : null;

// We'll patch renderNode after DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  // Patch renderNode to include character processing
  if (typeof window.renderNode === 'function' || typeof renderNode === 'function') {
    const originalRender = window.renderNode || renderNode;
    window.renderNode = function(node) {
      // Call original first
      originalRender(node);
      // Then process characters
      processNodeCharacters(node);
    };
    // Also make it available globally
    if (typeof renderNode !== 'undefined') {
      // renderNode is likely a function declaration, not reassignable
      // We'll use a different approach — monkey-patch via the showNode path
    }
  }

  // Patch goHome to clear character stage
  if (typeof window.goHome === 'function') {
    const origGoHome = window.goHome;
    window.goHome = function() {
      clearCharacterStage();
      clearHotspots();
      resetCamera();
      CHAR_STAGE.inventory = [];
      renderInventory();
      CHAR_STAGE.relationshipsVisible = false;
      const rp = document.getElementById('relationship-panel');
      if (rp) rp.classList.add('hidden');
      origGoHome();
    };
  }
});

// Monkey-patch: intercept typeRichText to trigger lip-sync
(function() {
  const waitForEngine = setInterval(() => {
    if (typeof typeRichText === 'function' && !typeRichText._patched) {
      const origTypeRichText = typeRichText;
      window.typeRichText = function(rawText, speed, cb) {
        // Find current speaker from G.node
        const speakerId = (typeof G !== 'undefined' && G.node) ? G.node.speaker : null;
        const isAbstract = !speakerId || ['narrator', 'inner', 'third', 'dramatic', 'whispers', 'reflection'].includes(speakerId);

        if (!isAbstract && CHAR_STAGE.characters[speakerId]) {
          startLipSync(speakerId);
        }

        origTypeRichText(rawText, speed, () => {
          stopLipSync();
          if (cb) cb();
        });
      };
      window.typeRichText._patched = true;
      clearInterval(waitForEngine);
    }
  }, 100);

  // Also wait for renderNode
  const waitForRender = setInterval(() => {
    if (typeof renderNode === 'function' && !renderNode._charPatched) {
      const origRender = renderNode;
      window.renderNode = function(node) {
        origRender(node);
        processNodeCharacters(node);
      };
      window.renderNode._charPatched = true;
      clearInterval(waitForRender);
    }
  }, 100);

  // Stop waiting after 10 seconds
  setTimeout(() => {
    clearInterval(waitForEngine);
    clearInterval(waitForRender);
  }, 10000);
})();

// ═══════ CONSOLE BRANDING ═══════
console.log('%c✦ Character Stage System v1 loaded', 'color:#d4a843;font-size:11px;font-family:serif');
console.log('%c  Sprites • Lip-sync • Expressions • Camera • QTE • Inventory • Relationships', 'color:#8a5cf5;font-size:10px');
