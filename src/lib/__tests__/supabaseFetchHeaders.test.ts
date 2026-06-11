import fs from 'fs';
import path from 'path';

describe('supabase fetch header preservation', () => {
  const getSupabaseSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'supabase.ts'), 'utf8');

  it('preserves case-insensitive Supabase headers such as the PostgREST single-row Accept header', () => {
    const source = getSupabaseSource();

    expect(source).toContain('const getHeaderValue =');
    expect(source).toContain("key.toLowerCase() === normalizedName");
    expect(source).toContain("!getHeaderValue(finalHeaders, 'Content-Type')");
    expect(source).toContain("!getHeaderValue(finalHeaders, 'Accept')");
    expect(source).not.toContain("!finalHeaders['Accept']");
    expect(source).not.toContain("!finalHeaders['Content-Type']");
  });
});
