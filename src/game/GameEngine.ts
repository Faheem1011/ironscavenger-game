import { AudioSystem } from './AudioSystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  Bullet,
  Enemy,
  EnemyType,
  FloatingText,
  IronDrop,
  Particle,
  Player,
  PowerUpCard,
  ResourceType,
  SKILL_DEFS,
  SkillType,
  Tower,
  TowerDef,
  TowerType,
  TOWER_DEFS,
  UIState,
  Vector2,
  XpDrop,
} from './types';

// Utility math
function dist(p1: Vector2, p2: Vector2) {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}
function angle(p1: Vector2, p2: Vector2) {
  return Math.atan2(p2.y - p1.y, p2.x - p1.x);
}
function normalize(v: Vector2): Vector2 {
  const len = Math.hypot(v.x, v.y);
  if (len === 0) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export class GameEngine {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  setUIState: (state: UIState) => void;
  audio: AudioSystem;

  isRunning: boolean = false;
  isPaused: boolean = false;
  lastTime: number = 0;
  
  // Game State
  player: Player;
  skills: Record<SkillType, number> = {
    [SkillType.PLAYER_SPEED]: 0,
    [SkillType.PLAYER_DAMAGE]: 0,
    [SkillType.PLAYER_MAX_HP]: 0,
    [SkillType.TOWER_DAMAGE]: 0,
    [SkillType.TOWER_RANGE]: 0,
    [SkillType.TOWER_FIRE_RATE]: 0,
  };

  enemies: Enemy[] = [];
  towers: Tower[] = [];
  bullets: Bullet[] = [];
  particles: Particle[] = [];
  ironDrops: IronDrop[] = [];
  xpDrops: XpDrop[] = [];
  floatingTexts: FloatingText[] = [];
  
  // Input State
  keys: Set<string> = new Set();
  mouse = { x: 0, y: 0, worldX: 0, worldY: 0, isDown: false, rightDown: false };
  buildMode: TowerType | null = null;
  
  // Wave / Clock state
  timeScale: number = 1.0;
  gameTime: number = 0;
  wave: number = 0;
  isNight: boolean = false;
  toggleCycleTime: number = 30; // 30s day, 30s night
  nextCycleEvent: number = 30;
  spawnTimer: number = 0;

  // Iron Fever Mechanic
  ironFeverMode: boolean = false;
  ironFeverTimer: number = 0;

  // Juice & Polish
  screenShake: number = 0;
  combo: number = 0;
  comboTimer: number = 0;
  maxComboTimer: number = 3.0; // seconds to keep combo active
  
  // IDs
  nextId = 1;

  // Settings
  settings = {
    musicVol: 0.5,
    sfxVol: 0.5,
    graphicsQuality: 'High' as 'Low' | 'Medium' | 'High'
  };

  // Camera
  camera = { x: 0, y: 0 };
  zoom: number = 0.8; // Zoom out to 80% to make everything look smaller and more proportional
  
  // Touch Joysticks
  joystickLeft = { active: false, id: -1, startX: 0, startY: 0, currX: 0, currY: 0, dx: 0, dy: 0 };
  joystickRight = { active: false, id: -1, startX: 0, startY: 0, currX: 0, currY: 0, dx: 0, dy: 0 };

  pendingPowerups: PowerUpCard[] | null = null;

  getState() {
    return {
      player: this.player,
      skills: this.skills,
      wave: this.wave,
      isNight: this.isNight,
      gameTime: this.gameTime,
      nextCycleEvent: this.nextCycleEvent,
      towers: this.towers,
      nextId: this.nextId,
      combo: this.combo,
      ironFeverMode: this.ironFeverMode,
      ironFeverTimer: this.ironFeverTimer,
      // Save minimal world objects to prevent huge files
      ironDrops: this.ironDrops,
      xpDrops: this.xpDrops,
      enemies: this.enemies.map(e => ({ ...e, target: null })) // Clear target refs
    };
  }

  loadState(state: any) {
    if (!state) return;
    try {
      this.player = state.player;
      this.skills = state.skills;
      this.wave = state.wave;
      this.isNight = state.isNight;
      this.gameTime = state.gameTime;
      this.nextCycleEvent = state.nextCycleEvent;
      this.towers = state.towers;
      this.nextId = state.nextId;
      this.combo = state.combo;
      this.ironFeverMode = state.ironFeverMode;
      this.ironFeverTimer = state.ironFeverTimer;
      this.ironDrops = state.ironDrops || [];
      this.xpDrops = state.xpDrops || [];
      this.enemies = state.enemies || [];
      
      // Update UI immediately after load
      this.updateUI();
    } catch (e) {
      console.error("Failed to load game state", e);
    }
  }

  updateUI() {
    this.setUIState({
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      iron: Math.floor(this.player.iron),
      wave: this.wave,
      isNight: this.isNight,
      dayTimeRemaining: Math.ceil(this.nextCycleEvent - this.gameTime),
      fps: 0, // Will be updated by loop
      level: this.player.level,
      xp: Math.floor(this.player.xp),
      xpNeeded: this.player.xpNeeded,
      skillPoints: this.player.skillPoints,
      skills: this.skills,
      combo: this.combo,
      comboMultiplier: this.getComboMultiplier(),
      inventory: this.player.inventory,
      activePowerups: this.player.activePowerups,
      pendingPowerups: this.pendingPowerups,
      settings: this.settings
    });
  }

  constructor(canvas: HTMLCanvasElement, setUIState: (state: UIState) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error("Could not get 2D context");
    this.ctx = ctx;
    this.setUIState = setUIState;
    this.audio = new AudioSystem();

    this.player = {
      pos: { x: 0, y: 0 },
      radius: 12,
      hp: 100,
      maxHp: 100,
      speed: 250,
      iron: 200, 
      xp: 0,
      xpNeeded: 100,
      level: 1,
      skillPoints: 0,
      shootCooldown: 0.15,
      lastShootTime: 0,
      aimAngle: 0,
      inventory: {
        [ResourceType.IRON]: 0,
        [ResourceType.STORM_CORE]: 0,
        [ResourceType.TOXIC_GLAND]: 0,
        [ResourceType.MAGMA_SHARD]: 0,
        [ResourceType.CYBER_CHIP]: 0,
        [ResourceType.VOID_ESSENCE]: 0
      },
      activePowerups: [],
      dashCooldown: 1.5,
      lastDashTime: -10,
      isDashing: false,
      dashDuration: 0.2,
      shotCount: 0
    };

    this.camera.x = -this.canvas.width / 2;
    this.camera.y = -this.canvas.height / 2;

    this.bindEvents();
    this.resize();
  }

  start() {
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop.bind(this));
    this.startDayPhase();
  }

  stop() {
    this.isRunning = false;
  }

  setPaused(paused: boolean) {
    this.isPaused = paused;
    if (!paused) {
      this.lastTime = performance.now(); // Reset lastTime to avoid jump in dt
    }
  }

  updateSettings(settings: Partial<typeof this.settings>) {
    this.settings = { ...this.settings, ...settings };
    this.audio.setVolumes(this.settings.musicVol, this.settings.sfxVol);
  }

  vibrate(duration: number = 50) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duration);
    }
    // Capacitor Haptics
    Haptics.impact({ style: duration > 100 ? ImpactStyle.Heavy : ImpactStyle.Light });
  }

  bindEvents() {
    window.addEventListener('resize', this.resize.bind(this));
    window.addEventListener('keydown', (e) => {
      this.audio.init();
      this.keys.add(e.key.toLowerCase());
      if (e.key === '1') this.buildMode = TowerType.TURRET;
      if (e.key === '2') this.buildMode = TowerType.SNIPER;
      if (e.key === '3') this.buildMode = TowerType.WALL;
      if (e.key === 'shift') this.attemptDash();
      if (e.key === 'Escape') this.buildMode = null;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      this.mouse.worldX = (this.mouse.x / this.zoom) + this.camera.x;
      this.mouse.worldY = (this.mouse.y / this.zoom) + this.camera.y;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.init();
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      this.mouse.worldX = (this.mouse.x / this.zoom) + this.camera.x;
      this.mouse.worldY = (this.mouse.y / this.zoom) + this.camera.y;
      
      if (e.button === 0) {
        this.mouse.isDown = true;
        if (this.buildMode !== null) this.attemptBuild();
      }
      if (e.button === 2) {
        this.mouse.rightDown = true;
        this.buildMode = null;
      }
    });
    this.canvas.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.isDown = false;
      if (e.button === 2) this.mouse.rightDown = false;
    });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());

    // Touch Events
    const handleTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      this.audio.init();

      const touches = Array.from(e.touches);
      if (!touches.find(t => t.identifier === this.joystickLeft.id)) this.joystickLeft.active = false;
      if (!touches.find(t => t.identifier === this.joystickRight.id)) this.joystickRight.active = false;

      // Tap to build
      if (this.buildMode !== null && e.type === 'touchstart') {
          for (let i = 0; i < e.changedTouches.length; i++) {
             const t = e.changedTouches[i];
             const rect = this.canvas.getBoundingClientRect();
             this.mouse.x = t.clientX - rect.left;
             this.mouse.y = t.clientY - rect.top;
             this.mouse.worldX = (this.mouse.x / this.zoom) + this.camera.x;
             this.mouse.worldY = (this.mouse.y / this.zoom) + this.camera.y;
             this.attemptBuild();
          }
          return;
      }

      for (let i = 0; i < touches.length; i++) {
        const t = touches[i];
        const cx = t.clientX;
        const cy = t.clientY;

        if (cx < window.innerWidth / 2) {
           if (!this.joystickLeft.active && e.type === 'touchstart') {
              this.joystickLeft.active = true;
              this.joystickLeft.id = t.identifier;
              this.joystickLeft.startX = cx;
              this.joystickLeft.startY = cy;
              this.joystickLeft.currX = cx;
              this.joystickLeft.currY = cy;
           } else if (this.joystickLeft.active && this.joystickLeft.id === t.identifier) {
              this.joystickLeft.currX = cx;
              this.joystickLeft.currY = cy;
           }
        } else {
           if (!this.joystickRight.active && e.type === 'touchstart') {
              this.joystickRight.active = true;
              this.joystickRight.id = t.identifier;
              this.joystickRight.startX = cx;
              this.joystickRight.startY = cy;
              this.joystickRight.currX = cx;
              this.joystickRight.currY = cy;
           } else if (this.joystickRight.active && this.joystickRight.id === t.identifier) {
              this.joystickRight.currX = cx;
              this.joystickRight.currY = cy;
           }
        }
      }
      
      if (this.joystickLeft.active) {
         let dx = this.joystickLeft.currX - this.joystickLeft.startX;
         let dy = this.joystickLeft.currY - this.joystickLeft.startY;
         const d = Math.hypot(dx, dy);
         const maxDist = 60; // Increased for better resolution
         const deadzone = 5;
         
         if (d < deadzone) {
            this.joystickLeft.dx = 0;
            this.joystickLeft.dy = 0;
         } else {
            if (d > maxDist) {
               dx = (dx / d) * maxDist;
               dy = (dy / d) * maxDist;
               // Move the start point to follow the finger (dynamic joystick)
               this.joystickLeft.startX = this.joystickLeft.currX - dx;
               this.joystickLeft.startY = this.joystickLeft.currY - dy;
            }
            this.joystickLeft.dx = dx / maxDist;
            this.joystickLeft.dy = dy / maxDist;
         }
      } else {
          this.joystickLeft.dx = 0;
          this.joystickLeft.dy = 0;
      }
      
      if (this.joystickRight.active) {
         let dx = this.joystickRight.currX - this.joystickRight.startX;
         let dy = this.joystickRight.currY - this.joystickRight.startY;
         const d = Math.hypot(dx, dy);
         const maxDist = 60;
         const deadzone = 5;

         if (d < deadzone) {
            this.joystickRight.dx = 0;
            this.joystickRight.dy = 0;
         } else {
            if (d > maxDist) {
               dx = (dx / d) * maxDist;
               dy = (dy / d) * maxDist;
               this.joystickRight.startX = this.joystickRight.currX - dx;
               this.joystickRight.startY = this.joystickRight.currY - dy;
            }
            this.joystickRight.dx = dx / maxDist;
            this.joystickRight.dy = dy / maxDist;
         }
      } else {
          this.joystickRight.dx = 0;
          this.joystickRight.dy = 0;
      }
    };

    this.canvas.addEventListener('touchstart', handleTouch, { passive: false });
    this.canvas.addEventListener('touchmove', handleTouch, { passive: false });
    this.canvas.addEventListener('touchend', handleTouch, { passive: false });
    this.canvas.addEventListener('touchcancel', handleTouch, { passive: false });
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  setBuildMode(type: TowerType | null) {
    this.buildMode = type;
  }

  attemptDash() {
    if (this.gameTime - this.player.lastDashTime < this.player.dashCooldown) return;
    
    this.player.lastDashTime = this.gameTime;
    this.player.isDashing = true;
    this.vibrate(40);
    this.audio.dash?.(); // Optional audio
    this.spawnParticles(this.player.pos, 20, '#ffffff', 300);
    this.addScreenShake(5);

    // Advanced Skill: Temporal Drift
     if (this.player.activePowerups.includes('adv_speed') || this.player.activePowerups.includes('blazing_speed')) {
       this.timeScale = 0.3; // Slow motion
       this.addFloatingText(this.player.pos, this.player.activePowerups.includes('blazing_speed') ? "BLAZING SPEED" : "TEMPORAL DRIFT", "#0ea5e9", 30);
       
       if (this.player.activePowerups.includes('blazing_speed') && Math.random() < 0.5) {
          // Blazing speed effect: boost move speed temporarily
          const originalSpeed = this.player.speed;
          this.player.speed *= 1.5;
          setTimeout(() => this.player.speed = originalSpeed, 2000);
       }
     }

    setTimeout(() => {
      this.player.isDashing = false;
      this.timeScale = 1.0; // Reset time
    }, this.player.dashDuration * 1000);
  }

  upgradeSkill(type: SkillType) {
    if (this.player.skillPoints > 0 && this.skills[type] < SKILL_DEFS[type].maxLevel) {
      this.player.skillPoints--;
      this.skills[type]++;
      
      // Instantly apply Max HP upgrade by healing proportion
      if (type === SkillType.PLAYER_MAX_HP) {
        const oldMax = this.player.maxHp;
        this.player.maxHp = 100 * SKILL_DEFS[SkillType.PLAYER_MAX_HP].getMultiplier(this.skills[SkillType.PLAYER_MAX_HP]);
        this.player.hp += (this.player.maxHp - oldMax); // Give them the newly added HP
      }
    }
  }

  purchaseAdvancedSkill(id: string, cost: Record<string, number>) {
    // Check resources
    for (const [res, amt] of Object.entries(cost)) {
      if (res === 'IRON') {
        if (this.player.iron < amt) return false;
      } else {
        if (this.player.inventory[res as ResourceType] < amt) return false;
      }
    }

    // Deduct resources
    for (const [res, amt] of Object.entries(cost)) {
      if (res === 'IRON') {
        this.player.iron -= amt;
      } else {
        this.player.inventory[res as ResourceType] -= amt;
      }
    }

    this.player.activePowerups.push(id);
    this.audio.levelUp();
    this.addFloatingText(this.player.pos, "ADVANCED CORE INSTALLED", "#a3e635", 30);
    this.addScreenShake(10);
    return true;
  }

  addScreenShake(amt: number) {
    this.screenShake = Math.max(this.screenShake, amt);
  }

  addFloatingText(pos: Vector2, text: string, color: string, size: number = 20) {
    this.floatingTexts.push({
      id: this.nextId++,
      pos: { x: pos.x, y: pos.y },
      text, color, size,
      life: 0,
      maxLife: 0.8,
      vel: { x: (Math.random() - 0.5) * 50, y: -50 - Math.random() * 50 }
    });
  }

  attemptBuild() {
    if (this.buildMode === null) return;
    const def = TOWER_DEFS[this.buildMode];
    if (this.player.iron < def.cost) return;

    // Use current world mouse position which is updated every frame with zoom/camera compensation
    const buildPos = { x: this.mouse.worldX, y: this.mouse.worldY };

    if (dist(buildPos, this.player.pos) < def.radius + this.player.radius) return;
    for (const t of this.towers) {
      if (dist(buildPos, t.pos) < def.radius + TOWER_DEFS[t.type].radius) return;
    }

    this.player.iron -= def.cost;
    this.towers.push({
      id: this.nextId++,
      type: this.buildMode,
      pos: buildPos,
      hp: def.hp,
      maxHp: def.hp,
      lastShootTime: 0
    });
    
    this.addScreenShake(3);
    if (this.player.iron < def.cost) this.buildMode = null;
  }

  startDayPhase() {
    this.isNight = false;
    this.nextCycleEvent = this.gameTime + 30;
    this.addFloatingText(this.player.pos, "DAYBREAK", "#38bdf8", 40);

    // Level clearance check (every daybreak after wave 1)
    if (this.wave > 0) {
      this.generatePowerUpSelection();
    }
  }

  generatePowerUpSelection() {
    const allPowerUps: PowerUpCard[] = [
      { id: 'dmg_1', name: 'Overcharged Cells', description: '+20% Base Damage', rarity: 'Common' },
      { id: 'spd_1', name: 'Kinetic Thrusters', description: '+15% Move Speed', rarity: 'Common' },
      { id: 'hp_1', name: 'Nano-Plating', description: '+50 Max HP', rarity: 'Rare' },
      { id: 'crit_1', name: 'Precision Optics', description: '10% Critical Strike Chance', rarity: 'Epic' },
      { id: 'magnet_1', name: 'Gravity Well', description: '+50% Pickup Range', rarity: 'Common' },
      { id: 'regen_1', name: 'Auto-Repair', description: 'Regen 1 HP/sec', rarity: 'Rare' },
    ];

    // Select 3 random unique cards
    const shuffled = allPowerUps.sort(() => 0.5 - Math.random());
    this.pendingPowerups = shuffled.slice(0, 3);
    this.setPaused(true);
  }

  applyPowerUp(card: PowerUpCard) {
    this.player.activePowerups.push(card.id);
    this.pendingPowerups = null;
    this.setPaused(false);
    this.addFloatingText(this.player.pos, `EQUIPPED: ${card.name}`, "#a3e635", 30);
  }

  startNightPhase() {
    this.isNight = true;
    this.wave++;
    this.nextCycleEvent = this.gameTime + 60;
    this.addFloatingText(this.player.pos, `WAVE ${this.wave}`, "#ef4444", 50);
    this.addScreenShake(10);
  }

  spawnEnemy() {
    const angleRnd = Math.random() * Math.PI * 2;
    const spawnDist = Math.max(this.canvas.width, this.canvas.height) * 0.7;
    const pos = {
      x: this.player.pos.x + Math.cos(angleRnd) * spawnDist,
      y: this.player.pos.y + Math.sin(angleRnd) * spawnDist
    };

    let type = EnemyType.GRUNT;
    let radius = 12;
    let hp = 30 + (this.wave * 12);
    let speed = 100;
    let damage = 10;
    let attackCooldown = 1.0;
    let color = '#ef4444'; // red-500
    let outlineColor = '#7f1d1d';
    let isBoss = false;
    let xpValue = 10;
    let resType = ResourceType.IRON;

    const r = Math.random();
    const area = Math.floor((this.wave - 1) / 5);
    
    // Logic for new enemies based on area
    if (area === 0) { // Desert
      if (r < 0.2) {
        type = EnemyType.STORM_STALKER;
        speed = 200;
        hp = 20;
        color = '#fde047';
        resType = ResourceType.STORM_CORE;
      }
    } else if (area === 1) { // Toxic
      if (r < 0.2) {
        type = EnemyType.TOXIC_TICK;
        speed = 150;
        hp = 40;
        color = '#22c55e';
        resType = ResourceType.TOXIC_GLAND;
      }
    } else if (area === 2) { // Volcanic
      if (r < 0.15) {
        type = EnemyType.MAGMA_MAW;
        speed = 80;
        hp = 100;
        color = '#f97316';
        resType = ResourceType.MAGMA_SHARD;
      } else if (r < 0.25) {
        type = EnemyType.BONE_CRUSHER;
        speed = 50;
        hp = 200;
        color = '#7f1d1d';
        resType = ResourceType.MAGMA_SHARD;
      }
    } else { // Tech
      if (r < 0.15) {
        type = EnemyType.CYBER_SENTRY;
        speed = 60;
        hp = 80;
        color = '#0ea5e9';
        resType = ResourceType.CYBER_CHIP;
      } else if (r < 0.25) {
        type = EnemyType.VOID_WRAITH;
        speed = 120;
        hp = 60;
        color = '#a855f7';
        resType = ResourceType.VOID_ESSENCE;
      }
    }

    // Boss wave every 5th wave
    if (this.wave > 0 && this.wave % 5 === 0 && this.enemies.filter(e => e.isBoss).length === 0) {
      type = EnemyType.BOSS;
      radius = 35;
      hp = 500 + (this.wave * 200);
      speed = 70;
      color = '#a855f7'; // purple-500
      outlineColor = '#4c1d95';
      damage = 30;
      attackCooldown = 0.5;
      isBoss = true;
      xpValue = 200;
      resType = ResourceType.IRON; // Bosses drop iron + high XP
    } else if (type === EnemyType.GRUNT) { // Fallback to basic types if not special
        if (this.wave > 1 && r > 0.8) {
          type = EnemyType.RUNNER;
          radius = 10;
          hp = 15 + (this.wave * 5);
          speed = 220;
          color = '#f97316'; // orange-500
          outlineColor = '#7c2d12';
          damage = 5;
          attackCooldown = 0.5;
          xpValue = 15;
        } else if (this.wave > 4 && r > 0.6) {
          type = EnemyType.SWARMER;
          radius = 8;
          hp = 10 + (this.wave * 3);
          speed = 280;
          color = '#a3e635'; // lime-400
          outlineColor = '#3f6212';
          damage = 2;
          attackCooldown = 0.2;
          xpValue = 8;
        } else if (this.wave > 3 && r < 0.15) {
          type = EnemyType.TANK;
          radius = 24;
          hp = 300 + (this.wave * 80);
          speed = 40;
          color = '#eab308'; // yellow-500
          outlineColor = '#713f12';
          damage = 40;
          attackCooldown = 2.0;
          xpValue = 50;
        } else if (this.wave > 2 && r < 0.3) {
          type = EnemyType.BRUTE;
          radius = 20;
          hp = 150 + (this.wave * 40);
          speed = 60;
          color = '#e11d48'; // rose-600
          outlineColor = '#881337';
          damage = 25;
          attackCooldown = 1.5;
          xpValue = 25;
        }
    }

    this.enemies.push({
      id: this.nextId++,
      type, pos, radius, hp, maxHp: hp, speed, damage, attackCooldown, lastAttackTime: 0, color, outlineColor, isBoss, xpValue, flashTime: 0,
      resType // Attached resource type
    });
  }

  spawnParticles(pos: Vector2, count: number, color: string, speedBase: number) {
    let qCount = count;
    if (this.settings.graphicsQuality === 'Low') qCount = Math.ceil(count * 0.3);
    else if (this.settings.graphicsQuality === 'Medium') qCount = Math.ceil(count * 0.6);
    
    for (let i = 0; i < qCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * speedBase;
      this.particles.push({
        pos: { x: pos.x, y: pos.y },
        vel: { x: Math.cos(a) * s, y: Math.sin(a) * s },
        color,
        life: 0,
        maxLife: 0.3 + Math.random() * 0.4,
        radius: 2 + Math.random() * 4
      });
    }
  }

  gainXp(amount: number) {
    this.audio.collectXp();
    this.player.xp += amount;
    this.addScreenShake(0.5);
    if (this.player.xp >= this.player.xpNeeded) {
      this.player.xp -= this.player.xpNeeded;
      this.player.level++;
      this.player.skillPoints++;
      this.player.xpNeeded = Math.floor(this.player.xpNeeded * 1.5); // scaling
      this.audio.levelUp();
      this.addFloatingText(this.player.pos, "LEVEL UP!", "#fbbf24", 40);
      this.addScreenShake(8);
      // Heal a little on level up
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.player.maxHp * 0.2);
    }
  }

  getComboMultiplier(): number {
    if (this.combo < 5) return 1.0;
    if (this.combo < 15) return 1.5;
    if (this.combo < 30) return 2.0;
    return 3.0; // Max multiplier
  }

  loop(timestamp: number) {
    if (!this.isRunning) return;
    let dt = (timestamp - this.lastTime) / 1000;
    if (dt > 0.1) dt = 0.1;
    this.lastTime = timestamp;

    if (!this.isPaused) {
      this.update(dt * this.timeScale);
    }
    this.draw();

    requestAnimationFrame(this.loop.bind(this));
  }

  update(dt: number) {
    if (this.player.hp <= 0) return;
    this.gameTime += dt;

    // Apply SKILLS
    const pSpeedMulti = SKILL_DEFS[SkillType.PLAYER_SPEED].getMultiplier(this.skills[SkillType.PLAYER_SPEED]);
    const pDmgMulti = SKILL_DEFS[SkillType.PLAYER_DAMAGE].getMultiplier(this.skills[SkillType.PLAYER_DAMAGE]);
    const tDmgMulti = SKILL_DEFS[SkillType.TOWER_DAMAGE].getMultiplier(this.skills[SkillType.TOWER_DAMAGE]);
    const tRngMulti = SKILL_DEFS[SkillType.TOWER_RANGE].getMultiplier(this.skills[SkillType.TOWER_RANGE]);
    const tRateMulti = SKILL_DEFS[SkillType.TOWER_FIRE_RATE].getMultiplier(this.skills[SkillType.TOWER_FIRE_RATE]);

    // Screen shake decay
    if (this.screenShake > 0) {
      this.screenShake -= dt * 30;
      if (this.screenShake < 0) this.screenShake = 0;
    }

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    // Cycle toggles
    if (this.gameTime >= this.nextCycleEvent) {
      if (this.isNight) this.startDayPhase();
      else this.startNightPhase();
    }

    if (this.isNight) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const rate = Math.max(0.15, 1.5 - (this.wave * 0.1));
        this.spawnTimer = rate;
        const count = 1 + Math.floor(this.wave / 4);
        for(let i=0; i<count; i++) this.spawnEnemy();
      }
    }

    // Camera calculation BEFORE input so mouse world pos is accurate for this frame
    const targetCamX = this.player.pos.x - (this.canvas.width / 2) / this.zoom;
    const targetCamY = this.player.pos.y - (this.canvas.height / 2) / this.zoom;
    this.camera.x += (targetCamX - this.camera.x) * 10 * dt;
    this.camera.y += (targetCamY - this.camera.y) * 10 * dt;
    
    // Update mouse world position every frame for calibration
    this.mouse.worldX = (this.mouse.x / this.zoom) + this.camera.x;
    this.mouse.worldY = (this.mouse.y / this.zoom) + this.camera.y;

    // Movement
    let dx = 0; let dy = 0;
    if (this.keys.has('w')) dy -= 1;
    if (this.keys.has('s')) dy += 1;
    if (this.keys.has('a')) dx -= 1;
    if (this.keys.has('d')) dx += 1;

    if (this.joystickLeft.active) {
       dx = this.joystickLeft.dx;
       dy = this.joystickLeft.dy;
    }

    if (dx !== 0 || dy !== 0) {
      if (Math.hypot(dx, dy) > 1) { // normalize keyboard input
         const dir = normalize({ x: dx, y: dy });
         dx = dir.x;
         dy = dir.y;
      }
      const speed = this.player.isDashing ? this.player.speed * 4 : this.player.speed;
      this.player.pos.x += dx * (speed * pSpeedMulti) * dt;
      this.player.pos.y += dy * (speed * pSpeedMulti) * dt;
    }

    // Shooting Aim Angle Calculation
    if (this.joystickRight.active && (this.joystickRight.dx !== 0 || this.joystickRight.dy !== 0)) {
        this.player.aimAngle = Math.atan2(this.joystickRight.dy, this.joystickRight.dx);
    } else if (this.mouse.isDown && this.buildMode === null) {
        this.player.aimAngle = angle(this.player.pos, { x: this.mouse.worldX, y: this.mouse.worldY });
    }

    // Shooting
    const isShootingKeys = this.mouse.isDown && this.buildMode === null;
    const isShootingTouch = this.joystickRight.active && (this.joystickRight.dx !== 0 || this.joystickRight.dy !== 0);

    // Iron Fever buffs
    let shootCooldown = this.player.shootCooldown;
    if (this.ironFeverMode) {
      shootCooldown *= 0.4; // 2.5x fire rate
      this.ironFeverTimer -= dt;
      if (this.ironFeverTimer <= 0) this.ironFeverMode = false;
      
      // Spawn extra particles around player during fever
      if (Math.random() < 0.3) {
        this.spawnParticles(this.player.pos, 1, '#facc15', 50);
      }
    }

    if (isShootingKeys || isShootingTouch) {
      if (this.gameTime - this.player.lastShootTime >= shootCooldown) {
        this.player.lastShootTime = this.gameTime;
        this.player.shotCount++;
        this.audio.playerShoot();
        const targetA = this.player.aimAngle;
        
        let dmg = 15 * pDmgMulti * this.getComboMultiplier() * (this.ironFeverMode ? 1.5 : 1.0);
        let bulletRadius = this.ironFeverMode ? 9 : 6;
        let bulletColor = this.ironFeverMode ? '#ffffff' : '#facc15';
        let isPlasmaBurst = false;

        // Advanced Skill: Plasma Burst
         if (this.player.activePowerups.includes('adv_dmg') && this.player.shotCount % 5 === 0) {
            dmg *= 3.0;
            bulletRadius *= 2.5;
            bulletColor = '#38bdf8'; // Cyan plasma
            isPlasmaBurst = true;
            this.addFloatingText(this.player.pos, "PLASMA BURST!", "#38bdf8", 24);
         }

         // New Skill: Blood Barrage
         if (this.player.activePowerups.includes('blood_barrage')) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 0.1); // Small heal on fire
         }

         this.bullets.push({
          id: this.nextId++,
          pos: { x: this.player.pos.x, y: this.player.pos.y },
          vel: { x: Math.cos(targetA) * 900, y: Math.sin(targetA) * 900 },
          radius: bulletRadius,
          damage: dmg,
          life: 1.5,
          isEnemy: false,
          color: bulletColor
        });
        this.addScreenShake(isPlasmaBurst ? 5 : (this.ironFeverMode ? 2 : 1));
      }
    }

    // Towers
    for (const tw of this.towers) {
      const def = TOWER_DEFS[tw.type];
      const fireRate = def.fireRate * tRateMulti;
      const rng = def.range * tRngMulti;
      
      let closestDist = rng;
      let target: Enemy | null = null;
      for (const en of this.enemies) {
        const d = dist(tw.pos, en.pos);
        if (d < closestDist) {
          closestDist = d;
          target = en;
        }
      }
      
      if (target) {
        tw.targetId = target.id;
        if (fireRate > 0 && this.gameTime - tw.lastShootTime >= 1.0 / fireRate) {
          tw.lastShootTime = this.gameTime;
          this.audio.towerShoot(tw.type);
          const targetA = angle(tw.pos, target.pos);
          
          let dmg = def.damage * tDmgMulti * this.getComboMultiplier();
          
          // Advanced Skill: Neural Link
          if (this.player.activePowerups.includes('adv_tower')) {
             dmg *= (1 + (this.player.level * 0.05)); // 5% extra dmg per player level
          }

          this.bullets.push({
            id: this.nextId++,
            pos: { x: tw.pos.x, y: tw.pos.y },
            vel: { x: Math.cos(targetA) * 1200, y: Math.sin(targetA) * 1200 },
            radius: tw.type === TowerType.SNIPER ? 7 : 4,
            damage: dmg,
            life: 1.0,
            isEnemy: false,
            color: def.color
          });
        }
      } else {
        tw.targetId = undefined;
      }
    }

    // Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      let targetPos = this.player.pos;
      let targetType: 'player' | 'tower' = 'player';
      let closestTargetDist = dist(en.pos, this.player.pos);
      let targetObj: any = this.player;

      for (const tw of this.towers) {
        const d = dist(en.pos, tw.pos);
        if (d < closestTargetDist) {
          closestTargetDist = d;
          targetPos = tw.pos;
          targetType = 'tower';
          targetObj = tw;
        }
      }

      // New Skill: Holy Water
      if (this.player.activePowerups.includes('holy_water')) {
         this.player.hp = Math.min(this.player.maxHp, this.player.hp + 0.01 * dt * 60); // Slow regen
      }

      const dir = normalize({ x: targetPos.x - en.pos.x, y: targetPos.y - en.pos.y });
      en.pos.x += dir.x * en.speed * dt;
      en.pos.y += dir.y * en.speed * dt;

      for (const other of this.enemies) {
        if (en.id !== other.id) {
          const d = dist(en.pos, other.pos);
          const minD = en.radius + other.radius + 2; // slight extra space
          if (d < minD && d > 0) {
            const overlap = minD - d;
            const rep = normalize({ x: en.pos.x - other.pos.x, y: en.pos.y - other.pos.y });
            en.pos.x += rep.x * overlap * 0.2;
            en.pos.y += rep.y * overlap * 0.2;
          }
        }
      }

      if (en.flashTime > 0) {
         en.flashTime -= dt;
      }

      // New Skill: Judgement
      if (this.player.activePowerups.includes('judgement')) {
         en.speed *= 1.2; // Taunted enemies move faster towards player
      }

      const reach = en.radius + (targetType === 'player' ? this.player.radius : TOWER_DEFS[(targetObj as Tower).type].radius) + 8;
      if (closestTargetDist < reach) {
         if (this.gameTime - en.lastAttackTime >= en.attackCooldown) {
            en.lastAttackTime = this.gameTime;
            targetObj.hp -= en.damage;
            en.flashTime = 0.3; // brief flash duration
            this.spawnParticles(targetPos, 10, '#ff0000', 150);
            if (targetType === 'player') {
               this.audio.playerHit();
               this.vibrate(100);
            }
         }
      }

      if (en.hp <= 0) {
        this.audio.enemyDeath(en.isBoss);
        this.vibrate(en.isBoss ? 200 : 40);
        this.addScreenShake(en.isBoss ? 15 : 3);
        this.spawnParticles(en.pos, en.isBoss ? 50 : 15, en.color, 200);
        
        // Drops
        if (Math.random() > 0.1 || en.isBoss) {
          this.ironDrops.push({
             id: this.nextId++,
             pos: { x: en.pos.x, y: en.pos.y },
             amount: (en.isBoss ? 50 : 5) + Math.floor(Math.random() * 5),
             life: 20,
             resourceType: (en as any).resType || ResourceType.IRON
          });
        }
        this.xpDrops.push({
           id: this.nextId++,
           pos: { x: en.pos.x + (Math.random()-0.5)*10, y: en.pos.y + (Math.random()-0.5)*10 },
           amount: en.xpValue,
           life: 30
        });

        // Combo
        this.combo++;
        this.comboTimer = this.maxComboTimer;
        
        let comicWord = "";
        if (this.combo % 10 === 0) {
          comicWord = `${this.combo} COMBO!`;
        } else if (Math.random() < 0.2) {
          const words = ["BAM!", "POW!", "WHAM!", "ZAP!", "BOOM!"];
          comicWord = words[Math.floor(Math.random() * words.length)];
        }

        if (comicWord) {
            this.addFloatingText(en.pos, comicWord, '#f97316', 24 + Math.random() * 12);
        }

        this.enemies.splice(i, 1);
      }
    }

    // Bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.life -= dt;

      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      let hit = false;
      if (!b.isEnemy) {
        for (const en of this.enemies) {
          if (dist(b.pos, en.pos) < b.radius + en.radius) {
            en.hp -= b.damage;
            hit = true;
            this.spawnParticles(b.pos, 5, b.color, 120);
            this.addFloatingText(b.pos, Math.floor(b.damage).toString(), '#ffffff', 14);
            break;
          }
        }
      } else {
         if (dist(b.pos, this.player.pos) < b.radius + this.player.radius) {
            this.player.hp -= b.damage;
            hit = true;
            this.addScreenShake(5);
            this.spawnParticles(b.pos, 10, '#ff0000', 100);
         }
      }

      if (hit) {
        this.bullets.splice(i, 1);
      }
    }

    // Drops Magneting & Pickup
    const processDrops = (arr: any[], callback: (drop: any) => void) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        const drop = arr[i];
        drop.life -= dt;
        if (drop.life <= 0) {
          arr.splice(i, 1);
          continue;
        }
        if (dist(drop.pos, this.player.pos) < this.player.radius + 80) { // Large magnet radius
          const magDir = normalize({ x: this.player.pos.x - drop.pos.x, y: this.player.pos.y - drop.pos.y });
          drop.pos.x += magDir.x * 600 * dt;
          drop.pos.y += magDir.y * 600 * dt;

          if (dist(drop.pos, this.player.pos) < this.player.radius + 10) {
            callback(drop);
            arr.splice(i, 1);
          }
        }
      }
    }

    processDrops(this.ironDrops, (drop) => {
      this.audio.collectIron();
      
      if (drop.resourceType === ResourceType.IRON) {
        this.player.iron += drop.amount;
      } else {
        this.player.inventory[drop.resourceType] += 1;
      }
      
      // Trigger Iron Fever randomly or on big drops
      if (!this.ironFeverMode && drop.resourceType === ResourceType.IRON && (drop.amount > 20 || Math.random() < 0.05)) {
        this.ironFeverMode = true;
        this.ironFeverTimer = 5.0; // 5 seconds of fury
        this.addFloatingText(this.player.pos, "IRON FEVER!", "#fbbf24", 40);
        this.addScreenShake(10);
      }

      this.spawnParticles(drop.pos, 3, '#cbd5e1', 50);
      this.addFloatingText(drop.pos, `+${drop.amount} Fe`, '#94a3b8', 14);
    });

    processDrops(this.xpDrops, (drop) => {
      this.audio.collectXp();
      this.gainXp(drop.amount);
      this.spawnParticles(drop.pos, 3, '#a3e635', 50);
      this.addFloatingText(drop.pos, `+${drop.amount} XP`, '#a3e635', 12);
    });

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.life += dt;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    // Floating text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.pos.x += ft.vel.x * dt;
      ft.pos.y += ft.vel.y * dt;
      ft.life += dt;
      if (ft.life >= ft.maxLife) this.floatingTexts.splice(i, 1);
    }

    // Towers dead
    for (let i = this.towers.length - 1; i >= 0; i--) {
      if (this.towers[i].hp <= 0) {
        this.addScreenShake(8);
        this.spawnParticles(this.towers[i].pos, 40, TOWER_DEFS[this.towers[i].type].color, 200);
        this.towers.splice(i, 1);
      }
    }

    this.setUIState({
      hp: Math.max(0, Math.floor(this.player.hp)),
      maxHp: this.player.maxHp,
      iron: this.player.iron,
      wave: this.wave,
      isNight: this.isNight,
      dayTimeRemaining: Math.ceil(this.nextCycleEvent - this.gameTime),
      fps: Math.round(1/dt),
      level: this.player.level,
      xp: this.player.xp,
      xpNeeded: this.player.xpNeeded,
      skillPoints: this.player.skillPoints,
      skills: this.skills,
      combo: this.combo,
      comboMultiplier: this.getComboMultiplier(),
      inventory: this.player.inventory,
      activePowerups: this.player.activePowerups,
      pendingPowerups: this.pendingPowerups,
      settings: this.settings
    });
  }

  draw() {
    let bgCol = '';
    let dotCol = '';
    const area = Math.floor((this.wave - 1) / 5); // 0, 1, 2...
    if (area === 0) { // Desert
        bgCol = this.isNight ? '#701a75' : '#fef08a'; // purple / yellow
        dotCol = this.isNight ? 'rgba(236, 72, 153, 0.2)' : 'rgba(234, 179, 8, 0.4)';
    } else if (area === 1) { // Toxic
        bgCol = this.isNight ? '#064e3b' : '#d9f99d'; // dark green / lime
        dotCol = this.isNight ? 'rgba(16, 185, 129, 0.2)' : 'rgba(132, 204, 22, 0.4)';
    } else if (area === 2) { // Volcanic
        bgCol = this.isNight ? '#450a0a' : '#fecaca'; // dark red / red-200
        dotCol = this.isNight ? 'rgba(220, 38, 38, 0.2)' : 'rgba(248, 113, 113, 0.4)';
    } else { // Void/Tech
        bgCol = this.isNight ? '#171717' : '#e2e8f0'; // slate-900 / slate-200
        dotCol = this.isNight ? 'rgba(148, 163, 184, 0.3)' : 'rgba(100, 116, 139, 0.4)';
    }

    this.ctx.fillStyle = bgCol;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    this.ctx.save();
    
    // Apply zoom
    this.ctx.scale(this.zoom, this.zoom);
    
    // Apply camera + shake
    let sx = (Math.random() - 0.5) * this.screenShake;
    let sy = (Math.random() - 0.5) * this.screenShake;
    this.ctx.translate(-Math.round(this.camera.x) + sx, -Math.round(this.camera.y) + sy);

    const gridSize = 40;
    const scaledWidth = this.canvas.width / this.zoom;
    const scaledHeight = this.canvas.height / this.zoom;
    const startX = Math.floor(this.camera.x / gridSize) * gridSize - gridSize;
    const startY = Math.floor(this.camera.y / gridSize) * gridSize - gridSize;
    
    const hash = (x: number, y: number, seed: number) => {
      let h = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
      return h - Math.floor(h);
    };

    // Draw floor decorations (Area Scenery)
    if (this.settings.graphicsQuality !== 'Low') {
      for (let x = startX; x < this.camera.x + scaledWidth + gridSize; x += gridSize) {
        for (let y = startY; y < this.camera.y + scaledHeight + gridSize; y += gridSize) {
          // Halftone dot
          this.ctx.fillStyle = dotCol;
          this.ctx.beginPath();
          this.ctx.arc(x, y, 2, 0, Math.PI * 2);
          this.ctx.fill();

          // Random Decoration pseudo-seeded by coordinate and area
          const val = hash(x, y, area);
          if (val < 0.015) {
            this.ctx.save();
            this.ctx.translate(x + 20, y + 20);
            this.ctx.rotate(val * Math.PI * 2);
            
            if (area === 0) { // Cactus/Rocks
                this.ctx.fillStyle = this.isNight ? '#86198f' : '#fde047';
                this.ctx.strokeStyle = this.isNight ? '#4a044e' : '#ca8a04';
                this.ctx.lineWidth = 4;
                this.ctx.beginPath();
                this.ctx.arc(0, 0, 15 + val * 1000 % 15, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.stroke();
            } else if (area === 1) { // Toxic Bubbles
                this.ctx.fillStyle = this.isNight ? '#022c22' : '#bef264';
                this.ctx.strokeStyle = this.isNight ? '#065f46' : '#65a30d';
                this.ctx.lineWidth = 3;
                this.ctx.beginPath();
                this.ctx.arc(0, 0, 20 + val * 1000 % 10, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.stroke();
            } else if (area === 2) { // Cracks/Lava
                this.ctx.strokeStyle = this.isNight ? '#7f1d1d' : '#f87171';
                this.ctx.lineWidth = 5;
                this.ctx.beginPath();
                this.ctx.moveTo(-20, -10);
                this.ctx.lineTo(0, 10);
                this.ctx.lineTo(20, -15);
                this.ctx.stroke();
            } else { // Tech lines
                this.ctx.strokeStyle = dotCol;
                this.ctx.lineWidth = 4;
                this.ctx.strokeRect(-15, -15, 30, 30);
            }
            this.ctx.restore();
          }
        }
      }
    }

    this.ctx.lineJoin = 'round';
    this.ctx.lineCap = 'round';

    // Iron & XP Drops
    for (const drop of this.ironDrops) {
      this.ctx.fillStyle = '#cbd5e1';
      this.ctx.lineWidth = 3;
      this.ctx.strokeStyle = '#000';
      this.ctx.beginPath();
      const r = 5 + Math.sin(this.gameTime * 5 + drop.id) * 2;
      this.ctx.rect(drop.pos.x - r, drop.pos.y - r, r*2, r*2);
      this.ctx.fill();
      this.ctx.stroke();
    }
    
    for (const drop of this.xpDrops) {
      this.ctx.fillStyle = '#a3e635'; // lime-400
      this.ctx.lineWidth = 2;
      this.ctx.strokeStyle = '#000';
      this.ctx.beginPath();
      const r = 4;
      // draw little diamond
      this.ctx.moveTo(drop.pos.x, drop.pos.y - r);
      this.ctx.lineTo(drop.pos.x + r, drop.pos.y);
      this.ctx.lineTo(drop.pos.x, drop.pos.y + r);
      this.ctx.lineTo(drop.pos.x - r, drop.pos.y);
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.stroke();
    }

    // Tower Targeting Lasers
    for (const tw of this.towers) {
      if (tw.targetId !== undefined) {
         const targetEn = this.enemies.find(e => e.id === tw.targetId);
         if (targetEn) {
            this.ctx.beginPath();
            this.ctx.moveTo(tw.pos.x, tw.pos.y);
            this.ctx.lineTo(targetEn.pos.x, targetEn.pos.y);
            this.ctx.strokeStyle = tw.type === TowerType.SNIPER ? 'rgba(220, 38, 38, 0.4)' : `rgba(255, 255, 255, 0.1)`;
            this.ctx.lineWidth = tw.type === TowerType.SNIPER ? 2 : 1;
            if (tw.type === TowerType.SNIPER) this.ctx.setLineDash([5, 5]);
            this.ctx.stroke();
            this.ctx.setLineDash([]);
         }
      }
    }

    // Towers
    for (const tw of this.towers) {
      const def = TOWER_DEFS[tw.type];
      const isHovered = dist({x: this.mouse.worldX, y: this.mouse.worldY}, tw.pos) < def.radius + 5;
      
      const realRange = def.range * (1 + this.skills[SkillType.TOWER_RANGE] * 0.2);

      // Draw Range Indicator
      this.ctx.beginPath();
      this.ctx.arc(tw.pos.x, tw.pos.y, realRange, 0, Math.PI * 2);
      this.ctx.strokeStyle = isHovered ? 'rgba(255, 255, 255, 0.3)' : 'rgba(255, 255, 255, 0.05)';
      this.ctx.lineWidth = isHovered ? 2 : 1;
      this.ctx.stroke();

      if (isHovered) {
          this.ctx.shadowColor = def.color;
          this.ctx.shadowBlur = 15;
      }
      
      this.ctx.save();
      this.ctx.translate(tw.pos.x, tw.pos.y);
      
      // Calculate rotation if targeting
      let targetRot = 0;
      if (tw.type !== TowerType.WALL && tw.targetId !== undefined) {
         const targetEn = this.enemies.find(e => e.id === tw.targetId);
         if (targetEn) {
            targetRot = angle(tw.pos, targetEn.pos);
         }
      }
      
      this.ctx.lineWidth = 4;
      this.ctx.fillStyle = def.color;
      this.ctx.strokeStyle = isHovered ? '#fff' : '#000';
      
      if (tw.type === TowerType.TURRET) {
        // Base
        this.ctx.beginPath();
        this.ctx.arc(0, 0, def.radius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
        
        // Barrel
        this.ctx.rotate(targetRot);
        this.ctx.fillStyle = '#64748b'; // stone gray
        this.ctx.fillRect(0, -def.radius*0.4, def.radius*1.5, def.radius*0.8);
        this.ctx.strokeRect(0, -def.radius*0.4, def.radius*1.5, def.radius*0.8);
      } else if (tw.type === TowerType.SNIPER) {
        // Octagon/Star base
        this.ctx.beginPath();
        for (let i = 0; i < 5; i++) {
           const a = (Math.PI * 2 / 5) * i - Math.PI/2;
           const px = Math.cos(a) * def.radius;
           const py = Math.sin(a) * def.radius;
           if (i===0) this.ctx.moveTo(px, py);
           else this.ctx.lineTo(px, py);
        }
        this.ctx.closePath();
        this.ctx.fill();
        this.ctx.stroke();

        // Long barrel
        this.ctx.rotate(targetRot);
        this.ctx.fillStyle = '#334155';
        this.ctx.fillRect(0, -3, def.radius*2.2, 6);
        this.ctx.strokeRect(0, -3, def.radius*2.2, 6);
        
        // little scope
        this.ctx.fillStyle = '#cbd5e1';
        this.ctx.fillRect(def.radius*0.5, -7, def.radius*0.6, 4);
        this.ctx.strokeRect(def.radius*0.5, -7, def.radius*0.6, 4);
      } else if (tw.type === TowerType.WALL) {
        // Block
        this.ctx.fillRect(-def.radius, -def.radius, def.radius*2, def.radius*2);
        this.ctx.strokeRect(-def.radius, -def.radius, def.radius*2, def.radius*2);
        
        // Brick Pattern
        this.ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(-def.radius, 0);
        this.ctx.lineTo(def.radius, 0);
        this.ctx.moveTo(0, -def.radius);
        this.ctx.lineTo(0, 0);
        this.ctx.moveTo(-def.radius*0.5, 0);
        this.ctx.lineTo(-def.radius*0.5, def.radius);
        this.ctx.moveTo(def.radius*0.5, 0);
        this.ctx.lineTo(def.radius*0.5, def.radius);
        this.ctx.stroke();
      }
      
      this.ctx.restore();
      this.ctx.shadowBlur = 0; // reset

      if (tw.hp < tw.maxHp || isHovered) {
        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(tw.pos.x - def.radius, tw.pos.y - def.radius - 12, def.radius*2, 6);
        this.ctx.fillStyle = '#22c55e';
        this.ctx.fillRect(tw.pos.x - def.radius + 1, tw.pos.y - def.radius - 11, (def.radius*2 - 2) * (tw.hp/tw.maxHp), 4);
      }
    }

    // Enemies
    for (const en of this.enemies) {
      const isHovered = dist({x: this.mouse.worldX, y: this.mouse.worldY}, en.pos) < en.radius;
      
      if (isHovered) {
          this.ctx.shadowColor = en.color;
          this.ctx.shadowBlur = 15;
      }
      
      let scale = 1.0;
      if (en.flashTime > 0) {
         scale = 1.2 + Math.sin(this.gameTime * 20) * 0.05;
         this.ctx.fillStyle = '#fff';
      } else {
         this.ctx.fillStyle = en.color;
      }
      
      this.ctx.strokeStyle = isHovered ? '#fff' : '#000'; // comic thick black border
      this.ctx.lineWidth = en.isBoss ? 6 : 4;

      this.ctx.save();
      this.ctx.translate(en.pos.x, en.pos.y);
      this.ctx.scale(scale, scale);
      
      this.ctx.beginPath();
      if (en.isBoss) {
         // Octagon boss
         for(let i=0; i<8; i++) {
           const a = (Math.PI*2/8) * i + this.gameTime;
           const px = Math.cos(a) * en.radius;
           const py = Math.sin(a) * en.radius;
           if (i===0) this.ctx.moveTo(px, py);
           else this.ctx.lineTo(px, py);
         }
         this.ctx.closePath();
      } else if (en.type === EnemyType.TANK) {
         this.ctx.rect(-en.radius, -en.radius*0.8, en.radius*2, en.radius*1.6);
      } else if (en.type === EnemyType.BRUTE) {
         this.ctx.rect(-en.radius, -en.radius, en.radius*2, en.radius*2);
      } else if (en.type === EnemyType.RUNNER) {
         // Point in direction of velocity or just a sharp triangle
         const rot = this.gameTime * 5;
         this.ctx.moveTo(Math.cos(rot) * en.radius, Math.sin(rot) * en.radius);
         this.ctx.lineTo(Math.cos(rot + 2.4) * en.radius, Math.sin(rot + 2.4) * en.radius);
         this.ctx.lineTo(Math.cos(rot - 2.4) * en.radius, Math.sin(rot - 2.4) * en.radius);
         this.ctx.closePath();
      } else if (en.type === EnemyType.SWARMER) {
         // Diamond
         this.ctx.moveTo(0, -en.radius);
         this.ctx.lineTo(en.radius, 0);
         this.ctx.lineTo(0, en.radius);
         this.ctx.lineTo(-en.radius, 0);
         this.ctx.closePath();
      } else { // GRUNT
         // Hexagon
         for(let i=0; i<6; i++) {
           const a = (Math.PI*2/6) * i + this.gameTime;
           const px = Math.cos(a) * en.radius;
           const py = Math.sin(a) * en.radius;
           if (i===0) this.ctx.moveTo(px, py);
           else this.ctx.lineTo(px, py);
         }
         this.ctx.closePath();
      }
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.shadowBlur = 0; // reset

      // inner shadow/highlight
      if (!en.isBoss && en.flashTime <= 0) {
        this.ctx.beginPath();
        if (en.type === EnemyType.TANK || en.type === EnemyType.BRUTE) {
           this.ctx.rect(-en.radius*0.5, -en.radius*0.5, en.radius*0.4, en.radius*0.4);
        } else {
           this.ctx.arc(-en.radius*0.3, -en.radius*0.3, en.radius*0.2, 0, Math.PI*2);
        }
        this.ctx.fillStyle = 'rgba(255,255,255,0.4)';
        this.ctx.fill();
      }
      this.ctx.restore();

      this.ctx.fillStyle = '#000';
      this.ctx.fillRect(en.pos.x - en.radius, en.pos.y - en.radius - 12, en.radius*2, 8);
      this.ctx.fillStyle = '#ef4444';
      this.ctx.fillRect(en.pos.x - en.radius + 1, en.pos.y - en.radius - 11, ((en.radius*2)-2) * (en.hp/en.maxHp), 6);
    }

    // Player
    const aimAngle = this.player.aimAngle;
    
    this.ctx.save();
    this.ctx.translate(this.player.pos.x, this.player.pos.y);
    this.ctx.rotate(aimAngle);

    // Player body
    this.ctx.fillStyle = '#22c55e'; // green-500
    this.ctx.strokeStyle = '#000';
    this.ctx.lineWidth = 4;
    this.ctx.beginPath();
    this.ctx.moveTo(15, 0);
    this.ctx.lineTo(-10, -12);
    this.ctx.lineTo(-5, 0);
    this.ctx.lineTo(-10, 12);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.stroke();

    // Visor/Cockpit
    this.ctx.fillStyle = '#ec4899'; // pink-500
    this.ctx.beginPath();
    this.ctx.moveTo(5, 0);
    this.ctx.lineTo(0, -5);
    this.ctx.lineTo(-3, 0);
    this.ctx.lineTo(0, 5);
    this.ctx.closePath();
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.restore();

    // Gun Barrel (attached to player)
    this.ctx.strokeStyle = '#000';
    this.ctx.lineWidth = 8;
    this.ctx.beginPath();
    this.ctx.moveTo(this.player.pos.x + Math.cos(aimAngle) * 5, this.player.pos.y + Math.sin(aimAngle) * 5);
    this.ctx.lineTo(this.player.pos.x + Math.cos(aimAngle) * 24, this.player.pos.y + Math.sin(aimAngle) * 24);
    this.ctx.stroke();
    
    this.ctx.strokeStyle = '#bbf7d0'; // green-200
    this.ctx.lineWidth = 4;
    this.ctx.beginPath();
    this.ctx.moveTo(this.player.pos.x + Math.cos(aimAngle) * 5, this.player.pos.y + Math.sin(aimAngle) * 5);
    this.ctx.lineTo(this.player.pos.x + Math.cos(aimAngle) * 22, this.player.pos.y + Math.sin(aimAngle) * 22);
    this.ctx.stroke();

    // Bullets
    for (const b of this.bullets) {
      this.ctx.fillStyle = b.color;
      this.ctx.strokeStyle = '#000';
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      // elongate bullets based on velocity
      const ba = Math.atan2(b.vel.y, b.vel.x);
      this.ctx.ellipse(b.pos.x, b.pos.y, b.radius*2, b.radius, ba, 0, Math.PI*2);
      this.ctx.fill();
      this.ctx.stroke();
    }

    // Particles
    for (const p of this.particles) {
      this.ctx.fillStyle = p.color;
      this.ctx.strokeStyle = '#000';
      this.ctx.lineWidth = 2;
      this.ctx.globalAlpha = 1 - (p.life / p.maxLife);
      this.ctx.beginPath();
      
      const scl = 1 - (p.life/p.maxLife);
      this.ctx.rect(p.pos.x - p.radius*scl, p.pos.y - p.radius*scl, p.radius*2*scl, p.radius*2*scl);
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.globalAlpha = 1.0;
    }

    // Floating text (Damage / XP)
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    for (const ft of this.floatingTexts) {
      this.ctx.save();
      this.ctx.translate(ft.pos.x, ft.pos.y);
      const s = 1 - (ft.life / ft.maxLife);
      this.ctx.scale(1 + ft.life, 1 + ft.life); // pop scale up
      this.ctx.globalAlpha = s;
      
      this.ctx.font = `900 ${ft.size}px 'Orbitron', system-ui`;
      this.ctx.lineWidth = 4;
      this.ctx.strokeStyle = '#000';
      this.ctx.strokeText(ft.text, 0, 0);
      this.ctx.fillStyle = ft.color;
      this.ctx.fillText(ft.text, 0, 0);

      this.ctx.restore();
    }

    // Build Mode Preview
    if (this.buildMode !== null) {
      const def = TOWER_DEFS[this.buildMode];
      const cx = this.mouse.worldX;
      const cy = this.mouse.worldY;
      
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      this.ctx.lineWidth = 2;
      this.ctx.setLineDash([10, 10]);
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, def.range * SKILL_DEFS[SkillType.TOWER_RANGE].getMultiplier(this.skills[SkillType.TOWER_RANGE]), 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.setLineDash([]);

      this.ctx.fillStyle = this.player.iron >= def.cost ? 'rgba(34, 197, 94, 0.5)' : 'rgba(239, 68, 68, 0.5)';
      this.ctx.strokeStyle = '#000';
      this.ctx.lineWidth = 2;
      
      this.ctx.save();
      this.ctx.translate(cx, cy);

      if (this.buildMode === TowerType.TURRET) {
        this.ctx.beginPath();
        this.ctx.arc(0, 0, def.radius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
      } else if (this.buildMode === TowerType.SNIPER) {
        this.ctx.beginPath();
        for (let i = 0; i < 5; i++) {
           const a = (Math.PI * 2 / 5) * i - Math.PI/2;
           const px = Math.cos(a) * def.radius;
           const py = Math.sin(a) * def.radius;
           if (i===0) this.ctx.moveTo(px, py);
           else this.ctx.lineTo(px, py);
        }
        this.ctx.closePath();
        this.ctx.fill();
        this.ctx.stroke();
      } else if (this.buildMode === TowerType.WALL) {
        this.ctx.fillRect(-def.radius, -def.radius, def.radius*2, def.radius*2);
        this.ctx.strokeRect(-def.radius, -def.radius, def.radius*2, def.radius*2);
      }
      this.ctx.restore();
    }

    this.ctx.restore(); // Restore camera transform

    // UI Overlay / Joysticks
    this.ctx.save();
    this.ctx.lineWidth = 4;
    this.ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    this.ctx.fillStyle = 'rgba(255,255,255,0.2)';

    if (this.joystickLeft.active) {
       this.ctx.beginPath();
       this.ctx.arc(this.joystickLeft.startX, this.joystickLeft.startY, 40, 0, Math.PI*2);
       this.ctx.fill();
       this.ctx.stroke();

       this.ctx.beginPath();
       this.ctx.arc(this.joystickLeft.currX, this.joystickLeft.currY, 20, 0, Math.PI*2);
       this.ctx.fillStyle = 'rgba(255,255,255,0.6)';
       this.ctx.fill();
    }

    if (this.joystickRight.active) {
       this.ctx.beginPath();
       this.ctx.arc(this.joystickRight.startX, this.joystickRight.startY, 40, 0, Math.PI*2);
       this.ctx.fillStyle = 'rgba(255,255,255,0.2)';
       this.ctx.fill();
       this.ctx.stroke();

       this.ctx.beginPath();
       this.ctx.arc(this.joystickRight.currX, this.joystickRight.currY, 20, 0, Math.PI*2);
       this.ctx.fillStyle = 'rgba(255,255,255,0.6)';
       this.ctx.fill();
    }

    this.ctx.restore();

    if (this.isNight) {
       const grad = this.ctx.createRadialGradient(
           this.canvas.width/2, this.canvas.height/2, 100,
           this.canvas.width/2, this.canvas.height/2, this.canvas.width/1.5
       );
       grad.addColorStop(0, 'rgba(0,0,0,0)');
       grad.addColorStop(1, 'rgba(76, 29, 149, 0.5)'); // purple-900 tint instead of black
       this.ctx.fillStyle = grad;
       this.ctx.fillRect(0,0,this.canvas.width, this.canvas.height);
    }
  }
}
