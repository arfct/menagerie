import MenagerieKit
import SwiftUI

/// The website's colors by token name, following the system's appearance.
enum Theme {
    static let surface = color("--md-surface")
    static let card = color("--md-surface-container-low")
    static let well = color("--md-surface-container-high")
    static let ink = color("--md-on-surface")
    static let quiet = color("--md-on-surface-variant")
    static let line = color("--md-outline-variant")
    static let heart = color("--md-error")
    static let primary = color("--md-primary")

    private static func color(_ name: String) -> Color {
        Color(uiColor: UIColor { traits in
            UIColor(hex: (traits.userInterfaceStyle == .dark ? DesignTokens.dark : DesignTokens.light)[name] ?? "")
        })
    }
}

private extension UIColor {
    /// "#rrggbb".
    convenience init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: CGFloat(value >> 16 & 0xff) / 255, green: CGFloat(value >> 8 & 0xff) / 255,
                  blue: CGFloat(value & 0xff) / 255, alpha: 1)
    }
}

/// The catalog's icon names as SF Symbols; one added since this build shows as a tag.
enum TypeIcon {
    static func symbol(_ name: String?) -> String {
        switch name {
        case "agent": "sparkles"
        case "code": "chevron.left.forwardslash.chevron.right"
        case "collection": "square.stack"
        case "filter": "line.3.horizontal.decrease.circle"
        case "game": "gamecontroller"
        case "image": "photo"
        case "link": "link"
        case "map": "map"
        case "marble": "circle.circle"
        case "palette": "paintpalette"
        case "person": "person"
        case "place": "mappin"
        case "recipe": "fork.knife"
        case "search": "magnifyingglass"
        case "star": "star"
        case "text": "text.alignleft"
        default: "tag"
        }
    }
}

/// A thing's picture filling its frame: the one it has, else the one the app
/// draws for `entity`, else its type's icon.
struct Picture: View {
    let url: URL?
    let icon: String
    var entity: Entity?

    var body: some View {
        Theme.well
            .overlay {
                if url == nil, let entity {
                    DrawnPicture(entity: entity, icon: icon)
                } else {
                    AsyncImage(url: url) { phase in
                        if case .success(let image) = phase {
                            image.resizable().aspectRatio(contentMode: .fill)
                        } else {
                            Image(systemName: icon).font(.title3).foregroundStyle(Theme.quiet)
                        }
                    }
                }
            }
            .clipped()
            .accessibilityHidden(true)
    }
}
