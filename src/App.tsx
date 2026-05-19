import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/GameEngine';
import { SkillType, SKILL_DEFS, TowerType, TOWER_DEFS, UIState, ResourceType } from './game/types';
import { Shield, Coins, Clock, Crosshair, AlertTriangle, Cpu, Zap, Star, ChevronsUp, Cross, Pause, Play, Settings} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [uiState, setUiState] = useState<UIState>(() => {
    const savedSettings = localStorage.getItem('ironScavengerSettings');
    const settings = savedSettings ? JSON.parse(savedSettings) : {
      musicVol: 0.5,
      sfxVol: 0.5,
      graphicsQuality: 'High'
    };

    return {
      hp: 100, maxHp: 100, iron: 200, wave: 0, isNight: false, dayTimeRemaining: 30, fps: 60,
      level: 1, xp: 0, xpNeeded: 100, skillPoints: 0, 
      skills: { [SkillType.PLAYER_SPEED]: 0, [SkillType.PLAYER_DAMAGE]: 0, [SkillType.PLAYER_MAX_HP]: 0, [SkillType.TOWER_DAMAGE]: 0, [SkillType.TOWER_RANGE]: 0, [SkillType.TOWER_FIRE_RATE]: 0 },
      combo: 0, comboMultiplier: 1.0,
      inventory: {
        IRON: 0, STORM_CORE: 0, TOXIC_GLAND: 0, MAGMA_SHARD: 0, CYBER_CHIP: 0, VOID_ESSENCE: 0
      },
      activePowerups: [],
      pendingPowerups: null,
      settings
    };
  });

  const [buildMode, setBuildMode] = useState<TowerType | null>(null);
  const [showSkills, setShowSkills] = useState(false);
  const [techTab, setTechTab] = useState<'basic' | 'advanced'>('basic');
  const [showSettings, setShowSettings] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [introStep, setIntroStep] = useState(0);

  // Persistence Logic
  const saveGameState = async () => {
    if (!engineRef.current || !hasStarted) return;
    
    // Validate current state before saving
    if (uiState.hp <= 0) {
       await Preferences.remove({ key: 'ironScavengerGameState' });
       return;
    }

    const engineState = engineRef.current.getState();
    const appState = {
      hasStarted,
      introStep,
      isPaused
    };

    try {
      const data = JSON.stringify({ engineState, appState, timestamp: Date.now() });
      await Preferences.set({
        key: 'ironScavengerGameState',
        value: data
      });
      // Create a backup
      await Preferences.set({
        key: 'ironScavengerGameState_backup',
        value: data
      });
    } catch (e) {
      console.error("Failed to save game state", e);
    }
  };

  const loadGameState = async () => {
    try {
      let { value } = await Preferences.get({ key: 'ironScavengerGameState' });
      
      // Try backup if main is missing
      if (!value) {
        const backup = await Preferences.get({ key: 'ironScavengerGameState_backup' });
        value = backup.value;
      }

      if (value) {
        const data = JSON.parse(value);
        if (!data.engineState || !data.appState || !data.engineState.player) return;

        const { engineState, appState } = data;
        
        // Restore App State instantly
        setHasStarted(appState.hasStarted);
        setIntroStep(appState.introStep);
        setIsPaused(true); 

        // Apply engine state as soon as it exists
        const checkEngine = setInterval(() => {
          if (engineRef.current) {
            engineRef.current.loadState(engineState);
            clearInterval(checkEngine);
          }
        }, 50);
        setTimeout(() => clearInterval(checkEngine), 3000);
      }
    } catch (e) {
      console.error("Recovery failed", e);
    }
  };

  useEffect(() => {
    loadGameState();

    const appStateListener = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        saveGameState();
      } else if (engineRef.current) {
        engineRef.current.setPaused(true);
        setIsPaused(true);
      }
    });

    const autoSave = setInterval(saveGameState, 5000);

    return () => {
      appStateListener.then(l => l.remove());
      clearInterval(autoSave);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('ironScavengerSettings', JSON.stringify(uiState.settings));
    if (engineRef.current) {
      engineRef.current.updateSettings(uiState.settings);
    }
  }, [uiState.settings.musicVol, uiState.settings.sfxVol, uiState.settings.graphicsQuality]);

  // Optimized Build Handler
  const handleSetBuildMode = React.useCallback((t: TowerType | null) => {
    setBuildMode(t);
  }, []);

  const introStory = [
    { text: "YEAR 20XX: The Earth has run out of Iron. Yes, even the stuff in spinach.", sub: "Society has collapsed. Toasters are now currency." },
    { text: "YOU: A low-budget scavenger with a dream and a very rusty vacuum cleaner.", sub: "Mission: Steal iron from the Desert Drones. Don't ask why they have it." },
    { text: "THE PLAN: Land, grab the shiny bits, and try not to get 'de-atomized'.", sub: "Insurance not included. Good luck, Scrappy!" }
  ];

  useEffect(() => {
    if (!canvasRef.current || !hasStarted || introStep < introStory.length) return;
    
    const handleContext = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', handleContext);

    const engine = new GameEngine(canvasRef.current, setUiState);
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.stop();
      document.removeEventListener('contextmenu', handleContext);
    };
  }, [hasStarted, introStep]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setBuildMode(buildMode);
    }
  }, [buildMode]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (engineRef.current && engineRef.current.buildMode !== buildMode) {
        setBuildMode(engineRef.current.buildMode);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [buildMode]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setPaused(showSkills || showSettings || isPaused);
    }
  }, [showSkills, showSettings, isPaused]);

  // UI State Memoization for Performance
  const memoizedUI = React.useMemo(() => uiState, [
    uiState.hp, uiState.iron, uiState.wave, uiState.xp, 
    uiState.level, uiState.skillPoints, uiState.isNight,
    uiState.dayTimeRemaining, uiState.combo
  ]);

  const handleUpgrade = (type: SkillType) => {
    if (engineRef.current) {
      engineRef.current.upgradeSkill(type);
    }
  };

  const handleAdvancedUpgrade = (id: string, cost: Record<string, number>) => {
    if (engineRef.current) {
      engineRef.current.purchaseAdvancedSkill(id, cost);
    }
  };

  const skillData = [
    {
      id: 'blazing_speed',
      name: 'Blazing Speed',
      desc: 'Upon rolling, you have 50% chance to gain 50% movement speed for 2 sec.',
      trigger: 'Triggered by rolling',
      icon: '🔥',
      color: 'bg-orange-500',
      pos: { x: 50, y: 10 }
    },
    {
      id: 'judgement',
      name: 'Judgement of Command',
      desc: 'Judgement taunts enemies hit, forcing them to attack you.',
      trigger: 'Passive',
      icon: '⚖️',
      color: 'bg-yellow-500',
      pos: { x: 30, y: 40 }
    },
    {
      id: 'blood_barrage',
      name: 'Blood Barrage',
      desc: 'Barrage arrow hits heal you by 1.4.',
      trigger: 'On Hit',
      icon: '🏹',
      color: 'bg-red-500',
      pos: { x: 70, y: 40 }
    },
    {
      id: 'holy_water',
      name: 'Holy Water Spring',
      desc: 'Springwater removes 1 negative effect from allies and deals extra 0.2 damage to undead.',
      trigger: 'Passive',
      icon: '💧',
      color: 'bg-blue-400',
      pos: { x: 50, y: 70 }
    }
  ];

  if (!hasStarted) {
     return (
        <div className="min-h-screen bg-bg-dark text-text-main font-display flex flex-col items-center justify-center p-4 overflow-hidden relative">
           {/* Animated Pixel Background Grid */}
           <div className="absolute inset-0 opacity-10 pointer-events-none bg-[radial-gradient(#7C3AED_1px,transparent_1px)] [background-size:20px_20px] animate-[pulse_4s_infinite]"></div>
           
           <div className="flex flex-col items-center justify-center gap-12 w-full max-w-6xl z-10 animate-in fade-in zoom-in duration-700">
              
              {/* Logo/Branding */}
              <div className="flex flex-col items-center transform -rotate-1">
                 <div className="bg-primary text-white px-3 py-1 font-display text-[10px] mb-4 pixel-border-sm animate-bounce">
                    VER 1.2.0-PROD
                 </div>
                 <h1 className="text-4xl sm:text-7xl font-display mb-4 tracking-tighter text-white drop-shadow-[0_6px_0_#7C3AED] text-center leading-tight">
                    IRON<br/>SCAVENGER
                 </h1>
                 <p className="font-ui text-xl sm:text-3xl text-secondary mb-8 bg-black/40 px-6 py-2 pixel-border-sm">
                   // RECLAIM THE FORGOTTEN METAL
                 </p>
              </div>

              {/* Action Area */}
              <div className="flex flex-col items-center gap-8 w-full max-w-sm">
                 <button 
                    onClick={() => setHasStarted(true)}
                    className="group relative w-full py-6 bg-accent hover:bg-rose-400 text-white font-display text-2xl pixel-border pixel-shadow active:translate-x-1 active:translate-y-1 active:shadow-none transition-all"
                 >
                    <span className="relative z-10 flex items-center justify-center gap-4">
                       <Play size={24} fill="white" /> INITIALIZE
                    </span>
                 </button>
                 
                 <div className="grid grid-cols-2 gap-4 w-full">
                    <button className="py-3 bg-primary/20 hover:bg-primary/40 border-2 border-primary text-primary font-ui text-lg pixel-border-sm transition-colors">ARCHIVES</button>
                    <button onClick={() => setShowSettings(true)} className="py-3 bg-primary/20 hover:bg-primary/40 border-2 border-primary text-primary font-ui text-lg pixel-border-sm transition-colors">SYSTEM</button>
                 </div>
              </div>
           </div>

           {/* Footer */}
           <div className="absolute bottom-8 w-full flex justify-between px-12 font-ui text-sm text-secondary/50 uppercase tracking-[0.3em]">
             <div>[ DEVICE: MOBILE_ACTIVE ]</div>
             <div>(C) 20XX SCAVENGER_CORP</div>
           </div>
        </div>
     )
  }

  if (hasStarted && introStep < introStory.length) {
    return (
      <div className="min-h-screen bg-black text-white font-ui flex flex-col items-center justify-center p-6 text-center overflow-hidden">
        <div className="max-w-md animate-in fade-in zoom-in duration-500">
          <p className="text-xs font-display text-lime-400 mb-2 uppercase tracking-[0.2em]">Incoming Transmission...</p>
          <h2 className="text-2xl sm:text-3xl font-black mb-4 text-white leading-tight uppercase italic">{introStory[introStep].text}</h2>
          <p className="text-base text-slate-400 font-bold mb-8 italic">"{introStory[introStep].sub}"</p>
          
          <button 
            onClick={() => setIntroStep(s => s + 1)}
            className="px-6 py-2 bg-white text-black font-black text-sm border-2 border-white hover:bg-transparent hover:text-white transition-all uppercase tracking-widest"
          >
            {introStep === introStory.length - 1 ? "Drop Zone Inbound!" : "Next Message"}
          </button>
        </div>
        <div className="absolute bottom-4 text-[10px] text-slate-700 font-display">COMM-LINK STABLE v1.0.4</div>
      </div>
    );
  }

  if (uiState.hp <= 0) {
    return (
      <div className="min-h-screen bg-bg-dark text-white font-display flex flex-col items-center justify-center p-6 overflow-hidden">
        {/* Static noise effect */}
        <div className="absolute inset-0 opacity-5 pointer-events-none bg-[url('https://media.giphy.com/media/oEI9uWU0WMrQmZJICG/giphy.gif')] bg-cover"></div>
        
        <div className="flex flex-col items-center z-10 animate-in fade-in slide-in-from-top-12 duration-700">
           <h1 className="text-4xl sm:text-7xl font-display mb-8 tracking-widest text-accent drop-shadow-[0_8px_0_#000] uppercase italic">Wasted</h1>
           <div className="bg-accent/10 border-2 border-accent p-6 pixel-shadow mb-12 max-w-md text-center">
             <p className="font-ui text-xl text-white mb-2 uppercase tracking-tighter font-black">Core Critical Failure</p>
             <p className="font-ui text-sm text-secondary uppercase opacity-50 tracking-[0.2em]">Connection Severed...</p>
           </div>
        </div>
        
        <div className="grid grid-cols-2 gap-8 mb-16 w-full max-w-lg z-10">
          <div className="bg-bg-dark border-2 border-primary p-6 text-center pixel-shadow transform -rotate-2 hover:rotate-0 transition-transform">
            <div className="font-display text-[8px] text-secondary mb-3 uppercase tracking-widest">WAVES SURVIVED</div>
            <div className="text-4xl text-white font-display drop-shadow-[2px_2px_0_#7C3AED]">{uiState.wave}</div>
          </div>
          <div className="bg-bg-dark border-2 border-primary p-6 text-center pixel-shadow transform rotate-2 hover:rotate-0 transition-transform">
            <div className="font-display text-[8px] text-secondary mb-3 uppercase tracking-widest">FINAL SYNC</div>
            <div className="text-4xl text-white font-display drop-shadow-[2px_2px_0_#7C3AED]">{uiState.level}</div>
          </div>
        </div>
        
        <button 
          onClick={async () => {
            await Preferences.remove({ key: 'ironScavengerGameState' });
            await Preferences.remove({ key: 'ironScavengerGameState_backup' });
            window.location.reload();
          }} 
          className="group relative px-12 py-6 bg-primary hover:bg-secondary text-white font-display text-xl pixel-border pixel-shadow active:translate-x-1 active:translate-y-1 active:shadow-none transition-all"
        >
          RE-INITIALIZE
        </button>

        <div className="mt-16 font-ui text-[10px] text-secondary/30 uppercase tracking-[0.6em] z-10">
          RECOVERED_IRON: {uiState.iron} UNITS
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-screen overflow-hidden bg-amber-400 select-none font-ui touch-none">
      {/* Game Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 block touch-none"></canvas>

      {/* Screen flash if hit */}
      <div className={`absolute inset-0 pointer-events-none transition-opacity duration-75 mix-blend-overlay bg-red-500 ${uiState.hp < uiState.maxHp && engineRef.current?.screenShake && engineRef.current.screenShake > 4 ? 'opacity-30' : 'opacity-0'}`}></div>

      {/* HUD Layer */}
      <div className="absolute inset-0 pointer-events-none p-2 sm:p-4 flex flex-col justify-between overflow-hidden font-ui">
        
        {/* Top Header Grid */}
        <div className="flex justify-between items-start gap-2">
          
          {/* Left: Player Stats */}
          <div className="flex flex-col gap-2 relative pointer-events-auto items-start">
            
            {/* HP Bar Pixel Style */}
            <div className="bg-bg-dark border-2 border-primary p-2 shrink-0 pixel-shadow w-48 sm:w-64">
              <div className="flex justify-between items-center mb-1">
                <span className="font-display text-secondary text-[8px] sm:text-[10px] tracking-tighter flex items-center gap-1 uppercase">
                  <Shield size={12} fill="currentColor" /> Hull Integrity
                </span>
                <span className="font-display text-white text-[8px] sm:text-[10px]">{uiState.hp}</span>
              </div>
              <div className="w-full bg-slate-900 h-3 border-2 border-black overflow-hidden relative">
                <div className="bg-accent h-full transition-all ease-linear relative" style={{ width: `${(uiState.hp / uiState.maxHp) * 100}%` }}>
                  <div className="absolute inset-0 opacity-20 bg-[repeating-linear-gradient(90deg,transparent,transparent_2px,#000_2px,#000_4px)]"></div>
                </div>
              </div>
            </div>

            {/* Level & XP */}
            <div className="bg-bg-dark border-2 border-primary p-2 flex items-center gap-3 pixel-shadow w-48 sm:w-64">
               <div className="bg-primary text-white border-2 border-black w-10 h-10 flex items-center justify-center font-display text-sm flex-shrink-0">
                 {uiState.level}
               </div>
               <div className="flex-grow">
                 <div className="flex justify-between text-[8px] font-display text-secondary mb-1 uppercase">
                   <span>Sync</span>
                   <span>{Math.floor((uiState.xp / uiState.xpNeeded) * 100)}%</span>
                 </div>
                 <div className="w-full bg-slate-900 h-2 border-2 border-black overflow-hidden">
                   <div className="bg-secondary h-full transition-all ease-linear" style={{ width: `${(uiState.xp / uiState.xpNeeded) * 100}%` }}></div>
                 </div>
               </div>
            </div>
            
            {/* Action Buttons */}
            <div className="flex gap-3 items-center mt-2">
              <button 
                onClick={() => setShowSkills(!showSkills)}
                className={`
                  px-4 py-2 font-display text-[10px] flex items-center gap-2 border-2 pixel-shadow transition-all active:translate-x-1 active:translate-y-1 active:shadow-none
                  ${uiState.skillPoints > 0 
                    ? 'bg-accent text-white border-white animate-pulse' 
                    : 'bg-primary/20 text-primary border-primary pointer-events-auto hover:bg-primary/30'
                  }
                `}
              >
                <ChevronsUp size={14} /> 
                UPGRADE {uiState.skillPoints > 0 && `+${uiState.skillPoints}`}
              </button>

              <button 
                onClick={() => setIsPaused(!isPaused)}
                className="p-2 bg-primary/20 border-2 border-primary text-primary pixel-shadow pointer-events-auto hover:bg-primary/30 transition-colors"
              >
                {isPaused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
              </button>
            </div>
            
          </div>

          {/* Center/Right Container */}
          <div className="flex flex-col items-end gap-3 pointer-events-auto shrink-0 z-10">
              
             {/* Wave/Time */}
            <div className="bg-bg-dark border-2 border-primary p-2 text-center w-36 sm:w-56 pixel-shadow">
              <div className="font-display text-[10px] sm:text-xs text-white flex items-center justify-center gap-2 uppercase">
                 {uiState.isNight ? <AlertTriangle className="text-accent animate-pulse" size={14} /> : <Clock className="text-secondary" size={14} />}
                 {uiState.isNight ? `Hostile Wave ${uiState.wave}` : `Scanning Area ${Math.floor((uiState.wave - 1) / 5) + 1}`}
              </div>
              <div className={`font-ui text-lg sm:text-2xl font-black ${uiState.isNight ? 'text-accent' : 'text-secondary'}`}>
                T-MINUS: {uiState.dayTimeRemaining}S
              </div>
            </div>

            {/* Resources */}
            <div className="flex flex-col gap-2 items-end">
               <div className="bg-accent border-2 border-black p-2 px-4 pixel-shadow flex items-center gap-2">
                   <Coins className="text-white" size={18} />
                   <span className="font-display text-white text-lg sm:text-2xl">{uiState.iron}</span>
               </div>
               
               {/* Advanced Resources */}
               <div className="flex gap-2">
                  {Object.entries(uiState.inventory).filter(([res]) => res !== 'IRON').map(([res, amt]) => (
                     amt > 0 && (
                        <div key={res} className="bg-primary/20 border-2 border-primary p-1 px-2 pixel-shadow text-[10px] text-white font-ui flex items-center gap-1">
                           <Zap size={10} className="text-secondary" /> {amt}
                        </div>
                     )
                  ))}
               </div>
            </div>

            {/* Combo Meter */}
            {uiState.combo > 0 && (
              <div className="mt-2 flex flex-col items-end animate-bounce">
                 <div className="font-display text-2xl sm:text-4xl text-accent drop-shadow-[2px_2px_0_#000]">
                    x{uiState.combo}
                 </div>
                 <div className="text-[10px] font-display bg-accent text-white px-2 py-0.5 mt-1">CHAIN</div>
              </div>
            )}

          </div>
        </div>

        {/* Mobile Dash Button (Touch Only) */}
        <div className="absolute bottom-32 right-8 pointer-events-auto sm:hidden">
           <button 
             onClick={() => engineRef.current?.attemptDash()}
             className="w-16 h-16 bg-accent/20 border-4 border-accent rounded-full pixel-shadow flex items-center justify-center active:translate-y-1 active:shadow-none transition-all"
           >
             <Zap size={32} fill="currentColor" className="text-accent" />
           </button>
        </div>

        {/* Bottom Bar: Action/Build Menu */}
        <div className={`flex justify-center pointer-events-auto z-10 w-full overflow-x-auto pb-4 px-2 transition-transform duration-500 ease-in-out ${uiState.isNight ? 'translate-y-[150%]' : 'translate-y-0'}`}>
          <div className="bg-bg-dark border-2 border-primary p-3 pixel-shadow flex gap-3">
            
            {Object.entries(TOWER_DEFS).map(([typeKey, def]) => {
              const t = Number(typeKey) as TowerType;
              const canAfford = memoizedUI.iron >= def.cost;
              const isActive = buildMode === t;
              
              return (
                <button
                  key={t}
                  onClick={() => handleSetBuildMode(isActive ? null : t)}
                  disabled={!canAfford && !isActive}
                  className={`
                    relative p-3 border-2 text-left w-32 sm:w-44 transition-all active:translate-y-1 shrink-0 pixel-border-sm
                    ${isActive 
                      ? 'border-secondary bg-secondary/20 text-white -translate-y-2' 
                      : canAfford 
                        ? 'border-primary bg-primary/10 hover:bg-primary/20 text-white' 
                        : 'border-slate-800 bg-slate-900 text-slate-600 cursor-not-allowed'
                    }
                  `}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-display text-[8px] sm:text-[10px] uppercase">{def.label}</span>
                    <span className={`text-[8px] font-display px-1 border-2 ${canAfford ? 'bg-accent border-white text-white' : 'bg-slate-800 border-slate-700 text-slate-500'}`}>
                      {def.cost}
                    </span>
                  </div>
                  <div className={`font-ui text-[10px] sm:text-xs leading-tight ${isActive ? 'text-secondary' : 'text-slate-400'}`}>{def.description}</div>
                  
                  {isActive && (
                    <div className="absolute -top-4 -right-2 bg-secondary border-2 border-white text-white rounded-none p-1.5 shadow-[2px_2px_0_#000] animate-spin-slow">
                      <Crosshair size={16} />
                    </div>
                  )}
                  {/* Keyboard shortcut hint */}
                  <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-black text-secondary text-[8px] font-display px-2 py-0.5 border border-secondary">
                    [{t + 1}]
                  </div>
                </button>
              );
            })}

          </div>
        </div>
      </div>

      {/* Tech Tree Modal Overlay */}
      {showSkills && (
        <div className="absolute inset-0 bg-bg-dark/95 backdrop-blur-md z-[100] flex items-center justify-center pointer-events-auto p-2 sm:p-4 font-ui">
          <div className="bg-bg-dark border-4 border-primary p-3 sm:p-6 w-full max-w-4xl h-full sm:h-[80vh] overflow-hidden pixel-shadow relative flex flex-col">
            
            <button onClick={() => setShowSkills(false)} className="absolute top-4 right-4 bg-accent text-white border-2 border-white p-2 hover:bg-rose-400 transition-colors pixel-shadow active:translate-y-1 z-20">
               <div className="font-display text-xs leading-none">X</div>
            </button>

            <div className="flex flex-col sm:flex-row items-center gap-6 mb-8">
              <h2 className="font-display text-xl sm:text-3xl text-white drop-shadow-[0_4px_0_#7C3AED] uppercase">Central Neural Link</h2>
              <div className="flex items-center gap-3 bg-primary/10 p-2 border-2 border-primary pixel-shadow">
                 <span className="text-secondary font-display text-[10px] border-r border-primary/40 pr-3 uppercase">Neural Points</span>
                 <span className="font-display text-xl text-accent px-2">{uiState.skillPoints}</span>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-4 mb-6">
              <button 
                onClick={() => setTechTab('basic')}
                className={`flex-1 py-3 font-display text-[10px] border-2 pixel-shadow transition-all ${techTab === 'basic' ? 'bg-primary text-white border-white' : 'bg-primary/10 text-primary border-primary hover:bg-primary/20'}`}
              >
                CORE AUGMENTS
              </button>
              <button 
                onClick={() => setTechTab('advanced')}
                className={`flex-1 py-3 font-display text-[10px] border-2 pixel-shadow transition-all ${techTab === 'advanced' ? 'bg-secondary text-white border-white' : 'bg-secondary/10 text-secondary border-secondary hover:bg-secondary/20'}`}
              >
                ELITE PROTOCOLS
              </button>
            </div>

            <div className="flex-grow overflow-y-auto pr-2 custom-scrollbar min-h-[400px] relative">
              {techTab === 'basic' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6">
                  {Object.entries({
                     "Vessel": [SkillType.PLAYER_SPEED, SkillType.PLAYER_DAMAGE, SkillType.PLAYER_MAX_HP],
                     "Sentinels": [SkillType.TOWER_DAMAGE, SkillType.TOWER_RANGE, SkillType.TOWER_FIRE_RATE]
                  }).map(([category, types]) => (
                     <div key={category} className="space-y-4">
                       <h3 className="font-display text-sm text-secondary border-b-2 border-primary/20 pb-2 mb-4 uppercase tracking-[0.2em] italic">{category}</h3>
                       {types.map(type => {
                         const def = SKILL_DEFS[type as SkillType];
                         const lvl = uiState.skills[type as SkillType];
                         const isMax = lvl >= def.maxLevel;
                         const canUpgrade = uiState.skillPoints > 0 && !isMax;

                         return (
                           <div key={type} className="bg-primary/5 border-2 border-primary/30 p-3 flex justify-between items-center group relative overflow-hidden pixel-shadow hover:bg-primary/10 transition-colors">
                             <div className="absolute inset-0 bg-primary/10 transition-all duration-500" style={{width: `${(lvl/def.maxLevel)*100}%`}}></div>
                             <div className="relative z-10 flex-col flex gap-1 w-full pr-12">
                               <div className="font-display text-[10px] text-white uppercase">{def.name}</div>
                               <div className="text-[11px] text-slate-400 leading-tight">{def.desc}</div>
                               <div className="flex gap-1 mt-2">
                                 {Array.from({length: def.maxLevel}).map((_, i) => (
                                   <div key={i} className={`w-3 h-3 border ${i < lvl ? 'bg-accent border-white' : 'bg-slate-800 border-slate-700'}`}></div>
                                 ))}
                               </div>
                             </div>
                             <button 
                               onClick={() => handleUpgrade(type as SkillType)}
                               disabled={!canUpgrade}
                               className={`
                                 relative z-10 border-2 font-display text-xs w-10 h-10 flex items-center justify-center transition-all pixel-shadow
                                 ${isMax 
                                   ? 'bg-secondary text-white border-white cursor-default translate-y-0.5' 
                                   : canUpgrade 
                                     ? 'bg-accent text-white border-white hover:scale-110 active:scale-95' 
                                     : 'bg-slate-800 text-slate-600 border-slate-700 cursor-not-allowed shadow-none'
                                 }
                               `}
                             >
                               {isMax ? 'V' : '+'}
                             </button>
                           </div>
                         );
                       })}
                     </div>
                  ))}
                </div>
              ) : (
                  <div className="absolute inset-0 bg-slate-900/50 border-2 border-secondary/30 overflow-hidden p-6 pixel-shadow">
                    {/* Skill Tree Background Lines */}
                    <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-30">
                      <line x1="50%" y1="15%" x2="30%" y2="45%" stroke="#A78BFA" strokeWidth="2" strokeDasharray="4" />
                      <line x1="50%" y1="15%" x2="70%" y2="45%" stroke="#A78BFA" strokeWidth="2" strokeDasharray="4" />
                      <line x1="30%" y1="45%" x2="50%" y2="75%" stroke="#A78BFA" strokeWidth="2" strokeDasharray="4" />
                      <line x1="70%" y1="45%" x2="50%" y2="75%" stroke="#A78BFA" strokeWidth="2" strokeDasharray="4" />
                    </svg>

                    {skillData.map((skill) => {
                      const unlocked = uiState.activePowerups.includes(skill.id);
                      const canAfford = uiState.skillPoints >= 2;

                      return (
                        <div 
                          key={skill.id}
                          className="absolute group"
                          style={{ left: `${skill.pos.x}%`, top: `${skill.pos.y}%`, transform: 'translate(-50%, -50%)' }}
                        >
                          <button
                            onClick={() => {
                              if (!unlocked && canAfford) {
                                handleAdvancedUpgrade(skill.id, { IRON: 0 });
                                setUiState(prev => ({ ...prev, skillPoints: prev.skillPoints - 2 }));
                              }
                            }}
                            className={`w-14 h-14 sm:w-20 sm:h-20 border-4 flex items-center justify-center text-3xl transition-all pixel-shadow
                              ${unlocked ? 'bg-secondary border-white scale-110 ring-4 ring-secondary/30' : canAfford ? 'bg-bg-dark border-secondary text-secondary hover:bg-secondary/10' : 'bg-slate-900 border-slate-800 text-slate-700 cursor-not-allowed'}
                            `}
                          >
                            {skill.icon}
                          </button>
                          
                          {/* Tooltip */}
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-6 w-56 sm:w-72 bg-bg-dark/95 border-2 border-secondary p-4 pixel-shadow pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50">
                            <h4 className="font-display text-[10px] text-white mb-2 uppercase tracking-widest">{skill.name}</h4>
                            <p className="font-ui text-sm text-slate-300 leading-snug mb-3 italic">"{skill.desc}"</p>
                            <div className="flex justify-between items-center border-t border-secondary/30 pt-3">
                               <span className="font-display text-[8px] text-accent uppercase tracking-tighter">{skill.trigger}</span>
                               <span className="font-display text-[8px] text-secondary">LINK COST: 2</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    
                    <div className="absolute bottom-6 left-6 text-secondary/30 font-display text-[8px] uppercase tracking-[0.4em]">
                      PROTOCOL_LINK: STABLE // NEURAL_NET_V4
                    </div>
                  </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="absolute inset-0 bg-bg-dark/95 backdrop-blur-md z-[110] flex items-center justify-center pointer-events-auto p-4 font-ui">
          <div className="bg-bg-dark border-4 border-primary p-6 w-full max-w-md pixel-shadow relative">
             <button onClick={() => setShowSettings(false)} className="absolute top-4 right-4 text-secondary hover:text-white transition-colors">
               <div className="font-display text-xs">X</div>
             </button>
             
             <h2 className="font-display text-lg text-white mb-8 uppercase tracking-widest text-center border-b-2 border-primary/20 pb-4">System Configuration</h2>
             
             <div className="space-y-8">
               {/* Volume Sliders */}
               <div className="space-y-6">
                 <div>
                   <div className="flex justify-between font-display text-[8px] text-secondary mb-3 uppercase tracking-tighter">
                     <span>Audio Sync</span>
                     <span>{Math.round(uiState.settings.musicVol * 100)}%</span>
                   </div>
                   <input 
                     type="range" min="0" max="1" step="0.1" 
                     value={uiState.settings.musicVol}
                     onChange={(e) => {
                       const v = parseFloat(e.target.value);
                       setUiState(prev => ({ ...prev, settings: { ...prev.settings, musicVol: v } }));
                     }}
                     className="w-full h-2 bg-slate-900 appearance-none border border-primary/40 cursor-pointer accent-primary"
                   />
                 </div>
                 <div>
                   <div className="flex justify-between font-display text-[8px] text-secondary mb-3 uppercase tracking-tighter">
                     <span>Effect Feedback</span>
                     <span>{Math.round(uiState.settings.sfxVol * 100)}%</span>
                   </div>
                   <input 
                     type="range" min="0" max="1" step="0.1" 
                     value={uiState.settings.sfxVol}
                     onChange={(e) => {
                       const v = parseFloat(e.target.value);
                       setUiState(prev => ({ ...prev, settings: { ...prev.settings, sfxVol: v } }));
                     }}
                     className="w-full h-2 bg-slate-900 appearance-none border border-primary/40 cursor-pointer accent-secondary"
                   />
                 </div>
               </div>

               {/* Graphics Quality */}
               <div>
                  <div className="font-display text-[8px] text-secondary mb-4 uppercase text-center tracking-widest">Visual Processing</div>
                  <div className="grid grid-cols-3 gap-3">
                    {['Low', 'Medium', 'High'].map((q) => (
                      <button
                        key={q}
                        onClick={() => {
                          engineRef.current?.updateSettings({ graphicsQuality: q as any });
                          setUiState(prev => ({ ...prev, settings: { ...prev.settings, graphicsQuality: q as any } }));
                        }}
                        className={`
                          py-3 border-2 font-display text-[8px] pixel-shadow transition-all
                          ${uiState.settings.graphicsQuality === q ? 'bg-primary text-white border-white translate-y-0.5 shadow-none' : 'bg-primary/10 text-primary border-primary hover:bg-primary/20'}
                        `}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
               </div>

               <button 
                 onClick={() => setShowSettings(false)}
                 className="w-full py-4 bg-primary text-white font-display text-[10px] pixel-border-sm pixel-shadow hover:bg-primary/80 transition-all uppercase mt-4"
               >
                 Save & Return
               </button>
             </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {isPaused && !showSkills && !uiState.pendingPowerups && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center pointer-events-auto">
          <div className="bg-white border-[6px] border-black p-8 shadow-[12px_12px_0_#000] text-center transform -rotate-1">
            <h2 className="font-display text-5xl font-black text-black mb-6 italic">GAME PAUSED</h2>
            <div className="flex flex-col gap-4">
              <button 
                onClick={() => setIsPaused(false)}
                className="px-12 py-4 bg-lime-400 border-4 border-black font-display font-black text-2xl shadow-[6px_6px_0_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all"
              >
                RESUME
              </button>
              <button 
                onClick={() => window.location.reload()}
                className="px-12 py-4 bg-red-500 border-4 border-black font-display font-black text-xl shadow-[6px_6px_0_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all"
              >
                QUIT MISSION
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Level Clearance Power-Up Cards */}
      {uiState.pendingPowerups && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-[60] flex flex-col items-center justify-center pointer-events-auto p-4">
          <h2 className="text-white font-display text-4xl font-black mb-8 animate-bounce">LEVEL CLEARED! SELECT A POWER-UP</h2>
          <div className="flex gap-6">
            {uiState.pendingPowerups.map((card) => (
              <button
                key={card.id}
                onClick={() => engineRef.current?.applyPowerUp(card)}
                className={`
                  w-64 p-6 border-4 border-black shadow-[8px_8px_0_#000] transition-all transform hover:-translate-y-4 active:translate-y-0
                  ${card.rarity === 'Common' ? 'bg-slate-100' : card.rarity === 'Rare' ? 'bg-cyan-200' : 'bg-yellow-300'}
                `}
              >
                <div className={`text-[10px] font-black mb-2 uppercase px-2 inline-block border-2 border-black ${card.rarity === 'Common' ? 'bg-white' : card.rarity === 'Rare' ? 'bg-cyan-400' : 'bg-yellow-500'}`}>
                  {card.rarity}
                </div>
                <h3 className="text-2xl font-black mb-4 leading-tight">{card.name}</h3>
                <p className="text-sm font-bold text-slate-700 italic">"{card.description}"</p>
                <div className="mt-8 text-xs font-black uppercase text-black/40">PERMANENT RUN BUFF</div>
              </button>
            ))}
          </div>
        </div>
      )}
      
    </div>
  );
}
