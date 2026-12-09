(function(){
  let old = document.getElementById('customFuelMod');
  if(old) old.remove();
  let oldBtn = document.getElementById('cf-bottom-btn');
  if(oldBtn) oldBtn.remove();

  function getMaxFuel(){
    try {
      let mass = geofs.aircraft.instance.definition.mass || 10000;
      return Math.max(150, Math.round(mass * 0.35));
    } catch(e) { return 10000; }
  }

  let state = {
    maxFuel: getMaxFuel(),
    fuel: getMaxFuel(),
    dumping: false,
    lastAircraftId: null
  };

  let ui = document.createElement('div');
  ui.id = 'customFuelMod';
  Object.assign(ui.style, {
    display: 'none',
    position: 'fixed', bottom: '50px', left: '15px', zIndex: '999999',
    background: 'rgba(18, 22, 29, 0.92)', color: '#fff',
    fontFamily: 'Arial, sans-serif', fontSize: '12px',
    padding: '12px 14px', borderRadius: '10px', width: '275px',
    boxShadow: '0 4px 16px rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.12)'
  });

  ui.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
      <strong style="font-size:13px;letter-spacing:0.5px;color:#4fc3f7;">✈ FUEL SYSTEM PRO</strong>
      <span id="cf-pct" style="font-weight:bold;font-size:13px;">100.0%</span>
    </div>
    <div style="width:100%;height:10px;background:#2c333f;border-radius:5px;overflow:hidden;margin-bottom:8px;">
      <div id="cf-bar" style="width:100%;height:100%;background:#4caf50;transition:width 0.2s,background 0.2s;"></div>
    </div>
    <div style="display:flex;justify-content:space-between;color:#cfd8dc;margin-bottom:4px;">
      <span>Onboard: <strong id="cf-kg" style="color:#fff;">0 / 0 kg</strong></span>
      <span>Burn: <strong id="cf-burn" style="color:#fff;">0 kg/m</strong></span>
    </div>
    <div style="color:#cfd8dc;margin-bottom:10px;">
      Est. Flight Time: <strong id="cf-time" style="color:#fff;">--</strong>
    </div>
    <div style="display:flex;gap:5px;margin-bottom:7px;">
      <input id="cf-input" type="number" min="0" placeholder="Enter kg..." style="flex:1;min-width:0;padding:6px 8px;border-radius:5px;border:1px solid #455a64;background:#263238;color:#fff;font-weight:bold;outline:none;">
      <button id="cf-set-btn" style="padding:6px 11px;background:#2e7d32;color:#fff;border:none;border-radius:5px;font-weight:bold;cursor:pointer;">SET</button>
      <button id="cf-max-btn" style="padding:6px 9px;background:#1565c0;color:#fff;border:none;border-radius:5px;font-weight:bold;cursor:pointer;">MAX</button>
    </div>
    <div style="display:flex;gap:6px;">
      <button id="cf-dump-btn" style="flex:1;padding:7px;background:#e65100;color:#fff;border:none;border-radius:5px;font-weight:bold;cursor:pointer;">DUMP FUEL: OFF</button>
      <button id="cf-empty-btn" style="padding:7px 9px;background:#c62828;color:#fff;border:none;border-radius:5px;font-weight:bold;cursor:pointer;" title="Instant 0 kg">0 kg</button>
    </div>
    <div id="cf-msg" style="margin-top:6px;font-size:11px;color:#ffb74d;min-height:14px;"></div>
  `;
  document.body.appendChild(ui);

  let bottomBar = document.querySelector('.geofs-ui-bottom');
  let toggleBtn = document.createElement('button');
  toggleBtn.id = 'cf-bottom-btn';
  toggleBtn.className = 'mdl-button mdl-js-button geofs-f-standard-ui';
  toggleBtn.innerText = 'FUEL';
  Object.assign(toggleBtn.style, {
    color: '#fff',
    fontWeight: 'bold',
    padding: '0 10px'
  });

  if(bottomBar){
    bottomBar.insertBefore(toggleBtn, bottomBar.children[4] || null);
  } else {
    Object.assign(toggleBtn.style, {
      position: 'fixed', bottom: '10px', left: '15px', zIndex: '999999',
      background: 'rgba(18, 22, 29, 0.92)', borderRadius: '5px'
    });
    document.body.appendChild(toggleBtn);
  }

  toggleBtn.onclick = () => {
    let isOpen = ui.style.display === 'block';
    ui.style.display = isOpen ? 'none' : 'block';
    if(!isOpen){
      let rect = toggleBtn.getBoundingClientRect();
      ui.style.left = Math.max(10, rect.left) + 'px';
    }
  };

  const elPct = document.getElementById('cf-pct');
  const elBar = document.getElementById('cf-bar');
  const elKg = document.getElementById('cf-kg');
  const elBurn = document.getElementById('cf-burn');
  const elTime = document.getElementById('cf-time');
  const elInput = document.getElementById('cf-input');
  const elSet = document.getElementById('cf-set-btn');
  const elMax = document.getElementById('cf-max-btn');
  const elDump = document.getElementById('cf-dump-btn');
  const elEmpty = document.getElementById('cf-empty-btn');
  const elMsg = document.getElementById('cf-msg');

  elInput.addEventListener('keydown', e => {
    e.stopPropagation();
    if(e.key === 'Enter') elSet.click();
  });

  function setMsg(text, color='#ffb74d'){
    elMsg.style.color = color;
    elMsg.innerText = text;
  }

  function isOnGround(){
    try { return geofs.aircraft.instance.groundContact; } catch(e) { return true; }
  }

  function wakeEngines(ac){
    if(!ac) return;
    ac.engineOn = true;
    if(ac.startEngine) ac.startEngine();
    if(ac.engines) ac.engines.forEach(e => { e.on = true; });
  }

  function killEngines(ac){
    if(!ac) return;
    if(ac.engineOn !== false && ac.turnOffEngine) ac.turnOffEngine();
    ac.engineOn = false;
    if(ac.engines) ac.engines.forEach(e => { e.on = false; });
    if(window.controls) controls.throttle = 0;
  }

  function applyFuelAmount(val){
    if(isNaN(val) || val < 0){
      setMsg('Enter a valid kg amount!', '#ff5252');
      return;
    }
    state.maxFuel = getMaxFuel();
    let target = Math.min(Math.round(val), state.maxFuel);

    if(target > state.fuel && !isOnGround()){
      setMsg('Land on ground to add fuel!', '#ff5252');
      return;
    }

    state.fuel = target;
    state.dumping = false;
    elDump.innerText = 'DUMP FUEL: OFF';
    elDump.style.background = '#e65100';

    let a = geofs.aircraft.instance;
    if(state.fuel > 0){
      wakeEngines(a);
      setMsg(`Fuel set to ${state.fuel.toLocaleString()} kg (Engines ON)`, '#81c784');
    } else {
      killEngines(a);
      setMsg('TANKS EMPTY', '#ff5252');
    }
  }

  elSet.onclick = () => applyFuelAmount(parseFloat(elInput.value));
  elMax.onclick = () => {
    state.maxFuel = getMaxFuel();
    elInput.value = state.maxFuel;
    applyFuelAmount(state.maxFuel);
  };

  elDump.onclick = () => {
    state.dumping = !state.dumping;
    if(state.dumping){
      elDump.innerText = 'DUMPING FUEL...';
      elDump.style.background = '#d50000';
      setMsg('Fuel dump valves OPEN!', '#ff5252');
    } else {
      elDump.innerText = 'DUMP FUEL: OFF';
      elDump.style.background = '#e65100';
      setMsg('Fuel dump valves closed.', '#cfd8dc');
    }
  };

  elEmpty.onclick = () => {
    elInput.value = 0;
    applyFuelAmount(0);
  };

  setInterval(() => {
    if(!window.geofs || !geofs.aircraft || !geofs.aircraft.instance) return;
    let ac = geofs.aircraft.instance;

    if(ac.id !== state.lastAircraftId){
      state.lastAircraftId = ac.id;
      state.maxFuel = getMaxFuel();
      state.fuel = state.maxFuel;
      state.dumping = false;
      wakeEngines(ac);
      elInput.placeholder = `Max ${state.maxFuel.toLocaleString()} kg`;
      setMsg(`Loaded ${ac.aircraftRecord ? ac.aircraftRecord.name : 'Aircraft'}`, '#4fc3f7');
    }

    let throttle = (window.controls && typeof controls.throttle === 'number') ? Math.max(0, controls.throttle) : 0;
    let engineRunning = ac.engineOn !== false && (ac.engines ? ac.engines.some(e => e.on !== false) : true);

    let burnPerSec = engineRunning ? (state.maxFuel / 5400) * (0.12 + throttle * 0.88) : 0;
    let dumpPerSec = state.dumping ? (state.maxFuel / 25) : 0;

    let totalLossPerSec = burnPerSec + dumpPerSec;
    state.fuel = Math.max(0, state.fuel - (totalLossPerSec * 0.2));

    if(ac.definition && ac.definition.mass){
      if(!ac.definition._baseMass) ac.definition._baseMass = ac.definition.mass;
      ac.definition.mass = ac.definition._baseMass + state.fuel;
    }

    if(state.fuel <= 0){
      state.fuel = 0;
      if(state.dumping){
        state.dumping = false;
        elDump.innerText = 'DUMP FUEL: OFF';
        elDump.style.background = '#e65100';
      }
      killEngines(ac);
    }

    let pct = state.maxFuel > 0 ? (state.fuel / state.maxFuel) * 100 : 0;
    elPct.innerText = pct.toFixed(1) + '%';
    elBar.style.width = pct + '%';
    elBar.style.background = pct > 30 ? '#4caf50' : (pct > 12 ? '#ff9800' : '#f44336');
    elKg.innerText = `${Math.round(state.fuel).toLocaleString()} / ${state.maxFuel.toLocaleString()} kg`;
    elBurn.innerText = Math.round(totalLossPerSec * 60).toLocaleString() + ' kg/m';
    toggleBtn.innerText = `FUEL ${Math.round(pct)}%`;

    if(state.fuel <= 0){
      elTime.innerText = '0 min (EMPTY)';
    } else if(totalLossPerSec <= 0.001){
      elTime.innerText = 'Engines Off (Press E)';
    } else {
      let minsLeft = Math.round((state.fuel / totalLossPerSec) / 60);
      elTime.innerText = minsLeft + ' min';
    }
  }, 200);
})();
