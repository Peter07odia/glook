import fs from 'fs';
import path from 'path';

describe('TryOnResultModal gallery performance', () => {
  it('renders only one full-screen gallery image initially', () => {
    const modalSource = fs.readFileSync(
      path.join(__dirname, '..', 'TryOnResultModal.tsx'),
      'utf8'
    );

    expect(modalSource).toContain('initialNumToRender={1}');
    expect(modalSource).toContain('maxToRenderPerBatch={1}');
    expect(modalSource).toContain('windowSize={2}');
  });
});
