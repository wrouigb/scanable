import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        // Main.storyboard (CAPBridgeViewController) is loaded via Info.plist scene config.
        guard let _ = (scene as? UIWindowScene) else { return }
    }

    func sceneDidDisconnect(_ scene: UIScene) {}

    func sceneDidBecomeActive(_ scene: UIScene) {
        PrivacyCover.hide()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        // Snapshot for App Switcher is taken after resign-active.
        PrivacyCover.show()
    }

    func sceneWillEnterForeground(_ scene: UIScene) {}

    func sceneDidEnterBackground(_ scene: UIScene) {
        PrivacyCover.show()
    }
}
