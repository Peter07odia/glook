import fs from 'fs';
import path from 'path';

describe('virtualTryOnService polling performance', () => {
  const getServiceSource = () =>
    fs.readFileSync(path.join(__dirname, '..', 'virtualTryOnService.ts'), 'utf8');

  it('returns a completed try-on immediately instead of waiting for variation enrichment', () => {
    const serviceSource = getServiceSource();
    const pollBody = serviceSource.slice(
      serviceSource.indexOf('async pollTryOnResult('),
      serviceSource.indexOf('  /**\n   * Delete a try-on result')
    );
    const completedBranch = pollBody.slice(
      pollBody.indexOf("if (result.processing_status === 'completed')"),
      pollBody.indexOf("if (result.processing_status === 'failed')")
    );

    expect(completedBranch).toContain('return result;');
    expect(completedBranch).toContain('void this.ensureBaseVariation');
    expect(completedBranch).not.toContain('await this.ensureBaseVariation');
    expect(completedBranch).not.toContain('await this.enrichResultsWithVariations');
  });

  it('polls completed background try-ons quickly enough for foreground UX', () => {
    const serviceSource = getServiceSource();
    const pollBody = serviceSource.slice(
      serviceSource.indexOf('async pollTryOnResult('),
      serviceSource.indexOf('  /**\n   * Delete a try-on result')
    );

    expect(serviceSource).toContain('const TRY_ON_RESULT_POLL_INTERVAL_MS = 1000');
    expect(pollBody).toContain('setTimeout(resolve, TRY_ON_RESULT_POLL_INTERVAL_MS)');
    expect(pollBody).not.toContain('setTimeout(resolve, 5000)');
  });

  it('normalizes maybe-single Supabase responses before reading try-on status', () => {
    const serviceSource = getServiceSource();
    const getTryOnResultBody = serviceSource.slice(
      serviceSource.indexOf('async getTryOnResult('),
      serviceSource.indexOf('  /**\n   * Poll for try-on result completion')
    );
    const pollBody = serviceSource.slice(
      serviceSource.indexOf('async pollTryOnResult('),
      serviceSource.indexOf('  /**\n   * Delete a try-on result')
    );

    expect(serviceSource).toContain('private normalizeMaybeSingleTryOnResult');
    expect(serviceSource).toContain('if (Array.isArray(data))');
    expect(serviceSource).toContain('return data[0] ?? null;');
    expect(getTryOnResultBody).toContain('this.normalizeMaybeSingleTryOnResult(data');
    expect(pollBody).toContain('this.normalizeMaybeSingleTryOnResult(data');
    expect(pollBody).toContain('responseShape');
    expect(pollBody).toContain('rowCount');
  });
});
