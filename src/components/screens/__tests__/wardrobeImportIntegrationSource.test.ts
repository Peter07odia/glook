import fs from 'fs';
import path from 'path';

const root = path.join(__dirname, '..', '..', '..');
const wardrobeSource = fs.readFileSync(path.join(__dirname, '..', 'WardrobeScreen.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(root, '..', 'App.tsx'), 'utf8');
const configSource = fs.readFileSync(path.join(root, '..', 'app.config.js'), 'utf8');

describe('Wardrobe camera and bulk import integration', () => {
  it('mounts the import provider inside the authenticated app shell', () => {
    expect(appSource).toContain("import { WardrobeImportProvider } from './src/contexts/WardrobeImportContext'");
    expect(appSource).toContain('<WardrobeImportProvider>');
    expect(appSource).toContain('</WardrobeImportProvider>');
  });

  it('uses the shared queue for add flow, pending cards, retries, and dismissals', () => {
    expect(wardrobeSource).toContain('useWardrobeImport()');
    expect(wardrobeSource).toContain('<WardrobeAddFlow');
    expect(wardrobeSource).toContain('onEnqueue={enqueue}');
    expect(wardrobeSource).toContain('retry(item.importId)');
    expect(wardrobeSource).toContain('dismiss(item.importId)');
  });

  it('shows aggregate progress and non-blocking settled batch summaries', () => {
    expect(wardrobeSource).toContain('Adding ${activeCompleted} of ${activeTotal}');
    expect(wardrobeSource).toContain("${latestSummary.completed} items added");
    expect(wardrobeSource).toContain("${latestSummary.failed} need attention");
    expect(wardrobeSource).toContain('dismissBatchSummary(latestSummary.batchId)');
  });

  it('coalesces wardrobe reloads as imported records persist', () => {
    expect(wardrobeSource).toContain('persistenceRevision');
    expect(wardrobeSource).toContain('importRefreshTimer');
    expect(wardrobeSource).toContain('activeCount === 0');
  });

  it('uses permission copy that covers wardrobe capture and selection', () => {
    expect(configSource).toContain('take photos of clothing for your wardrobe');
    expect(configSource).toContain('select clothing photos for your wardrobe');
  });
});
