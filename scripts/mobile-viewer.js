// Installed inside the pinned viewer, after its controls are initialized. Use
// its input encoder, masks and lease checks; do not create another transport.
function installMobileViewer() {
  if (!navigator.maxTouchPoints || document.body.inert) return;
  const stage = canvas.parentElement;
  const tools = document.querySelector("#mobile-tools");
  const mode = document.querySelector("#mobile-mode");
  const keyboard = document.querySelector("#mobile-keyboard");
  const fit = document.querySelector("#mobile-fit");
  const form = document.querySelector("#mobile-compose");
  const field = form.querySelector("input");
  const marker = document.querySelector("#mobile-pointer");
  mode.hidden = keyboard.hidden = viewOnly;
  tools.hidden = false;
  let pad = false,
    zoom = 1,
    tx = 0,
    ty = 0;
  let px = 0.5,
    py = 0.5; // Cursor normalized to the full desktop, not the viewport.
  function drawPointer() {
    marker.hidden = !pad;
    if (!pad) return;
    const r = canvas.getBoundingClientRect();
    marker.style.left = `${r.left + px * r.width}px`;
    marker.style.top = `${r.top + py * r.height}px`;
  }
  function layout() {
    // Canvas layout remains centered; transform only the local presentation.
    const mx = Math.max(0, (canvas.offsetWidth * zoom - stage.clientWidth) / 2);
    const my = Math.max(
      0,
      (canvas.offsetHeight * zoom - stage.clientHeight) / 2,
    );
    tx = clamp(tx, -mx, mx);
    ty = clamp(ty, -my, my);
    canvas.style.transform = `translate(${tx}px,${ty}px) scale(${zoom})`;
    fit.hidden = zoom === 1;
    tools.querySelector("div.panel").hidden = viewOnly && fit.hidden;
    drawPointer();
  }
  new ResizeObserver(layout).observe(stage);
  new ResizeObserver(layout).observe(canvas);
  fit.onclick = () => {
    zoom = 1;
    tx = ty = 0;
    layout();
  };
  mode.onclick = () => {
    pad = !pad;
    mode.textContent = pad ? "Trackpad" : "Touch";
    mode.setAttribute("aria-pressed", String(pad));
    drawPointer();
  };
  keyboard.onclick = () => {
    form.hidden = !form.hidden;
    keyboard.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden)
      field.focus(); // Synchronous user activation for iOS.
    else field.blur();
  };
  // Keep composition and candidate selection local. Only committed, explicitly
  // submitted text goes over the relay (never the phone's clipboard).
  let composing = false;
  field.oncompositionstart = () => {
    composing = true;
  };
  field.oncompositionend = () => {
    composing = false;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (composing || viewOnly || !inputOpen() || buttons || modifiers) return;
    for (const ch of field.value) {
      const codepoint = ch.codePointAt(0);
      if (codepoint && !(codepoint >= 0xd800 && codepoint <= 0xdfff))
        sendInput({ type: "text", codepoint });
    }
    field.value = "";
    field.focus();
  };
  for (const button of form.querySelectorAll("[data-key]"))
    button.onclick = () => {
      const code = keys[button.dataset.key];
      if (holdKey(code)) releaseKey(code);
      field.focus();
    };

  // Let hardware mice/pens and their wheel events use the original handlers.
  // Touch Events give us an atomic snapshot of both fingers for arbitration.
  for (const name of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ]) {
    stage.addEventListener(
      name,
      (e) => {
        if (e.pointerType === "touch") e.stopPropagation();
      },
      true,
    );
  }
  const stageTouches = (e) =>
    Array.from(e.touches).filter((t) => stage.contains(t.target));
  const point = (t) => ({ x: t.clientX, y: t.clientY });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const center = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  function aim(p) {
    const r = canvas.getBoundingClientRect();
    px = clamp((p.x - r.left) / r.width, 0, 1);
    py = clamp((p.y - r.top) / r.height, 0, 1);
  }
  function edge(down) {
    buttons = down ? buttons | 1 : buttons & ~1;
    sendInput({
      type: down ? "buttonDown" : "buttonUp",
      button: 1,
      x: px,
      y: py,
    });
  }
  let one,
    pair,
    drag = false,
    moved = false,
    multi = false;
  function cancel() {
    if (drag) edge(false);
    one = pair = null;
    drag = moved = multi = false;
  }
  function start(e) {
    e.preventDefault();
    const ts = stageTouches(e);
    if (ts.length === 1 && !multi) {
      if (!pad && !viewOnly && e.target !== canvas) return;
      canvas.focus({ preventScroll: true });
      one = { start: point(ts[0]), last: point(ts[0]) };
      moved = false;
    } else {
      if (drag) edge(false);
      drag = false;
      multi = true;
      one = null;
      pair = null;
      if (ts.length !== 2) return;
      const a = point(ts[0]),
        b = point(ts[1]),
        c = center(a, b);
      pair = {
        c,
        last: c,
        span: Math.max(1, dist(a, b)),
        zoom,
        tx,
        ty,
        kind: null,
        scroll: 0,
      };
      if (!pad) aim(c);
    }
  }
  function move(e) {
    e.preventDefault();
    const ts = stageTouches(e);
    if (pair && ts.length === 2) {
      const a = point(ts[0]),
        b = point(ts[1]),
        c = center(a, b),
        span = dist(a, b);
      const spread = Math.abs(span - pair.span),
        travel = dist(c, pair.c);
      if (!pair.kind) {
        if (spread > 7 && spread > travel) pair.kind = "zoom";
        else if (travel > 9) {
          pair.kind = viewOnly ? "pan" : "scroll";
          pair.horizontal = Math.abs(c.x - pair.c.x) > Math.abs(c.y - pair.c.y);
        } else return;
      }
      if (pair.kind === "scroll") {
        pair.scroll += pair.horizontal ? pair.last.x - c.x : pair.last.y - c.y;
        const steps = Math.trunc(pair.scroll / 28);
        if (steps) {
          sendInput({
            type: "wheel",
            axis: pair.horizontal ? "horizontal" : "vertical",
            delta: clamp(steps, -10, 10) * 120,
            x: px,
            y: py,
          });
          pair.scroll -= steps * 28;
        }
      } else {
        zoom = clamp(
          pair.zoom * (pair.kind === "zoom" ? span / pair.span : 1),
          1,
          4,
        );
        const k = zoom / pair.zoom;
        tx =
          c.x -
          stage.clientWidth / 2 -
          (pair.c.x - stage.clientWidth / 2 - pair.tx) * k;
        ty =
          c.y -
          stage.clientHeight / 2 -
          (pair.c.y - stage.clientHeight / 2 - pair.ty) * k;
        layout();
      }
      pair.last = c;
    } else if (one && ts.length === 1) {
      const p = point(ts[0]);
      if (!moved && dist(one.start, p) < 5) return;
      moved = true;
      const dx = p.x - one.last.x,
        dy = p.y - one.last.y;
      if (viewOnly) {
        tx += dx;
        ty += dy;
        layout();
      } else {
        if (pad) {
          const r = canvas.getBoundingClientRect();
          px = clamp(px + dx / r.width, 0, 1);
          py = clamp(py + dy / r.height, 0, 1);
          tx +=
            clamp(r.left + px * r.width, 0, stage.clientWidth) -
            (r.left + px * r.width);
          ty +=
            clamp(r.top + py * r.height, 0, stage.clientHeight) -
            (r.top + py * r.height);
          layout();
        } else {
          if (!drag) {
            aim(one.start);
            edge(true);
            drag = true;
          }
          aim(p);
        }
        sendInput({ type: "pointerMove", x: px, y: py });
      }
      one.last = p;
    }
  }
  function end(e) {
    e.preventDefault();
    if (one && !multi && !viewOnly) {
      if (!pad) aim(point(e.changedTouches[0]));
      if (!moved) {
        edge(true);
        edge(false);
      }
    }
    if (!stageTouches(e).length) cancel();
    else {
      pair = one = null;
    }
  }
  // Listen on the stage so a pinch can also start in the letterbox.
  for (const [name, handler] of Object.entries({
    touchstart: start,
    touchmove: move,
    touchend: end,
    touchcancel: cancel,
  }))
    stage.addEventListener(name, handler, { passive: false });
  window.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  });
  layout();
}
installMobileViewer();
