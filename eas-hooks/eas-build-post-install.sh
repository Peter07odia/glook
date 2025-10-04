#!/bin/bash
set -e

echo "🔧 EAS Hook: Fixing AppDelegate for SDK 54..."

APPDELEGATE_PATH="ios/ColorsofLife/AppDelegate.swift"

if [ -f "$APPDELEGATE_PATH" ]; then
  echo "📝 Updating AppDelegate.swift to SDK 54 format..."

  cat > "$APPDELEGATE_PATH" << 'EOF'
import ExpoModulesCore

@main
class AppDelegate: ExpoAppDelegate {
  public override func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    self.moduleName = "main"
    // You can add your custom initial props in the dictionary below.
    // They will be passed down to the ViewController used by React Native.
    self.initialProps = [:]

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  public override func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    return super.application(app, open: url, options: options)
  }
}
EOF

  echo "✅ AppDelegate.swift updated successfully"
else
  echo "⚠️  AppDelegate.swift not found at $APPDELEGATE_PATH"
  exit 1
fi
