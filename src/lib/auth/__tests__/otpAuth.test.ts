import {
  verifySignupOtp,
  verifyRecoveryOtp,
  resendSignupOtp,
  requestRecoveryOtp,
  updatePassword,
} from '../otpAuth';
import { supabase } from '../../supabase';

jest.mock('../../supabase', () => ({
  supabase: {
    auth: {
      verifyOtp: jest.fn(),
      resend: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      updateUser: jest.fn(),
    },
  },
}));

const mockAuth = supabase.auth as unknown as {
  verifyOtp: jest.Mock;
  resend: jest.Mock;
  resetPasswordForEmail: jest.Mock;
  updateUser: jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

describe('otpAuth', () => {
  it('verifySignupOtp normalizes email and uses signup type', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ error: null });
    const res = await verifySignupOtp('  USER@Glook.Store ', '123456');
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({
      email: 'user@glook.store',
      token: '123456',
      type: 'signup',
    });
    expect(res.error).toBeUndefined();
  });

  it('verifyRecoveryOtp uses recovery type', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ error: null });
    await verifyRecoveryOtp('user@glook.store', '654321');
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({
      email: 'user@glook.store',
      token: '654321',
      type: 'recovery',
    });
  });

  it('resendSignupOtp calls resend with signup type', async () => {
    mockAuth.resend.mockResolvedValue({ error: null });
    await resendSignupOtp(' User@Glook.Store ');
    expect(mockAuth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'user@glook.store' });
  });

  it('requestRecoveryOtp calls resetPasswordForEmail with no redirect', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await requestRecoveryOtp(' User@Glook.Store ');
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith('user@glook.store');
  });

  it('updatePassword forwards new password', async () => {
    mockAuth.updateUser.mockResolvedValue({ error: null });
    await updatePassword('newSecret123');
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'newSecret123' });
  });

  it('passes Supabase errors through', async () => {
    const fakeError = { message: 'Invalid token', name: 'AuthApiError' };
    mockAuth.verifyOtp.mockResolvedValue({ error: fakeError });
    const res = await verifySignupOtp('user@glook.store', '000000');
    expect(res.error).toBe(fakeError);
  });
});
