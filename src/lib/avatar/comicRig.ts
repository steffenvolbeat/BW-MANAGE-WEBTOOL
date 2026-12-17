/** Source registration for the illustrated head and three-column body atlas. */
export interface SpriteRect { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
export interface ArmRegistration {
  upper: SpriteRect;
  forearm: SpriteRect;
  hand: SpriteRect;
  shoulder: Point;
  elbow: Point;
  wrist: Point;
  attachment: Point;
}

export const COMIC_RIG = {
  width: 1420, height: 1510,
  originOffset: 60,
  torso: { x: 300, y: 190, width: 655, height: 815 },
  torsoPosition: { x: 394, y: 650 },
  torsoScale: 0.78,
  torsoPivot: { x: 650, y: 1050 },
  headPosition: { x: 650, y: 677 },
  headPivot: { x: 635, y: 1070 },
  headScale: 0.54,
  armScale: 0.68,
  left: {
    upper: { x: 65, y: 50, width: 195, height: 580 },
    forearm: { x: 60, y: 510, width: 200, height: 510 },
    hand: { x: 15, y: 960, width: 235, height: 285 },
    shoulder: { x: 165, y: 150 }, elbow: { x: 159, y: 570 }, wrist: { x: 135, y: 995 },
    attachment: { x: 440, y: 716 },
  },
  right: {
    upper: { x: 995, y: 50, width: 200, height: 580 },
    forearm: { x: 1005, y: 510, width: 205, height: 510 },
    hand: { x: 1035, y: 960, width: 210, height: 285 },
    shoulder: { x: 1095, y: 150 }, elbow: { x: 1095, y: 570 }, wrist: { x: 1119, y: 995 },
    attachment: { x: 865, y: 716 },
  },
} satisfies {
  width: number; height: number; originOffset: number; torso: SpriteRect; torsoPosition: Point;
  torsoScale: number; torsoPivot: Point; headPosition: Point; headPivot: Point;
  headScale: number; armScale: number; left: ArmRegistration; right: ArmRegistration;
};
