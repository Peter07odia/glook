import Foundation
import WidgetKit

@objc(WidgetBridge)
class WidgetBridge: NSObject {
  private let suiteName = "group.com.colorsoflife.mobile.glook"
  private let widgetKind = "GlookDailyFitWidget"

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc(setWidgetConfiguration:resolver:rejecter:)
  func setWidgetConfiguration(
    _ config: NSDictionary,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let defaults = UserDefaults(suiteName: suiteName) else {
      reject("widget_defaults_unavailable", "App Group defaults are unavailable.", nil)
      return
    }

    defaults.set(config["widgetToken"] as? String, forKey: "widgetToken")
    defaults.set(config["widgetEndpoint"] as? String, forKey: "widgetEndpoint")
    defaults.set(config["supabaseUrl"] as? String, forKey: "supabaseUrl")
    defaults.set(config["userId"] as? String, forKey: "userId")
    defaults.synchronize()
    reloadTimelines()
    resolve(nil)
  }

  @objc(getWidgetConfiguration:rejecter:)
  func getWidgetConfiguration(
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let defaults = UserDefaults(suiteName: suiteName) else {
      reject("widget_defaults_unavailable", "App Group defaults are unavailable.", nil)
      return
    }

    let widgetToken = defaults.string(forKey: "widgetToken")
    let widgetEndpoint = defaults.string(forKey: "widgetEndpoint")
    let userId: Any = defaults.string(forKey: "userId") ?? NSNull()
    resolve([
      "isConfigured": widgetToken != nil && widgetEndpoint != nil,
      "userId": userId,
    ])
  }

  @objc(setWidgetSnapshot:resolver:rejecter:)
  func setWidgetSnapshot(
    _ snapshot: NSDictionary,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let defaults = UserDefaults(suiteName: suiteName) else {
      reject("widget_defaults_unavailable", "App Group defaults are unavailable.", nil)
      return
    }

    do {
      let data = try JSONSerialization.data(withJSONObject: snapshot, options: [])
      defaults.set(data, forKey: "latestSnapshot")
      defaults.synchronize()
      reloadTimelines()
      resolve(nil)
    } catch {
      reject("widget_snapshot_invalid", "Widget snapshot could not be serialized.", error)
    }
  }

  @objc(setWidgetWeather:resolver:rejecter:)
  func setWidgetWeather(
    _ weather: NSDictionary,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let defaults = UserDefaults(suiteName: suiteName) else {
      reject("widget_defaults_unavailable", "App Group defaults are unavailable.", nil)
      return
    }

    do {
      let data = try JSONSerialization.data(withJSONObject: weather, options: [])
      defaults.set(data, forKey: "latestWeather")
      defaults.synchronize()
      reloadTimelines()
      resolve(nil)
    } catch {
      reject("widget_weather_invalid", "Widget weather could not be serialized.", error)
    }
  }

  @objc(reloadDailyFitWidget:rejecter:)
  func reloadDailyFitWidget(
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    reloadTimelines()
    resolve(nil)
  }

  private func reloadTimelines() {
    if #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
