import Foundation
import ImageIO
import SwiftUI
import UIKit
import WidgetKit

private let appGroupSuite = "group.com.colorsoflife.mobile.glook"
private let widgetKind = "GlookDailyFitWidget"

struct WidgetDisplayItem {
  let name: String
  let detail: String
  let imageData: Data?
}

struct DailyFitEntry: TimelineEntry {
  let date: Date
  let status: String
  let outfitName: String
  let items: [WidgetDisplayItem]
  let weather: WidgetWeather?
  let resultImageData: Data?
  let tryonResultId: String?
  let planDate: String
  let scheduledGenerationAt: Date?
}

struct WidgetLookResponse: Decodable {
  let success: Bool
  let data: WidgetLookData?
}

struct WidgetLookData: Decodable {
  let status: String
  let date: String?
  let outfit: WidgetOutfit?
  let resultImageUrl: String?
  let tryonResultId: String?
  let scheduledGenerationAt: String?
}

struct WidgetOutfit: Decodable {
  let name: String?
  let items: [WidgetOutfitItem]?
  let weather: WidgetWeather?
}

struct WidgetOutfitItem: Decodable {
  let name: String?
  let image: String?
  let imageUrl: String?
  let category: String?
  let brand: String?
  let styleMetadata: WidgetStyleMetadata?
}

struct WidgetStyleMetadata: Decodable {
  let materials: [String]?
  let styles: [String]?
  let fitType: String?
}

struct WidgetWeather: Decodable {
  let date: String?
  let condition: String?
  let tempHighF: Double?
  let tempLowF: Double?
  let tempHighC: Double?
  let tempLowC: Double?
  let chanceOfRain: Double?
  let symbolName: String?
}

struct DailyFitProvider: TimelineProvider {
  func placeholder(in context: Context) -> DailyFitEntry {
    DailyFitEntry(
      date: Date(),
      status: "scheduled",
      outfitName: "Today",
      items: [WidgetDisplayItem(name: "Approved look", detail: "Scheduled", imageData: nil)],
      weather: nil,
      resultImageData: nil,
      tryonResultId: nil,
      planDate: Self.dateKey(for: Date()),
      scheduledGenerationAt: nil
    )
  }

  func getSnapshot(in context: Context, completion: @escaping (DailyFitEntry) -> Void) {
    Task {
      completion(await loadEntry(for: Date(), timelineDate: Date()))
    }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<DailyFitEntry>) -> Void) {
    Task {
      let now = Date()
      let calendar = Calendar.autoupdatingCurrent
      let tomorrow = calendar.date(byAdding: .day, value: 1, to: now)
        ?? now.addingTimeInterval(24 * 60 * 60)
      let nextMidnight = calendar.startOfDay(for: tomorrow)
      let todayEntry = await loadEntry(for: now, timelineDate: now)
      let tomorrowEntry = await loadEntry(for: tomorrow, timelineDate: nextMidnight)
      let refreshDate = nextRefreshDate(
        now: now,
        nextMidnight: nextMidnight,
        todayEntry: todayEntry,
        tomorrowEntry: tomorrowEntry
      )
      completion(Timeline(entries: [todayEntry, tomorrowEntry], policy: .after(refreshDate)))
    }
  }

  private func loadEntry(for planDay: Date, timelineDate: Date) async -> DailyFitEntry {
    let defaults = UserDefaults(suiteName: appGroupSuite)
    let dateKey = Self.dateKey(for: planDay)
    guard
      let token = defaults?.string(forKey: "widgetToken"),
      let endpoint = defaults?.string(forKey: "widgetEndpoint"),
      var components = URLComponents(string: endpoint)
    else {
      return snapshotFallback(defaults: defaults, dateKey: dateKey, timelineDate: timelineDate, status: "no_plan")
    }

    components.queryItems = [
      URLQueryItem(name: "token", value: token),
      URLQueryItem(name: "date", value: dateKey),
    ]

    guard let url = components.url else {
      return snapshotFallback(defaults: defaults, dateKey: dateKey, timelineDate: timelineDate, status: "no_plan")
    }

    do {
      let (data, _) = try await URLSession.shared.data(from: url)
      let response = try JSONDecoder().decode(WidgetLookResponse.self, from: data)
      guard response.success, let look = response.data else {
        return snapshotFallback(defaults: defaults, dateKey: dateKey, timelineDate: timelineDate, status: "failed")
      }

      let outfit = look.outfit
      let items = outfit?.items ?? []
      let displayItems = tryOnDisplayItems(items)
      let resultImageData = await downloadImageData(look.resultImageUrl, maxPixelSize: 640)
      let widgetItems = await downloadDisplayItems(displayItems)
      let weather = outfit?.weather ?? cachedWeather(defaults: defaults, dateKey: dateKey)

      return DailyFitEntry(
        date: timelineDate,
        status: look.status,
        outfitName: outfit?.name ?? "Today",
        items: widgetItems,
        weather: weather,
        resultImageData: resultImageData,
        tryonResultId: look.tryonResultId,
        planDate: look.date ?? dateKey,
        scheduledGenerationAt: parseIsoDate(look.scheduledGenerationAt)
      )
    } catch {
      return snapshotFallback(defaults: defaults, dateKey: dateKey, timelineDate: timelineDate, status: "failed")
    }
  }

  private func snapshotFallback(
    defaults: UserDefaults?,
    dateKey: String,
    timelineDate: Date,
    status: String
  ) -> DailyFitEntry {
    guard
      let data = defaults?.data(forKey: "latestSnapshot"),
      let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      object["date"] as? String == dateKey,
      let outfit = object["outfit"] as? [String: Any]
    else {
      return DailyFitEntry(
        date: timelineDate,
        status: status,
        outfitName: "No plan yet",
        items: [],
        weather: cachedWeather(defaults: defaults, dateKey: dateKey),
        resultImageData: nil,
        tryonResultId: nil,
        planDate: dateKey,
        scheduledGenerationAt: nil
      )
    }

    let items = outfit["items"] as? [[String: Any]] ?? []
    let widgetItems = items.prefix(4).compactMap { item -> WidgetDisplayItem? in
      guard let name = item["name"] as? String else { return nil }
      let category = item["category"] as? String
      return WidgetDisplayItem(name: name, detail: categoryLabel(category), imageData: nil)
    }
    return DailyFitEntry(
      date: timelineDate,
      status: object["status"] as? String ?? status,
      outfitName: outfit["name"] as? String ?? "Today",
      items: widgetItems,
      weather: cachedWeather(defaults: defaults, dateKey: dateKey),
      resultImageData: nil,
      tryonResultId: nil,
      planDate: object["date"] as? String ?? dateKey,
      scheduledGenerationAt: parseIsoDate(object["scheduledGenerationAt"] as? String)
    )
  }

  private func nextRefreshDate(
    now: Date,
    nextMidnight: Date,
    todayEntry: DailyFitEntry,
    tomorrowEntry: DailyFitEntry
  ) -> Date {
    var candidates = [nextMidnight.addingTimeInterval(15 * 60)]
    if todayEntry.status == "scheduled" || todayEntry.status == "processing" {
      // Physical devices enforce a WidgetKit refresh budget; sub-5-minute
      // policies get deferred and starve later refreshes. The app also
      // reloads timelines on foreground, which covers the immediate case.
      candidates.append(now.addingTimeInterval(5 * 60))
    }
    if tomorrowEntry.status == "scheduled" || tomorrowEntry.status == "processing" {
      if let dueAt = tomorrowEntry.scheduledGenerationAt, dueAt > now {
        candidates.append(dueAt)
      } else {
        candidates.append(now.addingTimeInterval(5 * 60))
      }
    }
    return candidates.min() ?? now.addingTimeInterval(15 * 60)
  }

  private func parseIsoDate(_ value: String?) -> Date? {
    guard let value else { return nil }
    return ISO8601DateFormatter().date(from: value)
  }

  private func downloadDisplayItems(_ items: [WidgetOutfitItem]) async -> [WidgetDisplayItem] {
    var displayItems: [WidgetDisplayItem] = []
    for item in items.prefix(4) {
      let imageData = await downloadImageData(item.image ?? item.imageUrl, maxPixelSize: 256)
      displayItems.append(WidgetDisplayItem(
        name: item.name ?? categoryLabel(item.category),
        detail: itemDetail(item),
        imageData: imageData
      ))
    }
    return displayItems
  }

  private func tryOnDisplayItems(_ items: [WidgetOutfitItem]) -> [WidgetOutfitItem] {
    // Keep tiles in sync with what the try-on photo shows, accessories included.
    let tryOnCategories = Set(["tops", "bottoms", "dresses", "outerwear", "footwear", "accessories", "bags", "jewelry"])
    let categorized = items.filter { item in
      guard let category = item.category?.lowercased() else { return false }
      return tryOnCategories.contains(category)
    }
    return categorized.isEmpty ? items : categorized
  }

  private func itemDetail(_ item: WidgetOutfitItem) -> String {
    if let material = item.styleMetadata?.materials?.first, !material.isEmpty {
      return material.capitalized
    }
    if let fitType = item.styleMetadata?.fitType, !fitType.isEmpty {
      return fitType.capitalized
    }
    if let style = item.styleMetadata?.styles?.first, !style.isEmpty {
      return style.capitalized
    }
    return categoryLabel(item.category)
  }

  private func categoryLabel(_ category: String?) -> String {
    switch category?.lowercased() {
    case "tops": return "Top"
    case "bottoms": return "Bottom"
    case "dresses": return "Dress"
    case "outerwear": return "Outerwear"
    case "footwear": return "Footwear"
    default: return "Wardrobe"
    }
  }

  private func cachedWeather(defaults: UserDefaults?, dateKey: String) -> WidgetWeather? {
    guard
      let data = defaults?.data(forKey: "latestWeather"),
      let weather = try? JSONDecoder().decode(WidgetWeather.self, from: data),
      weather.date == dateKey
    else {
      return nil
    }
    return weather
  }

  // Widget extensions have a hard ~30MB memory cap on physical devices.
  // Download to a temp file and let ImageIO thumbnail from disk so a large
  // source image never has to sit fully decoded (or even fully buffered)
  // in memory.
  private func downloadImageData(_ urlString: String?, maxPixelSize: Int) async -> Data? {
    guard
      let urlString,
      let url = URL(string: urlString)
    else {
      return nil
    }

    do {
      let (fileUrl, response) = try await URLSession.shared.download(from: url)
      defer { try? FileManager.default.removeItem(at: fileUrl) }
      guard
        let httpResponse = response as? HTTPURLResponse,
        (200..<300).contains(httpResponse.statusCode)
      else {
        return nil
      }
      return downsampleImageFile(fileUrl, maxPixelSize: maxPixelSize)
    } catch {
      return nil
    }
  }

  private func downsampleImageFile(_ fileUrl: URL, maxPixelSize: Int) -> Data? {
    let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
    guard let source = CGImageSourceCreateWithURL(fileUrl as CFURL, sourceOptions) else {
      return nil
    }
    let thumbnailOptions = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
    ] as CFDictionary
    guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbnailOptions) else {
      return nil
    }
    return UIImage(cgImage: thumbnail).jpegData(compressionQuality: 0.82)
  }

  static func dateKey(for date: Date) -> String {
    let formatter = DateFormatter()
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd"
    return formatter.string(from: date)
  }
}

private enum WidgetPalette {
  static let canvas = Color.white
  static let hero = Color.white
  static let card = Color.white
  static let cardBorder = Color(red: 0.86, green: 0.86, blue: 0.86)
  static let ink = Color(red: 0.125, green: 0.115, blue: 0.105)
  static let muted = Color(red: 0.420, green: 0.385, blue: 0.340)
  static let soft = Color(red: 0.635, green: 0.570, blue: 0.475)
  static let blue = Color(red: 0.165, green: 0.475, blue: 0.925)
  static let white = Color.white
}

struct DailyFitWidgetView: View {
  let entry: DailyFitEntry

  @ViewBuilder
  var body: some View {
    if #available(iOSApplicationExtension 17.0, *) {
      widgetContent
        .containerBackground(WidgetPalette.canvas, for: .widget)
    } else {
      widgetContent
    }
  }

  private var widgetContent: some View {
    Group {
      if let data = entry.resultImageData, let image = UIImage(data: data) {
        readyContent(image: image)
      } else {
        fallbackContent
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(WidgetPalette.canvas)
    .environment(\.colorScheme, .light)
    .widgetURL(deepLinkURL)
  }

  private func readyContent(image: UIImage) -> some View {
    GeometryReader { geometry in
      HStack(spacing: 0) {
        tryOnHero(
          image,
          width: geometry.size.width * 0.31,
          height: geometry.size.height
        )

        outfitDetails
          .frame(width: geometry.size.width * 0.49, height: geometry.size.height)

        Rectangle()
          .fill(WidgetPalette.cardBorder.opacity(0.75))
          .frame(width: 1)

        brandPanel
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      .background(WidgetPalette.canvas)
    }
  }

  private func tryOnHero(_ image: UIImage, width: CGFloat, height: CGFloat) -> some View {
    Image(uiImage: image)
      .resizable()
      .scaledToFit()
      .frame(width: width, height: height)
      .background(WidgetPalette.hero)
      .clipped()
      .overlay(alignment: .topLeading) {
        Circle()
          .fill(Color(red: 0.19, green: 0.72, blue: 0.35))
          .frame(width: 22, height: 22)
          .overlay {
            Image(systemName: "checkmark")
              .font(.system(size: 12, weight: .bold))
              .foregroundStyle(WidgetPalette.white)
          }
          .padding(7)
      }
      .accessibilityLabel("Today's generated try-on")
  }

  private var outfitDetails: some View {
    VStack(alignment: .leading, spacing: 1) {
      Text("TODAY'S LOOK")
        .font(.system(size: 8, weight: .bold))
        .foregroundStyle(WidgetPalette.soft)

      Text(entry.outfitName)
        .font(.system(size: 16, weight: .bold))
        .foregroundStyle(WidgetPalette.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.72)

      Spacer(minLength: 5)

      responsiveItemGrid
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 6)
    .background(WidgetPalette.canvas)
  }

  @ViewBuilder
  private var responsiveItemGrid: some View {
    let items = Array(entry.items.prefix(4))
    switch items.count {
    case 1:
      itemRow(items)
    case 2:
      itemRow(items)
    case 3:
      VStack(spacing: 5) {
        itemRow(Array(items.prefix(2)))
        itemRow([items[2]])
      }
    default:
      VStack(spacing: 5) {
        itemRow(Array(items.prefix(2)))
        itemRow(Array(items.dropFirst(2).prefix(2)))
      }
    }
  }

  private func itemRow(_ items: [WidgetDisplayItem]) -> some View {
    HStack(spacing: 5) {
      if items.count == 1 { Spacer(minLength: 0) }
      ForEach(Array(items.enumerated()), id: \.offset) { _, item in
        itemCard(item)
          .frame(maxWidth: items.count == 1 ? 96 : .infinity)
      }
      if items.count == 1 { Spacer(minLength: 0) }
    }
    .frame(maxWidth: .infinity)
  }

  private func itemCard(_ item: WidgetDisplayItem) -> some View {
    ZStack {
      RoundedRectangle(cornerRadius: 7, style: .continuous)
        .fill(WidgetPalette.card)

      Group {
        if let data = item.imageData, let image = UIImage(data: data) {
          Image(uiImage: image)
            .resizable()
            .scaledToFit()
            .padding(3)
        } else {
          Image(systemName: "tshirt.fill")
            .font(.system(size: 18, weight: .medium))
            .foregroundStyle(WidgetPalette.soft)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .overlay {
      RoundedRectangle(cornerRadius: 7, style: .continuous)
        .stroke(WidgetPalette.cardBorder.opacity(0.65), lineWidth: 0.7)
    }
    .accessibilityLabel(item.name)
  }

  private var brandPanel: some View {
    VStack(spacing: 0) {
      weatherPill

      Spacer(minLength: 5)

      Image("GlookWordmark")
        .resizable()
        .scaledToFit()
        .frame(maxWidth: 66, maxHeight: 26)
        .accessibilityLabel("Glook")

      HStack(spacing: 5) {
        Circle()
          .fill(WidgetPalette.blue)
          .frame(width: 6, height: 6)
        Text("TRY ON")
          .font(.system(size: 8, weight: .bold))
          .foregroundStyle(WidgetPalette.soft)
      }
      .padding(.top, 8)

      Spacer(minLength: 4)
    }
    .padding(.horizontal, 7)
    .padding(.vertical, 9)
    .background(WidgetPalette.canvas)
  }

  private var weatherPill: some View {
    HStack(spacing: 4) {
      if let weather = entry.weather {
        Image(systemName: weather.symbolName ?? "cloud.sun.fill")
          .font(.system(size: 12, weight: .semibold))
          .foregroundStyle(weatherIconColor(weather))
        Text(weatherTemperature(weather))
          .font(.system(size: 12, weight: .bold))
          .lineLimit(1)
      } else {
        Text(statusLabel)
          .lineLimit(1)
      }
    }
    .foregroundStyle(WidgetPalette.ink)
    .minimumScaleFactor(0.75)
    .padding(.horizontal, 4)
    .frame(height: 30)
    .frame(maxWidth: .infinity)
      .background(WidgetPalette.white, in: Capsule())
    .overlay {
      Capsule()
        .stroke(WidgetPalette.cardBorder.opacity(0.8), lineWidth: 0.7)
    }
    .shadow(color: WidgetPalette.ink.opacity(0.07), radius: 4, y: 2)
  }

  private var fallbackContent: some View {
    GeometryReader { geometry in
      HStack(spacing: 0) {
        VStack(alignment: .leading, spacing: 5) {
          HStack {
            Text("TODAY'S LOOK")
              .font(.system(size: 8, weight: .bold))
              .foregroundStyle(WidgetPalette.soft)
            Spacer()
            Text(statusLabel)
              .font(.system(size: 9, weight: .bold))
              .foregroundStyle(WidgetPalette.white)
              .padding(.horizontal, 8)
              .padding(.vertical, 4)
              .background(statusColor, in: Capsule())
          }

          Text(entry.outfitName)
            .font(.system(size: 17, weight: .bold))
            .foregroundStyle(WidgetPalette.ink)
            .lineLimit(1)

          if entry.items.isEmpty {
            Text(emptyMessage)
              .font(.system(size: 10, weight: .medium))
              .foregroundStyle(WidgetPalette.muted)
              .lineLimit(2)
          } else {
            HStack(spacing: 6) {
              ForEach(Array(entry.items.prefix(3).enumerated()), id: \.offset) { _, item in
                fallbackItemTile(item)
              }
            }
          }

          Spacer(minLength: 0)
        }
        .padding(14)
        .frame(width: geometry.size.width * 0.79, height: geometry.size.height, alignment: .topLeading)

        Rectangle()
          .fill(WidgetPalette.cardBorder.opacity(0.75))
          .frame(width: 1)

        brandPanel
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .background(WidgetPalette.canvas)
  }

  private func fallbackItemTile(_ item: WidgetDisplayItem) -> some View {
    ZStack {
      RoundedRectangle(cornerRadius: 7, style: .continuous)
          .fill(WidgetPalette.white)
      if let data = item.imageData, let image = UIImage(data: data) {
        Image(uiImage: image)
          .resizable()
          .scaledToFit()
          .padding(4)
      } else {
        Image(systemName: "tshirt.fill")
          .foregroundStyle(WidgetPalette.soft)
      }
    }
    .frame(width: 48, height: 48)
  }

  private func weatherTemperature(_ weather: WidgetWeather) -> String {
    let high = Locale.current.usesMetricSystem ? weather.tempHighC : weather.tempHighF
    guard let high else { return "" }
    return "\(Int(high.rounded()))°"
  }

  private func weatherIconColor(_ weather: WidgetWeather) -> Color {
    let symbol = weather.symbolName ?? ""
    if symbol.contains("sun") { return Color(red: 0.98, green: 0.52, blue: 0.10) }
    if symbol.contains("rain") || symbol.contains("bolt") { return Color(red: 0.25, green: 0.62, blue: 0.93) }
    if symbol.contains("snow") { return Color(red: 0.30, green: 0.72, blue: 0.86) }
    return WidgetPalette.soft
  }

  private var statusLabel: String {
    switch entry.status {
    case "scheduled": return "Scheduled"
    case "processing": return "Processing"
    case "ready": return "Ready"
    case "needs_action", "failed": return "Tap to fix"
    default: return "No plan"
    }
  }

  private var emptyMessage: String {
    entry.status == "no_plan" ? "Plan and approve an outfit in Glook." : "Approved outfit will appear here."
  }

  private var statusColor: Color {
    switch entry.status {
    case "ready": return Color(red: 0.19, green: 0.72, blue: 0.35)
    case "processing": return Color(red: 0.53, green: 0.33, blue: 0.78)
    case "needs_action", "failed": return Color(red: 0.84, green: 0.24, blue: 0.24)
    default: return Color(red: 0.52, green: 0.52, blue: 0.54)
    }
  }

  private var deepLinkURL: URL? {
    if let tryonResultId = entry.tryonResultId, entry.status == "ready" {
      return URL(string: "colorsoflife://tryon-result/\(tryonResultId)?date=\(entry.planDate)")
    }
    // No finished try-on yet: open the planner on this day. It explains what
    // is blocking the look (switch off, missing image, avatar…) and how to fix it.
    return URL(string: "colorsoflife://planner?plannerDate=\(entry.planDate)&from=widget")
  }
}

@main
struct GlookDailyFitWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: widgetKind, provider: DailyFitProvider()) { entry in
      DailyFitWidgetView(entry: entry)
    }
    .configurationDisplayName("Daily Fit")
    .description("Shows today's approved look and try-on.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}
