/*
 * Staff renderer B: snapshot of the current hand-written SVG implementation
 * (Chord Namer index.html v1.4.x, "main column + displaced seconds + shared stem").
 * Kept standalone here only for the A/B comparison prototype.
 */
(function (global) {
  'use strict';

  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var GEO = { trebleBase: 76, bassBase: 168, stepPx: 5, noteX: 204, lineX1: 8, lineX2: 292 };

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function parseSpelledName(name) {
    var s = String(name || '').trim().replace(/-?\d+$/, '');
    var m = /^([A-G])(##|bb|#|b)?$/.exec(s);
    if (!m) return null;
    var acc = 0;
    var a = m[2] || '';
    for (var i = 0; i < a.length; i++) acc += a.charAt(i) === '#' ? 1 : -1;
    return { letter: m[1], letterIdx: LETTERS.indexOf(m[1]), acc: acc };
  }

  function staffPosition(midi, spelling) {
    midi = Math.round(Number(midi));
    var pc = ((midi % 12) + 12) % 12;
    var sp = parseSpelledName(spelling);
    if (sp) {
      var naturalPc = LETTER_PC[sp.letterIdx];
      if ((((naturalPc + sp.acc) % 12) + 12) % 12 !== pc) sp = null;
    }
    if (!sp) sp = { letter: 'C', letterIdx: 0, acc: 0 };
    var octave = Math.floor((midi - sp.acc) / 12) - 1;
    var diatonic = octave * 7 + sp.letterIdx;
    var clef = midi >= 60 ? 'treble' : 'bass';
    var ref = clef === 'treble' ? (4 * 7 + 2) : (2 * 7 + 4);
    var step = diatonic - ref;
    var ledgerSteps = [];
    if (step < 0) for (var s = -2; s >= step; s -= 2) ledgerSteps.push(s);
    else if (step > 8) for (var s2 = 10; s2 <= step; s2 += 2) ledgerSteps.push(s2);
    return {
      midi: midi, clef: clef, letter: sp.letter, acc: sp.acc, octave: octave,
      name: sp.letter + (sp.acc > 0 ? new Array(sp.acc + 1).join('#') : sp.acc < 0 ? new Array(-sp.acc + 1).join('b') : ''),
      step: step, ledgerSteps: ledgerSteps, diatonic: diatonic
    };
  }

  function staffStemDirection(positions) {
    var list = positions || [];
    if (!list.length) return 'up';
    var maxAbs = -1, farD = 0, farTie = false, sumD = 0;
    for (var i = 0; i < list.length; i++) {
      var d = list[i].step - 4;
      sumD += d;
      var ad = Math.abs(d);
      if (ad > maxAbs) { maxAbs = ad; farD = d; farTie = false; }
      else if (ad === maxAbs && d !== farD && farD !== 0) farTie = true;
    }
    if (!farTie) {
      if (farD > 0) return 'down';
      if (farD < 0) return 'up';
    }
    return sumD > 0 ? 'down' : 'up';
  }

  function staffOffsets(positions, offsetPx) {
    var off = typeof offsetPx === 'number' && offsetPx > 0 ? offsetPx : 12;
    var list = positions || [];
    var result = list.map(function () { return 0; });
    if (!list.length) return result;
    var dir = staffStemDirection(list);
    var displaced = dir === 'up' ? off : -off;
    var order = list.map(function (p, i) { return i; });
    order.sort(function (a, b) {
      var da = list[a].diatonic, db = list[b].diatonic;
      return da !== db ? da - db : a - b;
    });
    var i = 0;
    while (i < order.length) {
      var j = i;
      while (j + 1 < order.length && list[order[j + 1]].diatonic - list[order[j]].diatonic === 1) j++;
      if (j - i + 1 >= 2) {
        for (var k = i; k <= j; k++) result[order[k]] = ((k - i) % 2 === 1) ? displaced : 0;
      }
      i = j + 1;
    }
    return result;
  }

  function accidentalNode(x, y, acc) {
    var g = svgEl('g', { 'class': 'accidental', transform: 'translate(' + x + ' ' + y + ')' });
    function addPath(d, sw) { g.appendChild(svgEl('path', { d: d, 'stroke-width': sw })); }
    if (acc === 1) {
      addPath('M -2.4 -10 L -2.4 7 M 2.4 -12 L 2.4 5', 1.3);
      addPath('M -5.4 -3 L 5.4 -6 M -5.4 3 L 5.4 0', 2.1);
    } else if (acc === -1) {
      addPath('M 0 -12 L 0 5', 1.4);
      addPath('M 0 -3 C 5.6 -4.2 5.6 1.2 0 5', 1.7);
    } else if (acc === 2) {
      addPath('M -4 -5 L 4 5 M 4 -5 L -4 5', 2.0);
    } else if (acc === -2) {
      [-3.4, 3.4].forEach(function (dx) {
        addPath('M ' + dx + ' -12 L ' + dx + ' 5', 1.3);
        addPath('M ' + dx + ' -3 C ' + (dx + 5.2) + ' -4.2 ' + (dx + 5.2) + ' 1.2 ' + dx + ' 5', 1.6);
      });
    }
    return g;
  }

  // notes: [{ midi: 60, name: 'C' }, ...] (spelled names, matching the app's chord-tone spelling)
  function render(svg, notesInput) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var geo = GEO;
    svg.setAttribute('viewBox', '0 0 300 204');

    [0, 2, 4, 6, 8].forEach(function (step) {
      var yt = geo.trebleBase - step * geo.stepPx;
      var yb = geo.bassBase - step * geo.stepPx;
      svg.appendChild(svgEl('line', { 'class': 'staff-line', x1: geo.lineX1, x2: geo.lineX2, y1: yt, y2: yt }));
      svg.appendChild(svgEl('line', { 'class': 'staff-line', x1: geo.lineX1, x2: geo.lineX2, y1: yb, y2: yb }));
    });

    var tc = svgEl('text', { 'class': 'clef', x: 10, y: 72, 'font-size': 54 });
    tc.textContent = '𝄞';
    var bc = svgEl('text', { 'class': 'clef', x: 10, y: 164, 'font-size': 54 });
    bc.textContent = '𝄢';
    svg.appendChild(tc);
    svg.appendChild(bc);

    if (!notesInput || !notesInput.length) return;
    var notes = notesInput.map(function (n) {
      var pos = staffPosition(n.midi, n.name);
      pos.isBassNote = n.midi === notesInput[0].midi;
      return pos;
    });
    var offsets = staffOffsets(notes, 12);
    var minX = geo.noteX;
    notes.forEach(function (n, i) {
      var baseY = n.clef === 'treble' ? geo.trebleBase : geo.bassBase;
      n.x = geo.noteX + offsets[i];
      n.y = baseY - n.step * geo.stepPx;
      if (n.x < minX) minX = n.x;
    });
    var accBaseX = minX - 17;

    var minY = 0, maxY = 204;
    notes.forEach(function (n) {
      if (n.y - 16 < minY) minY = n.y - 16;
      if (n.y + 16 > maxY) maxY = n.y + 16;
    });
    if (minY < 0 || maxY > 204) svg.setAttribute('viewBox', '0 ' + Math.floor(minY) + ' 300 ' + Math.ceil(maxY - minY));

    // shared stem
    var stemDir = staffStemDirection(notes);
    var stemX = stemDir === 'up' ? geo.noteX + 6.2 : geo.noteX - 6.2;
    var yMin = Math.min.apply(null, notes.map(function (n) { return n.y; }));
    var yMax = Math.max.apply(null, notes.map(function (n) { return n.y; }));
    var hasTreble = notes.some(function (n) { return n.clef === 'treble'; });
    var hasBass = notes.some(function (n) { return n.clef === 'bass'; });
    var singleStaff = !(hasTreble && hasBass);
    var middleY = (hasTreble && !hasBass) ? (geo.trebleBase - 4 * geo.stepPx) : (geo.bassBase - 4 * geo.stepPx);
    var stemY1, stemY2;
    if (stemDir === 'up') {
      var stemTop = yMin - 35;
      if (singleStaff) stemTop = Math.min(stemTop, middleY);
      stemY1 = yMax + 3; stemY2 = stemTop;
    } else {
      var stemBottom = yMax + 35;
      if (singleStaff) stemBottom = Math.max(stemBottom, middleY);
      stemY1 = yMin - 3; stemY2 = stemBottom;
    }
    svg.appendChild(svgEl('line', { 'class': 'stem', x1: stemX, x2: stemX, y1: stemY1, y2: stemY2, 'data-direction': stemDir }));

    var accPlaced = [];
    notes.forEach(function (n, idx) {
      n.ledgerSteps.forEach(function (ls) {
        var baseY = n.clef === 'treble' ? geo.trebleBase : geo.bassBase;
        var ly = baseY - ls * geo.stepPx;
        svg.appendChild(svgEl('line', { 'class': 'ledger', x1: n.x - 12, x2: n.x + 12, y1: ly, y2: ly }));
      });
      if (n.acc !== 0) {
        var ax = accBaseX, guard = 0;
        while (guard < 5 && accPlaced.some(function (p) { return Math.abs(p.y - n.y) < 13 && Math.abs(p.x - ax) < 9; })) { ax -= 10; guard++; }
        accPlaced.push({ x: ax, y: n.y });
        svg.appendChild(accidentalNode(ax, n.y, n.acc));
      }
      svg.appendChild(svgEl('ellipse', {
        'class': 'notehead' + (n.isBassNote ? ' bass-note' : ''),
        cx: n.x, cy: n.y, rx: 6.3, ry: 4.4,
        transform: 'rotate(-20 ' + n.x + ' ' + n.y + ')',
        'data-midi': n.midi, 'data-clef': n.clef, 'data-step': n.step, 'data-acc': n.acc, 'data-offset': offsets[idx]
      }));
    });
  }

  global.HandStaff = { render: render, staffPosition: staffPosition, staffOffsets: staffOffsets, staffStemDirection: staffStemDirection };
})(window);
