const {
  buildBenchmarkRequests,
  renderBenchmarkReport,
} = require('../hasdata-benchmark');

describe('HasData benchmark plan', () => {
  it('builds the full HasData-only endpoint and prompt matrix', () => {
    const requests = buildBenchmarkRequests();

    expect(requests.filter((request) => request.lane === 'discover')).toHaveLength(21);
    expect(requests.filter((request) => request.lane === 'product')).toHaveLength(16);
    expect(requests.every((request) => request.provider === 'hasdata')).toBe(true);
    expect(requests.every((request) => request.endpoint === 'shopping')).toBe(true);
  });

  it('renders an HTML report without exposing credentials', () => {
    const html = renderBenchmarkReport({
      generatedAt: '2026-05-28T00:00:00.000Z',
      requests: [],
      results: [{
        id: 'sample',
        provider: 'hasdata',
        lane: 'discover',
        endpoint: 'shopping',
        promptVariant: 'plain',
        query: 'spring tops fashion products',
        ok: true,
        latencyMs: 123,
        itemCount: 1,
        items: [{
          title: 'Spring top',
          image: 'https://images.example/look.jpg',
          link: 'https://publisher.example/look',
          source: 'Publisher',
        }],
      }],
    });

    expect(html).toContain('HasData Search Benchmark');
    expect(html).toContain('Spring top');
    expect(html).not.toContain('HASDATA_API_KEY');
  });
});
