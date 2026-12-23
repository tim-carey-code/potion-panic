import type Phaser from 'phaser';

// Placeholder sprites as pixel rows, in the plan's palette.
const COLORS: Record<string, string> = {
  k: '#201B38', p: '#7746B8', c: '#FFF0CF', g: '#8CE84D', y: '#FFD84A', o: '#FF6942', d: '#4f9a35',
};

const APPRENTICE = [
  '.....kk.....',
  '....kppk....',
  '...kppppk...',
  '...kpyppk...',
  '.kkppppppkk.',
  'kppppppppppk',
  '.kkkkkkkkkk.',
  '..kcccccck..',
  '..kckcckck..',
  '..kcccccck..',
  '.gkppppppky.',
  'gggkppppkyyy',
  '.gkppppppky.',
  '...kk..kk...',
];

const GLOOP = [
  '....kkkk....',
  '..kkggggkk..',
  '.kggccggggk.',
  '.kgcggggggk.',
  'kggkkggkkggk',
  'kggkcggkcggk',
  'kggggggggggk',
  'kdggggggggdk',
  'kdddggggdddk',
  '.kkkkkkkkkk.',
];

const FLEA = [
  '...kkkkkk...',
  '..kccccckk..',
  '..kcccccck..',
  '..kkkkkkkk..',
  '.kooooooook.',
  '.kockookcok.',
  '.kokkookkok.',
  '.kooooooook.',
  '..kkkkkkkk..',
  '.kk.k..k.kk.',
  'k..k....k..k',
];

const SPITTER = [
  '...k....k...',
  '..kpk..kpk..',
  '..kppkkppk..',
  '.kppppppppk.',
  '.kpckppkcpk.',
  '.kpkkppkkpk.',
  'kpppkkkkpppk',
  'kpppkcckpppk',
  'kpppkkkkpppk',
  '.kppppppppk.',
  '..kkkkkkkk..',
];

const CRAB = [
  '....kkkkkk....',
  '..kkccccockk..',
  '.kcccooccccok.',
  '.kcoccccccock.',
  'kccccoccocccck',
  'kocccccccccock',
  'kkkkkkkkkkkkkk',
  '.kpppkppkpppk.',
  'kppkckppkckppk',
  'kpkkkkppkkkkpk',
  '.k.kpppppppk..',
  '..k.k.kk.k.k..',
];

/** The same crab with its shell broken open. */
const CRACKED = [
  '..............',
  '....k....k....',
  '..kkck..kckk..',
  '.kcock..kcock.',
  'kccock.kkccock',
  'kkkkkkkkkkkkkk',
  'kppppppppppppk',
  '.kpppkppkpppk.',
  'kppkckppkckppk',
  'kpkkkkppkkkkpk',
  '.k.kpppppppk..',
  '..k.k.kk.k.k..',
];

export function makeTextures(scene: Phaser.Scene) {
  for (const [key, rows] of Object.entries({ apprentice: APPRENTICE, gloop: GLOOP, flea: FLEA, spitter: SPITTER, crab: CRAB, cracked: CRACKED })) {
    const texture = scene.textures.createCanvas(key, rows[0].length, rows.length)!;
    const context = texture.getContext();
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '.') return;
      context.fillStyle = COLORS[ch];
      context.fillRect(x, y, 1, 1);
    }));
    texture.refresh();
  }
}
