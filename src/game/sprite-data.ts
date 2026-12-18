/**
 * Hand-authored pixel-art frames. Palettes are supplied in art.ts so the same
 * body art can serve the two heroes and several enemy factions.
 *
 * Coordinates: 16x24 for standing/running/jumping frames, 24x10 for prone.
 */

export const CHARACTER_UPPER = [
  '................',
  '......kkkkkk....',
  '.....kaaaaaak...',
  '....kaaaaaaaak..',
  '....kaaasssssk..',
  '....kaassKsssk..',
  '....kaassssssk..',
  '.....kasssssk...',
  '......kssssk....',
  '....kkwwwwkk....',
  '...kwwwwwwwwk...',
  '...kwccwwwcwk...',
  '...kwwwwwwwwk...',
  '...kwwwwwwwwk...',
  '....kwwwwwwk....',
  '....kkppppkk....',
];

export const LOWER_IDLE = [
  '....kppppppk....',
  '....kppppppk....',
  '...kpppkkpppk...',
  '...kppk..kppk...',
  '...kppk..kppk...',
  '...kppk..kppk...',
  '..koook..koook..',
  '..kkkkk..kkkkk..',
];

export const LOWER_RUN_A = [
  '....kppppppk....',
  '...kpppppppk....',
  '...kpppppppk....',
  '..kpppk..kppk...',
  '..kppk....kppk..',
  '.kppk......kppk.',
  '.kook......kook.',
  '.kkkk......kkkk.',
];

export const LOWER_RUN_B = [
  '....kppppppk....',
  '....kppppppk....',
  '...kpppkkpppk...',
  '...kppk..kppk...',
  '...kppk..kppk...',
  '...kppk..kppk...',
  '..koook..koook..',
  '..kkkkk..kkkkk..',
];

export const LOWER_RUN_C = [
  '....kppppppk....',
  '...kpppppppk....',
  '...kpppppppk....',
  '...kppk..kpppk..',
  '...kppk...kppk..',
  '..kppk.....kppk.',
  '..kook.....kook.',
  '..kkkk.....kkkk.',
];

export const LOWER_JUMP = [
  '....kppppppk....',
  '...kpppppppk....',
  '...kpppkkppk....',
  '..kppk...kppk...',
  '..kook...kook...',
  '..kkk.....kkk...',
  '................',
  '................',
];

export const PRONE_FRAME = [
  '........................',
  '..................kkkkkk',
  '.................kaaaaak',
  '................kaasssk.',
  '..kkkkkkkkkkkkkkaassssk.',
  '.kpppppppppppwwwwkssKsk.',
  '.kpppppppppppwwwwssssk..',
  '.kpppppppppppwwwwkssk...',
  '.koooooooooookkk........',
  '.kkkkkkkkkkkkk..........',
];

export const GUN_FRAME = [
  '...hhhhhhhhhh.',
  '..hggggggggggg',
  '..kggggggggggg',
  '...kgggkkkkkk.',
  '...kkkgk......',
  '.....kk.......',
];

export const HEART_FRAME = [
  '.kk.kk.',
  'krrkrrk',
  'krrrrrk',
  'krrrrrk',
  '.krrrk.',
  '..krk..',
  '...k...',
];

export const CHARACTER_FRAMES = {
  upper: CHARACTER_UPPER,
  lower: {
    idle: LOWER_IDLE,
    run: [LOWER_RUN_A, LOWER_RUN_B, LOWER_RUN_C, LOWER_RUN_B],
    jump: LOWER_JUMP,
  },
  prone: PRONE_FRAME,
  gun: GUN_FRAME,
};
