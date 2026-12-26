/* A/B comparison: VexFlow 5.12.0 (A) vs current hand-written SVG (B). */
(function () {
  'use strict';

  var CASES = [
    {
      id: 'cega',
      title: 'C E G A',
      sub: 'C6 · C/E/G 主列同列，A 与 G 构成二度',
      notes: [
        { midi: 60, name: 'C', key: 'c/4' },
        { midi: 64, name: 'E', key: 'e/4' },
        { midi: 67, name: 'G', key: 'g/4' },
        { midi: 69, name: 'A', key: 'a/4' }
      ]
    },
    {
      id: 'cde',
      title: 'C D E',
      sub: '连续二度 · C/E 主列，D 偏旁',
      notes: [
        { midi: 60, name: 'C', key: 'c/4' },
        { midi: 62, name: 'D', key: 'd/4' },
        { midi: 64, name: 'E', key: 'e/4' }
      ]
    },
    {
      id: 'bb7s9',
      title: 'Bb7#9',
      sub: '跨谱表 · Bb3 低音谱表 + D4 F4 Ab4 C#5 高音谱表（含 b/# 临时升降号）',
      notes: [
        { midi: 58, name: 'Bb', key: 'b/3' },
        { midi: 62, name: 'D', key: 'd/4' },
        { midi: 65, name: 'F', key: 'f/4' },
        { midi: 68, name: 'Ab', key: 'a/4' },
        { midi: 73, name: 'C#', key: 'c/5' }
      ]
    }
  ];

  function accOfName(name) {
    var acc = 0;
    for (var i = 1; i < name.length; i++) acc += name.charAt(i) === '#' ? 1 : -1;
    return acc;
  }

  function drawVexChord(ctx, stave, notes, clef, width, caseId) {
    if (!notes.length) return;
    var VF = window.VexFlow;
    var keys = notes.map(function (n) { return n.key; });
    var note = new VF.StaveNote({ keys: keys, duration: 'q', clef: clef, autoStem: true });
    notes.forEach(function (n, i) {
      var acc = accOfName(n.name);
      if (acc !== 0) {
        var type = acc === 1 ? '#' : acc === -1 ? 'b' : acc === 2 ? '##' : 'bb';
        note.addModifier(new VF.Accidental(type), i);
      }
    });
    var voice = new VF.Voice({ num_beats: 4, beat_value: 4 });
    if (VF.Voice.Mode && VF.Voice.Mode.SOFT) voice.setMode(VF.Voice.Mode.SOFT);
    // ghost notes before/after the chord so VexFlow places it around the middle of the stave
    var lead = new VF.GhostNote({ duration: 'h' });
    var tail = new VF.GhostNote({ duration: 'q' });
    voice.addTickables([lead, note, tail]);
    new VF.Formatter().joinVoices([voice]).format([voice], width);
    voice.draw(ctx, stave);
    try {
      var dbg = window.__vexDebug = window.__vexDebug || [];
      var heads = typeof note.noteHeads === 'function' ? note.noteHeads() : (note.noteHeads || note._noteHeads || []);
      dbg.push({
        caseId: caseId,
        clef: clef,
        stemDir: note.getStemDirection ? note.getStemDirection() : null,
        stemX: note.getStemX ? note.getStemX() : null,
        heads: heads.map(function (h) {
          return {
            x: h.getAbsoluteX ? h.getAbsoluteX() : h.x,
            line: h.line,
            displaced: h.displaced
          };
        })
      });
    } catch (e) { /* diagnostics only */ }
  }

  function renderVexflow(holder, notes, id) {
    holder.innerHTML = '';
    var VF = window.VexFlow;
    if (!VF) throw new Error('VexFlow 未加载');
    var W = 470, H = 256;
    var renderer = new VF.Renderer(holder, VF.Renderer.Backends.SVG);
    renderer.resize(W, H);
    var ctx = renderer.getContext();
    ctx.setFillStyle('#000000');
    ctx.setStrokeStyle('#000000');

    var treble = new VF.Stave(10, 22, W - 20);
    treble.addClef('treble');
    var bass = new VF.Stave(10, 138, W - 20);
    bass.addClef('bass');
    treble.setContext(ctx).draw();
    bass.setContext(ctx).draw();

    var brace = new VF.StaveConnector(treble, bass);
    brace.setType(VF.StaveConnector.type.BRACE);
    brace.setContext(ctx).draw();
    var lineLeft = new VF.StaveConnector(treble, bass);
    lineLeft.setType(VF.StaveConnector.type.SINGLE_LEFT);
    lineLeft.setContext(ctx).draw();
    var lineRight = new VF.StaveConnector(treble, bass);
    lineRight.setType(VF.StaveConnector.type.SINGLE_RIGHT);
    lineRight.setContext(ctx).draw();

    var trebleNotes = notes.filter(function (n) { return n.midi >= 60; });
    var bassNotes = notes.filter(function (n) { return n.midi < 60; });
    drawVexChord(ctx, treble, trebleNotes, 'treble', W - 140, id);
    drawVexChord(ctx, bass, bassNotes, 'bass', W - 140, id);

    var svg = holder.querySelector('svg');
    if (svg) {
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.setAttribute('data-testid', 'vf-svg-' + id);
      svg.classList.add('vf-svg');
    }
    // make VexFlow's fixed-size SVG responsive inside the comparison panel
    holder.style.width = '100%';
    holder.style.maxWidth = '100%';
    if (svg) {
      svg.style.width = '100%';
      svg.style.height = 'auto';
      svg.style.maxWidth = '100%';
      svg.style.display = 'block';
    }
    Array.prototype.forEach.call(holder.children, function (child) {
      if (child !== svg) {
        child.style.width = '100%';
        child.style.maxWidth = '100%';
      }
    });
  }

  function renderAll() {
    var root = document.getElementById('cases');
    root.innerHTML = '';
    CASES.forEach(function (c, idx) {
      var card = document.createElement('section');
      card.className = 'case-card';
      card.dataset.case = c.id;

      var head = document.createElement('div');
      head.className = 'case-head';
      head.innerHTML = '<span class="case-title">' + c.title + '</span><span class="case-sub">' + c.sub + '</span>';

      var grid = document.createElement('div');
      grid.className = 'compare-grid';

      var panelA = document.createElement('div');
      panelA.className = 'panel panel-a';
      panelA.innerHTML = '<div class="panel-head"><span class="tag">方案 A</span><span>VexFlow 5.12.0</span></div><div class="vex-score" data-testid="vf-holder-' + c.id + '"></div>';

      var panelB = document.createElement('div');
      panelB.className = 'panel panel-b';
      panelB.innerHTML = '<div class="panel-head"><span class="tag">方案 B</span><span>手写 SVG（当前方案）</span></div><svg class="hand-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 204" preserveAspectRatio="xMidYMid meet" data-testid="hand-svg-' + c.id + '"></svg>';

      grid.appendChild(panelA);
      grid.appendChild(panelB);
      card.appendChild(head);
      card.appendChild(grid);
      root.appendChild(card);

      var vfHolder = panelA.querySelector('.vex-score');
      try {
        renderVexflow(vfHolder, c.notes, c.id);
      } catch (e) {
        console.error('VexFlow render failed', c.id, e);
        panelA.appendChild(Object.assign(document.createElement('div'), { className: 'err', textContent: 'VexFlow 渲染失败：' + (e && e.message ? e.message : e) }));
      }
      try {
        window.HandStaff.render(panelB.querySelector('svg'), c.notes);
      } catch (e) {
        console.error('Hand render failed', c.id, e);
        panelB.appendChild(Object.assign(document.createElement('div'), { className: 'err', textContent: '手写渲染失败：' + (e && e.message ? e.message : e) }));
      }
    });
    window.__compareDone = true;
  }

  window.CompareData = CASES;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderAll);
  else renderAll();
})();
