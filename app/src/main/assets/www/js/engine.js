// محرك الألغاز البصرية الأيزومترك (المرايا، الموشورات، البوابات، والمرشحات)
window.OpticsEngine = (function () {
  const DIRS = [
    { dr: -1, dc: 0 }, // 0: Up
    { dr: 0, dc: 1 },  // 1: Right
    { dr: 1, dc: 0 },  // 2: Down
    { dr: 0, dc: -1 }  // 3: Left
  ];

  // انعكاس المرآة: rot=0 (/), rot=1 (\)
  function reflect(dir, rot) {
    if (rot === 0) {
      return [1, 0, 3, 2][dir];
    } else {
      return [3, 2, 1, 0][dir];
    }
  }

  function traceBeams(level, items) {
    const N = level.size;
    const map = {};
    const portals = {};
    const targetsHit = new Set();

    items.forEach((it, idx) => {
      map[`${it.r},${it.c}`] = { ...it, idx };
      if (it.type === 'portal') {
        if (!portals[it.id]) portals[it.id] = [];
        portals[it.id].push(it);
      }
    });

    const segments = [];
    const visited = new Set();
    const queue = [];

    items.forEach((it) => {
      if (it.type === 'emitter') {
        queue.push({ r: it.r, c: it.c, dir: it.dir, color: it.color || 'cyan' });
      }
    });

    let steps = 0;
    while (queue.length > 0 && steps < 400) {
      steps++;
      const ray = queue.shift();
      const key = `${ray.r},${ray.c},${ray.dir},${ray.color}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const d = DIRS[ray.dir];
      const nr = ray.r + d.dr;
      const nc = ray.c + d.dc;

      if (nr < 0 || nr >= N || nc < 0 || nc >= N) {
        segments.push({ r1: ray.r, c1: ray.c, r2: ray.r + d.dr * 0.45, c2: ray.c + d.dc * 0.45, color: ray.color });
        continue;
      }

      segments.push({ r1: ray.r, c1: ray.c, r2: nr, c2: nc, color: ray.color });
      const cell = map[`${nr},${nc}`];

      if (!cell) {
        queue.push({ r: nr, c: nc, dir: ray.dir, color: ray.color });
        continue;
      }

      if (cell.type === 'wall' || cell.type === 'emitter') {
        continue;
      }

      if (cell.type === 'target') {
        if (!cell.color || cell.color === ray.color) {
          targetsHit.add(`${nr},${nc}`);
        }
        continue;
      }

      if (cell.type === 'mirror') {
        const ndir = reflect(ray.dir, cell.rot % 2);
        queue.push({ r: nr, c: nc, dir: ndir, color: ray.color });
        continue;
      }

      if (cell.type === 'splitter') {
        const ndir = reflect(ray.dir, cell.rot % 2);
        queue.push({ r: nr, c: nc, dir: ndir, color: ray.color });
        queue.push({ r: nr, c: nc, dir: ray.dir, color: ray.color });
        continue;
      }

      if (cell.type === 'filter') {
        queue.push({ r: nr, c: nc, dir: ray.dir, color: cell.color });
        continue;
      }

      if (cell.type === 'portal') {
        const pair = (portals[cell.id] || []).find((p) => p.r !== nr || p.c !== nc);
        if (pair) {
          queue.push({ r: pair.r, c: pair.c, dir: ray.dir, color: ray.color });
        }
        continue;
      }
    }

    const totalTargets = items.filter((i) => i.type === 'target').length;
    return {
      segments,
      targetsHit,
      solved: totalTargets > 0 && targetsHit.size === totalTargets
    };
  }

  function createRenderer(canvas, level, onMove, onSolved) {
    const ctx = canvas.getContext('2d');
    let items = level.items.map((it) => ({ ...it }));
    let solvedTriggered = false;
    let cellCenters = [];

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function isoProject(r, c, N, w, h) {
      const tileW = (w * 0.84) / N;
      const tileH = tileW * 0.56;
      const originX = w / 2;
      const originY = h / 2 - (N - 1) * tileH * 0.5 + 8;
      const x = originX + (c - r) * (tileW / 2);
      const y = originY + (c + r) * (tileH / 2);
      return { x, y, tileW, tileH };
    }

    function drawTile(x, y, tw, th, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(x, y - th / 2);
      ctx.lineTo(x + tw / 2, y);
      ctx.lineTo(x, y + th / 2);
      ctx.lineTo(x - tw / 2, y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    function draw() {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const N = level.size;

      ctx.clearRect(0, 0, w, h);
      cellCenters = [];

      // رسم الشبكة الأيزومترك
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const p = isoProject(r, c, N, w, h);
          cellCenters.push({ r, c, x: p.x, y: p.y, tw: p.tileW, th: p.tileH });
          drawTile(p.x, p.y, p.tileW * 0.94, p.tileH * 0.94, 'rgba(17, 32, 64, 0.72)', 'rgba(56, 189, 248, 0.22)');
        }
      }

      // تتبع الأشعة
      const trace = traceBeams(level, items);

      // رسم الأشعة المتوهجة
      trace.segments.forEach((seg) => {
        const p1 = isoProject(seg.r1, seg.c1, N, w, h);
        const p2 = isoProject(seg.r2, seg.c2, N, w, h);
        const beamCol = seg.color === 'gold' ? '#fbbf24' : '#22d3ee';
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = beamCol;
        ctx.lineWidth = 4;
        ctx.shadowColor = beamCol;
        ctx.shadowBlur = 14;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      });

      // رسم العناصر فوق البلاط
      items.forEach((it) => {
        const p = isoProject(it.r, it.c, N, w, h);
        const rad = p.tileW * 0.24;

        if (it.type === 'wall') {
          drawTile(p.x, p.y - 6, p.tileW * 0.65, p.tileH * 0.65, '#1e293b', '#475569');
        } else if (it.type === 'emitter') {
          const col = it.color === 'gold' ? '#f59e0b' : '#06b6d4';
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 0.9, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 12;
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px Cairo';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✦', p.x, p.y);
          ctx.restore();
        } else if (it.type === 'target') {
          const isHit = trace.targetsHit.has(`${it.r},${it.c}`);
          const col = it.color === 'gold' ? '#fbbf24' : '#2dd4bf';
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.fillStyle = isHit ? col : 'rgba(15, 23, 42, 0.9)';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = col;
          if (isHit) {
            ctx.shadowColor = col;
            ctx.shadowBlur = 18;
          }
          ctx.stroke();
          ctx.fillStyle = isHit ? '#060b18' : col;
          ctx.font = 'bold 13px Cairo';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(isHit ? '🔓' : '🔒', p.x, p.y + 1);
          ctx.restore();
        } else if (it.type === 'mirror' || it.type === 'splitter') {
          const isSplitter = it.type === 'splitter';
          // حساب نقطتي المرآة في الفضاء الأيزومترك
          const a = it.rot % 2 === 0
            ? isoProject(it.r + 0.28, it.c - 0.28, N, w, h)
            : isoProject(it.r - 0.28, it.c - 0.28, N, w, h);
          const b = it.rot % 2 === 0
            ? isoProject(it.r - 0.28, it.c + 0.28, N, w, h)
            : isoProject(it.r + 0.28, it.c + 0.28, N, w, h);

          // قاعدة نحاسية أو بلورية
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 0.85, 0, Math.PI * 2);
          ctx.fillStyle = it.fixed ? 'rgba(30,41,59,0.9)' : 'rgba(234, 179, 8, 0.14)';
          ctx.fill();
          ctx.strokeStyle = isSplitter ? '#a855f7' : (it.fixed ? '#64748b' : '#fbbf24');
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // لوح المرآة
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = isSplitter ? '#e879f9' : '#fde68a';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.shadowColor = isSplitter ? '#d946ef' : '#fbbf24';
          ctx.shadowBlur = 10;
          ctx.stroke();
          ctx.restore();
        } else if (it.type === 'filter') {
          const col = it.color === 'gold' ? '#fbbf24' : '#22d3ee';
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.45;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.lineWidth = 2;
          ctx.strokeStyle = col;
          ctx.stroke();
          ctx.restore();
        } else if (it.type === 'portal') {
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 0.8, 0, Math.PI * 2);
          ctx.strokeStyle = it.id === 1 ? '#a855f7' : '#ec4899';
          ctx.lineWidth = 3;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.restore();
        }
      });

      if (trace.solved && !solvedTriggered) {
        solvedTriggered = true;
        setTimeout(() => onSolved(), 280);
      }
    }

    function handleTap(clientX, clientY) {
      if (solvedTriggered) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      let best = null;
      let bestDist = Infinity;
      for (const cell of cellCenters) {
        const d = Math.hypot(x - cell.x, y - cell.y);
        if (d < cell.tw * 0.48 && d < bestDist) {
          bestDist = d;
          best = cell;
        }
      }
      if (!best) return;

      const targetItem = items.find((it) => it.r === best.r && it.c === best.c && (it.type === 'mirror' || it.type === 'splitter') && !it.fixed);
      if (targetItem) {
        targetItem.rot = (targetItem.rot + 1) % 2;
        window.GameAudio.rotate();
        onMove();
        draw();
      }
    }

    const clickListener = (e) => handleTap(e.clientX, e.clientY);
    canvas.addEventListener('click', clickListener);
    window.addEventListener('resize', resize);
    resize();

    return {
      destroy: () => {
        canvas.removeEventListener('click', clickListener);
        window.removeEventListener('resize', resize);
      },
      reset: () => {
        items = level.items.map((it) => ({ ...it }));
        solvedTriggered = false;
        draw();
      }
    };
  }

  return { createRenderer, traceBeams };
})();
