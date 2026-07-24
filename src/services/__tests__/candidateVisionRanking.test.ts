jest.mock('../../lib/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() }, auth: { getSession: jest.fn() } },
}));

import { normalizeCandidateVisionScores, normalizeOutfitVisionReview } from '../visionAnalysisService';

describe('candidate vision ranking normalization', () => {
  it('keeps only known strong candidates and clamps scores', () => {
    expect(normalizeCandidateVisionScores({
      rankings: [
        { id: 'pump', accepted: true, score: 0.91, issues: [], rationale: 'Strong evening match' },
        { id: 'runner', accepted: true, score: 0.31, issues: ['formality_mismatch'] },
        { id: 'unknown', accepted: true, score: 2 },
      ],
    }, ['pump', 'runner'])).toEqual([
      expect.objectContaining({ id: 'pump', accepted: true, score: 0.91 }),
      expect.objectContaining({ id: 'runner', accepted: false, score: 0.31 }),
    ]);
  });
});

describe('weekly outfit visual review normalization', () => {
  it('rejects a low-score outfit even when the model says accepted', () => {
    expect(normalizeOutfitVisionReview({ accepted: true, score: 0.61, issues: [] }).accepted).toBe(false);
  });

  it('rejects hard footwear mismatches above the numeric threshold', () => {
    expect(normalizeOutfitVisionReview({
      accepted: true,
      score: 0.88,
      issues: ['footwear_formality_mismatch'],
    }).accepted).toBe(false);
  });
});
