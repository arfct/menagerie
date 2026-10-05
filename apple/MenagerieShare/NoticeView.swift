import UIKit

/// A message and a Close button, over the web view when the page cannot be
/// shown or asks for an error to be shown.
final class NoticeView: UIView {
    init(message: String, close: @escaping () -> Void) {
        super.init(frame: .zero)
        backgroundColor = .systemBackground

        let label = UILabel()
        label.text = message
        label.font = .preferredFont(forTextStyle: .body)
        label.textAlignment = .center
        label.numberOfLines = 0

        let button = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Close") { _ in close() })

        let stack = UIStackView(arrangedSubviews: [label, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -24),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }
}
