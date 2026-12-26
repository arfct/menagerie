import SwiftUI

// An item grows out of the picture that was tapped, and shrinks back into it
// (iOS 18's zoom transition). On iOS 17 it pushes as usual.

extension EnvironmentValues {
    /// Shared by the collection's pictures and the item screen they open.
    @Entry var zoomNamespace: Namespace.ID?
}

extension View {
    /// Marks the picture an item's screen grows from.
    func zoomSource(_ route: ItemRoute, cornerRadius: CGFloat) -> some View {
        modifier(ZoomSource(route: route, cornerRadius: cornerRadius))
    }

    /// Makes an item's screen grow from its picture.
    func zoomDestination(_ route: ItemRoute) -> some View { modifier(ZoomDestination(route: route)) }
}

private struct ZoomSource: ViewModifier {
    let route: ItemRoute
    let cornerRadius: CGFloat
    @Environment(\.zoomNamespace) private var namespace

    func body(content: Content) -> some View {
        if #available(iOS 18, *), let namespace {
            content.matchedTransitionSource(id: route, in: namespace) {
                $0.clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            }
        } else {
            content
        }
    }
}

private struct ZoomDestination: ViewModifier {
    let route: ItemRoute
    @Environment(\.zoomNamespace) private var namespace

    func body(content: Content) -> some View {
        if #available(iOS 18, *), let namespace {
            content.navigationTransition(.zoom(sourceID: route, in: namespace))
        } else {
            content
        }
    }
}
