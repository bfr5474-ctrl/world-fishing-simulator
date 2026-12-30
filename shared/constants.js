// Shared authoritative simulation & world constants

export const TICK_RATE = 20; // Server simulation frequency (Hz)
export const TICK_DT = 1 / TICK_RATE;
export const SNAPSHOT_INTERVAL_MS = 50;
export const INTERP_DELAY_MS = 110;

export const WORLD_SIZE = 480;
export const WORLD_HALF = WORLD_SIZE / 2;
export const PLAYABLE_BOUND = 220;

export const SEA_LEVEL = 0.0;
export const TOWN_QUAY_HEIGHT = 2.2;
export const PIER_HEIGHT = 1.65;
export const LAKE_LEVEL = 8.0;

// Player movement physics (shared identically between server & client)
export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.78;
export const PLAYER_EYE_HEIGHT = 1.62;
export const PLAYER_CROUCH_EYE = 1.05;

export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 7.9;
export const CROUCH_SPEED = 2.4;
export const WADE_SPEED_FACTOR = 0.65;
export const GRAVITY = 21.0;
export const JUMP_VELOCITY = 7.8;
export const MAX_DT = 0.1;
export const MAX_STEP_HEIGHT = 0.85;
export const MAX_WALKABLE_DEPTH = 1.15; // Players can wade up to waist deep, not walk into ocean abyss

// Time & weather cycle
export const DEFAULT_WORLD_TIME = 8.35; // Crisp golden morning hours (0..24)
export const GAME_HOURS_PER_REAL_SECOND = 1 / 90; // Full 24h cycle ~ 36 real minutes

export const WEATHER_TYPES = [
  'clear',
  'partly_cloudy',
  'overcast',
  'rain',
  'fog'
];

export const WEATHER_META = {
  clear: { label: 'Clear Skies', wind: 0.25, waveScale: 0.75, fogDensity: 0.0022, rainIntensity: 0.0, cloudCover: 0.18 },
  partly_cloudy: { label: 'Coastal Breeze', wind: 0.45, waveScale: 1.0, fogDensity: 0.0028, rainIntensity: 0.0, cloudCover: 0.48 },
  overcast: { label: 'Overcast', wind: 0.65, waveScale: 1.25, fogDensity: 0.0044, rainIntensity: 0.0, cloudCover: 0.82 },
  rain: { label: 'Coastal Rain', wind: 0.9, waveScale: 1.65, fogDensity: 0.0068, rainIntensity: 1.0, cloudCover: 0.94 },
  fog: { label: 'Harbour Fog', wind: 0.3, waveScale: 0.65, fogDensity: 0.0145, rainIntensity: 0.0, cloudCover: 0.76 }
};

export const CAMERA_MODES = {
  FIRST_PERSON: 'first',
  THIRD_PERSON: 'third'
};

export const CHAT_MAX_LENGTH = 240;
export const MAX_DISPLAY_NAME_LENGTH = 20;
