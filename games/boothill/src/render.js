import { WIDTH, HEIGHT } from './game.js';

const palette = [
  { coat: '#dd7750', trim: '#ffbd75', shade: '#784130' },
  { coat: '#7eab89', trim: '#d1df9b', shade: '#426958' },
];

function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function ridge(ctx, points, color, base) {
  for (let i = 1; i < points.length; i++) {
    const [fromX, fromY] = points[i - 1];
    const [toX, toY] = points[i];
    for (let x = fromX; x < toX; x += 2) {
      const y = Math.round((fromY + (toY - fromY) * (x - fromX) / (toX - fromX)) / 2) * 2;
      rect(ctx, color, x, y, 2, base - y);
    }
  }
}

export function background(ctx) {
  const rand = random(428);
  const sky = ['#32263b', '#483043', '#66394a', '#8e4b53', '#b55c55', '#cd765c', '#df9468', '#efad77'];
  sky.forEach((shade, i) => rect(ctx, shade, 0, i * 8, WIDTH, 8));
  for (let y = 4; y <= 56; y += 2) {
    const radius = Math.round(Math.sqrt(Math.max(0, 26 ** 2 - (y - 30) ** 2)) / 2) * 2;
    rect(ctx, y < 38 ? '#ffd995' : '#f4b873', 224 - radius, y, radius * 2, 2);
  }
  for (let i = 0; i < 37; i++) {
    const x = Math.floor(rand() * WIDTH);
    const y = Math.floor(rand() * 49);
    if (Math.abs(x - 224) > 28) rect(ctx, i % 4 === 0 ? '#ebb486' : '#a05a59', x, y, 1 + (i % 5 === 0), 1);
  }
  ridge(ctx, [[0,48],[17,38],[36,38],[53,30],[74,30],[90,47],[111,47],[134,36],[151,36],[168,51],[189,51],[207,41],[243,41],[260,25],[289,25],[306,41],[320,43]], '#7a4547', 65);
  ridge(ctx, [[0,48],[21,52],[33,49],[61,49],[75,55],[94,54],[107,59],[134,54],[162,54],[178,60],[197,56],[246,56],[257,51],[283,52],[302,43],[320,43]], '#57373a', 66);
  rect(ctx, '#3e2a2d', 0, 60, WIDTH, 6);
  rect(ctx, '#a66b4e', 0, 65, WIDTH, HEIGHT - 65);
  rect(ctx, '#b17553', 0, 81, WIDTH, HEIGHT - 81);
  rect(ctx, '#bc8258', 0, 111, WIDTH, HEIGHT - 111);
  rect(ctx, '#c98d5f', 0, 131, WIDTH, HEIGHT - 131);
  rect(ctx, '#9b654c', 151, 65, 17, 79);
  for (let i = 0; i < 350; i++) {
    const x = Math.floor(rand() * WIDTH);
    const y = 66 + Math.floor(rand() * 78);
    rect(ctx, ['#9f664f','#ce9364','#ad754f','#b77b56'][i % 4], x, y, Math.floor(rand() * 5) + 1, 1);
  }
  for (const x of [24, 60, 92, 270, 294]) {
    rect(ctx, '#37282c', x, 52, 18, 13);
    rect(ctx, '#573439', x + 3, 46, 12, 10);
    rect(ctx, '#7e4b43', x + 2, 54, 14, 1);
    rect(ctx, '#d38f62', x + 4, 56, 2, 3);
    rect(ctx, '#1f1a22', x + 10, 58, 4, 7);
  }
  rect(ctx, '#513a37', 0, 142, WIDTH, 2);
}

function scenery(ctx, box) {
  const { x, y, type, hp } = box;
  if (!hp) {
    rect(ctx, '#966049', x - 5, y, 10, 2);
    rect(ctx, '#71483c', x - 3, y - 1, 3, 2);
    return;
  }
  if (type === 'wagon') {
    rect(ctx, '#895440', x - 10, y + 8, 21, 4);
    rect(ctx, '#512f2b', x - 8, y - 8, 16, 15);
    rect(ctx, hp > 1 ? '#ad724e' : '#815039', x - 7, y - 7, 14, 10);
    rect(ctx, '#e3a265', x - 6, y - 7, 12, 2);
    rect(ctx, '#704432', x - 6, y - 2, 12, 1);
    rect(ctx, '#704432', x - 6, y + 2, 12, 1);
    for (const wheel of [-7, 5]) {
      rect(ctx, '#36262a', x + wheel - 1, y + 4, 5, 6);
      rect(ctx, '#bd9162', x + wheel, y + 5, 3, 4);
      rect(ctx, '#5e3c32', x + wheel + 1, y + 6, 1, 2);
    }
  } else if (type === 'cactus') {
    rect(ctx, '#8d604d', x - 6, y + 5, 12, 3);
    rect(ctx, '#43533e', x - 2, y - 10, 4, 17);
    rect(ctx, '#879455', x - 1, y - 9, 1, 15);
    rect(ctx, '#5a7046', x - 6, y - 6, 3, 7);
    rect(ctx, '#5a7046', x - 5, y - 1, 9, 2);
    if (hp === 2) rect(ctx, '#5a7046', x + 4, y - 8, 2, 8);
  } else {
    rect(ctx, '#70432f', x - 7, y - 5, 14, 11);
    rect(ctx, hp === 2 ? '#d18d55' : '#9d6444', x - 6, y - 4, 12, 9);
    rect(ctx, '#e0a46b', x - 5, y - 3, 10, 1);
    rect(ctx, '#8f573b', x - 5, y + 1, 10, 1);
    rect(ctx, '#8f573b', x + 3, y - 4, 2, 9);
  }
}

function cowboy(ctx, p, own) {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const dir = p.team ? -1 : 1;
  const { coat, trim, shade } = palette[p.team];
  rect(ctx, '#84553e', x - 6, y + 6, 13, 3);
  if (!p.hp) {
    rect(ctx, shade, x - 6, y + 4, 12, 3);
    rect(ctx, coat, x - 3, y + 3, 5, 2);
    return;
  }
  if (own) {
    rect(ctx, '#fff2ba', x - 3, y - 18, 7, 2);
    rect(ctx, '#fff2ba', x - 1, y - 16, 3, 2);
  }
  rect(ctx, '#31262a', x - 4, y - 6, 8, 14);
  rect(ctx, p.hit > 0 ? '#fff4be' : coat, x - 4, y - 4, 8, 8);
  rect(ctx, shade, x - 3, y + 2, 6, 2);
  rect(ctx, '#30232a', x - 3, y + 4, 2, 4);
  rect(ctx, '#30232a', x + 2, y + 4, 2, 4);
  rect(ctx, '#d79c6e', x - 2, y - 8, 5, 5);
  rect(ctx, '#30232a', x - 5, y - 9, 11, 2);
  rect(ctx, shade, x - 3, y - 12, 7, 3);
  rect(ctx, trim, x - 3, y - 10, 7, 1);
  rect(ctx, '#392b2d', x + dir * 4 - 2, y, 5, 2);
  if (p.shot > 0) {
    rect(ctx, '#fff4bf', x + dir * 8 - 2, y - 1, 4, 3);
    rect(ctx, '#ffae67', x + dir * 10, y, 2, 1);
  }
  if (p.hp === 1) rect(ctx, '#ffdeaa', x - 2, y + 10, 5, 1);
}

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const landscape = document.createElement('canvas');
  landscape.width = WIDTH;
  landscape.height = HEIGHT;
  background(landscape.getContext('2d'));
  return (game, you, recent = []) => {
    ctx.drawImage(landscape, 0, 0);
    if (!game) return;
    const actors = [
      ...game.cover.map(box => ({ y: box.y, draw: () => scenery(ctx, box) })),
      ...game.players.map(p => ({ y: p.y, draw: () => cowboy(ctx, p, p.id === you) })),
    ];
    actors.sort((a, b) => a.y - b.y).forEach(actor => actor.draw());
    for (const b of game.bullets) {
      rect(ctx, '#d48751', b.x - 3 * b.direction, b.y, 3, 1);
      rect(ctx, '#fff4bc', b.x, b.y, 3, 1);
    }
    for (const spark of recent) {
      const t = (performance.now() - spark.at) / 260;
      for (let i = 0; i < 5; i++) {
        rect(ctx, i % 2 ? '#f9d38d' : '#74432f', spark.x + (i - 2) * t * 13, spark.y - t * (3 + i % 3 * 5), 2, 2);
      }
    }
  };
}
