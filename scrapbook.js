(() => {
  const main = document.querySelector('main');
  if (!main) return;
  const moved = new Set();
  const book = document.querySelector('#guestbook');
  const tools = document.createElement('div');
  tools.id = 'tools';
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', 'Scrapbook tools');
  tools.innerHTML = `
    <small hidden>Ink disappears on reload</small>
    <button aria-pressed="false">✎ Draw</button>
    <input type="color" value="#243757" aria-label="Ink colour" hidden>
    <button hidden>Undo</button>
    <button hidden>Clear</button>
    <button hidden>Reset<span> layout</span></button>
    ${book ? '<a href="#guestbook">Guestbook</a>' : ''}`;
  document.body.append(tools);
  const [pen, undo, clear, reset] = tools.querySelectorAll('button');
  const colour = tools.querySelector('input');
  const hint = tools.querySelector('small');
  const sign = tools.querySelector('a');

  // Keep strokes in document coordinates, without a page-sized bitmap.
  const svg = 'http://www.w3.org/2000/svg';
  const ink = document.createElementNS(svg, 'svg');
  ink.id = 'ink';
  ink.setAttribute('aria-hidden', 'true');
  main.append(ink);
  function updateTools() {
    const drawing = ink.classList.contains('active');
    pen.textContent = drawing ? 'Done' : '✎ Draw';
    pen.setAttribute('aria-pressed', String(drawing));
    hint.hidden = colour.hidden = undo.hidden = clear.hidden = !drawing;
    undo.disabled = clear.disabled = !ink.childElementCount;
    reset.hidden = drawing || !moved.size;
    if (sign) sign.hidden = drawing;
  }
  pen.onclick = () => {
    ink.classList.toggle('active');
    updateTools();
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && ink.classList.contains('active')) pen.click();
  });
  undo.onclick = () => { ink.lastChild?.remove(); updateTools(); };
  clear.onclick = () => { ink.replaceChildren(); updateTools(); };

  function drag(element, start) {
    element.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      element.setPointerCapture(event.pointerId);
      const move = start(event);
      element.onpointermove = next => {
        if (next.pointerId === event.pointerId) move(next);
      };
      element.onlostpointercapture = () => { element.onpointermove = null; };
    });
  }
  function newStroke(surface, color) {
    const stroke = document.createElementNS(svg, 'polyline');
    stroke.setAttribute('fill', 'none');
    stroke.setAttribute('stroke', color);
    stroke.setAttribute('stroke-width', '3');
    stroke.setAttribute('stroke-linecap', 'round');
    stroke.setAttribute('stroke-linejoin', 'round');
    surface.append(stroke);
    return stroke;
  }

  function enableDrawing(surface, getColor, onChange) {
    drag(surface, event => {
      const stroke = newStroke(surface, getColor());
      function addPoint(pointer) {
        const screen = surface.createSVGPoint();
        screen.x = pointer.clientX;
        screen.y = pointer.clientY;
        const point = screen.matrixTransform(surface.getScreenCTM().inverse());
        stroke.points.appendItem(point);
      }
      // A repeated point gives single taps a round dot.
      addPoint(event);
      addPoint(event);
      onChange();
      return addPoint;
    });
  }
  enableDrawing(ink, () => colour.value, updateTools);

  // Translate the paper without changing its place in the document flow.
  function movePiece(item, dx, dy) {
    const box = item.getBoundingClientRect();
    const page = main.getBoundingClientRect();
    const x = Math.max(page.left - box.left, Math.min(dx, page.right - box.right));
    const y = Math.max(page.top + 80 - box.top, Math.min(dy, page.bottom - box.bottom));
    const [left, top = 0] = (item.style.translate || '0 0').split(' ').map(parseFloat);
    item.style.translate = `${left + x}px ${top + y}px`;
    if (!moved.has(item)) {
      moved.add(item);
      updateTools();
    }
  }

  let front;
  function raise(item) {
    if (front && front !== item) front.style.zIndex = '';
    front = item;
    item.style.zIndex = '40';
  }

  function movable(item, card = false) {
    if (!item.matches('.sticker')) item.classList.add('scrap-piece');
    item.classList.add('grab-piece');
    item.classList.toggle('movable-card', card);
    item.title = card ? 'Drag to move · On touchscreens, hold then drag' : 'Drag to move or use the arrow keys';
    item.tabIndex = 0;
    item.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight');
    item.draggable = false;
    const link = item.closest('a');
    if (link) link.draggable = false;
    item.querySelectorAll('img,a').forEach(child => { child.draggable = false; });

    let dragged = false;
    let holdTimer;
    let ready = false;
    function finish() {
      clearTimeout(holdTimer);
      ready = false;
      item.classList.remove('is-moving');
    }

    // Allow vertical scrolling on long cards until a touch is held.
    if (card) {
      item.addEventListener('touchmove', event => {
        if (ready && event.touches.length === 1 && event.cancelable) event.preventDefault();
      }, { passive: false });
    }
    item.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      dragged = false;
      if (event.target.closest('.grab-piece') !== item) return;
      if (event.target.closest('input,textarea,select,label,button,[contenteditable]') && !item.matches('button')) return;

      let x = event.clientX;
      let y = event.clientY;
      const target = event.target;
      // Retain the original link as the click target on a tap.
      target.setPointerCapture(event.pointerId);
      ready = !card || event.pointerType !== 'touch';
      if (!ready) {
        holdTimer = setTimeout(() => {
          ready = true;
          item.classList.add('is-moving');
        }, 220);
      }
      function move(next) {
        if (next.pointerId !== event.pointerId) return;
        const dx = next.clientX - x;
        const dy = next.clientY - y;
        if (!dragged) {
          if (Math.hypot(dx, dy) < 6) return;
          if (!ready && Math.abs(dy) > Math.abs(dx)) {
            clearTimeout(holdTimer);
            return;
          }
          ready = true;
          dragged = true;
          raise(item);
          item.classList.add('is-moving');
        }
        movePiece(item, dx, dy);
        x = next.clientX;
        y = next.clientY;
      }
      target.addEventListener('pointermove', move);
      target.addEventListener('lostpointercapture', () => {
        target.removeEventListener('pointermove', move);
        finish();
      }, { once:true });
    });
    item.addEventListener('click', event => {
      if (dragged && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    item.addEventListener('keydown', event => {
      if (event.target !== item) return;
      const step = { ArrowLeft: [-10,0], ArrowRight: [10,0], ArrowUp: [0,-10], ArrowDown: [0,10] }[event.key];
      if (!step) return;
      event.preventDefault();
      raise(item);
      movePiece(item, ...step);
    });
  }

  main.querySelectorAll(`
    .sticker, .polaroid, .experience-logo, .term-journals img,
    .report-title-logo, .job-posting-header img
  `).forEach(item => movable(item));

  main.querySelectorAll(`
    .project-card-link, .skills-card, .contact-link-card, .contact-form-wrapper,
    .experience-card, .term-journals article, .report-content-card, .report-photo-card, .goal-card,
    .job-posting-card, .posting-block, .posting-list, .posting-benefits
  `).forEach(item => movable(item, true));

  reset.onclick = () => {
    for (const item of moved) {
      item.style.translate = '';
      item.style.zIndex = '';
    }
    moved.clear();
    front = null;
    updateTools();
  };

  if (!book) return;
  const status = book.querySelector('output');
  const pad = book.querySelector('#signature-pad');
  const undoStroke = book.querySelector('#undo-stroke');
  const clearPad = book.querySelector('#clear-pad');
  const send = book.querySelector('[type="submit"]');

  function updatePad() {
    undoStroke.disabled = clearPad.disabled = !pad.childElementCount;
    status.textContent = '';
  }
  enableDrawing(pad, () => '#263e64', updatePad);
  undoStroke.onclick = () => { pad.lastChild?.remove(); updatePad(); };
  clearPad.onclick = () => { pad.replaceChildren(); updatePad(); };
  book.oninput = updatePad;
  updatePad();

  // Export just the guestbook pad. Page ink stays in memory.
  async function doodlePNG() {
    const svgText = new XMLSerializer().serializeToString(pad);
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }

  book.onsubmit = async event => {
    event.preventDefault();
    if (send.disabled) return;
    const data = new FormData(book);
    data.set('form-name', book.getAttribute('name'));
    data.delete('doodle');
    if (!data.get('name').trim() && !pad.childElementCount) {
      status.textContent = 'Add a name or a doodle first.';
      return;
    }
    if (location.protocol === 'file:') {
      status.textContent = 'Open the live site to send your entry.';
      return;
    }
    book.setAttribute('aria-busy', 'true');
    for (const control of book.elements) control.disabled = true;
    status.textContent = 'Sending…';
    try {
      if (pad.childElementCount) data.set('doodle', await doodlePNG(), 'doodle.png');
      const response = await fetch(book.action, { method:'POST', body:data });
      if (!response.ok) throw new Error('Submission failed');
      book.reset();
      pad.replaceChildren();
      status.textContent = 'Thanks for stopping by! ♡';
    } catch {
      status.textContent = 'Couldn’t send your entry. Please try again.';
    } finally {
      book.removeAttribute('aria-busy');
      for (const control of book.elements) control.disabled = false;
      undoStroke.disabled = clearPad.disabled = !pad.childElementCount;
    }
  };
  sign.onclick = event => {
    event.preventDefault();
    book.scrollIntoView({ block: 'center' });
    book.focus({ preventScroll: true });
  };
})();
