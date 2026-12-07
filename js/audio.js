// AudioEngine: syntezowana muzyka i efekty dzwiekowe.
// Klasyczny skrypt (bez IIFE): wspolny zasieg globalny z pozostalymi plikami js/.
  // ---------- AUDIO (wlasna, syntezowana muzyka - bez zadnych cudzych nagran) ----------
  const AudioEngine = (function(){
    let ctx, masterGain, noiseBuffer;
    let musicOn = true;
    let melodyTimer = null;
    let melodyIndex = 0;
    let currentTrackName = 'menu';
    let volume = 0.28; // 0..0.5 (glosnosc bazowa)

    // Prawdziwy mini-sekwencer krokowy (stale "16-tki" wg stepDur) zamiast samej melodii + pojedynczej
    // nuty basu co kilka takcow - teraz kazdy utwor ma AKORDY (pad w tle, nadaja harmonie), LINIE BASU
    // (ruchoma, nie jedna trzymana nuta) i PERKUSJE (kick/hihat/snare syntezowane z szumu), wszystko
    // zgrane w jednej siatce krokow. To wciaz w 100% synteza w przegladarce (Web Audio), bez zadnych
    // plikow audio - tylko dużo bogatsza kompozycja niz wczesniej (sama melodia na przemian w gore/w dol).
    const N = { C2:65,D2:73,F2:87,G2:98,A2:110,
      C3:131,D3:147,E3:165,F3:175,G3:196,A3:220,B3:247,
      C4:262,D4:294,E4:330,F4:349,G4:392,A4:440,B4:494,
      C5:523,D5:587,E5:659 };

    const MENU_STEPS = 32, MENU_STEP_DUR = 0.18;
    const MENU_LEAD = Array(MENU_STEPS).fill(0);
    Object.assign(MENU_LEAD, {0:N.E4,2:N.G4,4:N.C5,6:N.B4, 8:N.A4,10:N.C5,12:N.E4,14:N.C4,
      16:N.F4,18:N.A4,20:N.C5,22:N.A4, 24:N.G4,26:N.B4,28:N.D5,30:N.B4});
    const MENU_BASS = Array(MENU_STEPS).fill(0);
    Object.assign(MENU_BASS, {0:N.C3,4:N.G2,8:N.A2,12:N.E3,16:N.F2,20:N.C3,24:N.G2,28:N.D3});
    const MENU_HAT = Array(MENU_STEPS).fill(0);
    Object.assign(MENU_HAT, {0:1,8:1,16:1,24:1}); // bardzo cichy, delikatny puls co zmiane akordu
    const MENU_CHORDS = [
      {step:0, notes:[N.C4,N.E4,N.G4]},   // C
      {step:8, notes:[N.A3,N.C4,N.E4]},   // Am
      {step:16, notes:[N.F3,N.A3,N.C4]},  // F
      {step:24, notes:[N.G3,N.B3,N.D4]},  // G
    ];

    const GAME_STEPS = 32, GAME_STEP_DUR = 0.11;
    // arpeggio zamiast pojedynczej melodii - gra NA KAZDYM kroku, stad energiczniejsze, bardziej "gre-like"
    const GAME_LEAD = [
      N.C4,N.E4,N.G4,N.C5,N.G4,N.E4,N.C4,N.E4,
      N.A3,N.C4,N.E4,N.A4,N.E4,N.C4,N.A3,N.C4,
      N.F3,N.A3,N.C4,N.F4,N.C4,N.A3,N.F3,N.A3,
      N.G3,N.B3,N.D4,N.G4,N.D4,N.B3,N.G3,N.B3,
    ];
    const GAME_BASS = Array(GAME_STEPS).fill(0);
    Object.assign(GAME_BASS, {0:N.C3,2:N.C2,4:N.C3,6:N.C2, 8:N.A2,10:N.A3,12:N.A2,14:N.A3,
      16:N.F2,18:N.F3,20:N.F2,22:N.F3, 24:N.G2,26:N.G3,28:N.G2,30:N.G3});
    const GAME_KICK = Array(GAME_STEPS).fill(0);
    Object.assign(GAME_KICK, {0:1,8:1,16:1,24:1});
    const GAME_SNARE = Array(GAME_STEPS).fill(0);
    Object.assign(GAME_SNARE, {4:1,12:1,20:1,28:1});
    const GAME_HAT = Array(GAME_STEPS).fill(0);
    for(let i=1;i<GAME_STEPS;i+=2) GAME_HAT[i] = 1;

    const TRACKS = {
      menu: { steps:MENU_STEPS, stepDur:MENU_STEP_DUR, lead:MENU_LEAD, bass:MENU_BASS, hat:MENU_HAT, hatVol:0.04, chords:MENU_CHORDS, leadType:'triangle' },
      game: { steps:GAME_STEPS, stepDur:GAME_STEP_DUR, lead:GAME_LEAD, bass:GAME_BASS, kick:GAME_KICK, snare:GAME_SNARE, hat:GAME_HAT, hatVol:0.09, leadType:'square' },
    };

    function ensureCtx(){
      if(!ctx){
        ctx = new (window.AudioContext||window.webkitAudioContext)();
        masterGain = ctx.createGain();
        masterGain.gain.value = volume;
        masterGain.connect(ctx.destination);
      }
      if(ctx.state === 'suspended') ctx.resume();
    }

    function tone(freq, delay, dur, type, vol){
      if(!ctx || freq<=0) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      o.connect(g); g.connect(masterGain);
      const t0 = ctx.currentTime + delay;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime((vol!==undefined?vol:0.4), t0+0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
      o.start(t0);
      o.stop(t0+dur+0.02);
    }
    // "pad" - wolniejszy atak/release niz tone(), do trzymanych akordow w tle (harmonia)
    function padTone(freq, delay, dur, vol){
      if(!ctx || freq<=0) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      o.connect(g); g.connect(masterGain);
      const t0 = ctx.currentTime + delay;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0+0.3);
      g.gain.setValueAtTime(vol, Math.max(t0+0.3, t0+dur-0.4));
      g.gain.linearRampToValueAtTime(0.0001, t0+dur);
      o.start(t0);
      o.stop(t0+dur+0.05);
    }
    // bufor bialego szumu (tworzony raz, leniwie) - surowiec do perkusji (hihat/snare)
    function ensureNoiseBuffer(){
      if(noiseBuffer) return;
      const len = ctx.sampleRate * 0.5;
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuffer.getChannelData(0);
      for(let i=0;i<len;i++) d[i] = Math.random()*2-1;
    }
    function noiseBurst(delay, dur, vol, filterType, filterFreq){
      if(!ctx) return;
      ensureNoiseBuffer();
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer;
      const filt = ctx.createBiquadFilter(); filt.type = filterType||'highpass'; filt.frequency.value = filterFreq||6000;
      const g = ctx.createGain();
      src.connect(filt); filt.connect(g); g.connect(masterGain);
      const t0 = ctx.currentTime + delay;
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0+dur);
      src.start(t0); src.stop(t0+dur+0.02);
    }
    // kick - syntezowany oscylatorem sinusowym z opadajacym pitchem (klasyczna synteza "bum")
    function drumKick(delay, vol){
      if(!ctx) return;
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.connect(g); g.connect(masterGain);
      const t0 = ctx.currentTime + delay;
      o.frequency.setValueAtTime(150, t0);
      o.frequency.exponentialRampToValueAtTime(42, t0+0.13);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0+0.17);
      o.start(t0); o.stop(t0+0.2);
    }
    function drumHat(delay, vol){ noiseBurst(delay, 0.045, vol, 'highpass', 7000); }
    function drumSnare(delay, vol){
      noiseBurst(delay, 0.14, vol, 'bandpass', 1800);
      tone(200, delay, 0.08, 'triangle', vol*0.6);
    }

    function scheduleMusic(){
      if(!musicOn) return;
      ensureCtx();
      clearTimeout(melodyTimer);
      const track = TRACKS[currentTrackName] || TRACKS.menu;
      function step(){
        if(!musicOn) return;
        const i = melodyIndex % track.steps;
        if(track.chords){
          const chg = track.chords.find(c => c.step === i);
          if(chg){
            const dur = (track.chordDur || (track.stepDur*8 + 0.5));
            chg.notes.forEach(f => padTone(f, 0, dur, 0.055));
          }
        }
        const lead = track.lead[i];
        if(lead) tone(lead, 0, track.stepDur*1.7, track.leadType||'triangle', 0.16);
        const bnote = track.bass[i];
        if(bnote) tone(bnote, 0, track.stepDur*1.8, 'sine', 0.13);
        if(track.kick && track.kick[i]) drumKick(0, 0.5);
        if(track.snare && track.snare[i]) drumSnare(0, 0.16);
        if(track.hat && track.hat[i]) drumHat(0, track.hatVol || 0.1);
        melodyIndex++;
        melodyTimer = setTimeout(step, track.stepDur*1000);
      }
      step();
    }
    function stopMusic(){ clearTimeout(melodyTimer); melodyTimer = null; }
    function toggleMusic(){
      musicOn = !musicOn;
      if(musicOn) scheduleMusic(); else stopMusic();
      return musicOn;
    }
    // Przelacza na inny motyw (np. przy wejsciu do gry / powrocie do menu) od poczatku frazy,
    // zamiast przerywac aktualny w polowie nuty.
    function setTrack(name){
      if(!TRACKS[name] || name === currentTrackName) return;
      currentTrackName = name;
      melodyIndex = 0;
      if(musicOn && melodyTimer) scheduleMusic();
    }
    function setVolume(v){
      volume = Math.max(0, Math.min(0.5, v));
      if(masterGain) masterGain.gain.value = volume;
    }
    function getVolume(){ return volume; }

    return {
      ensureCtx,
      startIfNeeded(){ ensureCtx(); if(musicOn && !melodyTimer) scheduleMusic(); },
      sfxJump(){ ensureCtx(); tone(600,0,0.08,'square',0.3); tone(880,0.05,0.1,'square',0.25); },
      sfxCoin(){ ensureCtx(); tone(988,0,0.07,'square',0.3); tone(1318,0.06,0.12,'square',0.3); },
      sfxStomp(){ ensureCtx(); tone(150,0,0.14,'square',0.35); },
      sfxHurt(){ ensureCtx(); tone(300,0,0.1,'sawtooth',0.3); tone(180,0.1,0.22,'sawtooth',0.3); },
      sfxWin(){ ensureCtx(); [523,659,784,1046].forEach((f,i)=>tone(f,i*0.13,0.18,'square',0.3)); },
      sfxLose(){ ensureCtx(); [392,349,311,262].forEach((f,i)=>tone(f,i*0.16,0.22,'sawtooth',0.3)); },
      toggleMusic,
      setTrack,
      setVolume,
      getVolume,
      isOn(){ return musicOn; }
    };
  })();

  // odblokuj audio przy pierwszej interakcji uzytkownika (wymog przegladarek)
  document.addEventListener('click', function initAudioOnce(){
    AudioEngine.startIfNeeded();
    document.removeEventListener('click', initAudioOnce);
  });
