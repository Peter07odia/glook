import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type Point = readonly [number, number];

interface StrokePath {
  points: readonly Point[];
  width?: number;
}

interface PoseDefinition {
  head: {
    cx: number;
    cy: number;
    r?: number;
  };
  torsoPath: string;
  leftArm: StrokePath;
  rightArm: StrokePath;
  leftLeg: StrokePath;
  rightLeg: StrokePath;
}

interface PoseIconProps {
  pose: string;
  active?: boolean;
  width?: number;
  height?: number;
}

const DEFAULT_POSE = 'Standing, hands on hips';
const FIGURE_FILL = '#050505';
const TILE_FILL = '#F5EFE3';
const TILE_FILL_ACTIVE = '#EFE4D0';

const buildPath = (points: readonly Point[]) =>
  points
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');

const LimbPath: React.FC<StrokePath> = ({ points, width = 9 }) => (
  <Path
    d={buildPath(points)}
    fill="none"
    stroke={FIGURE_FILL}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={width}
  />
);

const POSE_DEFINITIONS: Record<string, PoseDefinition> = {
  'Standing, hands on hips': {
    head: { cx: 50, cy: 26 },
    torsoPath: 'M40 39C44 34 56 34 60 39L56 75C54 80 46 80 44 75Z',
    leftArm: { points: [[42, 46], [35, 58], [40, 72]] },
    rightArm: { points: [[58, 46], [65, 58], [60, 72]] },
    leftLeg: { points: [[47, 75], [44, 97], [42, 117]], width: 10 },
    rightLeg: { points: [[53, 75], [56, 97], [58, 117]], width: 10 },
  },
  'Walking towards camera': {
    head: { cx: 50, cy: 26 },
    torsoPath: 'M40 39C44 34 56 34 60 39L57 74C54 80 46 80 43 74Z',
    leftArm: { points: [[42, 46], [37, 59], [35, 75]] },
    rightArm: { points: [[58, 46], [64, 60], [61, 76]] },
    leftLeg: { points: [[47, 74], [44, 95], [40, 117]], width: 10 },
    rightLeg: { points: [[53, 74], [58, 92], [55, 117]], width: 10 },
  },
  'Leaning against a wall': {
    head: { cx: 54, cy: 26 },
    torsoPath: 'M44 40C49 35 59 35 62 41L58 76C56 80 48 81 45 75Z',
    leftArm: { points: [[46, 47], [40, 61], [42, 77]] },
    rightArm: { points: [[60, 46], [68, 58], [69, 74]] },
    leftLeg: { points: [[48, 76], [45, 97], [43, 117]], width: 10 },
    rightLeg: { points: [[55, 76], [59, 96], [53, 117]], width: 10 },
  },
  'Sitting on a stool': {
    head: { cx: 50, cy: 28 },
    torsoPath: 'M41 42C45 37 55 37 59 42L56 69C53 73 47 73 44 69Z',
    leftArm: { points: [[43, 48], [40, 60], [40, 72]] },
    rightArm: { points: [[57, 48], [60, 60], [60, 72]] },
    leftLeg: { points: [[48, 70], [40, 79], [40, 97]], width: 9 },
    rightLeg: { points: [[52, 70], [61, 79], [61, 97]], width: 9 },
  },
  'Jumping in the air': {
    head: { cx: 50, cy: 25 },
    torsoPath: 'M42 40C46 35 54 35 58 40L55 71C53 76 47 76 45 71Z',
    leftArm: { points: [[44, 46], [36, 37], [32, 28]] },
    rightArm: { points: [[56, 46], [64, 37], [68, 28]] },
    leftLeg: { points: [[47, 72], [40, 92], [34, 112]], width: 10 },
    rightLeg: { points: [[53, 72], [60, 92], [66, 112]], width: 10 },
  },
  'Side profile view': {
    head: { cx: 49, cy: 26, r: 6.2 },
    torsoPath: 'M46 40C49 36 54 36 56 42L54 74C52 79 48 79 46 74Z',
    leftArm: { points: [[50, 46], [55, 60], [54, 76]], width: 8 },
    rightArm: { points: [[48, 47], [45, 60], [45, 75]], width: 8 },
    leftLeg: { points: [[49, 74], [48, 96], [47, 117]], width: 9 },
    rightLeg: { points: [[52, 74], [55, 96], [56, 117]], width: 9 },
  },
  'Arms crossed': {
    head: { cx: 50, cy: 26 },
    torsoPath: 'M40 39C44 34 56 34 60 39L56 75C54 80 46 80 44 75Z',
    leftArm: { points: [[42, 47], [50, 58], [58, 66]], width: 8 },
    rightArm: { points: [[58, 47], [50, 58], [42, 66]], width: 8 },
    leftLeg: { points: [[47, 75], [44, 97], [42, 117]], width: 10 },
    rightLeg: { points: [[53, 75], [56, 97], [58, 117]], width: 10 },
  },
  'Hand in pocket, casual stance': {
    head: { cx: 50, cy: 26 },
    torsoPath: 'M40 39C45 34 56 35 59 41L56 74C54 80 46 80 44 74Z',
    leftArm: { points: [[42, 46], [39, 59], [44, 73]], width: 8 },
    rightArm: { points: [[58, 46], [64, 61], [61, 77]] },
    leftLeg: { points: [[47, 74], [45, 96], [44, 117]], width: 10 },
    rightLeg: { points: [[53, 74], [57, 95], [60, 117]], width: 10 },
  },
  'Looking over shoulder': {
    head: { cx: 54, cy: 26 },
    torsoPath: 'M39 40C44 35 57 35 60 41L57 74C54 80 46 80 43 73Z',
    leftArm: { points: [[41, 47], [37, 60], [38, 76]] },
    rightArm: { points: [[58, 46], [64, 59], [61, 75]] },
    leftLeg: { points: [[47, 74], [45, 97], [44, 117]], width: 10 },
    rightLeg: { points: [[53, 74], [57, 95], [59, 117]], width: 10 },
  },
  'Dynamic contrapposto pose': {
    head: { cx: 48, cy: 26 },
    torsoPath: 'M40 39C45 34 56 34 60 40L55 74C53 80 46 79 43 72Z',
    leftArm: { points: [[42, 46], [37, 60], [38, 77]] },
    rightArm: { points: [[58, 46], [63, 58], [58, 72]], width: 8 },
    leftLeg: { points: [[46, 74], [43, 98], [42, 117]], width: 10 },
    rightLeg: { points: [[54, 74], [58, 91], [51, 117]], width: 10 },
  },
  'Power stance, feet shoulder-width apart': {
    head: { cx: 50, cy: 26 },
    torsoPath: 'M39 39C44 33 56 33 61 39L57 74C54 80 46 80 43 74Z',
    leftArm: { points: [[42, 46], [35, 61], [37, 78]] },
    rightArm: { points: [[58, 46], [65, 61], [63, 78]] },
    leftLeg: { points: [[47, 74], [41, 96], [35, 117]], width: 10 },
    rightLeg: { points: [[53, 74], [59, 96], [65, 117]], width: 10 },
  },
  'Candid laughing, looking away from camera': {
    head: { cx: 46, cy: 25 },
    torsoPath: 'M40 40C44 35 56 35 59 41L56 73C54 79 46 79 43 74Z',
    leftArm: { points: [[42, 46], [37, 59], [34, 74]] },
    rightArm: { points: [[58, 46], [63, 55], [60, 68]], width: 8 },
    leftLeg: { points: [[48, 74], [45, 96], [44, 117]], width: 10 },
    rightLeg: { points: [[53, 74], [57, 95], [60, 117]], width: 10 },
  },
};

const PoseIcon: React.FC<PoseIconProps> = ({
  pose,
  active = false,
  width = 84,
  height = 104,
}) => {
  const definition = POSE_DEFINITIONS[pose] ?? POSE_DEFINITIONS[DEFAULT_POSE];
  const headRadius = definition.head.r ?? 6.6;

  return (
    <Svg width={width} height={height} viewBox="0 0 100 128">
      <Rect
        x={11}
        y={8}
        width={78}
        height={112}
        rx={16}
        fill={active ? TILE_FILL_ACTIVE : TILE_FILL}
      />
      <LimbPath {...definition.leftLeg} />
      <LimbPath {...definition.rightLeg} />
      <Path d={definition.torsoPath} fill={FIGURE_FILL} />
      <LimbPath {...definition.leftArm} />
      <LimbPath {...definition.rightArm} />
      <Rect
        x={definition.head.cx - 2.6}
        y={definition.head.cy + headRadius - 1}
        width={5.2}
        height={7.2}
        rx={2.6}
        fill={FIGURE_FILL}
      />
      <Circle
        cx={definition.head.cx}
        cy={definition.head.cy}
        r={headRadius}
        fill={FIGURE_FILL}
      />
    </Svg>
  );
};

export default PoseIcon;
