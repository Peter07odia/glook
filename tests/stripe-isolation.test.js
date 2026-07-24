const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const readIfExists = (relativePath) => {
  const fullPath = path.join(root, relativePath);
  return fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '';
};
const stripePattern =
  /@stripe\/stripe-react-native|StripeProvider|\bSTRIPE\b|PaymentSheet|useStripePaymentSheet|stripePaymentSheetService|applePay|merchantIdentifier|PassKit|com\.apple\.developer\.in-app-payments|merchant\.com\.colorsoflife|enableGooglePay|com\.google\.android\.gms\.wallet\.api\.enabled/;

function collectSourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return collectSourceFiles(fullPath);
    }
    return /\.(ts|tsx|js|jsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

describe('Stripe isolation', () => {
  it('keeps Stripe out of the active mobile app and Expo native config', () => {
    const packageJson = JSON.parse(read('package.json'));
    expect(packageJson.dependencies).not.toHaveProperty('@stripe/stripe-react-native');

    expect(read('package-lock.json')).not.toMatch(stripePattern);
    expect(read('app.config.js')).not.toMatch(stripePattern);
    expect(read('App.tsx')).not.toMatch(stripePattern);
    expect(read('src/components/subscription/PurchaseFlow.tsx')).not.toMatch(stripePattern);
    expect(fs.existsSync(path.join(root, 'src/hooks/useStripePaymentSheet.ts'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/services/payments/stripePaymentSheetService.ts'))).toBe(false);

    expect(read('ios/Glook/Glook.entitlements')).not.toMatch(stripePattern);
    expect(read('ios/Glook.xcodeproj/project.pbxproj')).not.toMatch(stripePattern);
    expect(readIfExists('ios/Podfile.lock')).not.toMatch(stripePattern);
    expect(readIfExists('ios/Pods/Manifest.lock')).not.toMatch(stripePattern);
    expect(read('android/app/src/main/AndroidManifest.xml')).not.toMatch(stripePattern);

    const activeSourceFiles = collectSourceFiles(path.join(root, 'src'));
    const filesWithStripeReferences = activeSourceFiles
      .map((filePath) => ({
        filePath: path.relative(root, filePath),
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .filter(({ source }) => stripePattern.test(source))
      .map(({ filePath }) => filePath);

    expect(filesWithStripeReferences).toEqual([]);
  });
});
