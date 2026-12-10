// Edytor poziomow, cofanie, poziomy graczy (warsztat, moje poziomy), speedruny, panel admina.
// Klasyczny skrypt (bez IIFE): wspolny zasieg globalny z pozostalymi plikami js/.
  // ---------- EDYTOR POZIOMÓW ----------
  let editorLevelW = 6000;   // dlugosc edytowanego poziomu (px), wybierana w pasku narzedzi
  const EDITOR_LENGTH_DEFAULT = 6000, EDITOR_LENGTH_MIN = 1500, EDITOR_LENGTH_MAX = 30000;
  const EDITOR_LEVEL_H = 720;
  const editorCanvas = document.getElementById('editorCanvas');
  const editorCtx = editorCanvas.getContext('2d');
  const editorScale = editorCanvas.height / EDITOR_LEVEL_H;
  const EDITOR_GROUND_Y = EDITOR_LEVEL_H - 60;
  const EDITOR_VIEW_W = editorCanvas.width / editorScale;
  // ---- wieza (budowanie w gore) ----
  // Normalny poziom: wysokosc = EDITOR_LEVEL_H (720), gora poziomu = y:0, tak jak zawsze.
  // Wieza: editorLevelExtraH dodaje przestrzen POWYZEJ y:0 (ujemne y), grunt (EDITOR_GROUND_Y) zawsze zostaje
  // na dole bez zmian. W grze dziala identycznie: camera.y=0 zawsze dla extraH=0 (stare poziomy 1:1 jak dawniej).
  let editorLevelExtraH = 0;
  const EDITOR_EXTRA_H_MAX = 10000;

  let editorTool = 'ground';
  let editorTesting = false;
  let editorElements = []; // {kind, x, y, w, enemyType, axis}
  let editorSpawn = { x:40, y:EDITOR_GROUND_Y-54 };
  let editorFlag = { x:editorLevelW-150, y:EDITOR_GROUND_Y-220 };
  let editorCheckpoint = null; // edytowalny (x i y) - stawiany na wysokosci klikniecia, przeciagalny w obie osie
  let editorScrollX = 0;
  let editorScrollY = 0;  // world-Y gornej krawedzi widoku; zakres [-editorLevelExtraH, 0]. 0 = widok domyslny (grunt widoczny, jak dawniej).
  let editorEditingCode = null; // null = nowy poziom; ustawiony = edytujemy/nadpisujemy istniejacy zapisany poziom

  const editorScrollRange = document.getElementById('editorScrollRange');
  editorScrollRange.max = Math.max(0, editorLevelW - EDITOR_VIEW_W);
  function editorSetScroll(x){
    editorScrollX = Math.max(0, Math.min(editorLevelW - EDITOR_VIEW_W, x));
    editorScrollRange.value = editorScrollX;
    redrawEditor();
  }
  const editorScrollRangeY = document.getElementById('editorScrollRangeY');
  function editorSetScrollY(y){
    editorScrollY = Math.max(-editorLevelExtraH, Math.min(0, y));
    // suwak jest "do gory = wiecej scrolla": wartosc 0..extraH, 0=dol(domyslnie), max=gora
    editorScrollRangeY.value = -editorScrollY;
    redrawEditor();
  }
  // ---- wysokosc wiezy ----
  const editorHeightSelect = document.getElementById('editorHeightSelect');
  // ile gory elementy faktycznie siegaja (najmniejsze el.y wsrod wszystkich), zeby nie dalo sie zmniejszyc za bardzo
  function editorContentMinY(){
    let m = Math.min(0, editorSpawn.y);
    if(editorFlag) m = Math.min(m, editorFlag.y);
    if(editorCheckpoint) m = Math.min(m, editorCheckpoint.y);
    editorElements.forEach(el => {
      const y = el.kind==='crusher' ? el.topY : el.y;
      if(y !== undefined) m = Math.min(m, y);
    });
    return m;
  }
  function editorApplyHeight(h){
    editorLevelExtraH = h;
    editorHeightSelect.value = String(h);
    editorScrollRangeY.max = h;
    editorSetScrollY(editorScrollY); // przelicz/przytnij do nowego zakresu
  }
  editorHeightSelect.onchange = () => {
    const h = Number(editorHeightSelect.value), old = editorLevelExtraH;
    const need = -editorContentMinY(); // ile juz zbudowano w gore (dodatnia liczba)
    if(h < need){
      editorHeightSelect.value = String(old);
      editorFlashLimitWarning('Nie można zmniejszyć wysokości wieży - elementy sięgają ' + Math.round(need) + ' px w górę');
      return;
    }
    editorApplyHeight(h);
  };
  editorScrollRangeY.oninput = () => editorSetScrollY(-Number(editorScrollRangeY.value));
  document.getElementById('btnEditorScrollUp').onclick = () => editorSetScrollY(editorScrollY - 200);
  document.getElementById('btnEditorScrollDown').onclick = () => editorSetScrollY(editorScrollY + 200);
  // ---- dlugosc poziomu ----
  const editorLengthSelect = document.getElementById('editorLengthSelect');
  function editorEnsureLengthOption(w){
    const opts = [...editorLengthSelect.options];
    if(opts.some(o => Number(o.value) === w)) return;
    const o = document.createElement('option');
    o.value = String(w); o.textContent = '📏 ' + w + ' px';
    const after = opts.find(x => Number(x.value) > w);
    editorLengthSelect.insertBefore(o, after || null);
  }
  function editorApplyLength(w){
    editorLevelW = w;
    editorEnsureLengthOption(w);
    editorLengthSelect.value = String(w);
    editorScrollRange.max = Math.max(0, w - EDITOR_VIEW_W);
  }
  // jak daleko siegaja elementy poziomu (bez flagi, jesli stoi na domyslnym koncu)
  function editorContentMaxX(excludeFlag){
    let m = editorSpawn.x + 40;
    if(editorFlag && !excludeFlag) m = Math.max(m, editorFlag.x + 20);
    if(editorCheckpoint) m = Math.max(m, editorCheckpoint.x + 20);
    editorElements.forEach(el => { m = Math.max(m, el.x + (el.w || 40) + (el.kind === 'mover' && el.axis !== 'y' ? (el.range || 60) : 0)); });
    return m;
  }
  editorLengthSelect.onchange = () => {
    const w = Number(editorLengthSelect.value), old = editorLevelW;
    const flagAtEnd = editorFlag && Math.abs(editorFlag.x - (old - 150)) < 1;
    const need = editorContentMaxX(flagAtEnd);
    if(w < need + 150){
      editorLengthSelect.value = String(old);
      editorFlashLimitWarning('Nie można skrócić poziomu - elementy sięgają do ' + Math.round(need) + ' px');
      return;
    }
    if(flagAtEnd) editorFlag.x = w - 150;   // flaga zostaje na koncu poziomu
    editorApplyLength(w);
    editorUndoStack = [];                   // zmiana dlugosci zeruje historie cofania
    editorSetScroll(editorScrollX);
  };
  editorScrollRange.oninput = () => editorSetScroll(Number(editorScrollRange.value));
  document.getElementById('btnEditorScrollLeft').onclick = () => editorSetScroll(editorScrollX - 300);
  document.getElementById('btnEditorScrollRight').onclick = () => editorSetScroll(editorScrollX + 300);
  editorCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if(e.shiftKey) editorSetScrollY(editorScrollY + (e.deltaY || e.deltaX));
    else editorSetScroll(editorScrollX + (e.deltaY || e.deltaX));
  }, { passive:false });

  function editorSnap(v, grid){ return Math.round(v/grid)*grid; }

  // Ten sam dobor ksztaltu dekoracji co w grze (render.js: biomeDecoKind) - zeby podglad w edytorze sie zgadzal.
  function editorBiomeDecoKind(bg){
    if(bg==='forest' || bg==='autumn') return 'tree';
    if(bg==='beach') return 'palm';
    if(bg==='underwater') return 'coral';
    if(bg==='desert') return 'dune';
    if(bg==='candy') return 'lollipop';
    if(bg==='space') return 'none';
    if(bg==='volcano' || bg==='ice' || bg==='aurora' || bg==='cave') return 'peak';
    return 'round';
  }
  // Ten sam rysownik ksztaltu co w grze (render.js: drawBiomeDeco), na kontekscie edytora.
  function editorDrawBiomeDeco(kind, cx, baseY, w, h){
    if(kind==='none') return;
    if(kind==='tree'){
      const canopyColor = editorCtx.fillStyle;
      const th = h*1.7;
      const trunkH = th*0.24, trunkW = w*0.12;
      editorCtx.fillStyle = '#5c3a21';
      editorCtx.fillRect(cx-trunkW/2, baseY-trunkH, trunkW, trunkH);
      editorCtx.fillStyle = canopyColor;
      for(let i=0;i<3;i++){
        const ty = baseY - trunkH - i*th*0.26;
        const tw = w*(1 - i*0.22);
        editorCtx.beginPath();
        editorCtx.moveTo(cx-tw/2, ty);
        editorCtx.lineTo(cx, ty-th*0.38);
        editorCtx.lineTo(cx+tw/2, ty);
        editorCtx.closePath();
        editorCtx.fill();
      }
    } else if(kind==='palm'){
      // Ta sama bardziej "realna" palma co w grze (render.js) - wydma piasku pod spodem, gruby u dolu
      // i zwezajacy sie pien z cieniowaniem, liscie z gradientem+zylka+naciciami, kokosy.
      const duneColor = editorCtx.fillStyle;
      editorCtx.beginPath();
      editorCtx.ellipse(cx, baseY+h*0.12, w*0.62, h*0.42, 0, Math.PI, 0);
      editorCtx.fill();

      const th = h*1.6;
      const palmP0x=cx, palmP0y=baseY, palmP1x=cx-w*0.13, palmP1y=baseY-th*0.55, palmP2x=cx-w*0.06, palmP2y=baseY-th;
      function editorPalmBezierPt(t){
        const mt=1-t;
        return {
          x: mt*mt*palmP0x + 2*mt*t*palmP1x + t*t*palmP2x,
          y: mt*mt*palmP0y + 2*mt*t*palmP1y + t*t*palmP2y,
          tx: 2*mt*(palmP1x-palmP0x) + 2*t*(palmP2x-palmP1x),
          ty: 2*mt*(palmP1y-palmP0y) + 2*t*(palmP2y-palmP1y),
        };
      }
      const steps = 16, leftPts = [], rightPts = [];
      for(let i=0;i<=steps;i++){
        const t = i/steps, p = editorPalmBezierPt(t);
        const tl = Math.hypot(p.tx,p.ty) || 1, nx = -p.ty/tl, ny = p.tx/tl;
        const hw = (1-t*0.45) * Math.max(4, w*0.1) / 2;
        leftPts.push({x:p.x-nx*hw, y:p.y-ny*hw});
        rightPts.push({x:p.x+nx*hw, y:p.y+ny*hw});
      }
      editorCtx.save();
      editorCtx.beginPath();
      editorCtx.moveTo(leftPts[0].x, leftPts[0].y);
      for(const p of leftPts) editorCtx.lineTo(p.x, p.y);
      for(let i=rightPts.length-1;i>=0;i--) editorCtx.lineTo(rightPts[i].x, rightPts[i].y);
      editorCtx.closePath();
      const trunkGrad = editorCtx.createLinearGradient(leftPts[0].x,0,rightPts[0].x,0);
      trunkGrad.addColorStop(0,'#4a2f1a'); trunkGrad.addColorStop(0.45,'#6b4a2b'); trunkGrad.addColorStop(1,'#8a6239');
      editorCtx.fillStyle = trunkGrad;
      editorCtx.fill();
      editorCtx.strokeStyle = 'rgba(0,0,0,.22)';
      editorCtx.lineWidth = Math.max(1, w*0.012);
      for(let i=2;i<steps;i+=2){
        editorCtx.beginPath(); editorCtx.moveTo(leftPts[i].x, leftPts[i].y); editorCtx.lineTo(rightPts[i].x, rightPts[i].y); editorCtx.stroke();
      }
      editorCtx.restore();

      const topX = cx - w*0.06, topY = baseY - th;
      const fronds = [
        {deg:-152, len:0.95}, {deg:-118, len:1.05}, {deg:-90, len:1.1}, {deg:-62, len:1.05}, {deg:-28, len:0.95},
        {deg:-135, len:0.8}, {deg:-45, len:0.8}
      ];
      for(const fr of fronds){
        const ang = fr.deg*Math.PI/180, len = w*0.62*fr.len;
        editorCtx.save();
        editorCtx.translate(topX, topY);
        editorCtx.rotate(ang);
        const frondGrad = editorCtx.createLinearGradient(0,0,len,0);
        frondGrad.addColorStop(0, '#2e6b38'); frondGrad.addColorStop(1, '#5cb85c');
        editorCtx.fillStyle = frondGrad;
        editorCtx.beginPath();
        editorCtx.moveTo(0,0);
        editorCtx.quadraticCurveTo(len*0.55, -len*0.1, len*0.88, len*0.22);
        editorCtx.quadraticCurveTo(len*0.5, len*0.04, 0, 0);
        editorCtx.closePath();
        editorCtx.fill();
        // zylka srodkowa (bez osobnych "nacięć" - te wygladaly jak rysy/kreski wystajace poza lisc)
        editorCtx.strokeStyle = 'rgba(20,50,20,.4)';
        editorCtx.lineWidth = Math.max(1, w*0.014);
        editorCtx.beginPath();
        editorCtx.moveTo(0,0);
        editorCtx.quadraticCurveTo(len*0.55, -len*0.1, len*0.85, len*0.18);
        editorCtx.stroke();
        editorCtx.restore();
      }
      editorCtx.fillStyle = '#5c3a21';
      for(const co of [[-0.04,0.05],[0.03,0.07],[-0.01,0.1]]){
        editorCtx.beginPath(); editorCtx.arc(topX+co[0]*w, topY+co[1]*h, w*0.045, 0, Math.PI*2); editorCtx.fill();
      }
      editorCtx.fillStyle = duneColor;
    } else if(kind==='coral'){
      const seaweedColors = ['#1f6f54','#2a8a68','#1a5c46'];
      for(let i=-1;i<=1;i++){
        const bx = cx + i*w*0.3, bh = h*(0.6+Math.abs(i)*0.15);
        editorCtx.fillStyle = seaweedColors[i+1];
        const steps = 12;
        editorCtx.beginPath();
        editorCtx.moveTo(bx-w*0.045, baseY);
        for(let s=0; s<=steps; s++){
          const tt = s/steps, yy = tt*bh;
          const wob = Math.sin(tt*Math.PI*1.3 + i)*w*0.05;
          editorCtx.lineTo(bx+wob-w*0.045, baseY-yy);
        }
        editorCtx.quadraticCurveTo(bx, baseY-bh-h*0.03, bx+w*0.045, baseY-bh*0.97);
        for(let s=steps; s>=0; s--){
          const tt = s/steps, yy = tt*bh;
          const wob = Math.sin(tt*Math.PI*1.3 + i)*w*0.05;
          editorCtx.lineTo(bx+wob+w*0.045, baseY-yy);
        }
        editorCtx.closePath();
        editorCtx.fill();
      }
    } else if(kind==='dune'){
      editorCtx.beginPath();
      editorCtx.ellipse(cx, baseY+h*0.2, w*0.56, h*0.5, 0, Math.PI, 0);
      editorCtx.fill();
    } else if(kind==='lollipop'){
      const candyColor = editorCtx.fillStyle;
      const r = w*0.3, stickLen = r*2.3, ly = baseY - r - stickLen;
      editorCtx.fillStyle = '#8a5a2b';
      editorCtx.fillRect(cx-w*0.035, ly, w*0.07, baseY-ly);
      editorCtx.save();
      editorCtx.beginPath(); editorCtx.arc(cx, ly, r, 0, Math.PI*2); editorCtx.clip();
      editorCtx.fillStyle = '#fff8ec';
      editorCtx.fillRect(cx-r, ly-r, r*2, r*2);
      editorCtx.strokeStyle = candyColor;
      editorCtx.lineWidth = r*0.26;
      editorCtx.lineCap = 'round';
      editorCtx.beginPath();
      const turns = 2.4, steps = 30;
      for(let s=0; s<=steps; s++){
        const t = s/steps, ang = t*turns*Math.PI*2, rad = t*r*1.25;
        const px = cx + Math.cos(ang)*rad, py = ly + Math.sin(ang)*rad;
        if(s===0) editorCtx.moveTo(px,py); else editorCtx.lineTo(px,py);
      }
      editorCtx.stroke();
      editorCtx.restore();
      editorCtx.fillStyle = candyColor;
      editorCtx.strokeStyle = 'rgba(0,0,0,.18)';
      editorCtx.lineWidth = 1.5;
      editorCtx.beginPath(); editorCtx.arc(cx, ly, r, 0, Math.PI*2); editorCtx.stroke();
    } else if(kind==='peak'){
      editorCtx.beginPath();
      editorCtx.moveTo(cx-w/2, baseY);
      editorCtx.lineTo(cx-w*0.16, baseY-h);
      editorCtx.lineTo(cx+w*0.16, baseY-h);
      editorCtx.lineTo(cx+w/2, baseY);
      editorCtx.closePath();
      editorCtx.fill();
    } else {
      editorCtx.beginPath();
      editorCtx.arc(cx, baseY, w/2, Math.PI, 0);
      editorCtx.fill();
    }
  }

  function editorBgPreviewColors(bg){
    if(bg==='night') return {sky1:'#0b1233', sky2:'#1c2a5e', hill:'#152a4a', sun:'#dfe7ff'};
    if(bg==='dusk') return {sky1:'#8a4a8f', sky2:'#e0764f', hill:'#3d2352', sun:'#ffdca0'};
    if(bg==='volcano') return {sky1:'#3a0e0e', sky2:'#b8451c', hill:'#2a0a0a', sun:'#ff8a3d'};
    if(bg==='ice') return {sky1:'#bfe9ff', sky2:'#eaf7ff', hill:'#6fb8d8', sun:'#ffffff'};
    if(bg==='desert') return {sky1:'#ffdca0', sky2:'#ffb877', hill:'#c9862f', sun:'#fff2c9'};
    if(bg==='aurora') return {sky1:'#0a1a2e', sky2:'#123d3a', hill:'#0a2e28', sun:'#9dffcf'};
    if(bg==='forest') return {sky1:'#bfe3c9', sky2:'#eaffe0', hill:'#2f7d32', sun:'#fff7c2'};
    if(bg==='cave') return {sky1:'#1a1522', sky2:'#2e2438', hill:'#120d18', sun:'#b98cff'};
    if(bg==='beach') return {sky1:'#7fd8ff', sky2:'#ffe9b3', hill:'#e8c07d', sun:'#fff7c2'};
    if(bg==='candy') return {sky1:'#ffb3e6', sky2:'#fff0fa', hill:'#ff6fae', sun:'#fff7c2'};
    if(bg==='space') return {sky1:'#05030f', sky2:'#16103a', hill:'#0a0620', sun:'#9dd1ff'};
    if(bg==='autumn') return {sky1:'#ffcf8c', sky2:'#ffe9c2', hill:'#b5651d', sun:'#fff2c9'};
    if(bg==='underwater') return {sky1:'#013a63', sky2:'#2a6f97', hill:'#012a4a', sun:'#8ecae6'};
    return {sky1:'#5c94fc', sky2:'#a8d8ff', hill:'#3fae4a', sun:'#fff7c2'};
  }

  function redrawEditor(){
    editorScheduleDraftSave();
    const weightEl = document.getElementById('editorWeightHint');
    if(weightEl){
      const bytes = new Blob([JSON.stringify(collectEditorData())]).size;
      weightEl.textContent = 'Waga poziomu: ' + formatBytes(bytes);
    }
    const posEl = document.getElementById('editorPosHint');
    if(posEl) posEl.textContent = 'Widok: ' + Math.round(editorScrollX) + '–' + Math.round(Math.min(editorLevelW, editorScrollX + EDITOR_VIEW_W)) + ' / ' + editorLevelW + ' px';
    const c = editorBgPreviewColors(document.getElementById('editorBgSelect').value);
    const grad = editorCtx.createLinearGradient(0,0,0,editorCanvas.height);
    grad.addColorStop(0, c.sky1); grad.addColorStop(1, c.sky2);
    editorCtx.fillStyle = grad;
    editorCtx.fillRect(0,0,editorCanvas.width, editorCanvas.height);

    const editorBg = document.getElementById('editorBgSelect').value;
    const noSun = (editorBg==='space' || editorBg==='underwater');
    const isDarkBiome = (editorBg==='night' || editorBg==='volcano' || editorBg==='aurora' || editorBg==='cave' || editorBg==='space');

    // gwiazdki (jak w grze: night/volcano/aurora/cave/space) - inaczej te biomy wygladaly jak dzien.
    // Uwaga: formula z gry (i*137 % W, i*71 % H) przy MALYCH wymiarach canvasu edytora (1100x380)
    // wpadala w rezonans - co 8 gwiazdek wracala niemal w to samo miejsce, tworzac ciasne, nachodzace
    // na siebie skupiska ktore na statycznym podgladzie wygladaly jak kreski/rysy zamiast punktow.
    // (Proba naprawy przez i*phi mod 1 tez nie zadzialala - x i y byly wtedy wspolliniowe (0.618+0.382=1),
    // wiec gwiazdki znow ukladaly sie w linie). Hash sinusowy daje dwie niezalezne, naprawde rozrzucone wspolrzedne.
    function editorStarHash(n){ const x = Math.sin(n)*43758.5453123; return x - Math.floor(x); }
    if(isDarkBiome){
      editorCtx.fillStyle = 'rgba(255,255,255,.75)';
      for(let i=0;i<40;i++){
        const sx = editorStarHash(i*12.9898 + 4.1414) * editorCanvas.width;
        const sy = editorStarHash(i*78.233 + 1.7321) * (editorCanvas.height*0.5);
        editorCtx.fillRect(sx, sy, 2*editorScale, 2*editorScale);
      }
    }
    // zorza polarna (tylko biom 'aurora')
    if(editorBg==='aurora'){
      editorCtx.save();
      editorCtx.globalAlpha = 0.25;
      for(let band=0; band<2; band++){
        editorCtx.beginPath();
        const baseY = (60 + band*50)*editorScale;
        editorCtx.moveTo(0, baseY);
        for(let bx=0; bx<=editorCanvas.width; bx+=40*editorScale) editorCtx.lineTo(bx, baseY + Math.sin(bx*0.02+band)*22*editorScale);
        editorCtx.lineTo(editorCanvas.width, baseY+90*editorScale); editorCtx.lineTo(0, baseY+90*editorScale);
        editorCtx.closePath();
        editorCtx.fillStyle = band===0 ? '#3dffb0' : '#8a5cff';
        editorCtx.fill();
      }
      editorCtx.restore();
    }

    // slonce lub ksiezyc (odpowiednik aureoli w grze, tylko dla orientacji wizualnej) - pomijane w
    // kosmosie/pod woda. W nocy swieci ksiezyc, nie slonce z promieniami - inaczej wygladalo absurdalnie.
    if(editorBg==='night'){
      editorCtx.save();
      const mcx = editorCanvas.width*0.86, mcy = editorCanvas.height*0.13, mr = 36*editorScale;
      const mg = editorCtx.createRadialGradient(mcx-mr*0.3, mcy-mr*0.3, 1, mcx, mcy, mr*1.05);
      mg.addColorStop(0, '#ffffff'); mg.addColorStop(0.6, '#e4e9f5'); mg.addColorStop(1, '#c7cfe0');
      editorCtx.fillStyle = mg;
      editorCtx.beginPath(); editorCtx.arc(mcx, mcy, mr, 0, Math.PI*2); editorCtx.fill();
      editorCtx.fillStyle = 'rgba(150,160,180,.35)';
      for(const cr of [[-0.35,-0.15,0.22],[0.18,0.32,0.16],[0.32,-0.22,0.12],[-0.08,0.1,0.1]]){
        editorCtx.beginPath(); editorCtx.arc(mcx+cr[0]*mr, mcy+cr[1]*mr, cr[2]*mr, 0, Math.PI*2); editorCtx.fill();
      }
      editorCtx.restore();
    } else if(!noSun){
      // Uwaga: wczesniej to slonce bylo rysowane z globalAlpha=0.5 wprost na niebie, wiec przy jasnych/
      // pastelowych kolorach nieba (np. zwykly dzien) bladoZolty kolor slonca mieszal sie z blekitem i
      // wychodzila brudna, szarawa plama zamiast wyraznego slonca. Teraz: pelna krycie + delikatna
      // poswiata (jak w grze - sunGlow), zeby na kazdym tle bylo wyraznie widoczne.
      const scx = editorCanvas.width*0.86, scy = editorCanvas.height*0.13, sr = 32*editorScale;
      const sunColor = c.sun || '#fff7c2';
      editorCtx.save();
      editorCtx.globalAlpha = 0.4;
      const glow = editorCtx.createRadialGradient(scx, scy, sr*0.2, scx, scy, sr*1.8);
      glow.addColorStop(0, sunColor);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      editorCtx.fillStyle = glow;
      editorCtx.beginPath(); editorCtx.arc(scx, scy, sr*1.8, 0, Math.PI*2); editorCtx.fill();
      editorCtx.globalAlpha = 1;
      editorCtx.fillStyle = sunColor;
      editorCtx.beginPath();
      editorCtx.arc(scx, scy, sr, 0, Math.PI*2);
      editorCtx.fill();
      editorCtx.restore();
    }

    // dekoracyjne tlo zalezne od biomu (gory/drzewa/palmy/itp. - tak jak w grze, nie maja zwiazku z realnym gruntem).
    // W grze to DWIE warstwy (dalsza wieksza+ciemniejsza, blizsza normalna) plus krzaki z przodu dla
    // zwyklej trawiastej sceny (dzien/zmierzch/noc) - w edytorze byla tylko jedna warstwa, wiec te biomy
    // wygladaly na puste/plaskie w porownaniu do gry.
    const bgKind = editorBiomeDecoKind(editorBg);
    function editorShade(hex, percent){
      const num = parseInt(hex.replace('#',''),16);
      let r=(num>>16)+Math.round(255*percent/100), g=((num>>8)&0xff)+Math.round(255*percent/100), b=(num&0xff)+Math.round(255*percent/100);
      r=Math.max(0,Math.min(255,r)); g=Math.max(0,Math.min(255,g)); b=Math.max(0,Math.min(255,b));
      return 'rgb('+r+','+g+','+b+')';
    }
    if(bgKind === 'tree'){
      const step = 110*editorScale, count = 16, period = step*count;
      const treeOffset = ((editorScrollX*0.2*editorScale) % period + period) % period;
      for(let i=0;i<count;i++){
        const hx = ((i*step - treeOffset) % period + period) % period - step;
        const big = i % 2 === 0;
        editorCtx.fillStyle = big ? editorShade(c.hill, -16) : c.hill;
        editorDrawBiomeDeco('tree', hx + step/2, EDITOR_GROUND_Y*editorScale + (big?25:30)*editorScale, (big?240:180)*editorScale, (big?135:90)*editorScale);
      }
    } else {
      // dalsza, wieksza i ciemniejsza warstwa (wolniejsza parallaksa)
      const farW = 600*editorScale;
      const farOffset = ((editorScrollX*0.15*editorScale) % farW + farW) % farW;
      editorCtx.fillStyle = editorShade(c.hill, -16);
      for(let hx = -farOffset - farW; hx < editorCanvas.width + farW; hx += farW){
        editorDrawBiomeDeco(bgKind, hx + farW/2, EDITOR_GROUND_Y*editorScale + 25*editorScale, 240*editorScale, 135*editorScale);
      }
      // blizsza warstwa (jak dawniej)
      const hillW = 420*editorScale;
      const hillOffset = ((editorScrollX*0.5*editorScale) % hillW + hillW) % hillW;
      editorCtx.fillStyle = c.hill;
      for(let hx = -hillOffset - hillW; hx < editorCanvas.width + hillW; hx += hillW){
        editorDrawBiomeDeco(bgKind, hx + hillW/2, EDITOR_GROUND_Y*editorScale + 30*editorScale, 180*editorScale, 90*editorScale);
      }
      // bliskie krzaki - tylko dla zwyklej trawiastej sceny (dzien/zmierzch/noc), tak jak w grze
      if(bgKind === 'round'){
        editorCtx.fillStyle = editorShade(c.hill, -28);
        const bushW = 170*editorScale;
        const bushOffset = ((editorScrollX*0.75*editorScale) % bushW + bushW) % bushW;
        for(let hx = -bushOffset - bushW; hx < editorCanvas.width + bushW; hx += bushW){
          editorCtx.beginPath();
          editorCtx.ellipse(hx + bushW/2, EDITOR_GROUND_Y*editorScale + 8*editorScale, 34*editorScale, 15*editorScale, 0, Math.PI, 0);
          editorCtx.fill();
        }
      }
    }

    // rzeczy charakterystyczne dla konkretnego biomu rozsiane po calym tle (jak w grze: cukierki/liscie/planety/rybki)
    if(bgKind==='lollipop'){
      const palette = ['#ff6fae','#9b5de5','#ffd166','#06d6a0','#4cc9f0','#ff8fab'];
      const periodW = 1900*editorScale;
      for(let i=0;i<16;i++){
        const x0 = i*(periodW/16) + Math.sin(i*12.9)*70*editorScale;
        const hx = ((x0 - editorScrollX*0.1*editorScale) % periodW + periodW) % periodW - 60*editorScale;
        const cy = editorCanvas.height*(0.08 + ((i*0.6179)%1)*0.6);
        editorCtx.save();
        editorCtx.fillStyle = palette[i % palette.length];
        editorCtx.beginPath(); editorCtx.ellipse(hx, cy, 10*editorScale, 7*editorScale, 0, 0, Math.PI*2); editorCtx.fill();
        editorCtx.restore();
      }
    } else if(editorBg==='autumn'){
      const palette = ['#d9534f','#e8871e','#f0c419','#a0522d','#c0392b','#e67e22'];
      const periodW = 1900*editorScale;
      for(let i=0;i<18;i++){
        const x0 = i*(periodW/18) + Math.sin(i*7.3)*60*editorScale;
        const hx = ((x0 - editorScrollX*0.15*editorScale) % periodW + periodW) % periodW - 60*editorScale;
        const cy = editorCanvas.height*(0.05 + ((i*0.618)%1)*0.65);
        const size = (7 + (i%4)*2.5)*editorScale;
        editorCtx.save();
        editorCtx.translate(hx, cy);
        editorCtx.rotate(i*0.3);
        editorCtx.fillStyle = palette[i % palette.length];
        editorCtx.beginPath();
        editorCtx.moveTo(0, -size*0.6);
        editorCtx.quadraticCurveTo(size*0.5, -size*0.15, 0, size*0.6);
        editorCtx.quadraticCurveTo(-size*0.5, -size*0.15, 0, -size*0.6);
        editorCtx.closePath(); editorCtx.fill();
        editorCtx.restore();
      }
    } else if(editorBg==='space'){
      const planets = [
        {fx:0.82, fy:0.16, r:46, color:'#d98fd1'}, {fx:0.15, fy:0.3, r:16, color:'#e07a3f'},
        {fx:0.4, fy:0.1, r:11, color:'#5fb3d9'}, {fx:0.65, fy:0.42, r:20, color:'#9dd1ff'},
        {fx:0.05, fy:0.08, r:8, color:'#ffd166'}
      ];
      for(const p of planets){
        editorCtx.save();
        editorCtx.fillStyle = p.color;
        editorCtx.beginPath(); editorCtx.arc(editorCanvas.width*p.fx, editorCanvas.height*p.fy, p.r*editorScale, 0, Math.PI*2); editorCtx.fill();
        editorCtx.restore();
      }
    }

    // chmury (statyczne, rozlozone wg scrolla — tak jak w grze, tylko bez animacji bujania)
    // pod woda zamiast chmur plyna rybki, w kosmosie nie ma ani jednych ani drugich
    if(editorBg==='underwater'){
      const fishPalette = ['#ffb347','#8ecae6','#ff6b6b','#c3f73a'];
      const periodW = 900*editorScale;
      for(let i=0;i<11;i++){
        const hx = ((i*220*editorScale - editorScrollX*0.3*editorScale) % periodW + periodW) % periodW - 130*editorScale;
        const fy = editorCanvas.height*0.08 + ((i*5)%4)*(editorCanvas.height*0.14);
        const dir = i%2===0 ? 1 : -1;
        editorCtx.save();
        editorCtx.translate(hx, fy);
        editorCtx.scale(dir, 1);
        editorCtx.fillStyle = fishPalette[i % fishPalette.length];
        editorCtx.beginPath(); editorCtx.ellipse(0, 0, 14*editorScale, 8*editorScale, 0, 0, Math.PI*2); editorCtx.fill();
        editorCtx.beginPath();
        editorCtx.moveTo(-13*editorScale, 0); editorCtx.lineTo(-22*editorScale, -7*editorScale); editorCtx.lineTo(-22*editorScale, 7*editorScale);
        editorCtx.closePath(); editorCtx.fill();
        editorCtx.restore();
      }
    } else if(editorBg!=='space'){
      editorCtx.fillStyle = 'rgba(255,255,255,.9)';
      const cloudW = 300*editorScale;
      const cloudOffset = ((editorScrollX*0.3*editorScale) % cloudW + cloudW) % cloudW;
      let cloudI = 0;
      for(let cx = -cloudOffset - cloudW; cx < editorCanvas.width + cloudW; cx += cloudW){
        const cy = editorCanvas.height*0.15 + (cloudI % 2) * 30*editorScale;
        editorCtx.beginPath();
        editorCtx.arc(cx, cy, 18*editorScale, 0, Math.PI*2);
        editorCtx.arc(cx+20*editorScale, cy-8*editorScale, 14*editorScale, 0, Math.PI*2);
        editorCtx.arc(cx+36*editorScale, cy, 18*editorScale, 0, Math.PI*2);
        editorCtx.fill();
        cloudI++;
      }
    }

    // linia gruntu (poziom, na ktorym stoja bloki ziemi)
    editorCtx.strokeStyle = 'rgba(255,255,255,.3)';
    editorCtx.setLineDash([6,4]);
    editorCtx.beginPath();
    editorCtx.moveTo(0, (EDITOR_GROUND_Y-editorScrollY)*editorScale);
    editorCtx.lineTo(editorCanvas.width, (EDITOR_GROUND_Y-editorScrollY)*editorScale);
    editorCtx.stroke();
    editorCtx.setLineDash([]);

    for(const el of editorElements){
      const ex = (el.x-editorScrollX)*editorScale;
      const refY = el.kind==='crusher' ? el.topY : el.y;
      const ey = (refY-editorScrollY)*editorScale;
      if(ex < -100 || ex > editorCanvas.width+100) continue;
      editorCtx.save();
      if(el.kind==='ground' && el.isIce){
        editorCtx.fillStyle = '#bfe6f2';
        editorCtx.fillRect(ex, ey, el.w*editorScale, (editorCanvas.height-ey));
        editorCtx.fillStyle = '#eaf9ff';
        editorCtx.fillRect(ex, ey, el.w*editorScale, 4);
      } else if(el.kind==='ground' && el.isSand){
        editorCtx.fillStyle = '#d9b26a';
        editorCtx.fillRect(ex, ey, el.w*editorScale, (editorCanvas.height-ey));
        editorCtx.fillStyle = '#e8cd8f';
        editorCtx.fillRect(ex, ey, el.w*editorScale, 4);
      } else if(el.kind==='ground' && editorBg==='underwater'){
        // dno morskie w podgladzie - piasek zamiast trawy, tak samo jak teraz w grze
        editorCtx.fillStyle = '#9a8a5a';
        editorCtx.fillRect(ex, ey, el.w*editorScale, (editorCanvas.height-ey));
        editorCtx.fillStyle = '#c9b36a';
        editorCtx.fillRect(ex, ey, el.w*editorScale, 4);
      } else if(el.kind==='ground'){
        editorCtx.fillStyle = '#8a5a2b';
        editorCtx.fillRect(ex, ey, el.w*editorScale, (editorCanvas.height-ey));
        editorCtx.fillStyle = '#3fae4a';
        editorCtx.fillRect(ex, ey, el.w*editorScale, 4);
      } else if(el.kind==='blinker'){
        const pw = el.w*editorScale, ph = el.h*editorScale;
        editorCtx.fillStyle = 'rgba(120,220,255,.55)';
        editorCtx.fillRect(ex, ey, pw, ph);
        editorCtx.strokeStyle = '#5fd0ff'; editorCtx.lineWidth = 2; editorCtx.setLineDash([5,4]);
        editorCtx.strokeRect(ex, ey, pw, ph);
        editorCtx.setLineDash([]);
      } else if(el.kind==='hammer'){
        const r = el.radius*editorScale;
        editorCtx.strokeStyle = 'rgba(255,140,80,.6)'; editorCtx.lineWidth = 2; editorCtx.setLineDash([5,4]);
        editorCtx.beginPath(); editorCtx.arc(ex, ey, r, 0, Math.PI*2); editorCtx.stroke();
        editorCtx.setLineDash([]);
        editorCtx.strokeStyle = '#4a4e54'; editorCtx.lineWidth = 4;
        editorCtx.beginPath(); editorCtx.moveTo(ex, ey); editorCtx.lineTo(ex+r, ey); editorCtx.stroke();
        editorCtx.fillStyle = '#333'; editorCtx.beginPath(); editorCtx.arc(ex, ey, 6, 0, Math.PI*2); editorCtx.fill();
        editorCtx.fillStyle = '#8a8f96'; editorCtx.beginPath(); editorCtx.arc(ex+r, ey, 12, 0, Math.PI*2); editorCtx.fill();
      } else if(el.kind==='platform' && el.isTrampoline){
        const pw = el.w*editorScale;
        editorCtx.fillStyle = '#7a4a1e';
        editorCtx.fillRect(ex, ey+7, pw, 4);
        editorCtx.fillStyle = '#ff5f6d';
        editorCtx.fillRect(ex, ey, pw, 8);
        editorCtx.strokeStyle = '#c0392b'; editorCtx.lineWidth = 1.5;
        for(let sx=5; sx<pw-3; sx+=10){ editorCtx.beginPath(); editorCtx.moveTo(ex+sx, ey+8); editorCtx.lineTo(ex+sx+5, ey); editorCtx.stroke(); }
      } else if(el.kind==='platform' && el.isCrumbler){
        const pw = el.w*editorScale;
        editorCtx.fillStyle = '#a06a3e';
        editorCtx.fillRect(ex, ey, pw, 10);
        editorCtx.strokeStyle = '#5a3a1e'; editorCtx.lineWidth = 1.5;
        for(let cx2=0; cx2<pw; cx2+=16) editorCtx.strokeRect(ex+cx2, ey, Math.min(16, pw-cx2), 10);
      } else if(el.kind==='platform' && el.isOneWay){
        const pw = el.w*editorScale;
        editorCtx.fillStyle = '#c9a25a';
        editorCtx.fillRect(ex, ey, pw, 8);
        editorCtx.strokeStyle = '#8a6a2e'; editorCtx.lineWidth = 1.5;
        for(let bx=3; bx<pw; bx+=8){ editorCtx.beginPath(); editorCtx.moveTo(ex+bx, ey); editorCtx.lineTo(ex+bx, ey+8); editorCtx.stroke(); }
      } else if(el.kind==='platform' && el.isIce){
        const pw = el.w*editorScale;
        editorCtx.fillStyle = '#bfe6f2';
        editorCtx.fillRect(ex, ey, pw, 10);
        editorCtx.strokeStyle = '#5a9ec2'; editorCtx.lineWidth = 1;
        editorCtx.strokeRect(ex, ey, pw, 10);
      } else if(el.kind==='platform'){
        editorCtx.fillStyle = '#c96a2e';
        editorCtx.fillRect(ex, ey, el.w*editorScale, 10);
      } else if(el.kind==='teleporter'){
        const idx = editorElements.filter(e2=>e2.kind==='teleporter').indexOf(el);
        editorCtx.fillStyle = 'rgba(160,90,255,.8)';
        editorCtx.beginPath(); editorCtx.ellipse(ex, ey, 14, 18, 0, 0, Math.PI*2); editorCtx.fill();
        editorCtx.strokeStyle = '#e4d4ff'; editorCtx.lineWidth = 2;
        editorCtx.beginPath(); editorCtx.ellipse(ex, ey, 9, 12, 0, 0, Math.PI*2); editorCtx.stroke();
        editorCtx.fillStyle = '#fff'; editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign = 'center';
        editorCtx.fillText(String(Math.floor(idx/2)+1), ex, ey+4);
      } else if(el.kind==='pipe'){
        const py = el.y!==undefined ? el.y : (EDITOR_GROUND_Y-el.h);
        editorCtx.fillStyle = '#1e9e46';
        editorCtx.fillRect(ex, (py-editorScrollY)*editorScale, el.w*editorScale, el.h*editorScale);
      } else if(el.kind==='coin'){
        editorCtx.fillStyle = '#ffd23f';
        editorCtx.beginPath(); editorCtx.arc(ex, ey, 5, 0, Math.PI*2); editorCtx.fill();
      } else if(el.kind==='enemy'){
        function enemyColor(t){ return t==='flyer' ? '#4f9fe0' : t==='jumper' ? '#4fc463' : t==='shooter' ? '#e08a2f' : t==='charger' ? '#c73b3b' : '#a655d6'; }
        editorCtx.fillStyle = enemyColor(el.enemyType);
        const rangeCol = 'rgba(255,110,110,.55)';
        editorCtx.strokeStyle = rangeCol;
        editorCtx.lineWidth = 2;
        editorCtx.setLineDash([4,3]);
        if(el.enemyType === 'flyer'){
          const rx = 100*editorScale, ry = 35*editorScale;
          editorCtx.beginPath();
          editorCtx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI*2);
          editorCtx.stroke();
        } else if(el.enemyType === 'jumper'){
          editorCtx.beginPath();
          editorCtx.moveTo(ex, ey);
          editorCtx.lineTo(ex, ey - 70*editorScale);
          editorCtx.stroke();
        } else if(el.enemyType === 'charger'){
          const rx = 140*editorScale;
          editorCtx.beginPath();
          editorCtx.moveTo(ex-rx, ey);
          editorCtx.lineTo(ex+rx, ey);
          editorCtx.stroke();
        } else {
          const rx = 90*editorScale;
          editorCtx.beginPath();
          editorCtx.moveTo(ex-rx, ey);
          editorCtx.lineTo(ex+rx, ey);
          editorCtx.stroke();
        }
        editorCtx.setLineDash([]);
        editorCtx.fillStyle = enemyColor(el.enemyType);
        editorCtx.beginPath(); editorCtx.arc(ex, ey, 7, 0, Math.PI*2); editorCtx.fill();
      } else if(el.kind==='hazard'){
        editorCtx.fillStyle = '#c0c5cb';
        editorCtx.beginPath();
        const hzY = ((el.y!==undefined ? el.y : EDITOR_GROUND_Y)-editorScrollY)*editorScale;
        editorCtx.moveTo(ex, hzY);
        editorCtx.lineTo(ex+el.w*editorScale/2, hzY-14);
        editorCtx.lineTo(ex+el.w*editorScale, hzY);
        editorCtx.fill();
      } else if(el.kind==='mover'){
        const range = (el.range||60) * editorScale;
        editorCtx.strokeStyle = 'rgba(201,165,245,.7)';
        editorCtx.lineWidth = 2;
        editorCtx.setLineDash([4,3]);
        editorCtx.beginPath();
        if(el.axis === 'y'){
          editorCtx.moveTo(ex, ey-range);
          editorCtx.lineTo(ex, ey+range);
        } else {
          editorCtx.moveTo(ex-range, ey);
          editorCtx.lineTo(ex+range, ey);
        }
        editorCtx.stroke();
        editorCtx.setLineDash([]);
        // duchy skrajnych pozycji
        editorCtx.fillStyle = 'rgba(201,165,245,.35)';
        if(el.axis === 'y'){
          editorCtx.fillRect(ex-20, ey-range-4, 40, 8);
          editorCtx.fillRect(ex-20, ey+range-4, 40, 8);
        } else {
          editorCtx.fillRect(ex-range-20, ey-4, 40, 8);
          editorCtx.fillRect(ex+range-20, ey-4, 40, 8);
        }
        // platforma na pozycji startowej
        editorCtx.fillStyle = '#c9a5f5';
        editorCtx.fillRect(ex-20, ey-4, 40, 8);
        editorCtx.strokeStyle = '#6a3fae';
        editorCtx.lineWidth = 1;
        editorCtx.strokeRect(ex-20, ey-4, 40, 8);
        editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillStyle = '#fff';
        editorCtx.fillText(el.axis === 'y' ? '↕' : '↔', ex, ey+3);
        editorCtx.textAlign='left';
      } else if(el.kind==='crusher'){
        const bottomEy = ((el.bottomY!==undefined ? el.bottomY : EDITOR_GROUND_Y-55) - editorScrollY) * editorScale;
        // lancuch o stalej dlugosci na ekranie (nie znika przy odjezdzie kamery/wysokiej wiezy)
        editorCtx.fillStyle = '#5a5a5a';
        editorCtx.fillRect(ex-4, ey-18, 8, 18);
        // zasieg opadania - przerywana linia od spodu bloku do najnizszego punktu (bottomY), ze strzalka
        editorCtx.strokeStyle = 'rgba(231,76,60,.85)';
        editorCtx.lineWidth = 2;
        editorCtx.setLineDash([5,4]);
        editorCtx.beginPath(); editorCtx.moveTo(ex, ey+18); editorCtx.lineTo(ex, bottomEy); editorCtx.stroke();
        editorCtx.setLineDash([]);
        editorCtx.fillStyle = 'rgba(231,76,60,.85)';
        editorCtx.beginPath();
        editorCtx.moveTo(ex-6, bottomEy-8); editorCtx.lineTo(ex+6, bottomEy-8); editorCtx.lineTo(ex, bottomEy); editorCtx.closePath(); editorCtx.fill();
        editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign = 'center';
        editorCtx.fillText(Math.round((el.bottomY||0)-(el.topY||0))+'px', ex, bottomEy+14);
        editorCtx.textAlign = 'left';
        editorCtx.fillStyle = '#3a3f47';
        editorCtx.fillRect(ex-18, ey-18, 36, 36);
        editorCtx.strokeStyle = '#000';
        editorCtx.lineWidth = 2;
        editorCtx.strokeRect(ex-18, ey-18, 36, 36);
        editorCtx.fillStyle = '#e74c3c';
        editorCtx.fillRect(ex-18, ey+9, 36, 9);
        editorCtx.font = 'bold 16px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillStyle = '#fff';
        editorCtx.fillText('💥', ex, ey+6);
        editorCtx.textAlign='left';
      } else if(el.kind==='turret'){
        const dirSign = el.dir>=0 ? 1 : -1;
        const rangeLen = 420*editorScale;
        editorCtx.strokeStyle = 'rgba(255,204,77,.6)';
        editorCtx.lineWidth = 2;
        editorCtx.setLineDash([5,4]);
        editorCtx.beginPath();
        editorCtx.moveTo(ex, ey);
        editorCtx.lineTo(ex + dirSign*rangeLen, ey);
        editorCtx.stroke();
        editorCtx.setLineDash([]);
        editorCtx.beginPath();
        editorCtx.moveTo(ex+dirSign*rangeLen, ey-6);
        editorCtx.lineTo(ex+dirSign*rangeLen+dirSign*10, ey);
        editorCtx.lineTo(ex+dirSign*rangeLen, ey+6);
        editorCtx.fillStyle = 'rgba(255,204,77,.8)';
        editorCtx.fill();
        editorCtx.fillStyle = '#556070';
        editorCtx.fillRect(ex-11, ey-11, 22, 22);
        editorCtx.fillStyle = '#ffcc4d';
        editorCtx.fillRect(el.dir>=0 ? ex : ex-16, ey-3, 16, 6);
      } else if(el.kind==='boss'){
        // el.x/el.y to lewy-gorny rog 90x90 hitboxa (dokladnie jak w grze) — tu liczymy
        // wizualny SRODEK (bcx,bcy), zeby podglad pokrywal sie z tym co bedzie widac w tescie.
        const half = 45*editorScale;
        const bcx = ex + half, bcy = ey + half;
        const rx = 200*editorScale;
        editorCtx.strokeStyle = 'rgba(192,57,43,.6)';
        editorCtx.lineWidth = 2;
        editorCtx.setLineDash([4,3]);
        editorCtx.beginPath();
        editorCtx.moveTo(bcx-rx, bcy);
        editorCtx.lineTo(bcx+rx, bcy);
        editorCtx.stroke();
        editorCtx.setLineDash([]);
        editorCtx.fillStyle = 'rgba(192,57,43,.3)';
        editorCtx.fillRect(bcx-rx-16, bcy-16, 32, 32);
        editorCtx.fillRect(bcx+rx-16, bcy-16, 32, 32);
        editorCtx.fillStyle = '#c0392b';
        editorCtx.beginPath(); editorCtx.arc(bcx, bcy, 16, 0, Math.PI*2); editorCtx.fill();
        editorCtx.font = 'bold 14px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillText('👹', bcx, bcy+5);
        editorCtx.textAlign='left';
      } else if(el.kind==='laser'){
        const len = (el.length||160)*editorScale;
        const exx2 = el.axis==='y' ? ex : ex+len, eyy2 = el.axis==='y' ? ey+len : ey;
        editorCtx.strokeStyle = 'rgba(255,70,70,.6)'; editorCtx.lineWidth = 3; editorCtx.setLineDash([5,4]);
        editorCtx.beginPath(); editorCtx.moveTo(ex,ey); editorCtx.lineTo(exx2,eyy2); editorCtx.stroke();
        editorCtx.setLineDash([]);
        editorCtx.fillStyle = '#4a4e54';
        editorCtx.beginPath(); editorCtx.arc(ex,ey,8,0,Math.PI*2); editorCtx.fill();
        editorCtx.beginPath(); editorCtx.arc(exx2,eyy2,8,0,Math.PI*2); editorCtx.fill();
        editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillStyle = '#fff';
        editorCtx.fillText(el.axis==='y' ? '↕' : '↔', (ex+exx2)/2, (ey+eyy2)/2 - 6);
        editorCtx.textAlign='left';
      } else if(el.kind==='switch'){
        editorCtx.fillStyle = '#4a4e54';
        editorCtx.fillRect(ex-4, ey+10, 8, 12);
        editorCtx.fillStyle = '#e74c3c';
        editorCtx.beginPath(); editorCtx.arc(ex, ey+6, 12, 0, Math.PI*2); editorCtx.fill();
        editorCtx.strokeStyle = '#2a2e33'; editorCtx.lineWidth = 2; editorCtx.stroke();
        const idx = editorElements.filter(e2=>e2.kind==='switch').indexOf(el);
        editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillStyle = '#fff';
        editorCtx.fillText(String(idx+1), ex, ey+10);
        editorCtx.textAlign='left';
      } else if(el.kind==='gate'){
        const gw = (el.w||24)*editorScale, gh = (el.h||140)*editorScale;
        editorCtx.fillStyle = 'rgba(154,163,176,.85)';
        editorCtx.fillRect(ex, ey, gw, gh);
        editorCtx.strokeStyle = '#3a4350'; editorCtx.lineWidth = 2;
        editorCtx.strokeRect(ex, ey, gw, gh);
        const idx = editorElements.filter(e2=>e2.kind==='gate').indexOf(el);
        editorCtx.font = 'bold 11px sans-serif'; editorCtx.textAlign='center';
        editorCtx.fillStyle = '#fff';
        editorCtx.fillText(String(idx+1), ex+gw/2, ey+16);
        editorCtx.textAlign='left';
      }
      editorCtx.restore();
    }

    // start gracza
    editorCtx.fillStyle = '#e74c3c';
    editorCtx.beginPath(); editorCtx.arc((editorSpawn.x-editorScrollX)*editorScale, (editorSpawn.y-editorScrollY)*editorScale, 8, 0, Math.PI*2); editorCtx.fill();
    editorCtx.fillStyle = '#fff'; editorCtx.font = 'bold 9px sans-serif';
    editorCtx.fillText('START', (editorSpawn.x-editorScrollX)*editorScale-14, (editorSpawn.y-editorScrollY)*editorScale-12);

    // checkpoint (slupek stoi na y, wysokosc 220 - jak w grze)
    if(editorCheckpoint){
      const cpx = (editorCheckpoint.x-editorScrollX)*editorScale, cpy = (editorCheckpoint.y-editorScrollY)*editorScale;
      editorCtx.fillStyle = '#b8bcc6';
      editorCtx.fillRect(cpx, cpy-220*editorScale, 2, 220*editorScale);
      editorCtx.fillStyle = '#2ecc71';
      editorCtx.beginPath();
      editorCtx.moveTo(cpx+2, cpy-220*editorScale+4); editorCtx.lineTo(cpx+16, cpy-220*editorScale+10); editorCtx.lineTo(cpx+2, cpy-220*editorScale+16);
      editorCtx.fill();
      editorCtx.fillStyle = '#fff'; editorCtx.font = 'bold 9px sans-serif';
      editorCtx.fillText('CHECKPOINT', cpx-22, cpy-220*editorScale-4);
    }

    // flaga
    if(editorFlag){
      editorCtx.fillStyle = '#e74c3c';
      const fx = (editorFlag.x-editorScrollX)*editorScale, fy = (editorFlag.y-editorScrollY)*editorScale;
      editorCtx.fillRect(fx, fy, 2, 220*editorScale);
      editorCtx.beginPath();
      editorCtx.moveTo(fx+2, fy+4); editorCtx.lineTo(fx+16, fy+10); editorCtx.lineTo(fx+2, fy+16);
      editorCtx.fill();
    }

    // mgla piaskowa w podgladzie edytora dla biomu pustynia - DOKLADNIE ten sam efekt co w grze
    // (render.js: drawDesertDust), rysowany na samym wierzchu (po wszystkich elementach), zeby
    // widac go bylo juz w edytorze, nie tylko po wgraniu poziomu do gry.
    if(editorBg === 'desert'){
      const count = 5, cycle = editorCanvas.width + 400;
      const R = 170;
      for(let i=0;i<count;i++){
        const seedY = 30 + (i*131) % Math.max(1, editorCanvas.height-60);
        const baseX = i*(cycle/count);
        const dx = ((baseX - editorScrollX*0.1*editorScale) % cycle + cycle) % cycle - 200;
        const dy = seedY;
        const g = editorCtx.createRadialGradient(dx, dy, 0, dx, dy, R);
        g.addColorStop(0, 'rgba(214,172,112,.5)');
        g.addColorStop(0.5, 'rgba(206,160,100,.22)');
        g.addColorStop(1, 'rgba(196,150,90,0)');
        editorCtx.fillStyle = g;
        editorCtx.beginPath(); editorCtx.ellipse(dx, dy, R, R*0.55, 0, 0, Math.PI*2); editorCtx.fill();
      }
      editorCtx.fillStyle = 'rgba(196,150,90,.05)';
      editorCtx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);
    }
  }

  // ---------- AUTOZAPIS SZKICU (przetrwa zamkniecie przegladarki) ----------
  const EDITOR_DRAFT_KEY = 'spb_editor_draft';
  let editorDraftSaveTimer = null;
  function editorSaveDraftNow(){
    try{
      const data = collectEditorData();
      localStorage.setItem(EDITOR_DRAFT_KEY, JSON.stringify({ code: editorEditingCode, data }));
    } catch(e){ /* brak miejsca/localStorage zablokowane - trudno, nie blokujemy edycji */ }
  }
  function editorScheduleDraftSave(){
    clearTimeout(editorDraftSaveTimer);
    editorDraftSaveTimer = setTimeout(editorSaveDraftNow, 600);
  }
  function editorRestoreDraftFromStorage(){
    try{
      const raw = localStorage.getItem(EDITOR_DRAFT_KEY);
      if(!raw) return;
      const draft = JSON.parse(raw);
      if(!draft || !draft.data || !draft.data.grounds) return;
      loadLevelDataIntoEditor(draft.code || null, draft.data);
      if(!draft.code){
        const resultEl = document.getElementById('editorSaveResult');
        if(resultEl) resultEl.textContent = '📝 Przywrócono niezapisany szkic z poprzedniej sesji.';
      }
    } catch(e){ /* uszkodzony/brak szkicu - zostaje pusty edytor */ }
  }
  window.addEventListener('beforeunload', editorSaveDraftNow);
  document.addEventListener('visibilitychange', () => { if(document.hidden) editorSaveDraftNow(); });

  // ---------- COFANIE (Ctrl+Z, maks. 3 kroki) ----------
  const EDITOR_UNDO_MAX = 10;
  let editorUndoStack = [];   // zserializowane stany "przed zmiana"
  function editorSnapshotJSON(){
    return JSON.stringify({ els: editorElements, spawn: editorSpawn, flag: editorFlag, cp: editorCheckpoint });
  }
  function editorPushUndo(beforeJSON){
    editorUndoStack.push(beforeJSON);
    if(editorUndoStack.length > EDITOR_UNDO_MAX) editorUndoStack.shift();
  }
  function editorUndoFlash(msg, color){
    const el = document.getElementById('editorSaveResult');
    if(!el) return;
    el.textContent = msg;
    el.style.color = color || '';
    clearTimeout(editorLimitWarnTimeout);
    editorLimitWarnTimeout = setTimeout(() => { el.textContent = ''; el.style.color = ''; }, 1800);
  }
  function editorUndo(){
    if(editorUndoStack.length === 0){
      editorUndoFlash('↩ Nie ma czego cofać (maks. ' + EDITOR_UNDO_MAX + ' cofnięć)', '#ffd23f');
      return;
    }
    const st = JSON.parse(editorUndoStack.pop());
    editorElements = st.els;
    editorSpawn = st.spawn;
    editorFlag = st.flag;
    editorCheckpoint = st.cp;
    editorDrag = null;
    redrawEditor();
    editorUndoFlash('↩ Cofnięto (pozostało ' + editorUndoStack.length + ')', '#9be7a2');
  }
  window.addEventListener('keydown', (e) => {
    if(!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== 'KeyZ') return;
    if(editorScreen.classList.contains('hidden')) return;
    const t = e.target && e.target.tagName;
    if(t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return; // w polach tekstowych zostaje zwykle cofanie tekstu
    e.preventDefault();
    editorUndo();
  });

  window.addEventListener('keydown', (e) => {
    if(!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.code !== 'KeyC' && e.code !== 'KeyV')) return;
    if(editorScreen.classList.contains('hidden')) return;
    const t = e.target && e.target.tagName;
    if(t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    e.preventDefault();
    if(e.code === 'KeyC') editorCopyAtCursor(); else editorPasteClipboard();
  });

  window.addEventListener('keydown', (e) => {
    if(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.code !== 'KeyR') return;
    if(editorScreen.classList.contains('hidden')) return;
    const t = e.target && e.target.tagName;
    if(t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    e.preventDefault();
    editorRotateTurretAtCursor();
  });

  // Najedz na platforme "mover" i wcisnij strzalke w gore/dol, zeby zwiekszyc/zmniejszyc jej zasieg ruchu
  // (domyslny zasieg czesto jest za maly, zeby pokonac szerszy wykop - bez tego nie dalo sie go zwiekszyc).
  const MOVER_RANGE_MIN = 20, MOVER_RANGE_MAX = 800, MOVER_RANGE_STEP = 20;
  window.addEventListener('keydown', (e) => {
    if(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.code !== 'ArrowUp' && e.code !== 'ArrowDown')) return;
    if(editorScreen.classList.contains('hidden')) return;
    const t = e.target && e.target.tagName;
    if(t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    const hovered = editorFindElementAt(editorMouseLevelPos.levelX, editorMouseLevelPos.levelY);
    if(!hovered || hovered.kind !== 'mover') return; // strzalki maja inne zastosowania gdzie indziej - nie przechwytuj ich bez potrzeby
    e.preventDefault();
    editorAdjustMoverRangeAtCursor(e.code === 'ArrowUp' ? MOVER_RANGE_STEP : -MOVER_RANGE_STEP);
  });
  function editorAdjustMoverRangeAtCursor(delta){
    const el = editorFindElementAt(editorMouseLevelPos.levelX, editorMouseLevelPos.levelY);
    if(!el || el.kind !== 'mover'){ editorFlashLimitWarning('Najedź kursorem na platformę "mover" i wciśnij strzałkę w górę/dół, żeby zmienić jej zasięg ruchu'); return; }
    const before = editorSnapshotJSON();
    el.range = Math.max(MOVER_RANGE_MIN, Math.min(MOVER_RANGE_MAX, (el.range||60) + delta));
    editorPushUndo(before);
    redrawEditor();
    editorFlashLimitWarning('Zasięg ruchu platformy: ' + el.range + ' px');
  }
  function editorRotateTurretAtCursor(){
    const el = editorFindElementAt(editorMouseLevelPos.levelX, editorMouseLevelPos.levelY);
    if(!el || (el.kind !== 'turret' && el.kind !== 'laser')){ editorFlashLimitWarning('Najedź kursorem na wieżyczkę lub laser i wciśnij R, żeby obrócić'); return; }
    const before = editorSnapshotJSON();
    if(el.kind === 'turret'){
      el.dir = -el.dir;
      editorPushUndo(before);
      redrawEditor();
      editorFlashLimitWarning('Obrócono wieżyczkę — strzela w ' + (el.dir === 1 ? 'prawo' : 'lewo'));
    } else {
      el.axis = el.axis === 'y' ? 'x' : 'y';
      editorPushUndo(before);
      redrawEditor();
      editorFlashLimitWarning('Obrócono laser — ' + (el.axis === 'y' ? 'pionowy' : 'poziomy'));
    }
  }

  let editorLimitWarnTimeout = null;
  function editorFlashLimitWarning(msg){
    const el = document.getElementById('editorSaveResult');
    if(!el) return;
    el.textContent = '⚠ ' + msg;
    el.style.color = '#ff6b6b';
    clearTimeout(editorLimitWarnTimeout);
    editorLimitWarnTimeout = setTimeout(() => { el.textContent = ''; el.style.color = ''; }, 2000);
  }

  // odleglosc punktu od slupka checkpointa (odcinek od y-220 do y)
  // Wrog postawiony "na oko" przez klikniecie bywa o kilka pikseli za wysoko/nisko wzgledem realnej
  // gornej krawedzi gruntu/platformy (klikniecie to dowolny punkt, a nie dokladnie krawedz) - w grze
  // taka drobna niezgodnosc powoduje, ze sprawdzanie "czy jest podloze pod stopami" wychodzi falszywie
  // negatywne caly czas, i wrog zaczyna ignorowac minX/maxX i realne krawedzie (patrz game.js). Tutaj
  // przy stawianiu wroga od razu dociagamy Y do najblizszej gornej krawedzi gruntu/platformy pod/nad
  // kursorem, zeby zapisane dane byly od razu poprawne.
  function snapEnemyYToGround(levelX, levelY, enemyH){
    let best = null, bestDist = 999999;
    editorElements.forEach(el => {
      if(el.kind !== 'ground' && el.kind !== 'platform') return;
      const w = el.w || 200;
      if(levelX + 2 < el.x || levelX - 2 > el.x + w) return; // musi byc pod/nad tym kawalkiem
      const dist = Math.abs(el.y - (levelY + enemyH));
      if(dist < bestDist){ bestDist = dist; best = el.y; }
    });
    if(best !== null && bestDist < 150) return best - enemyH;
    return levelY;
  }
  function editorCheckpointDist(levelX, levelY){
    const top = editorCheckpoint.y - 220, bot = editorCheckpoint.y;
    const dy = levelY < top ? top - levelY : (levelY > bot ? levelY - bot : 0);
    return Math.hypot(editorCheckpoint.x - levelX, dy);
  }

  let editorShiftHeld = false;   // ustawiane przy kliknieciu (Shift + klik = dlugi odcinek gruntu)
  let editorMouseLevelPos = {levelX:0, levelY:0}; // ostatnia pozycja kursora nad canvasem (do Ctrl+C/Ctrl+V)
  let editorClipboard = null;    // skopiowany element (Ctrl+C), wklejany przez Ctrl+V pod kursorem
  // odleglosc punktu od elementu; dla elementow o szerokosci liczymy do najblizszego punktu na ich dlugosci
  function editorEraseDist(el, levelX, levelY){
    if(el.kind==='boss'){
      // el.x/el.y to lewy-gorny rog hitboxa 90x90 — mierzymy od wizualnego srodka, tak jak jest rysowany
      return Math.hypot((el.x+45) - levelX, (el.y+45) - levelY);
    }
    const ey = el.y!==undefined ? el.y : (el.kind==='crusher' ? el.topY : levelY);
    let dx = el.x - levelX;
    if(el.w !== undefined && (el.kind==='ground' || el.kind==='platform' || el.kind==='pipe' || el.kind==='hazard' || el.kind==='blinker' || el.kind==='gate')){
      dx = levelX < el.x ? el.x - levelX : (levelX > el.x + el.w ? levelX - (el.x + el.w) : 0);
    }
    return Math.hypot(dx, ey - levelY);
  }

  const EDITOR_BLOCK_MAX = 100; // maks. sztuk danego typu bloku na poziom (osobno dla kazdego narzedzia)
  function editorCountByTool(tool){
    switch(tool){
      case 'ground': return editorElements.filter(e=>e.kind==='ground' && !e.isIce).length;
      case 'iceground': return editorElements.filter(e=>e.kind==='ground' && e.isIce).length;
      case 'sandground': return editorElements.filter(e=>e.kind==='ground' && e.isSand).length;
      case 'blinker': return editorElements.filter(e=>e.kind==='blinker').length;
      case 'hammer': return editorElements.filter(e=>e.kind==='hammer').length;
      case 'platform': return editorElements.filter(e=>e.kind==='platform' && !e.isTrampoline && !e.isCrumbler && !e.isOneWay && !e.isIce).length;
      case 'trampoline': return editorElements.filter(e=>e.kind==='platform' && e.isTrampoline).length;
      case 'crumbler': return editorElements.filter(e=>e.kind==='platform' && e.isCrumbler).length;
      case 'oneway': return editorElements.filter(e=>e.kind==='platform' && e.isOneWay).length;
      case 'iceplat': return editorElements.filter(e=>e.kind==='platform' && e.isIce).length;
      case 'teleporter': return editorElements.filter(e=>e.kind==='teleporter').length;
      case 'pipe': return editorElements.filter(e=>e.kind==='pipe').length;
      case 'walker': return editorElements.filter(e=>e.kind==='enemy' && e.enemyType==='walker').length;
      case 'flyer': return editorElements.filter(e=>e.kind==='enemy' && e.enemyType==='flyer').length;
      case 'jumper': return editorElements.filter(e=>e.kind==='enemy' && e.enemyType==='jumper').length;
      case 'shooter': return editorElements.filter(e=>e.kind==='enemy' && e.enemyType==='shooter').length;
      case 'charger': return editorElements.filter(e=>e.kind==='enemy' && e.enemyType==='charger').length;
      case 'hazard': return editorElements.filter(e=>e.kind==='hazard').length;
      case 'mover': return editorElements.filter(e=>e.kind==='mover' && e.axis==='x').length;
      case 'mover_y': return editorElements.filter(e=>e.kind==='mover' && e.axis==='y').length;
      case 'crusher': return editorElements.filter(e=>e.kind==='crusher').length;
      case 'turret': return editorElements.filter(e=>e.kind==='turret').length;
      case 'laser': return editorElements.filter(e=>e.kind==='laser').length;
      case 'switch': return editorElements.filter(e=>e.kind==='switch').length;
      case 'gate': return editorElements.filter(e=>e.kind==='gate').length;
      default: return 0;
    }
  }

  // ---------- KOPIUJ / WKLEJ (Ctrl+C nad elementem, Ctrl+V pod kursorem) ----------
  function editorFindElementAt(levelX, levelY){
    let bestIdx = -1, bestDist = 9999;
    editorElements.forEach((el,i) => {
      const d = editorEraseDist(el, levelX, levelY);
      if(d < bestDist){ bestDist = d; bestIdx = i; }
    });
    return (bestIdx >= 0 && bestDist < 120) ? editorElements[bestIdx] : null;
  }
  function editorToolForElement(el){
    switch(el.kind){
      case 'ground': return el.isIce ? 'iceground' : (el.isSand ? 'sandground' : 'ground');
      case 'blinker': return 'blinker';
      case 'hammer': return 'hammer';
      case 'platform': return el.isTrampoline ? 'trampoline' : (el.isCrumbler ? 'crumbler' : (el.isOneWay ? 'oneway' : (el.isIce ? 'iceplat' : 'platform')));
      case 'teleporter': return 'teleporter';
      case 'pipe': return 'pipe';
      case 'coin': return 'coin';
      case 'enemy': return el.enemyType;
      case 'hazard': return 'hazard';
      case 'mover': return el.axis === 'y' ? 'mover_y' : 'mover';
      case 'crusher': return 'crusher';
      case 'turret': return 'turret';
      case 'boss': return 'boss';
      case 'laser': return 'laser';
      case 'switch': return 'switch';
      case 'gate': return 'gate';
      default: return null;
    }
  }
  function editorCopyAtCursor(){
    const el = editorFindElementAt(editorMouseLevelPos.levelX, editorMouseLevelPos.levelY);
    if(!el){ editorFlashLimitWarning('Najedź kursorem na element i wciśnij Ctrl+C'); return; }
    editorClipboard = JSON.parse(JSON.stringify(el));
    editorFlashLimitWarning('Skopiowano — Ctrl+V żeby wkleić pod kursorem');
  }
  function editorPasteClipboard(){
    if(!editorClipboard){ editorFlashLimitWarning('Najpierw skopiuj element (Ctrl+C)'); return; }
    const tool = editorToolForElement(editorClipboard);
    if(tool === 'boss'){ editorFlashLimitWarning('Boss może być tylko jeden na poziom!'); return; }
    if(tool === 'coin'){
      if(editorElements.filter(e=>e.kind==='coin').length >= 40){ editorFlashLimitWarning('Maksymalnie 40 monet na poziom!'); return; }
    } else if(tool && editorCountByTool(tool) >= EDITOR_BLOCK_MAX){
      editorFlashLimitWarning('Maksymalnie ' + EDITOR_BLOCK_MAX + ' na poziom dla tego typu elementu!');
      return;
    }
    const before = editorSnapshotJSON();
    const clone = JSON.parse(JSON.stringify(editorClipboard));
    clone.x = Math.max(0, editorSnap(editorMouseLevelPos.levelX, 20));
    if(clone.kind === 'crusher'){
      const range = clone.bottomY - clone.topY;
      clone.topY = Math.max(20, editorSnap(editorMouseLevelPos.levelY, 20));
      clone.bottomY = clone.topY + range;
    } else if(clone.y !== undefined){
      clone.y = editorSnap(editorMouseLevelPos.levelY, 20);
    }
    editorElements.push(clone);
    editorPushUndo(before);
    redrawEditor();
  }

  function editorPlaceAt(levelX, levelY){
    if(['ground','iceground','sandground','blinker','hammer','teleporter','platform','trampoline','crumbler','oneway','iceplat','pipe','walker','flyer','jumper','shooter','charger','hazard','mover','mover_y','crusher','turret','laser','switch','gate'].includes(editorTool)){
      if(editorCountByTool(editorTool) >= EDITOR_BLOCK_MAX){
        editorFlashLimitWarning('Maksymalnie ' + EDITOR_BLOCK_MAX + ' na poziom dla tego typu elementu!');
        return;
      }
    }
    if(editorTool === 'erase'){
      let bestIdx = -1, bestDist = 9999;
      editorElements.forEach((el,i) => {
        const d = editorEraseDist(el, levelX, levelY);
        if(d < bestDist){ bestDist = d; bestIdx = i; }
      });
      const dCp = editorCheckpoint ? editorCheckpointDist(levelX, levelY) : 9999;
      if(dCp < bestDist && dCp < 120){ editorCheckpoint = null; }
      else if(bestIdx >= 0 && bestDist < 120) editorElements.splice(bestIdx,1);
      redrawEditor();
      return;
    }
    if(editorTool === 'spawn'){ editorSpawn = {x:levelX, y:levelY}; redrawEditor(); return; }
    if(editorTool === 'flag'){ editorFlag = {x:levelX, y:levelY}; redrawEditor(); return; }
    if(editorTool === 'checkpoint'){ editorCheckpoint = {x:levelX, y:levelY}; redrawEditor(); return; }
    if(editorTool === 'ground'){ editorElements.push({kind:'ground', x:levelX, y:levelY, w: editorShiftHeld ? 1000 : 200}); }
    else if(editorTool === 'iceground'){ editorElements.push({kind:'ground', x:levelX, y:levelY, w: editorShiftHeld ? 1000 : 200, isIce:true}); }
    else if(editorTool === 'sandground'){ editorElements.push({kind:'ground', x:levelX, y:levelY, w: editorShiftHeld ? 1000 : 200, isSand:true}); }
    else if(editorTool === 'blinker'){ editorElements.push({kind:'blinker', x:levelX, y:levelY, w:90, h:20}); }
    else if(editorTool === 'hammer'){ editorElements.push({kind:'hammer', x:levelX, y:levelY, radius:70, speed:0.045}); }
    else if(editorTool === 'platform'){ editorElements.push({kind:'platform', x:levelX, y:levelY, w:MIN_PLATFORM_W, h:22}); }
    else if(editorTool === 'trampoline'){ editorElements.push({kind:'platform', x:levelX, y:levelY, w:MIN_PLATFORM_W, h:20, isTrampoline:true}); }
    else if(editorTool === 'crumbler'){ editorElements.push({kind:'platform', x:levelX, y:levelY, w:MIN_PLATFORM_W, h:20, isCrumbler:true}); }
    else if(editorTool === 'oneway'){ editorElements.push({kind:'platform', x:levelX, y:levelY, w:MIN_PLATFORM_W, h:16, isOneWay:true}); }
    else if(editorTool === 'iceplat'){ editorElements.push({kind:'platform', x:levelX, y:levelY, w:MIN_PLATFORM_W, h:20, isIce:true}); }
    else if(editorTool === 'teleporter'){ editorElements.push({kind:'teleporter', x:levelX, y:levelY}); }
    else if(editorTool === 'pipe'){ editorElements.push({kind:'pipe', x:levelX, y:levelY, w:46, h:60}); }
    else if(editorTool === 'coin'){
      const coinCount = editorElements.filter(e=>e.kind==='coin').length;
      if(coinCount >= 40){
        editorFlashLimitWarning('Maksymalnie 40 monet na poziom!');
        return;
      }
      editorElements.push({kind:'coin', x:levelX, y:levelY});
    }
    else if(editorTool === 'walker'){ editorElements.push({kind:'enemy', enemyType:'walker', x:levelX, y:snapEnemyYToGround(levelX, levelY, 34)}); }
    else if(editorTool === 'flyer'){ editorElements.push({kind:'enemy', enemyType:'flyer', x:levelX, y:levelY}); }
    else if(editorTool === 'jumper'){ editorElements.push({kind:'enemy', enemyType:'jumper', x:levelX, y:snapEnemyYToGround(levelX, levelY, 34)}); }
    else if(editorTool === 'shooter'){ editorElements.push({kind:'enemy', enemyType:'shooter', x:levelX, y:snapEnemyYToGround(levelX, levelY, 34)}); }
    else if(editorTool === 'charger'){ editorElements.push({kind:'enemy', enemyType:'charger', x:levelX, y:snapEnemyYToGround(levelX, levelY, 32)}); }
    else if(editorTool === 'hazard'){ editorElements.push({kind:'hazard', x:levelX, y:levelY, w:40}); }
    else if(editorTool === 'mover'){ editorElements.push({kind:'mover', x:levelX, y:levelY, axis:'x', range:60}); }
    else if(editorTool === 'mover_y'){ editorElements.push({kind:'mover', x:levelX, y:levelY, axis:'y', range:110}); }
    else if(editorTool === 'crusher'){
      const cTop = Math.max(-editorLevelExtraH + 20, levelY - 75);
      editorElements.push({kind:'crusher', x:levelX, w:50, h:50, topY:cTop, bottomY:cTop+525, speed:1.0, t:0});
    }
    else if(editorTool === 'turret'){
      const dir = levelX < editorLevelW/2 ? 1 : -1;
      editorElements.push({kind:'turret', x:levelX, y:levelY, dir, interval:245});
    }
    else if(editorTool === 'boss'){
      const existing = editorElements.findIndex(e=>e.kind==='boss');
      if(existing >= 0) editorElements.splice(existing,1);
      editorElements.push({kind:'boss', x:levelX, y:levelY});
    }
    else if(editorTool === 'laser'){ editorElements.push({kind:'laser', x:levelX, y:levelY, axis:'x', length:160}); }
    else if(editorTool === 'switch'){ editorElements.push({kind:'switch', x:levelX, y:levelY}); }
    else if(editorTool === 'gate'){ editorElements.push({kind:'gate', x:levelX, y:levelY, w:24, h:140}); }
    redrawEditor();
  }

  function editorPointFromEvent(e){
    const rect = editorCanvas.getBoundingClientRect();
    const cx = (e.clientX-rect.left) * (editorCanvas.width/rect.width);
    const cy = (e.clientY-rect.top) * (editorCanvas.height/rect.height);
    return { levelX: cx/editorScale + editorScrollX, levelY: cy/editorScale + editorScrollY };
  }

  function editorFindDraggable(levelX, levelY){
    let best = null, bestDist = 90;
    const dSpawn = Math.hypot(editorSpawn.x-levelX, editorSpawn.y-levelY);
    if(dSpawn < bestDist){ bestDist = dSpawn; best = {kind:'spawn'}; }
    if(editorFlag){
      const dFlag = Math.hypot(editorFlag.x-levelX, editorFlag.y-levelY);
      if(dFlag < bestDist){ bestDist = dFlag; best = {kind:'flag'}; }
    }
    if(editorCheckpoint){
      const dCp = editorCheckpointDist(levelX, levelY);
      if(dCp < bestDist){ bestDist = dCp; best = {kind:'checkpoint'}; }
    }
    for(let i=editorElements.length-1;i>=0;i--){
      const el = editorElements[i];
      const ey = el.y!==undefined ? el.y : (el.kind==='crusher' ? el.topY : levelY);
      const d = Math.hypot(el.x-levelX, ey-levelY);
      if(d < bestDist){ bestDist = d; best = {kind:'element', el}; }
    }
    return best;
  }

  let editorDrag = null;
  let editorDragMoved = false;
  let editorSuppressClick = false;

  editorCanvas.addEventListener('mousemove', (e) => {
    editorMouseLevelPos = editorPointFromEvent(e);
  });

  let editorDragBefore = null;
  editorCanvas.addEventListener('mousedown', (e) => {
    const {levelX, levelY} = editorPointFromEvent(e);
    editorDragMoved = false;
    editorDrag = editorFindDraggable(levelX, levelY);
    editorDragBefore = editorDrag ? editorSnapshotJSON() : null;
  });

  window.addEventListener('mousemove', (e) => {
    if(!editorDrag) return;
    editorDragMoved = true;
    const {levelX, levelY} = editorPointFromEvent(e);
    const sx = editorSnap(levelX, 20), sy = editorSnap(levelY, 20);
    if(editorDrag.kind === 'spawn'){ editorSpawn.x = Math.max(0, sx); editorSpawn.y = sy; }
    else if(editorDrag.kind === 'flag'){ editorFlag.x = Math.max(0, sx); editorFlag.y = sy; }
    else if(editorDrag.kind === 'checkpoint'){ editorCheckpoint.x = Math.max(0, sx); editorCheckpoint.y = sy; }
    else if(editorDrag.kind === 'element'){
      editorDrag.el.x = Math.max(0, sx);
      if(editorDrag.el.kind === 'crusher'){
        const range = editorDrag.el.bottomY - editorDrag.el.topY;
        editorDrag.el.topY = Math.max(-editorLevelExtraH + 20, sy);
        editorDrag.el.bottomY = editorDrag.el.topY + range;
      } else if(editorDrag.el.y !== undefined){
        editorDrag.el.y = sy;
      }
    }
    redrawEditor();
  });

  window.addEventListener('mouseup', () => {
    if(editorDrag && editorDragMoved){
      editorSuppressClick = true;
      if(editorDragBefore !== null && editorDragBefore !== editorSnapshotJSON()) editorPushUndo(editorDragBefore);
    }
    editorDrag = null;
    editorDragBefore = null;
  });

  editorCanvas.addEventListener('click', (e) => {
    if(editorSuppressClick){ editorSuppressClick = false; return; }
    const {levelX, levelY} = editorPointFromEvent(e);
    const before = editorSnapshotJSON();
    editorShiftHeld = !!e.shiftKey;
    editorPlaceAt(editorSnap(levelX, 20), editorSnap(levelY, 20));
    editorShiftHeld = false;
    if(editorSnapshotJSON() !== before) editorPushUndo(before);   // tylko gdy cos sie realnie zmienilo
  });
  document.getElementById('btnEditorUndo').onclick = editorUndo;

  document.querySelectorAll('.editor-tool').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.editor-tool').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      editorTool = btn.dataset.tool;
    };
  });

  document.getElementById('createLevelCorner').onclick = () => {
    showScreen('editor');
  };
  document.getElementById('btnEditorBack').onclick = () => showScreen('menu');
  function editorResetBlank(){
    editorUndoStack = [];
    editorEditingCode = null;
    editorElements = [];
    editorApplyLength(EDITOR_LENGTH_DEFAULT);
    editorApplyHeight(0);
    editorSpawn = { x:40, y:EDITOR_GROUND_Y-54 };
    editorFlag = { x:editorLevelW-150, y:EDITOR_GROUND_Y-220 };
    editorCheckpoint = null;
    document.getElementById('editorLevelName').value = '';
    document.getElementById('editorSaveResult').textContent = '';
    editorSetScroll(0);
    editorSetScrollY(0);
    redrawEditor();
  };
  document.getElementById('editorBgSelect').onchange = redrawEditor;
  document.getElementById('btnEditorClear').onclick = () => {
    if(!confirm('Wyczyścić cały poziom w edytorze? Niezapisane zmiany przepadną.')) return;
    editorResetBlank();
  };

  document.getElementById('myLevelsCorner').onclick = () => showScreen('myLevels');
  document.getElementById('btnMyLevelsBack').onclick = () => showScreen('menu');

  document.getElementById('workshopCorner').onclick = () => showScreen('workshop');
  document.getElementById('btnWorkshopBack').onclick = () => showScreen('menu');

  async function renderWorkshop(){
    const panel = document.getElementById('workshopPanel');
    if(!sb){
      panel.innerHTML = '<div class="my-levels-empty">Warsztat wymaga skonfigurowanego konta (Supabase).</div>';
      return;
    }
    panel.innerHTML = '<div class="my-levels-empty">Wczytywanie...</div>';
    const { data, error } = await sb.from('custom_levels')
      .select('code,creator_name,level_data,plays')
      .order('plays', { ascending:false })
      .limit(30);
    if(error){
      panel.innerHTML = '<div class="my-levels-empty">⚠ Błąd wczytywania: ' + escapeHtml(error.message) + '</div>';
      return;
    }
    if(!data || data.length === 0){
      panel.innerHTML = '<div class="my-levels-empty">Nikt jeszcze nie opublikował poziomu. Stwórz pierwszy w CREATE LEVEL!</div>';
      return;
    }
    panel.innerHTML = data.map((row,i) => {
      const medal = i===0 ? '🥇' : i===1 ? '🥈' : i===2 ? '🥉' : (i+1)+'.';
      const name = escapeHtml((row.level_data && row.level_data.name) || 'Poziom bez nazwy');
      const author = escapeHtml(row.creator_name || 'Nieznany gracz');
      return `
      <div class="my-level-row">
        <div class="my-level-info">
          <div class="my-level-name">${medal} ${name}</div>
          <div class="my-level-code">Autor: ${author} • ▶ ${row.plays||0} razy zagrany • KOD: ${escapeHtml(row.code)}</div>
        </div>
        <div class="my-level-actions">
          <button class="my-level-btn play" data-code="${escapeHtml(row.code)}">▶ GRAJ</button>
        </div>
      </div>
    `;
    }).join('');

    panel.querySelectorAll('.my-level-btn.play').forEach(btn => {
      btn.onclick = async () => {
        const res = await loadCustomLevelByCode(btn.dataset.code);
        if(res.error){ alert(res.error); return; }
        showScreen('game');
        startLevel('custom', res.data);
      };
    });
  }

  document.getElementById('btnSpeedrun').onclick = () => showScreen('speedrun');
  document.getElementById('btnSpeedrunBack').onclick = () => showScreen('menu');
  document.getElementById('speedrunLevelSelect').onchange = renderSpeedrunBoard;

  function ensureSpeedrunSelectOptions(){
    const sel = document.getElementById('speedrunLevelSelect');
    const n = totalLevels();
    if(sel.options.length === n) return;
    let opts = '';
    for(let i=0;i<n;i++) opts += `<option value="${i}">Poziom ${i+1}</option>`;
    sel.innerHTML = opts;
  }

  async function renderSpeedrunBoard(){
    ensureSpeedrunSelectOptions();
    const sel = document.getElementById('speedrunLevelSelect');
    const levelIndex = Number(sel.value || 0);
    const panel = document.getElementById('speedrunPanel');
    if(!sb){
      panel.innerHTML = '<div class="my-levels-empty">Wymaga skonfigurowanego konta (Supabase).</div>';
      return;
    }
    panel.innerHTML = '<div class="my-levels-empty">Wczytywanie...</div>';
    const { data, error } = await sb.from('level_times')
      .select('display_name,time_ms')
      .eq('level_index', levelIndex)
      .order('time_ms', { ascending:true })
      .limit(10);
    if(error){
      panel.innerHTML = '<div class="my-levels-empty">⚠ Błąd wczytywania: ' + escapeHtml(error.message) + '</div>';
      return;
    }
    if(!data || data.length === 0){
      panel.innerHTML = '<div class="my-levels-empty">Nikt jeszcze nie ukończył tego poziomu na czas. Bądź pierwszy!</div>';
      return;
    }
    panel.innerHTML = data.map((row,i) => {
      const name = escapeHtml(row.display_name || 'Gracz');
      const isMe = currentUser && row.display_name === state.displayName;
      const medal = i===0 ? '🥇' : i===1 ? '🥈' : i===2 ? '🥉' : (i+1)+'.';
      return `<div class="my-level-row"${isMe ? ' style="color:#ffd23f;font-weight:bold;"' : ''}>
        <div class="my-level-info">
          <div class="my-level-name">${medal} ${name}</div>
        </div>
        <div class="my-level-actions"><span class="my-level-code">⏱ ${formatRunTime(row.time_ms)}</span></div>
      </div>`;
    }).join('');
  }

  async function saveSpeedrunTime(levelIndex, timeMs){
    if(!sb || !currentUser) return;
    try {
      const { data: existing } = await sb.from('level_times')
        .select('time_ms')
        .eq('user_id', currentUser.id)
        .eq('level_index', levelIndex)
        .maybeSingle();
      if(existing && existing.time_ms <= timeMs) return; // stary czas juz jest lepszy lub taki sam
      questEvent('record');
      await sb.from('level_times').upsert({
        user_id: currentUser.id,
        level_index: levelIndex,
        display_name: state.displayName,
        time_ms: Math.round(timeMs),
      }, { onConflict: 'user_id,level_index' });
    } catch(e){ /* ciche niepowodzenie - nie przerywaj rozgrywki */ }
  }

  function formatBytes(n){
    if(n < 1024) return n + ' B';
    return (n/1024).toFixed(1) + ' KB';
  }

  function builtInLevelToEditorData(index){
    // jesli juz istnieje zapisana poprawka, jest ona JUZ w formacie edytora
    // (bo to dokladnie to, co zapisal collectEditorData przy poprzednim zapisie) -
    // uzywamy jej wprost, bez ponownej konwersji z formatu "surowego" poziomu gry,
    // bo to psulo m.in. grunt (ktory w formacie edytora jest osobnym polem "grounds",
    // a nie plaskim platforms z flaga isGround jak w surowym poziomie gry)
    if(builtInOverrides[index]) return JSON.parse(JSON.stringify(builtInOverrides[index]));

    const raw = (LEVELS[index])();
    const grounds = (raw.platforms||[]).filter(p=>p.isGround).map(p=>({x:p.x, y:p.y, w:p.w, isIce:p.isIce, isSand:p.isSand}));
    const plats = (raw.platforms||[]).filter(p=>!p.isGround).map(p=>({x:p.x, y:p.y, w:p.w, h:p.h, isTrampoline:p.isTrampoline, isCrumbler:p.isCrumbler, isOneWay:p.isOneWay, isIce:p.isIce}));
    const pipes = (raw.pipes||[]).map(p=>({x:p.x, y:p.y, w:p.w, h:p.h}));
    const coins = (raw.coins||[]).map(c=>({x:c.x, y:c.y}));
    const bossEnemy = (raw.enemies||[]).find(e=>e.type==='boss');
    const enemies = (raw.enemies||[]).filter(e=>e.type!=='boss').map(e=>({x:e.x, y:e.y, enemyType: e.type || 'walker'}));
    const hazards = (raw.hazards||[]).map(h=>({x:h.x, y:h.y, w:h.w}));
    const movers = (raw.movers||[]).map(m=>({x:m.baseX!==undefined?m.baseX:m.x, y:m.baseY!==undefined?m.baseY:m.y, axis:m.axis, range:m.range}));
    const crushers = (raw.crushers||[]).map(c=>({x:c.x, w:c.w, h:c.h, topY:c.topY, bottomY:c.bottomY, speed:c.speed, t:c.t}));
    const shooters = (raw.shooters||[]).map(s=>({x:s.x, y:s.y, dir:s.dir, interval:s.interval}));
    return {
      name: raw.name, bg: raw.bg || 'day', width: raw.width || 2000,
      grounds, platforms: plats, pipes, coins, enemies, hazards, movers, crushers, shooters,
      boss: bossEnemy ? {x:bossEnemy.x, y:bossEnemy.y} : null,
      flag: raw.flag ? {x:raw.flag.x, y:raw.flag.y} : null,
      checkpoint: raw.checkpoint ? {x:raw.checkpoint.x, y:raw.checkpoint.y} : null,
      spawn: {x:40, y:GROUND_Y-54},
    };
  }

  function loadLevelDataIntoEditor(code, data){
    editorUndoStack = [];
    editorEditingCode = code;
    editorElements = [];
    const loadedW = Math.round(Number(data.width));
    editorApplyLength((loadedW >= EDITOR_LENGTH_MIN && loadedW <= EDITOR_LENGTH_MAX) ? loadedW : EDITOR_LENGTH_DEFAULT);
    (data.grounds||[]).forEach(g => editorElements.push({kind:'ground', x:g.x, y: g.y!==undefined ? g.y : EDITOR_GROUND_Y, w:g.w, isIce:!!g.isIce, isSand:!!g.isSand}));
    (data.blinkers||[]).forEach(b => editorElements.push({kind:'blinker', x:b.x, y:b.y, w:b.w||90, h:b.h||20}));
    (data.hammers||[]).forEach(h => editorElements.push({kind:'hammer', x:h.x, y:h.y, radius:h.radius||70, speed:h.speed||0.045}));
    (data.teleporters||[]).forEach(t => editorElements.push({kind:'teleporter', x:t.x, y:t.y}));
    const isBuiltinLoad = String(code).startsWith('BUILTIN:');
    (data.platforms||[]).forEach(p => {
      let px = p.x, pw = p.w;
      // wbudowane poziomy: waskie platformy poszerzamy do MIN_PLATFORM_W (jak w grze), zeby edytor pokazywal to samo
      if(isBuiltinLoad && p.h < 40 && pw < MIN_PLATFORM_W){ px -= (MIN_PLATFORM_W - pw)/2; pw = MIN_PLATFORM_W; }
      editorElements.push({kind:'platform', x:px, y:p.y, w:pw, h:p.h, isTrampoline:p.isTrampoline, isCrumbler:p.isCrumbler, isOneWay:p.isOneWay, isIce:p.isIce});
    });
    (data.pipes||[]).forEach(p => editorElements.push({kind:'pipe', x:p.x, y:(p.y!==undefined ? p.y : EDITOR_GROUND_Y-p.h), w:p.w, h:p.h}));
    (data.coins||[]).forEach(c => editorElements.push({kind:'coin', x:c.x, y:c.y}));
    (data.enemies||[]).forEach(e => editorElements.push({kind:'enemy', x:e.x, y:e.y, enemyType:e.enemyType}));
    (data.hazards||[]).forEach(h => editorElements.push({kind:'hazard', x:h.x, y:(h.y!==undefined ? h.y : EDITOR_GROUND_Y), w:h.w}));
    (data.movers||[]).forEach(m => editorElements.push({kind:'mover', x:m.x, y:m.y, axis:m.axis||'x', range:m.range || (m.axis==='y' ? 110 : 60)}));
    (data.crushers||[]).forEach(c => editorElements.push({kind:'crusher', x:c.x, w:c.w, h:c.h, topY:c.topY, bottomY:c.bottomY, speed:c.speed, t:c.t}));
    (data.shooters||[]).forEach(s => editorElements.push({kind:'turret', x:s.x, y:s.y, dir:s.dir, interval:s.interval}));
    (data.lasers||[]).forEach(l => editorElements.push({kind:'laser', x:l.x, y:l.y, axis:l.axis||'x', length:l.length||160}));
    (data.switches||[]).forEach(s => editorElements.push({kind:'switch', x:s.x, y:s.y}));
    (data.gates||[]).forEach(g => editorElements.push({kind:'gate', x:g.x, y:g.y, w:g.w||24, h:g.h||140}));
    if(data.boss) editorElements.push({kind:'boss', x:data.boss.x, y:data.boss.y});
    editorCheckpoint = data.checkpoint ? {x:data.checkpoint.x, y:data.checkpoint.y} : null;
    editorSpawn = data.spawn ? {x:data.spawn.x, y:data.spawn.y} : {x:40, y:EDITOR_GROUND_Y-54};
    editorFlag = data.flag ? {x:data.flag.x, y:data.flag.y} : {x:editorLevelW-150, y:EDITOR_GROUND_Y-220};
    document.getElementById('editorLevelName').value = data.name || '';
    document.getElementById('editorBgSelect').value = data.bg || 'day';
    document.getElementById('editorSaveResult').textContent = String(code).startsWith('BUILTIN:')
      ? `✏️ Edytujesz WBUDOWANY poziom ${Number(String(code).split(':')[1])+1}. Zapisz, żeby poprawka obowiązywała od razu wszystkich graczy.`
      : `✏️ Edytujesz istniejący poziom (kod ${code}). Zapisz, żeby nadpisać go zmianami.`;
    const loadedExtraH = Math.round(Number(data.extraHeight)) || 0;
    editorApplyHeight(loadedExtraH >= 0 && loadedExtraH <= EDITOR_EXTRA_H_MAX ? loadedExtraH : 0);
    editorSetScroll(0);
    editorSetScrollY(0);
    redrawEditor();
  }

  function renderAdminBuiltInLevels(){
    const panel = document.getElementById('adminLevelsPanel');
    if(!isTester()){ panel.innerHTML = ''; return; }
    const n = totalLevels();
    let rows = '';
    for(let i=0;i<n;i++){
      const isExtra = i >= LEVELS.length;
      const overridden = !isExtra && !!builtInOverrides[i];
      const name = (builtInOverrides[i] ? builtInOverrides[i].name : LEVELS[i]().name) || ('Poziom ' + (i+1));
      const tag = isExtra ? ' <span style="color:#ffd23f;">(dodany jako oficjalny)</span>' : (overridden ? ' <span style="color:#2ecc71;">(poprawiony)</span>' : '');
      rows += `
        <div class="my-level-row">
          <div class="my-level-info">
            <div class="my-level-name">${i+1}. ${escapeHtml(name)}${tag}</div>
          </div>
          <div class="my-level-actions">
            <button class="my-level-btn edit" data-idx="${i}">✏️ EDYTUJ</button>
          </div>
        </div>`;
    }
    panel.innerHTML = `<div class="my-levels-empty" style="padding:6px 20px;color:#ffd23f;font-weight:bold;">🛠️ ADMIN: EDYCJA WBUDOWANYCH POZIOMÓW</div>` + rows;
    panel.querySelectorAll('.my-level-btn.edit').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.idx);
        const data = builtInLevelToEditorData(idx);
        loadLevelDataIntoEditor('BUILTIN:' + idx, data);
        showScreen('editor');
      };
    });
  }

  async function renderMyLevels(){
    const panel = document.getElementById('myLevelsPanel');
    if(!sb){
      panel.innerHTML = '<div class="my-levels-empty">Wymaga skonfigurowanego konta (Supabase).</div>';
      return;
    }
    if(!currentUser){
      panel.innerHTML = '<div class="my-levels-empty">Zaloguj się przez Google, żeby zobaczyć swoje poziomy.</div>';
      return;
    }
    panel.innerHTML = '<div class="my-levels-empty">Wczytywanie...</div>';
    const { data, error } = await sb.from('custom_levels')
      .select('code, level_data, created_at')
      .eq('creator_id', currentUser.id)
      .order('created_at', { ascending:false });
    if(error){
      panel.innerHTML = '<div class="my-levels-empty">⚠ Błąd wczytywania: ' + escapeHtml(error.message) + '</div>';
      return;
    }
    if(!data || data.length === 0){
      panel.innerHTML = '<div class="my-levels-empty">Nie masz jeszcze żadnych poziomów. Kliknij 🛠️ CREATE LEVEL, żeby stworzyć pierwszy!</div>';
      return;
    }
    panel.innerHTML = data.map(row => {
      const sizeBytes = new Blob([JSON.stringify(row.level_data)]).size;
      return `
      <div class="my-level-row">
        <div class="my-level-info">
          <div class="my-level-name">${escapeHtml(row.level_data.name || 'Poziom bez nazwy')}</div>
          <div class="my-level-code">KOD: ${escapeHtml(row.code)} • Waga: ${formatBytes(sizeBytes)}</div>
        </div>
        <div class="my-level-actions">
          <button class="my-level-btn play" data-code="${escapeHtml(row.code)}">▶ GRAJ</button>
          <button class="my-level-btn edit" data-code="${escapeHtml(row.code)}">✏️ EDYTUJ</button>
          <button class="my-level-btn delete" data-code="${escapeHtml(row.code)}">🗑 USUŃ</button>
          ${isTester() ? `<button class="my-level-btn official" data-code="${escapeHtml(row.code)}" style="background:linear-gradient(#ffd23f,#c8860a);color:#3a2600;">⭐ DODAJ JAKO OFICJALNY</button>` : ''}
        </div>
      </div>
    `;
    }).join('');

    panel.querySelectorAll('.my-level-btn.play').forEach(btn => {
      btn.onclick = async () => {
        const res = await loadCustomLevelByCode(btn.dataset.code);
        if(res.error){ alert(res.error); return; }
        showScreen('game');
        startLevel('custom', res.data);
      };
    });
    panel.querySelectorAll('.my-level-btn.edit').forEach(btn => {
      btn.onclick = () => {
        const row = data.find(r => r.code === btn.dataset.code);
        if(!row) return;
        loadLevelDataIntoEditor(row.code, row.level_data);
        showScreen('editor');
      };
    });
    panel.querySelectorAll('.my-level-btn.delete').forEach(btn => {
      btn.onclick = async () => {
        if(!confirm('Na pewno usunąć ten poziom? Tej operacji nie da się cofnąć.')) return;
        const { error } = await sb.from('custom_levels').delete().eq('code', btn.dataset.code).eq('creator_id', currentUser.id);
        if(error){ alert('Błąd usuwania: ' + error.message); return; }
        renderMyLevels();
      };
    });
    panel.querySelectorAll('.my-level-btn.official').forEach(btn => {
      btn.onclick = async () => {
        const row = data.find(r => r.code === btn.dataset.code);
        if(!row) return;
        const nextIndex = totalLevels();
        if(!confirm(`Dodać "${row.level_data.name || 'ten poziom'}" jako oficjalny poziom ${nextIndex+1}? Będzie widoczny dla wszystkich graczy od razu.`)) return;
        btn.disabled = true; btn.textContent = 'Dodawanie...';
        const { error } = await sb.from('level_overrides').upsert({
          level_index: nextIndex, level_data: row.level_data, updated_by: currentUser.id,
        }, { onConflict: 'level_index' });
        if(error){ alert('Błąd dodawania: ' + error.message); btn.disabled = false; btn.textContent = '⭐ DODAJ JAKO OFICJALNY'; return; }
        builtInOverrides[nextIndex] = row.level_data;
        alert(`Gotowe! To teraz oficjalny poziom ${nextIndex+1}.`);
        renderMyLevels();
        renderAdminBuiltInLevels();
      };
    });
  }

  function collectEditorData(){
    const grounds = editorElements.filter(e=>e.kind==='ground').map(e=>({x:e.x,y:e.y,w:e.w,isIce:e.isIce,isSand:e.isSand}));
    const blinkers = editorElements.filter(e=>e.kind==='blinker').map(e=>({x:e.x,y:e.y,w:e.w,h:e.h}));
    const hammers = editorElements.filter(e=>e.kind==='hammer').map(e=>({x:e.x,y:e.y,radius:e.radius,speed:e.speed}));
    const platforms = editorElements.filter(e=>e.kind==='platform').map(e=>({x:e.x,y:e.y,w:e.w,h:e.h,isTrampoline:e.isTrampoline,isCrumbler:e.isCrumbler,isOneWay:e.isOneWay,isIce:e.isIce}));
    const teleporters = editorElements.filter(e=>e.kind==='teleporter').map(e=>({x:e.x,y:e.y}));
    const pipes = editorElements.filter(e=>e.kind==='pipe').map(e=>({x:e.x,y:e.y,w:e.w,h:e.h}));
    const coins = editorElements.filter(e=>e.kind==='coin').map(e=>({x:e.x,y:e.y}));
    const enemies = editorElements.filter(e=>e.kind==='enemy').map(e=>({x:e.x,y:e.y,enemyType:e.enemyType}));
    const hazards = editorElements.filter(e=>e.kind==='hazard').map(e=>({x:e.x,y:e.y,w:e.w}));
    const movers = editorElements.filter(e=>e.kind==='mover').map(e=>({x:e.x,y:e.y,axis:e.axis,range:e.range}));
    const crushers = editorElements.filter(e=>e.kind==='crusher').map(e=>({x:e.x,w:e.w,h:e.h,topY:e.topY,bottomY:e.bottomY,speed:e.speed,t:e.t}));
    const shooters = editorElements.filter(e=>e.kind==='turret').map(e=>({x:e.x,y:e.y,dir:e.dir,interval:e.interval}));
    const lasers = editorElements.filter(e=>e.kind==='laser').map(e=>({x:e.x,y:e.y,axis:e.axis,length:e.length}));
    const switches = editorElements.filter(e=>e.kind==='switch').map(e=>({x:e.x,y:e.y}));
    const gates = editorElements.filter(e=>e.kind==='gate').map(e=>({x:e.x,y:e.y,w:e.w,h:e.h}));
    const bossEl = editorElements.find(e=>e.kind==='boss');
    return {
      name: document.getElementById('editorLevelName').value.trim() || 'Poziom bez nazwy',
      bg: document.getElementById('editorBgSelect').value,
      width: editorLevelW,
      extraHeight: editorLevelExtraH,
      grounds, platforms, pipes, coins, enemies, hazards, movers, crushers, shooters, blinkers, hammers, teleporters, lasers, switches, gates,
      boss: bossEl ? {x:bossEl.x, y:bossEl.y} : null,
      flag: editorFlag, spawn: editorSpawn, checkpoint: editorCheckpoint,
    };
  }

  document.getElementById('btnEditorTest').onclick = () => {
    const data = collectEditorData();
    if(data.grounds.length === 0){
      document.getElementById('editorSaveResult').textContent = '⚠ Dodaj chociaż jeden kawałek gruntu!';
      return;
    }
    editorTesting = true;
    showScreen('game');
    startLevel('custom', data);
  };

  document.getElementById('btnEditorSave').onclick = async () => {
    const resultEl = document.getElementById('editorSaveResult');
    if(!sb){ resultEl.textContent = '⚠ Zapis wymaga konta (Supabase).'; return; }
    if(!currentUser){ resultEl.textContent = '⚠ Zaloguj się przez Google, żeby zapisywać poziomy.'; return; }
    const data = collectEditorData();
    if(data.grounds.length === 0){
      resultEl.textContent = '⚠ Dodaj chociaż jeden kawałek gruntu, zanim zapiszesz!';
      return;
    }
    if(editorEditingCode && String(editorEditingCode).startsWith('BUILTIN:')){
      if(!isTester()){ resultEl.textContent = '⚠ Tylko admin może edytować wbudowane poziomy.'; return; }
      const levelIndex = Number(String(editorEditingCode).split(':')[1]);
      resultEl.textContent = 'Zapisywanie poprawki do wbudowanego poziomu...';
      const { error } = await sb.from('level_overrides').upsert({
        level_index: levelIndex, level_data: data, updated_by: currentUser.id,
      }, { onConflict: 'level_index' });
      if(error){
        resultEl.textContent = '⚠ Błąd zapisu poprawki: ' + error.message;
        return;
      }
      builtInOverrides[levelIndex] = data;
      resultEl.innerHTML = `✅ Zapisano poprawkę do wbudowanego poziomu ${levelIndex+1}! Zmiana obowiązuje od razu dla wszystkich graczy.`;
      return;
    }
    if(editorEditingCode){
      resultEl.textContent = 'Aktualizowanie...';
      const { error } = await sb.from('custom_levels')
        .update({ level_data: data })
        .eq('code', editorEditingCode)
        .eq('creator_id', currentUser.id);
      if(error){
        resultEl.textContent = '⚠ Błąd aktualizacji: ' + error.message;
        return;
      }
      resultEl.innerHTML = `✅ Zaktualizowano poziom! Kod pozostaje taki sam: <b style="font-size:20px;letter-spacing:4px;">${editorEditingCode}</b>`;
      return;
    }
    resultEl.textContent = 'Sprawdzanie limitu...';
    const { count, error: countError } = await sb.from('custom_levels')
      .select('*', { count:'exact', head:true })
      .eq('creator_id', currentUser.id);
    if(countError){ resultEl.textContent = '⚠ Błąd sprawdzania limitu: ' + countError.message; return; }
    if((count||0) >= MAX_CUSTOM_LEVELS){
      resultEl.textContent = `⚠ Masz już maksymalną liczbę poziomów (${MAX_CUSTOM_LEVELS}/${MAX_CUSTOM_LEVELS}). Usuń jakiś w "MOJE POZIOMY", żeby zapisać nowy.`;
      return;
    }
    resultEl.textContent = 'Zapisywanie...';
    const code = generateLobbyCode();
    const { error } = await sb.from('custom_levels').insert({
      code, creator_name: state.displayName || 'Gracz', creator_id: currentUser.id, level_data: data
    });
    if(error){
      resultEl.textContent = '⚠ Błąd zapisu: ' + error.message;
      return;
    }
    editorEditingCode = code;
    questEvent('createLevel');
    resultEl.innerHTML = `✅ Zapisano! Kod poziomu: <b style="font-size:20px;letter-spacing:4px;">${code}</b> — podaj go znajomemu, żeby zagrał na tym samym poziomie (też w multiplayer). Znajdziesz go też w "MOJE POZIOMY".`;
  };

  async function loadCustomLevelByCode(code){
    if(!sb) return { error: 'Multiplayer/poziomy własne wymagają konta (Supabase).' };
    const { data, error } = await sb.from('custom_levels').select('level_data').eq('code', code).single();
    if(error || !data) return { error: 'Nie znaleziono poziomu o tym kodzie.' };
    sb.rpc('increment_level_plays', { p_code: code }).then(()=>{}, ()=>{}); // licznik popularnosci - "fire and forget"
    return { data: data.level_data };
  }

  document.getElementById('btnEditorLoadCode').onclick = async () => {
    const code = document.getElementById('editorLoadCodeInput').value.trim().toUpperCase();
    const errEl = document.getElementById('editorLoadError');
    if(code.length !== 5){ errEl.textContent = 'Kod ma 5 znaków.'; return; }
    errEl.textContent = 'Wczytywanie...';
    const res = await loadCustomLevelByCode(code);
    if(res.error){ errEl.textContent = '⚠ ' + res.error; return; }
    errEl.textContent = '';
    showScreen('game');
    startLevel('custom', res.data);
  };

  editorRestoreDraftFromStorage();
