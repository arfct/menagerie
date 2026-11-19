// Guide: steps drawn as the screens a person is about to see, shown in the
// app and, once they leave it, in a picture-in-picture window that floats
// over Settings, Safari, or whichever app the guide sends them to.
//
// Source: arfct/ops, plugins/artifact/skills/guide. Copy this file into the
// app unchanged and change it there only for app-specific needs; fixes go
// back to ops so every app gets them.
//
// - `GuideView(steps:)` loops the steps in the app, beside the written list.
// - `GuidePlayer.open(_:)` opens a URL (a Settings link, a web page) and arms
//   picture in picture, which loops the same drawings while the app is in
//   the background. Call `stop()` when the app becomes active again. The
//   window's skip buttons move a step at a time (`skipsBySteps`).
//
// Requirements for picture in picture: `UIBackgroundModes` includes `audio`
// (the Audio, AirPlay and Picture in Picture capability), and the host view
// from `GuideHost(player:)` is somewhere in the window, because PiP starts
// only from a layer that is on screen.

import AVKit
import os
import SwiftUI
import UIKit

// MARK: - Steps

/// One step: the instruction and a drawing of the screen it happens on.
struct GuideStep: Sendable, Identifiable {
    var id: Int { title.hashValue }
    /// The instruction, shown above the drawing ("Turn on Allow Full Access").
    var title: String
    var screen: GuideScreen
}

/// The screens a guide can draw. Each has a resting state and a done state:
/// the control to tap is ringed, and in the done state it has been tapped.
enum GuideScreen: Sendable {
    /// A Settings page: its title, its rows as Settings draws them, and the
    /// row to tap.
    case settings(page: String, rows: [GuideRow], target: Int)
    /// A toolbar with the Share button ringed (Safari's, or any app's).
    case shareButton
    /// The share sheet's row of apps, scrolled to the end, with More ringed.
    /// `apps` are the names drawn before More.
    case shareApps(apps: [String])
    /// The share sheet's Apps list, with Edit ringed. `app` is drawn last,
    /// in the app's accent color.
    case shareList(app: String, apps: [String])
    /// The Apps list in edit mode: the app sits under Suggestions with its
    /// add button ringed, and in the done state it has moved to Favorites.
    case shareEdit(app: String, favorites: [String], suggestions: [String])
    /// The edit list with the app in Favorites and Done ringed.
    case shareDone(app: String, favorites: [String])
}

struct GuideRow: Sendable {
    /// A switch, a row that opens a page, or one of a list to pick from.
    enum Kind: Sendable { case toggle, link, choice }
    var label: String
    var kind: Kind
    /// For a toggle, whether it's on before the step; for a choice, whether
    /// it's checked.
    var isOn = false
}

extension GuideStep {
    /// Pinning an app's share extension to the top of the share sheet, from
    /// any app's Share button. `app` is the extension's name as the sheet
    /// shows it.
    static func pinToShareSheet(app: String) -> [GuideStep] {
        let others = ["Messages", "Mail", "Notes"]
        return [
            GuideStep(title: "Tap Share", screen: .shareButton),
            GuideStep(title: "Scroll the apps, tap More", screen: .shareApps(apps: others)),
            GuideStep(title: "Tap Edit", screen: .shareList(app: app, apps: others)),
            GuideStep(title: "Tap + beside \(app)",
                      screen: .shareEdit(app: app, favorites: ["Messages"], suggestions: ["Notes"])),
            GuideStep(title: "Tap Done", screen: .shareDone(app: app, favorites: ["Messages", "Mail"])),
        ]
    }
}

// MARK: - In the app

/// Loops the steps in place: each step resting, then done. Put it beside the
/// written steps; it adds to them and doesn't replace them.
struct GuideView: View {
    let steps: [GuideStep]
    var secondsPerStep: Double = 2.5

    var body: some View {
        TimelineView(.periodic(from: .now, by: secondsPerStep / 2)) { context in
            let tick = Int(context.date.timeIntervalSinceReferenceDate / (secondsPerStep / 2))
            let index = (tick / 2) % max(steps.count, 1)
            GuideFrame(number: index + 1, step: steps[index], done: tick % 2 == 1)
                .animation(.easeInOut(duration: 0.25), value: tick)
        }
        .aspectRatio(4 / 3, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(steps.enumerated().map { "\($0.offset + 1). \($0.element.title)" }.joined(separator: ". "))
    }
}

// MARK: - Picture in picture

@MainActor
final class GuidePlayer: NSObject {
    let steps: [GuideStep]
    /// Seconds each step shows before the next.
    var secondsPerStep: Double = 2.5
    /// Seconds the first step holds, resting, before the loop starts.
    /// Picture in picture draws its controls over the window for about this
    /// long when it opens, and the first step shouldn't play under them.
    var leadIn: Double = 3
    /// The window's skip buttons move to the next or previous step instead
    /// of by seconds, and its play button pauses on the current step. When
    /// false, the guide plays as a live stream: no skip, pause, or scrubber.
    var skipsBySteps = true

    fileprivate let layerView = SampleLayerView()
    private var pip: AVPictureInPictureController?
    private var frames: [CVPixelBuffer] = []
    private var isArmed = false
    private var refresh: Timer?
    /// What the delegate reads off the main actor.
    private let playback = OSAllocatedUnfairLock(initialState: GuidePlayback())

    /// Pixel size of the PiP picture; its aspect sets the window's shape.
    private let pixelSize = CGSize(width: 720, height: 540)

    init(steps: [GuideStep]) {
        self.steps = steps
        super.init()
    }

    /// Whether this device can show the guide over other apps. Where it
    /// can't, `open` still opens the URL and the app's written steps and
    /// `GuideView` carry the setup.
    static var isSupported: Bool { AVPictureInPictureController.isPictureInPictureSupported() }

    /// Opens `url` and arms the guide, so picture in picture starts as the
    /// app leaves.
    func open(_ url: URL) {
        if Self.isSupported { arm() }
        UIApplication.shared.open(url)
    }

    /// Stops the guide. Call when the app becomes active again.
    func stop() {
        guard isArmed else { return }
        isArmed = false
        refresh?.invalidate()
        refresh = nil
        pip?.canStartPictureInPictureAutomaticallyFromInline = false
        if pip?.isPictureInPictureActive == true { pip?.stopPictureInPicture() }
        layerView.sampleLayer.sampleBufferRenderer.flush(removingDisplayedImage: true) {}
    }

    private func arm() {
        isArmed = true
        // PiP needs an active playback session; mixing keeps the person's
        // music playing.
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)

        if frames.isEmpty { frames = renderFrames() }
        play(GuideTimeline(frameCount: frames.count, half: secondsPerStep / 2, leadIn: max(leadIn, 0), startFrame: 0),
             paused: false)

        if pip == nil {
            let source = AVPictureInPictureController.ContentSource(
                sampleBufferDisplayLayer: layerView.sampleLayer, playbackDelegate: self)
            let controller = AVPictureInPictureController(contentSource: source)
            controller.requiresLinearPlayback = !skipsBySteps
            pip = controller
        }
        pip?.canStartPictureInPictureAutomaticallyFromInline = true
        pip?.invalidatePlaybackState()

        // The window's progress bar covers one pass of the loop; tell it
        // when a pass ends so it starts the next.
        if skipsBySteps {
            refresh?.invalidate()
            refresh = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.pip?.invalidatePlaybackState() }
            }
        }
    }

    /// Two frames per step: the target as it is, then as it should end up.
    private func renderFrames() -> [CVPixelBuffer] {
        var out: [CVPixelBuffer] = []
        for (index, step) in steps.enumerated() {
            for done in [false, true] {
                let view = GuideFrame(number: index + 1, step: step, done: done)
                    .frame(width: pixelSize.width / 2, height: pixelSize.height / 2)
                let renderer = ImageRenderer(content: view)
                renderer.scale = 2
                if let image = renderer.cgImage, let buffer = Self.pixelBuffer(from: image) {
                    out.append(buffer)
                }
            }
        }
        return out
    }

    /// Queues the timeline's lead-in and ten minutes of its loop on the
    /// layer's own clock, starting from zero, so the guide keeps moving while
    /// the app is in the background and runs no code.
    private func play(_ timeline: GuideTimeline, paused: Bool) {
        let layer = layerView.sampleLayer
        layer.sampleBufferRenderer.flush()
        var timebase: CMTimebase?
        CMTimebaseCreateWithSourceClock(allocator: nil, sourceClock: CMClockGetHostTimeClock(), timebaseOut: &timebase)
        guard let timebase, !frames.isEmpty else { return }
        CMTimebaseSetTime(timebase, time: .zero)
        CMTimebaseSetRate(timebase, rate: paused ? 0 : 1)
        layer.controlTimebase = timebase

        // The start step resting, held under the controls, then the loop.
        if timeline.leadIn > 0, let sample = Self.sampleBuffer(
            from: frames[timeline.startFrame], at: .zero,
            duration: CMTime(seconds: timeline.leadIn, preferredTimescale: 600)) {
            layer.sampleBufferRenderer.enqueue(sample)
        }
        let total = Int(600 / timeline.half)
        for i in 0..<total {
            let buffer = frames[(timeline.startFrame + i) % frames.count]
            let start = CMTime(seconds: timeline.leadIn + Double(i) * timeline.half, preferredTimescale: 600)
            let duration = CMTime(seconds: timeline.half, preferredTimescale: 600)
            if let sample = Self.sampleBuffer(from: buffer, at: start, duration: duration) {
                layer.sampleBufferRenderer.enqueue(sample)
            }
        }
        let state = GuidePlayback(timeline: timeline, timebase: timebase, paused: paused, skipsBySteps: skipsBySteps)
        playback.withLock { $0 = state }
    }

    /// Restarts the loop at the next step (forward) or the previous one.
    fileprivate func skip(forward: Bool) {
        let (timeline, now, paused) = playback.withLock { ($0.timeline, $0.now, $0.paused) }
        guard let timeline, timeline.frameCount >= 2 else { return }
        let stepCount = timeline.frameCount / 2
        let step = timeline.step(at: now)
        let target = (step + (forward ? 1 : stepCount - 1)) % stepCount
        play(GuideTimeline(frameCount: timeline.frameCount, half: timeline.half, leadIn: 0, startFrame: target * 2),
             paused: paused)
        pip?.invalidatePlaybackState()
    }

    fileprivate func setPaused(_ paused: Bool) {
        let timebase = playback.withLock { state -> CMTimebase? in
            state.paused = paused
            return state.timebase
        }
        if let timebase { CMTimebaseSetRate(timebase, rate: paused ? 0 : 1) }
        pip?.invalidatePlaybackState()
    }

    private static func pixelBuffer(from image: CGImage) -> CVPixelBuffer? {
        var buffer: CVPixelBuffer?
        let attributes: [CFString: Any] = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true,
            kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary,
        ]
        CVPixelBufferCreate(nil, image.width, image.height, kCVPixelFormatType_32BGRA,
                            attributes as CFDictionary, &buffer)
        guard let buffer else { return nil }
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer), width: image.width, height: image.height,
            bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
        context?.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        return buffer
    }

    private static func sampleBuffer(from pixels: CVPixelBuffer, at start: CMTime, duration: CMTime) -> CMSampleBuffer? {
        var format: CMVideoFormatDescription?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: pixels, formatDescriptionOut: &format)
        guard let format else { return nil }
        var timing = CMSampleTimingInfo(duration: duration, presentationTimeStamp: start, decodeTimeStamp: .invalid)
        var sample: CMSampleBuffer?
        CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: pixels, formatDescription: format,
                                                 sampleTiming: &timing, sampleBufferOut: &sample)
        return sample
    }
}

/// Where the loop starts and how it's timed. Frames alternate resting and
/// done, two per step; the loop starts at `startFrame` after `leadIn`
/// seconds holding that frame.
struct GuideTimeline: Sendable, Equatable {
    var frameCount: Int
    /// Seconds per frame: half a step.
    var half: Double
    var leadIn: Double
    var startFrame: Int

    var loopLength: Double { Double(frameCount) * half }

    func frame(at time: Double) -> Int {
        guard time >= leadIn, frameCount > 0 else { return startFrame }
        return (startFrame + Int((time - leadIn) / half)) % frameCount
    }

    func step(at time: Double) -> Int { frame(at: time) / 2 }

    /// The pass of the loop that holds `time`, which the window's progress
    /// bar shows. The first pass includes the lead-in.
    func pass(at time: Double) -> (start: Double, duration: Double) {
        guard loopLength > 0 else { return (0, leadIn) }
        let n = max(0, Int((time - leadIn) / loopLength))
        if n == 0 { return (0, leadIn + loopLength) }
        return (leadIn + Double(n) * loopLength, loopLength)
    }
}

/// The playback state the delegate reads from any thread.
private struct GuidePlayback: @unchecked Sendable {
    var timeline: GuideTimeline?
    var timebase: CMTimebase?
    var paused = false
    var skipsBySteps = true

    var now: Double { timebase.map { CMTimebaseGetTime($0).seconds } ?? 0 }
}

extension GuidePlayer: AVPictureInPictureSampleBufferPlaybackDelegate {
    nonisolated func pictureInPictureController(_ controller: AVPictureInPictureController, setPlaying playing: Bool) {
        Task { @MainActor in self.setPaused(!playing) }
    }

    nonisolated func pictureInPictureControllerTimeRangeForPlayback(_ controller: AVPictureInPictureController) -> CMTimeRange {
        playback.withLock { state in
            // Live: no scrubber and no skip buttons.
            guard state.skipsBySteps, let timeline = state.timeline else {
                return CMTimeRange(start: .negativeInfinity, duration: .positiveInfinity)
            }
            let pass = timeline.pass(at: state.now)
            return CMTimeRange(start: CMTime(seconds: pass.start, preferredTimescale: 600),
                               duration: CMTime(seconds: pass.duration, preferredTimescale: 600))
        }
    }

    nonisolated func pictureInPictureControllerIsPlaybackPaused(_ controller: AVPictureInPictureController) -> Bool {
        playback.withLock { $0.paused }
    }

    nonisolated func pictureInPictureController(_ controller: AVPictureInPictureController, didTransitionToRenderSize newRenderSize: CMVideoDimensions) {}

    // The skip buttons move by steps, whatever interval they show.
    nonisolated func pictureInPictureController(_ controller: AVPictureInPictureController, skipByInterval skipInterval: CMTime) async {
        await MainActor.run { self.skip(forward: skipInterval.seconds >= 0) }
    }
}

/// The layer PiP takes its picture from. It stays in the window, nearly
/// transparent, because PiP won't start from a hidden layer.
final class SampleLayerView: UIView {
    override class var layerClass: AnyClass { AVSampleBufferDisplayLayer.self }
    var sampleLayer: AVSampleBufferDisplayLayer { layer as! AVSampleBufferDisplayLayer }
}

/// Puts the guide's layer in the window. Place it anywhere on the guide's
/// screen; it draws as a 1-point square.
struct GuideHost: UIViewRepresentable {
    let player: GuidePlayer
    func makeUIView(context: Context) -> UIView {
        let view = player.layerView
        view.isUserInteractionEnabled = false
        view.alpha = 0.011
        return view
    }
    func updateUIView(_ uiView: UIView, context: Context) {}
}

// MARK: - Drawing

/// One frame of the guide: the step's instruction, then its screen.
struct GuideFrame: View {
    let number: Int
    let step: GuideStep
    let done: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("\(number). \(step.title)")
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            screen
            Spacer(minLength: 0)
        }
        .padding(18)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Color.black)
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private var screen: some View {
        switch step.screen {
        case let .settings(page, rows, target):
            SettingsPage(page: page, rows: rows, target: target, done: done)
        case .shareButton:
            ShareButtonBar(done: done)
        case let .shareApps(apps):
            ShareAppsRow(apps: apps, done: done)
        case let .shareList(app, apps):
            ShareList(title: "Apps", action: "Edit", done: done) {
                ForEach(apps, id: \.self) { ShareListRow(name: $0) }
                ShareListRow(name: app, isApp: true)
            }
        case let .shareEdit(app, favorites, suggestions):
            ShareList(title: "Apps", action: "Done", ringAction: false, done: false) {
                ShareSection("Favorites") {
                    ForEach(favorites, id: \.self) { ShareListRow(name: $0, mark: .remove) }
                    if done { ShareListRow(name: app, mark: .remove, isApp: true, highlighted: true) }
                }
                ShareSection("Suggestions") {
                    if !done { ShareListRow(name: app, mark: .add, isApp: true, ringed: true) }
                    ForEach(suggestions, id: \.self) { ShareListRow(name: $0, mark: .add) }
                }
            }
        case let .shareDone(app, favorites):
            ShareList(title: "Apps", action: "Done", done: done) {
                ShareSection("Favorites") {
                    ForEach(favorites, id: \.self) { ShareListRow(name: $0, mark: .remove) }
                    ShareListRow(name: app, mark: .remove, isApp: true)
                }
            }
        }
    }
}

private let ring = Color.blue
private let card = Color(white: 0.11)

private struct SettingsPage: View {
    let page: String
    let rows: [GuideRow]
    let target: Int
    let done: Bool

    var body: some View {
        VStack(spacing: 8) {
            Text(page)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white.opacity(0.7))
            VStack(spacing: 0) {
                ForEach(rows.indices, id: \.self) { index in
                    row(rows[index], isTarget: index == target)
                    if index < rows.count - 1 {
                        Divider().overlay(Color.white.opacity(0.15)).padding(.leading, 14)
                    }
                }
            }
            .background(card, in: RoundedRectangle(cornerRadius: 14))
        }
    }

    private func row(_ row: GuideRow, isTarget: Bool) -> some View {
        let isOn = row.kind == .choice
            ? (isTarget ? done : row.isOn && !done)
            : row.isOn || (isTarget && done)
        return HStack {
            Text(row.label).font(.system(size: 15)).foregroundStyle(.white).lineLimit(1)
            Spacer()
            switch row.kind {
            case .toggle:
                Capsule()
                    .fill(isOn ? Color.green : Color(white: 0.3))
                    .frame(width: 46, height: 28)
                    .overlay(alignment: isOn ? .trailing : .leading) {
                        Circle().fill(.white).padding(2)
                    }
                    .padding(4)
                    .overlay {
                        if isTarget { Capsule().stroke(ring, lineWidth: 3) }
                    }
            case .choice:
                Image(systemName: "checkmark")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color.blue)
                    .opacity(isOn ? 1 : 0)
                    .padding(8)
                    .overlay {
                        if isTarget { Circle().stroke(ring, lineWidth: 3) }
                    }
            case .link:
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.4))
                    .padding(8)
                    .overlay {
                        if isTarget { Circle().stroke(ring, lineWidth: 3) }
                    }
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .background(isTarget && row.kind == .link && done ? Color.white.opacity(0.12) : .clear)
    }
}

/// A bottom toolbar: back, forward, Share (ringed), bookmarks, tabs.
private struct ShareButtonBar: View {
    let done: Bool

    var body: some View {
        VStack(spacing: 0) {
            RoundedRectangle(cornerRadius: 10).fill(card).frame(height: 90)
                .overlay(alignment: .bottom) {
                    if done {
                        // The sheet starting to rise.
                        UnevenRoundedRectangle(topLeadingRadius: 14, topTrailingRadius: 14)
                            .fill(Color(white: 0.2)).frame(height: 36)
                    }
                }
            HStack {
                ForEach(["chevron.left", "chevron.right", "square.and.arrow.up", "book", "square.on.square"], id: \.self) { name in
                    let isShare = name == "square.and.arrow.up"
                    Image(systemName: name)
                        .font(.system(size: 20, weight: .regular))
                        .foregroundStyle(isShare ? Color.blue : .white.opacity(0.5))
                        .frame(width: 44, height: 44)
                        .background(isShare && done ? Color.white.opacity(0.15) : .clear, in: Circle())
                        .overlay { if isShare { Circle().stroke(ring, lineWidth: 3) } }
                        .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 8)
        }
    }
}

/// An app's icon as the share sheet draws it: a rounded square and its name.
private struct ShareAppIcon: View {
    let name: String
    var symbol: String?

    var body: some View {
        VStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .fill(symbol == nil ? Color(white: 0.28) : Color(white: 0.2))
                .frame(width: 56, height: 56)
                .overlay {
                    if let symbol {
                        Image(systemName: symbol).font(.system(size: 22, weight: .semibold)).foregroundStyle(.white)
                    } else {
                        Text(name.prefix(1)).font(.system(size: 24, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
                    }
                }
            Text(name).font(.system(size: 11)).foregroundStyle(.white.opacity(0.8)).lineLimit(1)
        }
        .frame(width: 66)
    }
}

/// The sheet's row of apps, scrolled to its end, with More ringed.
private struct ShareAppsRow: View {
    let apps: [String]
    let done: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                ForEach(apps.suffix(3), id: \.self) { ShareAppIcon(name: $0) }
                ShareAppIcon(name: "More", symbol: "ellipsis")
                    .overlay(alignment: .top) {
                        RoundedRectangle(cornerRadius: 15, style: .continuous)
                            .stroke(ring, lineWidth: 3)
                            .frame(width: 62, height: 62)
                            .offset(y: -3)
                    }
                    .scaleEffect(done ? 0.92 : 1)
            }
            .padding(.vertical, 12)
            .padding(.horizontal, 8)
            .frame(maxWidth: .infinity)
            .background(card, in: RoundedRectangle(cornerRadius: 14))
            ForEach(["Copy", "Add to Reading List"], id: \.self) { action in
                Text(action).font(.system(size: 15)).foregroundStyle(.white.opacity(0.5))
                    .padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 34, alignment: .leading)
                    .background(card, in: RoundedRectangle(cornerRadius: 10))
            }
        }
    }
}

/// The share sheet's Apps list: a title bar with one action, then rows.
private struct ShareList<Content: View>: View {
    let title: String
    let action: String
    var ringAction = true
    let done: Bool
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 8) {
            ZStack {
                Text(title).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                HStack {
                    Spacer()
                    Text(action)
                        .font(.system(size: 15, weight: action == "Done" ? .semibold : .regular))
                        .foregroundStyle(Color.blue)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(ringAction && done ? Color.white.opacity(0.15) : .clear, in: Capsule())
                        .overlay { if ringAction { Capsule().stroke(ring, lineWidth: 3) } }
                }
            }
            VStack(spacing: 6) { content }
        }
    }
}

private struct ShareSection<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    init(_ title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title.uppercased()).font(.system(size: 11, weight: .semibold)).foregroundStyle(.white.opacity(0.5))
                .padding(.leading, 14)
            VStack(spacing: 0) { content }
                .background(card, in: RoundedRectangle(cornerRadius: 12))
        }
    }
}

private struct ShareListRow: View {
    enum Mark { case none, add, remove }
    let name: String
    var mark: Mark = .none
    /// The app the guide is for, drawn in its accent color.
    var isApp = false
    var ringed = false
    var highlighted = false

    var body: some View {
        HStack(spacing: 10) {
            switch mark {
            case .add:
                Image(systemName: "plus.circle.fill").foregroundStyle(.white, .green)
                    .font(.system(size: 20))
                    .overlay { if ringed { Circle().stroke(ring, lineWidth: 3).frame(width: 32, height: 32) } }
            case .remove:
                Image(systemName: "minus.circle.fill").foregroundStyle(.white, .red).font(.system(size: 20))
            case .none:
                EmptyView()
            }
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .fill(isApp ? Color.accentColor : Color(white: 0.28)).frame(width: 26, height: 26)
                .overlay { Text(name.prefix(1)).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.8)) }
            Text(name).font(.system(size: 15)).foregroundStyle(.white).lineLimit(1)
            Spacer()
            if mark == .remove {
                Image(systemName: "line.3.horizontal").foregroundStyle(.white.opacity(0.35))
            } else if mark == .none {
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.3))
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 32)
        .background(highlighted ? Color.green.opacity(0.18) : .clear)
    }
}
