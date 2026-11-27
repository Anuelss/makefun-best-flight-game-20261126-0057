// The HUD: lit instruments over the 3D view — altitude, speed, heading,
// throttle, fuel and damage, an artificial horizon, a compass strip, the
// mission line, and an arrow that always points at the next objective.
import { headingDegrees } from './flight.js';
import { bearingToTarget } from './missions.js';

const KTS_PER_MS = 1.94384;
const FT_PER_M = 3.28084;

export function createHud(document) {
  const el = (id) => document.getElementById(id);
  const speedEl = el('hud-speed');
  const altEl = el('hud-alt');
  const hdgEl = el('hud-hdg');
  const vsiEl = el('hud-vsi');
  const thrEl = el('hud-thr');
  const thrBar = el('hud-thr-bar');
  const fuelBar = el('hud-fuel-bar');
  const fuelText = el('hud-fuel-text');
  const dmgBar = el('hud-dmg-bar');
  const scoreEl = el('hud-score');
  const timeEl = el('hud-time');
  const objectiveEl = el('hud-objective');
  const detailEl = el('hud-detail');
  const messageEl = el('hud-message');
  const arrowEl = el('hud-arrow');
  const arrowDistEl = el('hud-arrow-dist');
  const compassEl = el('hud-compass');
  const horizonCanvas = el('hud-horizon');
  const horizonCtx = horizonCanvas.getContext('2d');
  const stallEl = el('hud-stall');
  const fuelWarnEl = el('hud-fuel-warn');

  let lastMessage = '';
  let messageUntil = 0;

  function showMessage(text, seconds = 4) {
    lastMessage = text;
    messageUntil = performance.now() / 1000 + seconds;
  }

  function drawHorizon(flight) {
    const w = horizonCanvas.width;
    const h = horizonCanvas.height;
    const ctx = horizonCtx;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    // Round instrument face.
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    // Sky / ground halves, rotated by roll and shifted by pitch.
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-flight.roll);
    const pitchShift = (flight.pitch / 0.5) * (h * 0.45);
    ctx.translate(0, pitchShift);
    ctx.fillStyle = '#3f8fd2';
    ctx.fillRect(-w, -h, w * 2, h);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-w, 0, w * 2, h);
    // Pitch ladder.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const deg of [-20, -10, 10, 20]) {
      const y = (-deg / 20) * (h * 0.22);
      const half = deg === 0 ? 26 : 16;
      ctx.moveTo(-half, y);
      ctx.lineTo(half, y);
    }
    ctx.stroke();
    ctx.restore();
    // Fixed wings and centre dot: the plane against the moving horizon.
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 34, h / 2);
    ctx.lineTo(w / 2 - 10, h / 2);
    ctx.moveTo(w / 2 + 10, h / 2);
    ctx.lineTo(w / 2 + 34, h / 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Bezel.
    ctx.strokeStyle = '#d8d8d8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawCompass(headingDeg) {
    const points = [
      { deg: 0, label: 'N' },
      { deg: 45, label: 'NE' },
      { deg: 90, label: 'E' },
      { deg: 135, label: 'SE' },
      { deg: 180, label: 'S' },
      { deg: 225, label: 'SW' },
      { deg: 270, label: 'W' },
      { deg: 315, label: 'NW' },
    ];
    let html = '';
    for (const p of points) {
      let rel = ((p.deg - headingDeg + 540) % 360) - 180;
      if (Math.abs(rel) > 70) continue;
      const x = 50 + (rel / 70) * 46;
      const big = p.label.length === 1;
      html += `<span class="compass-tick${big ? ' major' : ''}" style="left:${x.toFixed(1)}%">${p.label}</span>`;
    }
    compassEl.innerHTML = html;
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function update(flight, mission, nowSeconds) {
    const speedKts = Math.round(flight.speed * KTS_PER_MS);
    const altFt = Math.max(0, Math.round(flight.y * FT_PER_M));
    const hdg = Math.round(headingDegrees(flight));
    speedEl.textContent = String(speedKts);
    altEl.textContent = String(altFt);
    hdgEl.textContent = String(hdg).padStart(3, '0');
    const vsi = Math.round(flight.verticalSpeed * FT_PER_M * 60);
    vsiEl.textContent = `${vsi >= 0 ? '+' : ''}${vsi}`;
    const thrPct = Math.round(flight.throttle * 100);
    thrEl.textContent = `${thrPct}%`;
    thrBar.style.width = `${thrPct}%`;
    const fuelPct = Math.round(flight.fuel);
    fuelBar.style.width = `${fuelPct}%`;
    fuelBar.className = fuelPct < 25 ? 'bar-fill low' : 'bar-fill';
    fuelText.textContent = `${fuelPct}%`;
    fuelWarnEl.classList.toggle('hidden', flight.fuel >= 25);
    dmgBar.style.width = `${Math.round(flight.damage)}%`;
    scoreEl.textContent = String(mission.state.score);
    timeEl.textContent = formatTime(mission.state.elapsed);
    objectiveEl.textContent = mission.state.objective;
    detailEl.textContent = mission.state.detail;

    if (mission.state.message && mission.state.message !== lastMessage) {
      showMessage(mission.state.message);
    }
    if (nowSeconds < messageUntil) {
      messageEl.textContent = lastMessage;
      messageEl.classList.remove('hidden');
    } else {
      messageEl.classList.add('hidden');
    }

    stallEl.classList.toggle('hidden', flight.speed >= 34 || flight.grounded);

    const target = mission.currentTarget();
    const bearing = bearingToTarget(flight, target);
    if (bearing) {
      arrowEl.querySelector('.arrow-glyph').style.transform = `rotate(${bearing.relative}rad)`;
      arrowDistEl.textContent = `${Math.round(bearing.distance)} m`;
      arrowEl.classList.remove('hidden');
    } else {
      arrowEl.classList.add('hidden');
    }

    drawHorizon(flight);
    drawCompass(hdg);
  }

  return { update, showMessage };
}
