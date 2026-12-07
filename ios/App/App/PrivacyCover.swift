import UIKit

/// Native App Switcher privacy cover.
/// Shown on `applicationWillResignActive` (before iOS takes the multitasking snapshot)
/// and hidden on `applicationDidBecomeActive`.
/// This cannot be done reliably from WKWebView / JS — WebKit does not repaint after backgrounding.
enum PrivacyCover {
    private static var overlayWindow: UIWindow?
    private static let logoAspect: CGFloat = 534.0 / 184.0

    static func show() {
        if overlayWindow != nil { return }

        let window: UIWindow
        if let scene = activeWindowScene() {
            window = UIWindow(windowScene: scene)
        } else {
            window = UIWindow(frame: UIScreen.main.bounds)
        }

        window.windowLevel = .alert + 1
        window.backgroundColor = .white
        window.isHidden = false

        let root = UIViewController()
        root.view.backgroundColor = .white
        window.rootViewController = root

        let logoView = makeLogoImageView()
        root.view.addSubview(logoView)

        // Upper-center (~22% down), ~70% width — Privacycscreen
        let centerY = NSLayoutConstraint(
            item: logoView,
            attribute: .centerY,
            relatedBy: .equal,
            toItem: root.view,
            attribute: .bottom,
            multiplier: 0.22,
            constant: 0
        )

        NSLayoutConstraint.activate([
            logoView.centerXAnchor.constraint(equalTo: root.view.centerXAnchor),
            centerY,
            logoView.widthAnchor.constraint(equalTo: root.view.widthAnchor, multiplier: 0.70),
            logoView.widthAnchor.constraint(lessThanOrEqualToConstant: 300),
            logoView.heightAnchor.constraint(equalTo: logoView.widthAnchor, multiplier: 1.0 / logoAspect)
        ])

        // Force layout so the multitasking snapshot captures white + logo
        window.layoutIfNeeded()
        root.view.layoutIfNeeded()

        overlayWindow = window
    }

    static func hide() {
        overlayWindow?.isHidden = true
        overlayWindow = nil
    }

    private static func makeLogoImageView() -> UIImageView {
        let imageView = UIImageView(image: loadLogo())
        imageView.translatesAutoresizingMaskIntoConstraints = false
        imageView.contentMode = .scaleAspectFit
        imageView.backgroundColor = .clear
        imageView.isAccessibilityElement = true
        imageView.accessibilityLabel = "myVicRoads"
        return imageView
    }

    private static func loadLogo() -> UIImage? {
        if let asset = UIImage(named: "MyVicRoadsLogo") {
            return asset
        }
        if let url = Bundle.main.url(forResource: "myvicroadlogo", withExtension: "png", subdirectory: "public"),
           let data = try? Data(contentsOf: url),
           let image = UIImage(data: data) {
            return image
        }
        if let path = Bundle.main.path(forResource: "myvicroadlogo", ofType: "png"),
           let image = UIImage(contentsOfFile: path) {
            return image
        }
        return nil
    }

    private static func activeWindowScene() -> UIWindowScene? {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive || $0.activationState == .foregroundInactive }
            ?? UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    }
}
