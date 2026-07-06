const fs = require('fs');
const path = require('path');

const widgetSource = fs.readFileSync(
  path.join(process.cwd(), 'ios/GlookDailyFitWidget/GlookDailyFitWidget.swift'),
  'utf8',
);
const wordmark = fs.readFileSync(
  path.join(
    process.cwd(),
    'ios/GlookDailyFitWidget/Assets.xcassets/GlookWordmark.imageset/glook-lettering.png',
  ),
);

const pngWidth = wordmark.readUInt32BE(16);
const pngHeight = wordmark.readUInt32BE(20);

describe('Glook daily widget layout contract', () => {
  it('keeps the final three-zone editorial ready layout', () => {
    expect(widgetSource).toContain('private func tryOnHero');
    expect(widgetSource).toContain('private var outfitDetails');
    expect(widgetSource).toContain('private var brandPanel');
    expect(widgetSource).toContain('private func itemCard');
    expect(widgetSource).toContain('Text("TODAY\'S LOOK")');
    expect(widgetSource).toContain('Text("TRY ON")');
    expect(widgetSource).toContain('.overlay(alignment: .topLeading)');
    expect(widgetSource).toContain('Image(systemName: "checkmark")');
  });

  it('uses a fixed light palette in every system appearance', () => {
    expect(widgetSource).toContain('.environment(\\.colorScheme, .light)');
    expect(widgetSource).toContain('.containerBackground(WidgetPalette.canvas, for: .widget)');
    expect(widgetSource).toContain('private enum WidgetPalette');
    expect(widgetSource).toContain('.contentMarginsDisabled()');
    expect(widgetSource).not.toContain('.foregroundStyle(.primary)');
    expect(widgetSource).not.toContain('.foregroundStyle(.secondary)');
    expect(widgetSource).toContain('static let canvas = Color.white');
    expect(widgetSource).toContain('static let hero = Color.white');
    expect(widgetSource).toContain('static let card = Color.white');
  });

  it('keeps the narrow weather panel readable', () => {
    expect(widgetSource).toContain('Text(weatherTemperature(weather))');
    expect(widgetSource).toContain('.font(.system(size: 12, weight: .bold))');
    expect(widgetSource).toContain('.padding(.horizontal, 4)');
  });

  it('lays out one to four tried-on items without filler cards', () => {
    expect(widgetSource).toContain('private var responsiveItemGrid');
    expect(widgetSource).toContain('case 1:');
    expect(widgetSource).toContain('case 2:');
    expect(widgetSource).toContain('case 3:');
    expect(widgetSource).toContain('itemRow(Array(items.prefix(2)))');
    expect(widgetSource).not.toContain('private var emptyItemCard');
    expect(widgetSource).not.toContain('Text("Add piece")');
  });

  it('uses responsive image-first item cards without visible text labels', () => {
    expect(widgetSource).toContain('.frame(maxWidth: items.count == 1 ? 96 : .infinity)');
    expect(widgetSource).toContain('.accessibilityLabel(item.name)');
    expect(widgetSource).not.toContain('Text(item.name)');
    expect(widgetSource).not.toContain('Text(item.detail)');
    expect(widgetSource).not.toContain('Text(outfitSummary)');
    expect(widgetSource).not.toContain('private var outfitSummary');
  });

  it('uses a tightly cropped horizontal wordmark asset', () => {
    expect(pngWidth / pngHeight).toBeGreaterThan(1.5);
  });
});
