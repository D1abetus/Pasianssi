// Browser version only: fit the phone in the window, and turn it with a button beside it.
(function () {
  const root = document.documentElement, turn = document.createElement('button');
  turn.id = 'turn';
  turn.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="13" rx="1.500"/><path d="M14 13h5a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H9M15 3a5 5 0 0 1 5 5m-2-2l2 2 2-2"/></svg>';
  root.append(turn); // outside <body>, which is the phone

  function fit() {
    const on = root.classList.contains('turned'), w = on ? 892 : 412, h = on ? 412 : 892;
    // Leave room for the button: beside an upright phone, under a turned one.
    const s = Math.min(1, (innerWidth - 40 - (on ? 0 : 168)) / w, (innerHeight - 40 - (on ? 136 : 0)) / h);
    root.style.setProperty('--fit', s);
    root.style.setProperty('--dx', on ? '0px' : w * s / 2 + 62 + 'px');
    root.style.setProperty('--dy', on ? h * s / 2 + 52 + 'px' : '0px');
  }
  turn.addEventListener('click', () => { root.classList.toggle('turned'); fit(); });
  addEventListener('resize', fit);
  fit();
})();
