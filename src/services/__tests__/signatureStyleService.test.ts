const mockRead = jest.fn(), mockWrite = jest.fn();
jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(() => ({
  select: () => ({ eq: (_key: string, userId: string) => ({ maybeSingle: () => mockRead(userId), single: () => mockRead(userId) }) }),
  update: (value: unknown) => { let userId: string; const chain = { eq: (key: string, id: string) => { if (key === 'id') userId = id; return chain; }, is: () => chain, select: () => chain, single: () => mockWrite(userId, value) }; return chain; },
})) } }));
import { SignatureStyleService } from '../signatureStyleService';
import { blueprintFromJourney, createJourney } from '../../features/chat/journeys/model';
const profile = () => blueprintFromJourney({ ...createJourney('signature'), answers: { goal: 'Polished', lifestyle: 'Work', comfort: 'Relaxed', palette: 'Neutrals' }, selectedStyles: ['minimalist'] });
beforeEach(() => { jest.clearAllMocks(); mockRead.mockResolvedValue({ data: { style_preferences: { styles: ['casual'], fitPreference: 'relaxed', custom: 'keep' } }, error: null }); mockWrite.mockResolvedValue({ error: null, data: { id: 'a' } }); });
describe('account-scoped signature style storage', () => {
  it('preserves onboarding and other preference keys while saving the confirmed blueprint', async () => {
    const service = new SignatureStyleService();
    const saved = await service.save('a', profile());
    expect(mockWrite).toHaveBeenCalledWith('a', expect.objectContaining({ style_preferences: expect.objectContaining({ styles: ['casual'], fitPreference: 'relaxed', custom: 'keep', signatureStyle: saved }) }));
    expect(await service.get('a')).toEqual(saved);
  });
  it('never writes if loading existing preferences fails', async () => {
    mockRead.mockResolvedValue({ error: { message: 'offline' }, data: null });
    await expect(new SignatureStyleService().save('a', profile())).rejects.toThrow('could not be saved');
    expect(mockWrite).not.toHaveBeenCalled();
  });
  it('keeps caches scoped to accounts and propagates failed saves', async () => {
    const service = new SignatureStyleService();
    mockRead.mockImplementation(async id => ({ data: { style_preferences: { signatureStyle: { ...profile(), goal: id } } }, error: null }));
    expect((await service.get('a'))?.goal).toBe('a');
    expect((await service.get('b'))?.goal).toBe('b');
    mockWrite.mockResolvedValue({ error: { message: 'RLS' } });
    await expect(service.save('a', profile())).rejects.toThrow('could not be saved');
    expect((await service.get('a'))?.goal).toBe('a');
  });
});
