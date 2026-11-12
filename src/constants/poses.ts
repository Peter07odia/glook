export const FEMALE_DEFAULT_POSE = 'Confident pose, legs crossed';
export const MALE_DEFAULT_POSE = 'Hand in pocket, casual stance';

// Generation instructions are separate from the short names saved and displayed.
export const POSE_PROMPT_DESCRIPTIONS: Record<string, string> = {
  [FEMALE_DEFAULT_POSE]:
    'confident fashion pose, one hand on waist, other arm down naturally, legs crossed in front, elegant posture',
  [MALE_DEFAULT_POSE]:
    'relaxed confident stance, one hand casually in pocket, other arm hanging naturally, weight slightly on one leg, easygoing posture',
  'Arms open, palms up':
    'standing upright facing the camera, feet slightly apart, both upper arms angled down and outward from the torso, elbows gently bent, forearms extended outward at waist level, both open palms facing up with fingers relaxed and spread, shoulders relaxed, head turned slightly to the subject\'s left looking off-camera, confident questioning gesture, full body visible',
};

/** Also resolves prompts stored as labels by older app versions. */
export function getPoseLabel(pose: string): string {
  return Object.entries(POSE_PROMPT_DESCRIPTIONS)
    .find(([, description]) => description === pose.trim())?.[0] ?? pose;
}
