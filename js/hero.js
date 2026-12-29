(() => {
  const stage = document.querySelector('#stage');
  const gravity = document.querySelector('#gravity');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const tiles = [...stage.querySelectorAll('.tile')];
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let bodies, width, height, drag, frame, previous, elapsed, remaining;
  let falling = false;

  // Every clue uses a sticker available at all screen sizes.
  const clues = [
    ['lagos', 'Where am I based?'],
    ['photos', 'What do I shoot with my camera?'],
    ['email', 'What do I build to survive Outlook?'],
    ['react', 'Find the library with an atom logo.'],
    ['ts', 'Which language adds types to JavaScript?'],
    ['next', 'Find the React framework with an N.'],
    ['heart', 'Find the pixelated heart.'],
    ['sun', 'Which sticker is smiling?']
  ];
  const hero = stage.closest('.hero');
  const panel = hero.querySelector('.hunt');
  const start = hero.querySelector('#hunt');
  const exit = hero.querySelector('#exit-hunt');
  const clue = panel.querySelector('#clue');
  const feedback = panel.querySelector('#feedback');
  const clock = panel.querySelector('#time');
  const reset = hero.querySelector('#reset');
  const length = 5;
  let round = [], found = 0, started, penalty, ticker, best;
  try { best = Number(localStorage.getItem('henry-hunt-best')); } catch {}

  function progress() {
    panel.querySelector('#count').textContent = found+' / '+length+' found';
    panel.querySelector('meter').value = found;
  }

  function tick() {
    const seconds = Math.round((performance.now()-started)/100)/10 + penalty;
    clock.textContent = seconds.toFixed(1)+'s';
    return seconds;
  }

  function burst(el) {
    if (reduced.matches || !el.animate) return;
    const origin = bodies.find(b => b.el === el);
    for (let i=0; i<36; i++) {
      const piece = document.createElement('i');
      piece.className = 'hunt-piece';
      piece.style.background = ['#ffdb41','#ffa7cd','#69edc2','#fff'][i%4];
      piece.style.left = origin.x+'px';
      piece.style.top = origin.y+'px';
      stage.append(piece);
      const x = (Math.random()-.5)*width;
      piece.animate([
        {transform:'translate(0,0)'},
        {transform:`translate(${x*.6}px,-${50+Math.random()*160}px) rotate(180deg)`,offset:.4},
        {transform:`translate(${x}px,180px) rotate(450deg)`,opacity:0}
      ],{duration:800+Math.random()*500}).onfinish = () => piece.remove();
    }
  }

  function guess(el) {
    if (!round.length || found === length || el.classList.contains('found')) return;
    if (!el.classList.contains(round[found][0])) {
      penalty += 2;
      tick();
      feedback.textContent = 'Try again! +2s ('+penalty+'s added so far)';
      if (!reduced.matches) el.animate([{rotate:'-6deg'},{rotate:'6deg'},{rotate:'0deg'}],220);
      return;
    }
    el.classList.add('found');
    el.setAttribute('aria-disabled','true');
    found++;
    progress();
    if (found < length) {
      clue.textContent = round[found][1];
      feedback.textContent = reduced.matches ? 'Got it! '+found+' of '+length+' found.' :
        'Got it! Speed ×'+huntSpeed().toFixed(1);
      return;
    }
    clearInterval(ticker);
    cancelAnimationFrame(frame);
    frame = null;
    const seconds = tick();
    const record = !best || seconds < best;
    if (record) {
      best = seconds;
      try { localStorage.setItem('henry-hunt-best', String(best)); } catch {}
    }
    clue.textContent = 'You found all five!';
    feedback.textContent = seconds.toFixed(1)+'s · '+(record ? 'New personal best!' : 'Personal best '+best.toFixed(1)+'s');
    start.hidden = false;
    start.querySelector('span').textContent = 'Play again';
    start.focus({preventScroll:true});
    burst(el);
  }

  function setHunt(active) {
    clearInterval(ticker);
    stage.querySelectorAll('.hunt-piece').forEach(piece => piece.remove());
    round = [];
    hero.classList.toggle('hunting',active);
    stage.classList.toggle('playing',active);
    panel.hidden = exit.hidden = !active;
    start.hidden = gravity.hidden = reset.hidden = active;
    start.querySelector('span').textContent = 'Play sticker hunt';
    stage.setAttribute('aria-hidden',String(!active));
    for (const el of tiles) {
      el.classList.remove('found');
      el.removeAttribute('aria-disabled');
      if (active) {
        el.setAttribute('role','button');
        el.tabIndex = 0;
        el.setAttribute('aria-label',el.classList.contains('sun') ? 'Smiling sun' :
          el.classList.contains('heart') ? 'Pixel heart' : el.textContent.trim());
      } else {
        for (const key of ['role','tabindex','aria-label']) el.removeAttribute(key);
      }
    }
    if (!active) {
      layout();
      start.focus({preventScroll:true});
      return;
    }
    const pool = clues.slice();
    while (round.length < length) {
      round.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    }
    found = penalty = 0;
    progress();
    clue.textContent = round[0][1];
    feedback.textContent = 'Pick the matching sticker. Misses add 2s.';
    layout();
    started = performance.now();
    tick();
    ticker = setInterval(tick,100);
    tiles[0].focus({preventScroll:true});
    hero.scrollIntoView({behavior:'instant',block:'start'});
  }

  start.addEventListener('click', () => setHunt(true));
  exit.addEventListener('click', () => setHunt(false));
  stage.addEventListener('click', e => {
    const tile = e.target.closest('.tile');
    if (tile) guess(tile);
  });
  hero.addEventListener('keydown', e => {
    if (!round.length || e.repeat) return;
    if (e.key === 'Escape') setHunt(false);
    if (e.target.matches('.tile') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      guess(e.target);
    }
  });

  function layout() {
    cancelAnimationFrame(frame);
    frame = drag = null;
    width = stage.clientWidth;
    height = stage.clientHeight;
    tiles.forEach(el => {
      el.classList.remove('grab');
      el.style.translate = '';
    });
    bodies = tiles.filter(el => el.offsetWidth).map(el => {
      const rect = el.getBoundingClientRect();
      const x = el.offsetLeft, y = el.offsetTop;
      return {el, x, y, homeX:x, homeY:y, vx:0, vy:0, w:rect.width/2, h:rect.height/2+2};
    });
    if (round.length) {
      if (found === length || reduced.matches) return;
      // Equal component speeds let elastic collisions swap directions without losing pace.
      const speed = clamp(width * .09, 40, 96) / 60;
      for (const b of bodies) {
        b.vx = speed * (Math.random() < .5 ? -.8 : .8);
        b.vy = speed * (Math.random() < .5 ? -.6 : .6);
      }
      wake();
    } else if (falling) wake();
  }

  function huntSpeed() {
    return 1 + found * .2;
  }

  function contain(b) {
    const x = clamp(b.x, b.w, width-b.w);
    const y = clamp(b.y, b.h, height-b.h);
    if (x !== b.x) b.vx *= round.length ? -1 : -.72;
    if (y !== b.y) b.vy *= round.length ? -1 : falling ? -.4 : -.72;
    b.x = x;
    b.y = y;
  }

  function collide(a, b) {
    const dx = a.w + b.w - Math.abs(a.x-b.x);
    const dy = a.h + b.h - Math.abs(a.y-b.y);
    if (dx <= 0 || dy <= 0) return;
    const axis = dx < dy ? 'x' : 'y';
    const speed = 'v' + axis;
    const sign = a[axis] < b[axis] ? -1 : 1;
    const shift = sign * Math.min(dx,dy);
    const share = a === drag ? 0 : b === drag ? 1 : .5;
    a[axis] += shift * share;
    b[axis] -= shift * (1-share);
    const relative = a[speed] - b[speed];
    if (relative * sign < 0) {
      const impulse = relative * (round.length ? 2 : falling ? 1.15 : 1.7);
      a[speed] -= impulse * share;
      b[speed] += impulse * (1-share);
    }
  }

  function step() {
    const pace = round.length ? huntSpeed() : 1;
    for (const b of bodies) {
      if (b === drag) continue;
      if (!round.length) {
        b.vx *= .965;
        b.vy = falling ? b.vy + .52 : b.vy * .965;
      }
      b.x += b.vx * pace;
      b.y += b.vy * pace;
    }
    for (let pass=0; pass<6; pass++) {
      bodies.forEach((a,i) => {
        for (let j=i+1; j<bodies.length; j++) collide(a,bodies[j]);
      });
      bodies.forEach(contain);
    }
  }

  function render() {
    for (const b of bodies) {
      b.el.style.translate = (b.x-b.homeX)+'px '+(b.y-b.homeY)+'px';
    }
  }

  // Fixed time steps keep throws consistent across display refresh rates.
  function animate(now) {
    elapsed += Math.min(60, now-previous);
    previous = now;
    while (elapsed >= 1000/60) {
      step();
      remaining--;
      elapsed -= 1000/60;
    }
    render();
    frame = remaining > 0 ? requestAnimationFrame(animate) : null;
  }

  function wake() {
    if (reduced.matches) {
      for (let i=0; i<200; i++) step();
      render();
      return;
    }
    remaining = round.length ? Infinity : 200;
    if (frame) return;
    previous = performance.now();
    elapsed = 0;
    frame = requestAnimationFrame(animate);
  }

  function play() {
    stage.classList.add('playing');
  }

  stage.addEventListener('pointerdown', e => {
    if (round.length) {
      // Keep the original target even if it moves between press and release.
      const tile = e.target.closest('.tile');
      if (tile && e.button === 0) tile.setPointerCapture(e.pointerId);
      return;
    }
    const b = bodies.find(item => item.el.contains(e.target));
    if (!b || drag || e.button !== 0) return;
    play();
    drag = b;
    b.distance = 0;
    b.pointer = e.pointerId;
    b.el.setPointerCapture(e.pointerId);
    b.el.classList.add('grab');
    b.lastX = e.clientX;
    b.lastY = e.clientY;
    b.time = e.timeStamp;
    b.vx = b.vy = 0;
  });

  stage.addEventListener('pointermove', e => {
    const b = drag;
    if (!b || e.pointerId !== b.pointer) return;
    const dt = Math.max(8, e.timeStamp-b.time);
    const dx = e.clientX-b.lastX, dy = e.clientY-b.lastY;
    b.distance += Math.hypot(dx, dy);
    b.vx = clamp(dx*16/dt,-24,24);
    b.vy = clamp(dy*16/dt,-24,24);
    b.x += dx;
    b.y += dy;
    b.time = e.timeStamp;
    b.lastX = e.clientX;
    b.lastY = e.clientY;
    contain(b);
    render();
  });

  function release(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (e.type === 'pointerup' && drag.distance < 5) {
      drag.vx = (drag.x < width/2 ? 1 : -1) * width * .018;
      drag.vy = falling ? -16 : (drag.y < height/2 ? 8 : -8);
    } else if (reduced.matches || e.type !== 'pointerup' || e.timeStamp-drag.time > 80) {
      drag.vx = drag.vy = 0;
    }
    drag.el.classList.remove('grab');
    drag = null;
    wake();
  }
  stage.addEventListener('pointerup', release);
  stage.addEventListener('lostpointercapture', release);

  function shuffle() {
    play();
    for (const b of bodies) {
      if (b === drag) continue;
      b.vx = (Math.random()-.5)*width*.045;
      b.vy = falling ? -12-Math.random()*10 : (Math.random()-.5)*height*.07;
    }
    wake();
  }

  gravity.addEventListener('click', () => {
    falling = !falling;
    gravity.setAttribute('aria-pressed', String(falling));
    play();
    if (falling && !round.length) wake();
    else shuffle();
  });
  reset.addEventListener('click', shuffle);
  layout();
  reduced.addEventListener('change', () => {
    if (round.length && found < length) layout();
  });
  new ResizeObserver(() => {
    if (round.length && found === length && width === stage.clientWidth) return;
    layout();
  }).observe(stage);
  document.fonts.ready.then(layout);
})();
