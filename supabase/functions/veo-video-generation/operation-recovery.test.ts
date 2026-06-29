import {
  isValidVeoOperationName,
  signOperationRecoveryToken,
  verifyOperationRecoveryToken,
} from './operation-recovery';

describe('operation recovery tokens', () => {
  const binding = {
    userId: 'user-1',
    tryOnResultId: 'result-1',
    operationName: 'operations/veo-123',
  };
  const secret = 'server-only-service-role-secret';

  it('signs a base64url token and verifies the exact binding', async () => {
    const token = await signOperationRecoveryToken(secret, binding);

    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    await expect(verifyOperationRecoveryToken(secret, binding, token)).resolves.toBe(true);
  });

  it.each([
    ['wrong user', { ...binding, userId: 'user-2' }],
    ['wrong result', { ...binding, tryOnResultId: 'result-2' }],
    ['wrong operation', { ...binding, operationName: 'operations/veo-999' }],
  ])('rejects a token bound to the %s', async (_label, changedBinding) => {
    const token = await signOperationRecoveryToken(secret, binding);
    await expect(verifyOperationRecoveryToken(secret, changedBinding, token)).resolves.toBe(false);
  });

  it.each(['', '***', 'a', 'signed.token'])('rejects an empty or malformed token: %p', async (token) => {
    await expect(verifyOperationRecoveryToken(secret, binding, token)).resolves.toBe(false);
  });

  it('rejects a tampered token', async () => {
    const token = await signOperationRecoveryToken(secret, binding);
    const replacement = token.endsWith('A') ? 'B' : 'A';
    await expect(verifyOperationRecoveryToken(secret, binding, `${token.slice(0, -1)}${replacement}`)).resolves.toBe(false);
  });

  it.each([
    ['operations/veo-123', true],
    ['publishers/google/operations/veo-123', false],
    ['operations/', false],
    [' operations/veo-123', false],
    ['', false],
  ])('validates expected operation resource shape for %p', (operationName, expected) => {
    expect(isValidVeoOperationName(operationName)).toBe(expected);
  });
});
