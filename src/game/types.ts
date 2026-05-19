export interface Vector2 {
  x: number;
  y: number;
}

export interface Player {
  pos: Vector2;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  iron: number;
  xp: number;
  xpNeeded: number;
  level: number;
  skillPoints: number;
  shootCooldown: number;
  lastShootTime: number;
  aimAngle: number;
  inventory: Record<ResourceType, number>;
  activePowerups: string[];
  // New dash and combat fields
  dashCooldown: number;
  lastDashTime: number;
  isDashing: boolean;
  dashDuration: number;
  shotCount: number;
}

export enum EnemyType {
  GRUNT,
  RUNNER,
  BRUTE,
  SWARMER,
  TANK,
  BOSS,
  // New Regional Variants
  STORM_STALKER, // Desert - High Speed, Cloaking
  TOXIC_TICK,    // Toxic - Explodes on death
  MAGMA_MAW,    // Volcanic - Leaves fire trails
  CYBER_SENTRY,  // Tech - Ranged projectiles
  VOID_WRAITH,   // Tech - Teleports behind player
  BONE_CRUSHER,  // Volcanic - Heavy stun attacks
  GLITCH_BEE,    // Tech - Rapid swarm
  PLASMA_FIEND,  // Volcanic - Piercing laser
}

export enum ResourceType {
  IRON = 'IRON',
  STORM_CORE = 'STORM_CORE',
  TOXIC_GLAND = 'TOXIC_GLAND',
  MAGMA_SHARD = 'MAGMA_SHARD',
  CYBER_CHIP = 'CYBER_CHIP',
  VOID_ESSENCE = 'VOID_ESSENCE'
}

export interface Enemy {
  id: number;
  type: EnemyType;
  pos: Vector2;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackCooldown: number;
  lastAttackTime: number;
  color: string;
  outlineColor: string;
  isBoss: boolean;
  xpValue: number;
  flashTime: number;
  resType: ResourceType;
}

export enum TowerType {
  TURRET,
  SNIPER,
  WALL,
}

export interface TowerDef {
  cost: number;
  hp: number;
  radius: number;
  range: number;
  damage: number;
  fireRate: number; // bullets per second
  color: string;
  label: string;
  description: string;
}

export const TOWER_DEFS: Record<TowerType, TowerDef> = {
  [TowerType.TURRET]: { cost: 20, hp: 100, radius: 15, range: 250, damage: 10, fireRate: 2, color: '#f97316', label: 'Turret', description: 'Basic rapid-fire defense' },
  [TowerType.SNIPER]: { cost: 50, hp: 60, radius: 15, range: 500, damage: 35, fireRate: 0.5, color: '#a855f7', label: 'Sniper', description: 'Long-range high damage' },
  [TowerType.WALL]: { cost: 10, hp: 300, radius: 20, range: 0, damage: 0, fireRate: 0, color: '#14b8a6', label: 'Wall', description: 'Blocks enemies, high health' },
};

export interface Tower {
  id: number;
  type: TowerType;
  pos: Vector2;
  hp: number;
  maxHp: number;
  lastShootTime: number;
  targetId?: number;
}

export interface Bullet {
  id: number;
  pos: Vector2;
  vel: Vector2;
  radius: number;
  damage: number;
  life: number;
  isEnemy: boolean;
  color: string;
}

export interface Particle {
  pos: Vector2;
  vel: Vector2;
  color: string;
  life: number;
  maxLife: number;
  radius: number;
}

export interface IronDrop {
  id: number;
  pos: Vector2;
  amount: number;
  life: number;
  resourceType: ResourceType;
}

export interface XpDrop {
  id: number;
  pos: Vector2;
  amount: number;
  life: number;
}

export interface FloatingText {
  id: number;
  pos: Vector2;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  vel: Vector2;
  size: number;
}

export enum SkillType {
  PLAYER_SPEED = 'PLAYER_SPEED',
  PLAYER_DAMAGE = 'PLAYER_DAMAGE',
  PLAYER_MAX_HP = 'PLAYER_MAX_HP',
  TOWER_DAMAGE = 'TOWER_DAMAGE',
  TOWER_RANGE = 'TOWER_RANGE',
  TOWER_FIRE_RATE = 'TOWER_FIRE_RATE',
}

export const SKILL_DEFS: Record<SkillType, { name: string; desc: string; maxLevel: number; getMultiplier: (level: number) => number }> = {
  [SkillType.PLAYER_SPEED]: { name: "Agility", desc: "+10% Move Speed", maxLevel: 5, getMultiplier: l => 1 + (l * 0.1) },
  [SkillType.PLAYER_DAMAGE]: { name: "Firepower", desc: "+20% Player Damage", maxLevel: 5, getMultiplier: l => 1 + (l * 0.2) },
  [SkillType.PLAYER_MAX_HP]: { name: "Durability", desc: "+25 Max HP", maxLevel: 4, getMultiplier: l => 1 + (l * 0.25) },
  [SkillType.TOWER_DAMAGE]: { name: "Tower payload", desc: "+15% Tower Damage", maxLevel: 5, getMultiplier: l => 1 + (l * 0.15) },
  [SkillType.TOWER_RANGE]: { name: "Tower optics", desc: "+10% Tower Range", maxLevel: 3, getMultiplier: l => 1 + (l * 0.1) },
  [SkillType.TOWER_FIRE_RATE]: { name: "Overclock", desc: "+15% Tower Fire Rate", maxLevel: 4, getMultiplier: l => 1 + (l * 0.15) },
};

export interface UIState {
  hp: number;
  maxHp: number;
  iron: number;
  wave: number;
  isNight: boolean;
  dayTimeRemaining: number;
  fps: number;
  // New XP and Combo fields
  level: number;
  xp: number;
  xpNeeded: number;
  skillPoints: number;
  skills: Record<SkillType, number>;
  combo: number;
  comboMultiplier: number;
  inventory: Record<ResourceType, number>;
  activePowerups: string[];
  pendingPowerups: PowerUpCard[] | null;
  settings: {
    musicVol: number;
    sfxVol: number;
    graphicsQuality: 'Low' | 'Medium' | 'High';
  };
}

export interface PowerUpCard {
  id: string;
  name: string;
  description: string;
  rarity: 'Common' | 'Rare' | 'Epic';
}
