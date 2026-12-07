import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Warm logo decode so resign-active cover paints quickly
        _ = UIImage(named: "MyVicRoadsLogo")
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // iOS captures the App Switcher snapshot AFTER resign-active and
        // BEFORE didEnterBackground. Cover must be native UIWindow-level here.
        PrivacyCover.show()
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Snapshot already taken — keep cover up while backgrounded
        PrivacyCover.show()
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Keep cover until fully active to avoid a one-frame flash of web UI
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        PrivacyCover.hide()
    }

    func applicationWillTerminate(_ application: UIApplication) {
        PrivacyCover.hide()
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
