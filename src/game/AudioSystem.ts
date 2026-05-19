export class AudioSystem {
  context: AudioContext | null = null;
  isEnabled: boolean = false;
  
  // Settings
  musicVol: number = 0.3;
  sfxVol: number = 0.5;

  // Music State
  musicNode: OscillatorNode | null = null;
  musicGain: GainNode | null = null;

  init() {
    if (!this.context) {
      try {
        this.context = new (window.AudioContext || (window as any).webkitAudioContext)();
        this.isEnabled = true;
        this.startMusic();
      } catch (e) {
        console.warn("AudioContext could not be initialized", e);
      }
    }
    if (this.context && this.context.state === 'suspended') {
      this.context.resume();
    }
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music;
    this.sfxVol = sfx;
    if (this.musicGain && this.context) {
      this.musicGain.gain.setTargetAtTime(this.musicVol * 0.1, this.context.currentTime, 0.1);
    }
  }

  startMusic() {
    if (!this.context || !this.isEnabled) return;
    
    // Simple synthesized drone/music
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(55, this.context.currentTime); // low A
    
    gain.gain.setValueAtTime(0, this.context.currentTime);
    gain.gain.linearRampToValueAtTime(this.musicVol * 0.1, this.context.currentTime + 2);
    
    osc.connect(gain);
    gain.connect(this.context.destination);
    
    osc.start();
    this.musicNode = osc;
    this.musicGain = gain;

    // Add a second harmonic
    const osc2 = this.context.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(110, this.context.currentTime);
    const gain2 = this.context.createGain();
    gain2.gain.setValueAtTime(0, this.context.currentTime);
    gain2.gain.linearRampToValueAtTime(this.musicVol * 0.05, this.context.currentTime + 3);
    osc2.connect(gain2);
    gain2.connect(this.context.destination);
    osc2.start();
  }

  playTone(freq: number, type: OscillatorType, duration: number, vol: number = 0.1, slideFreq?: number) {
    if (!this.isEnabled || !this.context) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    
    const finalVol = vol * this.sfxVol;
    
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.context.currentTime);
    if (slideFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideFreq, this.context.currentTime + duration);
    }

    gain.gain.setValueAtTime(finalVol, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.context.destination);

    osc.start();
    osc.stop(this.context.currentTime + duration);
  }
  
  playNoise(duration: number, vol: number = 0.1) {
    if (!this.isEnabled || !this.context) return;
    const finalVol = vol * this.sfxVol;
    const bufferSize = this.context.sampleRate * duration;
    const buffer = this.context.createBuffer(1, bufferSize, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }
    const noise = this.context.createBufferSource();
    noise.buffer = buffer;
    
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, this.context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(100, this.context.currentTime + duration);

    const gain = this.context.createGain();
    gain.gain.setValueAtTime(finalVol, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.context.destination);

    noise.start();
  }

  playerShoot() {
    this.playTone(400, 'square', 0.1, 0.05, 100);
  }

  towerShoot(type: number) {
    if (type === 0) { // Turret
      this.playTone(800, 'sawtooth', 0.08, 0.02, 400);
    } else if (type === 1) { // Sniper
      this.playTone(150, 'square', 0.3, 0.08, 50);
      this.playNoise(0.2, 0.05);
    }
  }

  enemyDeath(isBoss: boolean) {
    this.playNoise(isBoss ? 0.8 : 0.2, isBoss ? 0.3 : 0.1);
    if (isBoss) {
        this.playTone(100, 'sawtooth', 0.8, 0.2, 40);
    }
  }

  collectIron() {
    this.playTone(800, 'sine', 0.1, 0.05, 1200);
  }
  
  collectXp() {
    this.playTone(1600, 'sine', 0.05, 0.03, 2000);
  }

  levelUp() {
    this.playTone(440, 'square', 0.2, 0.1);
    setTimeout(() => this.playTone(554, 'square', 0.2, 0.1), 100);
    setTimeout(() => this.playTone(659, 'square', 0.4, 0.1), 200);
  }

  playerHit() {
    this.playNoise(0.3, 0.2);
    this.playTone(150, 'sawtooth', 0.3, 0.2, 50);
  }

  dash() {
    this.playTone(200, 'sine', 0.2, 0.1, 800);
    this.playNoise(0.1, 0.05);
  }
  
  error() {
      this.playTone(200, 'sawtooth', 0.2, 0.1, 150);
  }
}
