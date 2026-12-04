import ExpoModulesCore
import UIKit

// Reads battery level, charging state and Low Power Mode with UIKit and
// Foundation only. Emits "onBatteryChange" while JS is listening.
public class BatteryStatusModule: Module {
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("BatteryStatus")

    Events("onBatteryChange")

    AsyncFunction("getStatusAsync") { () -> [String: Any] in
      return self.readStatus()
    }.runOnQueue(.main)

    OnStartObserving {
      DispatchQueue.main.async { self.startObserving() }
    }

    OnStopObserving {
      DispatchQueue.main.async { self.stopObserving() }
    }

    OnDestroy {
      DispatchQueue.main.async { self.stopObserving() }
    }
  }

  private func readStatus() -> [String: Any] {
    let device = UIDevice.current
    device.isBatteryMonitoringEnabled = true

    // -1.0 means unknown (for example the iOS Simulator).
    let level = device.batteryLevel
    let state: String
    switch device.batteryState {
    case .charging: state = "charging"
    case .full: state = "full"
    case .unplugged: state = "unplugged"
    default: state = "unknown"
    }

    return [
      "level": level < 0 ? -1 : Double(level),
      "state": state,
      "isLowPowerMode": ProcessInfo.processInfo.isLowPowerModeEnabled,
    ]
  }

  private func startObserving() {
    guard observers.isEmpty else { return }
    UIDevice.current.isBatteryMonitoringEnabled = true
    let center = NotificationCenter.default
    let names: [Notification.Name] = [
      UIDevice.batteryLevelDidChangeNotification,
      UIDevice.batteryStateDidChangeNotification,
      Notification.Name.NSProcessInfoPowerStateDidChange,
    ]
    observers = names.map { name in
      center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        guard let self = self else { return }
        self.sendEvent("onBatteryChange", self.readStatus())
      }
    }
  }

  private func stopObserving() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
  }
}
