# PortalTab (2-Window Edition) — Cross-Window Physics Handoff

A two-window physics sandbox built with pure Vanilla HTML, CSS, and JavaScript. A moving ball seamlessly travels horizontally between two separate browser windows placed side-by-side on the screen using the `BroadcastChannel` API.

## Live Demo & Screenshot

* **Live Demo:** https://winbycode-git.github.io/portaltab/
* **Screenshot:** 

![PortalTab Demo](./screenshot.png)

## Setup Instructions

1. Open the live site (or `index.html`) in a desktop browser.
2. Open the exact same URL in a **second browser window** (not a tab inside the same window).
3. Place the two windows **side-by-side** (Left and Right) on your screen.
4. Once both windows detect each other via heartbeat, the shared inner edges glow cyan, indicating an active portal.
5. Click and drag anywhere on the canvas to flick the ball across the portal edge.

---

## README Questions

### Question 01
> **What exact values are you sending over BroadcastChannel when the ball crosses over? If Window B is placed slightly lower than Window A on my screen, show me where you adjust the ball's y position so it lines up.**

**1. Exact Values Sent (`sendBallToPeer`)**
When the ball reaches an active portal edge, `sendBallToPeer()` posts a `BALL_HANDOFF` message over `BroadcastChannel` containing:
* `targetId`: The destination window's `WINDOW_ID`.
* `screenY`: The ball's vertical coordinate translated into shared desktop screen coordinates (`me.y + ball.y`).
* `vx` and `vy`: The ball's horizontal and vertical velocities in pixels per second.
* `radius`: The ball's radius (`22`).
* `entryEdge`: Which edge of the receiving window the ball enters from (`'left'` or `'right'`).

**2. Adjusting `y` for Vertically Offset Windows (`getWindowBounds` & `receiveBallFromPeer`)**
* `getWindowBounds()` accounts for the browser's top toolbar/address bar (`chromeOffsetY = window.outerHeight - window.innerHeight`) so `y` reflects the true top of the viewport on the monitor.
* Window A converts its local `ball.y` into global desktop `screenY` (`me.y + ball.y`) before sending.
* When Window B receives the message inside `receiveBallFromPeer(data)`, it subtracts its own global viewport top (`me.y`) from `data.screenY`. Because Window B is lower on the screen, its `me.y` is larger—resulting in a smaller `localY` inside Window B so the ball aligns at the exact same physical height on the screen.

```javascript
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
```

---

### Question 02
> **Walk me through the exact frame where the ball hits the portal edge. How do you stop the first window from sending multiple handoff messages and spawning duplicate balls?**

**1. Exact Frame Walkthrough (`updatePhysics`)**
* On each animation frame, `updatePhysics(dt)` advances `ball.x` by `ball.vx * dt`.
* On the exact frame where `ball.x + ball.radius >= canvas.width` (or `ball.x - ball.radius <= 0`), the boundary check verifies that `activePortal` matches that side and `ball.vx` is moving toward the portal.
* Instead of bouncing `ball.vx`, it calls `sendBallToPeer()` and immediately executes `return` to skip solid-wall collision logic.

**2. Preventing Multiple Handoffs & Duplicate Balls**
* **Boolean Mutex Lock (`isHandingOff`)**: The first line of `sendBallToPeer()` checks `if (isHandingOff || !peer || !ball) return;` and immediately sets `isHandingOff = true`. Only one `BALL_HANDOFF` message can ever be sent per crossing.
* **Immediate Local Despawn (`ball = null`)**: `sendBallToPeer()` sets `ball = null` right after posting the message. On the next `requestAnimationFrame` tick, `updatePhysics(dt)` hits `if (!ball || drag.active) return;` and stops simulating or drawing the ball in the sender window.
* **Inward Spawn Offset (`spawnX`)**: In `receiveBallFromPeer()`, the receiving window spawns the ball `4px` inward from its entry edge (`data.radius + 4` or `me.width - data.radius - 4`) so it does not trigger an immediate bounce-back or re-handoff on arrival.

```javascript
function updatePhysics(dt) {
  if (!ball || drag.active) return;

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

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
```
