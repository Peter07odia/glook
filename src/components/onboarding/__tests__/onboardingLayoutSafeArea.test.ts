import fs from 'fs';
import path from 'path';

describe('OnboardingLayout safe area spacing', () => {
  it('keeps top controls below the status and dynamic-island area', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'OnboardingLayout.tsx'), 'utf8');

    expect(source).toContain('useSafeAreaInsets');
    expect(source).toContain('topControlsPadding');
    expect(source).toContain('insets.top + 52');
    expect(source).toContain("edges={['bottom']}");
  });
});
