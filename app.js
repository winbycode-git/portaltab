(() => {
  const WINDOW_ID = crypto.randomUUID().slice(0, 8);
  const channel = new BroadcastChannel('portaltab-sync');

  const canvas = document.getElementById('world');
  const ctx = canvas.getContext('2d');
  const winIdEl = document.getElementById('win-id');
  const statusEl = document.getElementById('peer-status');
  const portalSideEl = document.getElementById('portal-side');
  const portalLeftEl = document.getElementById('portal-left');
  const portalRightEl = document.getElementById('portal-right');
  const resetBtn = document.getElementById('reset-btn');

  winIdEl.textContent = WINDOW_ID;

  let peer = null;
  let activePortal = null;
  let isHandingOff = false;

  let ball = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    vx: 380,
    vy: 260,
    radius: 22,
    color: '#00f5d4'
  };

  let drag = {
    active: false,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0
  };

  function getWindowBounds() {
    const chromeOffsetY = window.outerHeight - window.innerHeight;
    return {
      id: WINDOW_ID,
      x: window.screenX,
      y: window.screenY + chromeOffsetY,
      width: window.innerWidth,
      height: window.innerHeight,
      timestamp: Date.now()
    };
  }

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function broadcastHeartbeat() {
    channel.postMessage({
      type: 'HEARTBEAT',
      bounds: getWindowBounds(),
      hasBall: ball !== null
    });
  }

  function evaluatePortalAlignment() {
    const me = getWindowBounds();

    if (!peer || Date.now() - peer.lastSeen > 1500) {
      peer = null;
      activePortal = null;
      updateHUD();
      return;
    }

    const verticalOverlap =
      Math.min(me.y + me.height, peer.y + peer.height) - Math.max(me.y, peer.y);

    if (verticalOverlap <= 0) {
      activePortal = null;
    } else if (peer.x + peer.width / 2 < me.x + me.width / 2) {
      activePortal = 'left';
    } else {
      activePortal = 'right';
    }

    updateHUD();
  }

  function updateHUD() {
    if (peer) {
      statusEl.textContent = `LINKED (${peer.id})`;
      statusEl.className = 'badge connected';
    } else {
      statusEl.textContent = 'SOLO (WAITING FOR PEER)';
      statusEl.className = 'badge disconnected';
    }

    portalSideEl.textContent = activePortal ? activePortal.toUpperCase() : 'NONE';
    portalLeftEl.classList.toggle('active', activePortal === 'left');
    portalRightEl.classList.toggle('active', activePortal === 'right');
  }

  function sendBallToPeer(exitEdge) {
    if (isHandingOff || !peer || !ball) return;
    isHandingOff = true;

    const me = getWindowBounds();
    const screenY = me.y + ball.y;

    channel.postMessage({
      type: 'BALL_HANDOFF',
      targetId: peer.id,
      payload: {
        screenY,
        vx: ball.vx,
        vy: ball.vy,
        radius: ball.radius,
        entryEdge: exitEdge === 'right' ? 'left' : 'right'
      }
    });

    ball = null;
    drag.active = false;
  }

  function receiveBallFromPeer(data) {
    const me = getWindowBounds();

    let localY = data.screenY - me.y;
    localY = Math.max(data.radius + 2, Math.min(me.height - data.radius - 2, localY));

    const spawnX =
      data.entryEdge === 'left'
        ? data.radius + 4
        : me.width - data.radius - 4;

    ball = {
      x: spawnX,
      y: localY,
      vx: data.vx,
      vy: data.vy,
      radius: data.radius,
      color: '#00f5d4'
    };

    isHandingOff = false;
  }

  channel.onmessage = (event) => {
    const msg = event.data;

    if (msg.type === 'HEARTBEAT') {
      if (msg.bounds.id === WINDOW_ID) return;
      peer = { ...msg.bounds, lastSeen: Date.now() };
      evaluatePortalAlignment();
    } else if (msg.type === 'BALL_HANDOFF') {
      if (msg.targetId === WINDOW_ID) {
        receiveBallFromPeer(msg.payload);
      }
    } else if (msg.type === 'CLAIM_BALL') {
      if (msg.senderId !== WINDOW_ID) {
        ball = null;
        isHandingOff = false;
      }
    } else if (msg.type === 'GOODBYE') {
      if (peer && msg.id === peer.id) {
        peer = null;
        evaluatePortalAlignment();
      }
    }
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!ball) return;
    drag.active = true;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.currX = e.clientX;
    drag.currY = e.clientY;
    ball.vx = 0;
    ball.vy = 0;
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag.active) return;
    drag.currX = e.clientX;
    drag.currY = e.clientY;
  });

  window.addEventListener('pointerup', () => {
    if (!drag.active || !ball) return;
    drag.active = false;
    const power = 4.5;
    ball.vx = (drag.startX - drag.currX) * power;
    ball.vy = (drag.startY - drag.currY) * power;
  });

  resetBtn.addEventListener('click', () => {
    isHandingOff = false;
    ball = {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      vx: (Math.random() > 0.5 ? 1 : -1) * 400,
      vy: (Math.random() - 0.5) * 400,
      radius: 22,
      color: '#00f5d4'
    };
    channel.postMessage({ type: 'CLAIM_BALL', senderId: WINDOW_ID });
  });

  let lastTime = performance.now();

  function updatePhysics(dt) {
    if (!ball || drag.active) return;

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.y - ball.radius <= 0) {
      ball.y = ball.radius;
      ball.vy = Math.abs(ball.vy);
    } else if (ball.y + ball.radius >= canvas.height) {
      ball.y = canvas.height - ball.radius;
      ball.vy = -Math.abs(ball.vy);
    }

    if (ball.x - ball.radius <= 0) {
      if (activePortal === 'left' && ball.vx < 0) {
        sendBallToPeer('left');
        return;
      }
      ball.x = ball.radius;
      ball.vx = Math.abs(ball.vx);
    }

    if (ball.x + ball.radius >= canvas.width) {
      if (activePortal === 'right' && ball.vx > 0) {
        sendBallToPeer('right');
        return;
      }
      ball.x = canvas.width - ball.radius;
      ball.vx = -Math.abs(ball.vx);
    }
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(48, 54, 61, 0.35)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x < canvas.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    if (!ball) return;

    if (drag.active) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(
        ball.x + (drag.startX - drag.currX),
        ball.y + (drag.startY - drag.currY)
      );
      ctx.strokeStyle = '#ff7b72';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = ball.color;
    ctx.shadowColor = ball.color;
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    evaluatePortalAlignment();
    updatePhysics(dt);
    render();

    requestAnimationFrame(loop);
  }

  resizeCanvas();
  window.addEventListener('resize', () => {
    resizeCanvas();
    broadcastHeartbeat();
  });

  const heartbeatInterval = setInterval(broadcastHeartbeat, 250);
  broadcastHeartbeat();

  window.addEventListener('beforeunload', () => {
    clearInterval(heartbeatInterval);
    channel.postMessage({ type: 'GOODBYE', id: WINDOW_ID });
    channel.close();
  });

  requestAnimationFrame(loop);
})();
