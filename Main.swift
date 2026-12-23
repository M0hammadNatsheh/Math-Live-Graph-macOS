import AppKit
import WebKit
import ScreenCaptureKit
import CoreMedia
import AVFoundation
import CoreAudio
import Darwin
import IOKit
import IOKit.ps

final class AudioSpectrum: NSObject, SCStreamOutput, SCStreamDelegate {
    private var stream: SCStream?
    private var tapID: AudioObjectID = kAudioObjectUnknown
    private var aggregateID: AudioObjectID = kAudioObjectUnknown
    private var ioProc: AudioDeviceIOProcID?
    private var inputFormat = AudioStreamBasicDescription()
    private var backend = ""
    var onBackend: ((String) -> Void)?
    private var lastDiagnostic = Date.distantPast
    var onDiagnostic: ((String) -> Void)?
    private var samples = [Float]()
    private var sampleRate = 48000.0
    private let queue = DispatchQueue(label: "wallpaper.audio")
    var onSpectrum: (([Double]) -> Void)?
    var onError: ((Error) -> Void)?
    @MainActor func start() async throws {
        if #available(macOS 14.2, *) {
            do {
                try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
                    DispatchQueue.global(qos: .userInitiated).async {
                        do { try self.startCoreAudio(); cont.resume() }
                        catch { self.stopCoreAudio(); cont.resume(throwing: error) }
                    }
                }
                backend = "Core Audio"
                onBackend?(backend)
                return
            } catch {
                onDiagnostic?("Core Audio unavailable; trying ScreenCaptureKit: " + error.localizedDescription)
            }
        }
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        guard let display = content.displays.first else { throw NSError(domain: "Wallpaper", code: 1, userInfo: [NSLocalizedDescriptionKey: "No display available"]) }
        let filter = SCContentFilter(display: display, excludingWindows: [])
        let config = SCStreamConfiguration()
        config.capturesAudio = true
        config.excludesCurrentProcessAudio = true
        config.sampleRate = 48000
        config.channelCount = 2
        config.width = 32
        config.height = 32
        config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
        config.queueDepth = 3
        let s = SCStream(filter: filter, configuration: config, delegate: self)
        try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
        try s.addStreamOutput(self, type: .audio, sampleHandlerQueue: queue)
        try await s.startCapture()
        stream = s
        backend = "ScreenCaptureKit"
        onBackend?(backend)
    }
    @MainActor func stop() async {
        if let s = stream { try? await s.stopCapture() }
        stream = nil
        await withCheckedContinuation { (cont: CheckedContinuation<Void,Never>) in
            DispatchQueue.global(qos:.utility).async {
                self.stopCoreAudio()
                self.queue.async { self.samples.removeAll(); cont.resume() }
            }
        }
    }
    private func check(_ code: OSStatus, _ context: String) throws {
        if code != noErr { throw NSError(domain:"Core Audio", code:Int(code), userInfo:[NSLocalizedDescriptionKey: context + " (\(code))"]) }
    }
    @available(macOS 14.2, *)
    private func startCoreAudio() throws {
        var pid = ProcessInfo.processInfo.processIdentifier
        var own: AudioObjectID = kAudioObjectUnknown
        var size = UInt32(MemoryLayout<AudioObjectID>.size)
        var address = AudioObjectPropertyAddress(mSelector:kAudioHardwarePropertyTranslatePIDToProcessObject,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain)
        _ = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, UInt32(MemoryLayout<pid_t>.size), &pid, &size, &own)
        let tap = CATapDescription(stereoGlobalTapButExcludeProcesses: own == kAudioObjectUnknown ? [] : [own])
        tap.name = "Math Live Graph Audio"
        tap.isPrivate = true
        tap.muteBehavior = .unmuted
        try check(AudioHardwareCreateProcessTap(tap,&tapID), "Create system audio tap")
        address = AudioObjectPropertyAddress(mSelector:kAudioTapPropertyFormat,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain)
        size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        try check(AudioObjectGetPropertyData(tapID,&address,0,nil,&size,&inputFormat), "Read tap audio format")
        sampleRate = inputFormat.mSampleRate
        let spec: [String:Any] = [
            kAudioAggregateDeviceNameKey: "Math Live Graph (private)",
            kAudioAggregateDeviceUIDKey: UUID().uuidString,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceIsStackedKey: false,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey:tap.uuid.uuidString,kAudioSubTapDriftCompensationKey:true]]
        ]
        try check(AudioHardwareCreateAggregateDevice(spec as CFDictionary,&aggregateID), "Create private audio device")
        try check(AudioDeviceCreateIOProcIDWithBlock(&ioProc,aggregateID,queue) { [weak self] _, input, _, _, _ in
            guard let self else { return }
            let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
            self.consume(list, format:self.inputFormat)
        }, "Connect to system audio")
        guard let ioProc else { throw NSError(domain:"Core Audio",code:-1) }
        try check(AudioDeviceStart(aggregateID,ioProc),"Start system audio")
    }
    private func stopCoreAudio() {
        if let ioProc, aggregateID != kAudioObjectUnknown {
            AudioDeviceStop(aggregateID,ioProc)
            AudioDeviceDestroyIOProcID(aggregateID,ioProc)
        }
        ioProc = nil
        if aggregateID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregateID); aggregateID = kAudioObjectUnknown }
        if #available(macOS 14.2,*), tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID); tapID = kAudioObjectUnknown }
    }
    func stream(_ stream: SCStream, didStopWithError error: Error) { onError?(error) }
    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .audio, buffer.isValid,
              let format = buffer.formatDescription,
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { return }
        do { try buffer.withAudioBufferList { list, _ in consume(list, format:asbd) } } catch {
            onDiagnostic?("Audio buffer decode failed: " + error.localizedDescription)
        }
    }
    private func consume(_ list: UnsafeMutableAudioBufferListPointer, format: AudioStreamBasicDescription) {
        guard format.mSampleRate > 0, let b = list.first, let pointer = b.mData else { return }
        sampleRate = format.mSampleRate
        let channels = max(1, Int(b.mNumberChannels))
        let bits = Int(format.mBitsPerChannel)
        let isFloat = format.mFormatFlags & kAudioFormatFlagIsFloat != 0
        let count = Int(b.mDataByteSize) / max(1,bits/8) / channels
        guard count > 0 else { return }
        for i in 0..<count {
            var v: Float = 0
            for c in 0..<channels {
                let offset = i*channels+c
                if isFloat && bits == 32 { v += pointer.assumingMemoryBound(to:Float.self)[offset] }
                else if isFloat && bits == 64 { v += Float(pointer.assumingMemoryBound(to:Double.self)[offset]) }
                else if bits == 16 { v += Float(pointer.assumingMemoryBound(to:Int16.self)[offset])/32768 }
                else if bits == 32 { v += Float(pointer.assumingMemoryBound(to:Int32.self)[offset])/2147483648 }
            }
            let value = v / Float(channels)
            samples.append(value.isFinite ? value : 0)
        }
        let n = 2048
        guard samples.count >= n else { return }
        let data = Array(samples.suffix(n))
        samples.removeAll(keepingCapacity: true)
        var re = [Double](repeating: 0, count: n), im = re
        for j in 0..<n { re[j] = Double(data[j]) * (0.5 - 0.5 * cos(2 * .pi * Double(j) / Double(n-1))) }
        var j = 0
        for i in 1..<n {
            var m = n >> 1
            while j & m != 0 { j ^= m; m >>= 1 }
            j ^= m
            if i < j { re.swapAt(i, j) }
        }
        var len = 2
        while len <= n {
            let angle = -2 * Double.pi / Double(len)
            for base in stride(from: 0, to: n, by: len) {
                for k in 0..<(len/2) {
                    let a = base+k, b = a+len/2, c = cos(angle*Double(k)), s = sin(angle*Double(k))
                    let r = re[b]*c-im[b]*s, m = re[b]*s+im[b]*c
                    re[b] = re[a]-r; im[b] = im[a]-m; re[a] += r; im[a] += m
                }
            }
            len *= 2
        }
        var bins = [Double]()
        for i in 0..<64 {
            let low = 30 * pow(16000.0/30, Double(i)/64)
            let high = 30 * pow(16000.0/30, Double(i+1)/64)
            let a = max(1, min(n/2-1, Int(low*Double(n)/sampleRate)))
            let b = min(n/2, max(a+1, Int(ceil(high*Double(n)/sampleRate))))
            var peak = 0.0
            for k in a..<b { peak = max(peak, hypot(re[k], im[k])*4/Double(n)) }
            bins.append(min(1, pow(peak*4, 0.7)))
        }
        onSpectrum?(bins + bins)
        if Date().timeIntervalSince(lastDiagnostic) > 1 {
            lastDiagnostic = Date()
            let squared = data.reduce(0.0) { (total: Double, value: Float) in total + Double(value)*Double(value) }
            let rms = sqrt(squared/Double(n))
            onDiagnostic?(String(format:"%.0f Hz · %.1f dBFS",sampleRate,20*log10(max(rms,0.000000001))))
        }
    }
}

final class DesktopWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class SystemMetrics {
    var lastTicks: [UInt64]?
    var lastNet: (UInt64, TimeInterval)?
    @MainActor func sample() -> [String:Any] {
        var data: [String:Any] = ["lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled]
        var cpu = host_cpu_load_info()
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info_data_t>.size / MemoryLayout<integer_t>.size)
        if withUnsafeMutablePointer(to: &cpu, { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, $0, &count) } }) == KERN_SUCCESS {
            let ticks = [cpu.cpu_ticks.0, cpu.cpu_ticks.1, cpu.cpu_ticks.2, cpu.cpu_ticks.3].map(UInt64.init)
            if let prev = lastTicks {
                let delta = zip(ticks,prev).map { $0 >= $1 ? $0 - $1 : 0 }
                let sum = delta.reduce(0,+)
                if sum > 0 { data["cpu"] = 100 * (1 - Double(delta[2])/Double(sum)) }
            }
            lastTicks = ticks
        }
        var vm = vm_statistics64()
        var n = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.size / MemoryLayout<integer_t>.size)
        if withUnsafeMutablePointer(to:&vm, { $0.withMemoryRebound(to: integer_t.self, capacity:Int(n)) { host_statistics64(mach_host_self(), HOST_VM_INFO64, $0, &n) } }) == KERN_SUCCESS {
            let free = Double(UInt64(vm.free_count) + UInt64(vm.inactive_count) + UInt64(vm.speculative_count)) * Double(vm_kernel_page_size)
            data["ram"] = max(0,min(100,100*(1-free/Double(ProcessInfo.processInfo.physicalMemory))))
        }
        var list: UnsafeMutablePointer<ifaddrs>?
        if getifaddrs(&list) == 0 {
            var total: UInt64 = 0
            var cursor = list
            while let entry = cursor {
                let p = entry.pointee
                if let addr = p.ifa_addr, addr.pointee.sa_family == UInt8(AF_LINK), let raw = p.ifa_data, String(cString:p.ifa_name).hasPrefix("en") {
                    let info = raw.assumingMemoryBound(to: if_data.self).pointee
                    total += UInt64(info.ifi_ibytes) + UInt64(info.ifi_obytes)
                }
                cursor = p.ifa_next
            }
            freeifaddrs(list)
            let now = ProcessInfo.processInfo.systemUptime
            if let (prev, time) = lastNet, total >= prev, now > time { data["net"] = Double(total-prev)/(now-time)/1_000_000 }
            lastNet = (total,now)
        }
        var iterator: io_iterator_t = 0
        if IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOAccelerator"), &iterator) == KERN_SUCCESS {
            defer { IOObjectRelease(iterator) }
            while true {
                let service = IOIteratorNext(iterator)
                if service == 0 { break }
                defer { IOObjectRelease(service) }
                if let stats = IORegistryEntryCreateCFProperty(service,"PerformanceStatistics" as CFString,kCFAllocatorDefault,0)?.takeRetainedValue() as? [String:Any] {
                    for key in ["Device Utilization %","GPU Activity(%)","GPU Utilization %"] {
                        if let value = stats[key] as? NSNumber { data["gpu"] = max(0,min(100,value.doubleValue)); break }
                    }
                }
                if data["gpu"] != nil { break }
            }
        }
        if let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(), let type = IOPSGetProvidingPowerSourceType(info)?.takeUnretainedValue() {
            data["battery"] = (type as String) == kIOPSBatteryPowerValue
        }
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier?.lowercased() ?? ""
        data["gaming"] = ["steam","shadow","battle.net","xplane","roblox","msfs","minecraft","crossover","whisky"].contains { front.contains($0) }
        return data
    }
}

// Music's scripting dictionary exposes one lyrics text field per track.
// Keep the reply in memory for one poll and bound the wait even if Music hangs.
private final class MusicLyricsRead: @unchecked Sendable {
    private let ready = DispatchSemaphore(value: 0)
    private var text = ""

    static func read(title: String, artist: String, duration: Double) -> String {
        let reply = MusicLyricsRead()
        DispatchQueue.global(qos: .utility).async {
            defer { reply.ready.signal() }
            let script = """
            if application "Music" is not running then return {}
            tell application "Music"
                with timeout of 1 second
                    try
                        set songRef to current track
                        set songTitle to name of songRef
                        set songArtist to artist of songRef
                        set songLength to duration of songRef
                        set lyricText to lyrics of songRef
                        if lyricText is missing value then return {}
                        if (name of current track) is not songTitle then return {}
                        if (artist of current track) is not songArtist then return {}
                        return {songTitle, songArtist, songLength, lyricText as text}
                    on error
                        return {}
                    end try
                end timeout
            end tell
            """
            var failure: NSDictionary?
            guard let result = NSAppleScript(source:script)?.executeAndReturnError(&failure),
                  result.numberOfItems == 4,
                  result.atIndex(1)?.stringValue == title,
                  result.atIndex(2)?.stringValue == artist,
                  let length = result.atIndex(3)?.doubleValue, abs(length-duration) < 1,
                  let raw = result.atIndex(4)?.stringValue, raw.utf8.count <= 512_000 else { return }
            reply.text = raw.replacingOccurrences(of: "\r\n", with: "\n")
                .replacingOccurrences(of: "\r", with: "\n")
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        // Only the worker mutates text. Never access its result after a timeout.
        guard reply.ready.wait(timeout: .now() + .milliseconds(650)) == .success else { return "" }
        return reply.text
    }
}

@MainActor final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    var windows = [DesktopWindow]()
    var views = [WKWebView]()
    var status: NSStatusItem!
    var audioItem: NSMenuItem!
    var checkItem: NSMenuItem!
    var sourceName = "Audio"
    var lastSignal = Date.distantPast
    var receivedPackets = 0
    var diagnostic = "Not enabled"
    var diagnosticWindow: NSWindow?
    var diagnosticLabel: NSTextField?
    var audio = AudioSpectrum()
    var readyForAudio = false
    var enabled = false
    var starting = false
    var preview = false
    var preset = UserDefaults.standard.string(forKey: "preset") ?? "auto"
    var safe = UserDefaults.standard.object(forKey: "safe") as? Bool ?? true
    var idleTimer: Timer?
    var mediaTimer: Timer?
    var metadataItem: NSMenuItem!
    var mediaEnabled = false
    var mediaBusy = false
    var mediaLast = ""
    var coverRequested = ""
    var coverRetryAfter = Date.distantPast
    var coverRequest: URLSessionDataTask?
    var trackStatus = "Track info off"
    var lyricStatus = "Not requested"
    private var musicLyricsStatus = "Waiting for a track"
    private var musicLyricsIdentity = ""
    private var lyricsEnabled: Bool {
        let defaults = projectProperties["lyrics"] as? [String:Any]
        return (preferences["lyrics"] as? Bool) ?? (defaults?["value"] as? Bool) ?? true
    }
    var lastLyricCheck = Date.distantPast
    var mediaError = ""
    var mediaState = 0
    var preferences: [String: Any] = UserDefaults.standard.dictionary(forKey: "wallpaperPreferences") ?? [:]
    var settingsWindow: NSWindow?
    var settingsView: WKWebView?
    var projectProperties: [String: Any] = [:]
    var metrics = SystemMetrics()
    var metricsTimer: Timer?
    var mouseTimer: Timer?
    var lastMouse = ""
    var profiles: [String:[String:Any]] = UserDefaults.standard.dictionary(forKey:"visualProfiles") as? [String:[String:Any]] ?? [:]
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        if !UserDefaults.standard.bool(forKey:"adaptiveStyleV17") {
            preset = "auto"; preferences["preset"] = "auto"; preferences["lyricsautosync2"] = false
            for key in ["idleface","idlegestures","musicface","mfpeek","mfsync","mfbang","mfreact","mfcut"] { preferences[key] = false }
            preferences["giantface"] = "off"
            UserDefaults.standard.set(preferences, forKey:"wallpaperPreferences")
            UserDefaults.standard.set("auto",forKey:"preset")
            UserDefaults.standard.set(true,forKey:"adaptiveStyleV17")
        }
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        status.button?.title = "∿"
        status.button?.toolTip = "Math Live Graph"
        let menu = NSMenu()
        menu.addItem(withTitle: "Settings…", action: #selector(showSettings), keyEquivalent: "")
        let timing = NSMenu()
        for (label, selector) in [("Earlier by 0.2s", #selector(lyricsEarlier)), ("Later by 0.2s", #selector(lyricsLater)), ("Reset song offset", #selector(resetLyrics))] {
            let item = timing.addItem(withTitle:label, action:selector, keyEquivalent:""); item.target = self
        }
        let timingItem = menu.addItem(withTitle:"Lyrics Timing", action:nil, keyEquivalent:"")
        timingItem.submenu = timing
        menu.addItem(.separator())
        audioItem = menu.addItem(withTitle: "Enable System Audio…", action: #selector(toggleAudio), keyEquivalent: "")
        metadataItem = menu.addItem(withTitle: "Enable Music Track Info…", action: #selector(toggleMetadata), keyEquivalent: "")
        checkItem = menu.addItem(withTitle: "Audio Diagnostics…", action: #selector(showDiagnostics), keyEquivalent: "")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Made by M0hammadnatsheh ↗", action: #selector(openAuthor), keyEquivalent: "")
        menu.addItem(withTitle: "Quit Wallpaper", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        for item in menu.items where item.action != #selector(NSApplication.terminate(_:)) { item.target = self }
        status.menu = menu
        if let url = Bundle.main.resourceURL?.appendingPathComponent("Wallpaper/project.json"),
           let data = try? Data(contentsOf: url), let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let general = json["general"] as? [String:Any], let props = general["properties"] as? [String:Any] { projectProperties = props }
        audio.onSpectrum = { [weak self] values in
            // Numbers only; no captured audio is stored or transmitted.
            let payload = String(describing: values)
            let js = "window.__macAudio?.(\(payload)); window.MacVisuals?.signal(\(payload));"
            DispatchQueue.main.async {
                guard let self else { return }
                self.receivedPackets += 1
                if values.max() ?? 0 > 0.0001 { self.lastSignal = Date() }
                self.views.forEach { view in view.evaluateJavaScript(js) { _, error in
                    if let error { self.diagnostic = "Wallpaper bridge: " + error.localizedDescription }
                }}
            }
        }
        audio.onBackend = { [weak self] name in DispatchQueue.main.async { self?.sourceName = name } }
        audio.onDiagnostic = { [weak self] info in DispatchQueue.main.async { self?.diagnostic = info } }
        audio.onError = { [weak self] err in DispatchQueue.main.async { self?.audioFailed(err) } }
        rebuild()
        showSettings()
        toggleAudio()
        enableTrackInfo()
        NotificationCenter.default.addObserver(self, selector: #selector(rebuild), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        metricsTimer = Timer.scheduledTimer(withTimeInterval:1, repeats:true) { [weak self] _ in
            Task { @MainActor in
                guard let self, let payload = self.json(self.metrics.sample()) else { return }
                self.views.forEach { $0.evaluateJavaScript("window.MacVisuals?.feed(\(payload))", completionHandler:nil) }
            }
        }
        mouseTimer = Timer.scheduledTimer(withTimeInterval:0.075, repeats:true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let pt = NSEvent.mouseLocation
                let key = "\(Int(pt.x))|\(Int(pt.y))"
                guard key != self.lastMouse else { return }
                self.lastMouse = key
                for (win,view) in zip(self.windows,self.views) {
                    let r = win.frame
                    let x = (pt.x-r.minX)/r.width, y = 1-(pt.y-r.minY)/r.height
                    view.evaluateJavaScript("window.MacVisuals?.motion(\(x),\(y),\(r.contains(pt)))", completionHandler:nil)
                }
            }
        }
        idleTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.updateDiagnostic()
                guard !self.enabled, !self.preview else { return }
                self.views.forEach { $0.evaluateJavaScript("window.__macAudio?.(Array(128).fill(0))", completionHandler: nil) }
            }
        }
    }
    func updateDiagnostic() {
        if enabled {
            let live = Date().timeIntervalSince(lastSignal) < 2
            status.button?.title = live ? "∿ ♪" : "∿"
            diagnosticLabel?.stringValue = "\(sourceName) — \(live ? "Signal received" : "No signal yet")\n\(diagnostic)\nSpectrum packets: \(receivedPackets)"
        } else {
            status.button?.title = "∿"
            diagnosticLabel?.stringValue = "System audio is off.\nClick Start / Reconnect to activate."
        }
        if Date().timeIntervalSince(lastLyricCheck) > 1.0, let view = views.first {
            lastLyricCheck = Date()
            view.evaluateJavaScript("window.LG?.LY?.status ?? 'Wallpaper loading'") { [weak self] result, error in
                if let value = result as? String { self?.lyricStatus = value }
            }
        }
        diagnosticLabel?.stringValue += "\n\nTrack: " + trackStatus + "\nLyrics: " + lyricStatus + "\nMusic.app lyrics: " + musicLyricsStatus
    }
    @objc func openAuthor() {
        NSWorkspace.shared.open(URL(string: "https://github.com/M0hammadNatsheh")!)
    }

    @objc func showDiagnostics() {
        if diagnosticWindow == nil {
            let w = NSWindow(contentRect:NSRect(x:0,y:0,width:540,height:325), styleMask:[.titled,.closable], backing:.buffered,defer:false)
            w.title = "Math Live Graph — Audio"; w.center(); w.isReleasedWhenClosed = false
            let label = NSTextField(wrappingLabelWithString:"Checking audio…")
            label.frame = NSRect(x:20,y:110,width:500,height:190); label.font = .monospacedSystemFont(ofSize:13,weight:.regular)
            let button = NSButton(title:"Start / Reconnect",target:self,action:#selector(reconnect))
            button.frame = NSRect(x:20,y:20,width:170,height:30)
            let track = NSButton(title:"Connect Song / Lyrics",target:self,action:#selector(reconnectMetadata))
            track.frame = NSRect(x:205,y:20,width:180,height:30)
            let earlier = NSButton(title:"Lyrics Earlier 0.2s",target:self,action:#selector(lyricsEarlier))
            earlier.frame = NSRect(x:20,y:65,width:145,height:30)
            let later = NSButton(title:"Lyrics Later 0.2s",target:self,action:#selector(lyricsLater))
            later.frame = NSRect(x:170,y:65,width:145,height:30)
            let reset = NSButton(title:"Reset Offset",target:self,action:#selector(resetLyrics))
            reset.frame = NSRect(x:320,y:65,width:105,height:30)
            let hide = NSButton(title:"Hide",target:self,action:#selector(hideDiagnostic))
            hide.frame = NSRect(x:440,y:20,width:80,height:30)
            let editor = NSButton(title:"Settings",target:self,action:#selector(showSettings))
            editor.frame = NSRect(x:430,y:65,width:90,height:30)
            for control in [label,button,track,earlier,later,reset,hide,editor] { w.contentView?.addSubview(control) }
            diagnosticLabel = label; diagnosticWindow = w
        }
        updateDiagnostic()
        diagnosticWindow?.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps:true)
    }
    @objc func hideDiagnostic() { diagnosticWindow?.orderOut(nil) }
    @objc func lyricsEarlier() { views.forEach { $0.evaluateJavaScript("window.LG?.lyNudge(-0.2)",completionHandler:nil) } }
    @objc func lyricsLater() { views.forEach { $0.evaluateJavaScript("window.LG?.lyNudge(0.2)",completionHandler:nil) } }
    @objc func resetLyrics() { views.forEach { $0.evaluateJavaScript("window.LG?.lyNudge(null)",completionHandler:nil) } }
    @objc func reconnect() {
        if starting { return }
        Task {
            if enabled { enabled=false; await audio.stop() }
            receivedPackets=0; lastSignal = .distantPast; diagnostic="Connecting…"
            toggleAudio()
        }
    }
    @objc func rebuild() {
        windows.forEach { $0.orderOut(nil) }; windows.removeAll(); views.removeAll()
        guard let folder = Bundle.main.resourceURL?.appendingPathComponent("Wallpaper") else { return }
        for screen in NSScreen.screens {
            let config = WKWebViewConfiguration()
            config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name:"lyricsFetch")
            config.mediaTypesRequiringUserActionForPlayback = []
            let js = """
            const originalFetch = window.fetch.bind(window);
            window.fetch = function(input, options) {
              const url = typeof input === 'string' ? input : input.url;
              if (typeof url === 'string' && (url.startsWith('https://lrclib.net/api/get?') || url.startsWith('https://lrclib.net/api/search?'))) {
                return window.webkit.messageHandlers.lyricsFetch.postMessage(url).then(r => new Response(r.body, {status:r.status, headers:{'Content-Type':'application/json'}}));
              }
              return originalFetch(input, options);
            };
            window.__macAudio = null;
            window.__macClock = function(e) {
                const g = window.LG;
                if (!g) { window.__macTimeline?.(e); return; }
                const m = g.media, now = performance.now(), current = g.mediaPos();
                const age = Math.max(0,(Date.now()-Number(e.sampledAt))/1000), duration=Number(e.duration);
                if (!Number.isFinite(age)||!Number.isFinite(duration)||duration<=0||age>3.0) return;
                if (m.nativeSampleAt && Number(e.sampledAt)<=m.nativeSampleAt) return;
                const fresh=Number(e.position)+(e.state===1?age:0);
                if(!Number.isFinite(fresh))return;
                const sameTrack=m.nativeKey===e.key&&m.timeline&&Math.abs(m.dur-duration)<0.1;
                const error=fresh-current, changedState=m.nativeState!==e.state;
                const snap=!sameTrack||changedState||e.state!==1||Math.abs(error)>0.9;
                // Absolute player samples correct the clock repeatedly, with bounded normal jitter.
                m.pos=snap?fresh:current+Math.max(-0.055,Math.min(0.055,error*0.32));
                m.pos=Math.max(0,Math.min(duration,m.pos));m.posAt=now;
                m.state=e.state;m.nativeState=e.state;m.gotPlayback=true;m.dur=duration;m.timeline=true;
                m.nativeClock=true;m.nativeKey=e.key;m.nativeSampleAt=Number(e.sampledAt);
                if(snap&&sameTrack&&Math.abs(error)>0.9){g.LY.idx=-1;g.LY.wIdx=-1;g.LY.cur=null;g.LY.words=[];g.LY.pres=[];g.LSY.off=0;g.LSY.tgt=0;}
                g.TL.n++;g.TL.w=0.05;
            };
            window.wallpaperRegisterAudioListener = function(callback) { window.__macAudio = callback; };
            for (const type of ['Properties','Playback','Timeline','Thumbnail','Status']) {
                window['wallpaperRegisterMedia'+type+'Listener'] = fn => { window['__mac'+type] = fn; };
            }
            """
            if !preview {
                config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
            let web = WKWebView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: config)
            web.navigationDelegate = self
            web.autoresizingMask = [.width, .height]
            let win = DesktopWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false, screen: screen)
            win.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) - 1)
            win.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            win.isOpaque = true
            win.backgroundColor = .black
            win.hasShadow = false; win.ignoresMouseEvents = true; win.isReleasedWhenClosed = false
            win.contentView = web
            win.setFrame(screen.frame, display: true)
            windows.append(win); views.append(web)
            web.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo: folder)
            win.orderFrontRegardless()
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === settingsView { sendSettings(); return }
        applySettings(to: webView)
        mediaLast = ""; coverRequested = ""; mediaState = 0
    }
    func effectiveSettings() -> [String:Any] {
        var values: [String:Any] = [:]
        for (key, spec) in projectProperties {
            if let p = spec as? [String:Any], let v = p["value"] { values[key] = v }
        }
        values["preset"] = preset
        values["photosensitivity"] = safe ? "high" : "low"
        values["reduceflashing"] = safe
        values["lyricsautosync2"] = false
        values["lyricslead"] = 0
        values["lyricsopacity"] = 50
        for (key,value) in preferences { values[key] = value }
        // The visible motion setting takes precedence over an old saved flag.
        values["reduceflashing"] = (values["photosensitivity"] as? String) != "low"
        for key in ["idleface","idlegestures","musicface","mfpeek","mfsync","mfbang","mfreact","mfcut"] { values[key] = false }
        values["giantface"] = "off"
        return values
    }
    func applyEnhancements(to view: WKWebView) {
        if let payload = json(effectiveSettings()) {
            view.evaluateJavaScript("window.MacVisuals?.setCfg(\(payload))", completionHandler:nil)
        }
    }
    func applySettings(to view: WKWebView) {
        let values = effectiveSettings()
        let props = values.mapValues { ["value": $0] }
        if let data = try? JSONSerialization.data(withJSONObject: props), let json = String(data: data, encoding: .utf8) {
            view.evaluateJavaScript("window.wallpaperPropertyListener?.applyUserProperties(\(json)); window.wallpaperPropertyListener?.applyGeneralProperties({fps:30});", completionHandler: nil)
        }
        applyEnhancements(to:view)
    }
    @objc func changeMode(_ sender: NSMenuItem) {
        preferences["macmode"] = sender.representedObject as? String ?? "cinematic"
        UserDefaults.standard.set(preferences, forKey:"wallpaperPreferences")
        views.forEach { applyEnhancements(to:$0) }
        sendSettings()
    }
    @objc func changePreset(_ sender: NSMenuItem) { preset = sender.representedObject as? String ?? "normal"; preferences["preset"] = preset; saveSettings(); sendSettings() }
    @objc func toggleSafe(_ sender: NSMenuItem) { safe.toggle(); sender.state = safe ? .on : .off; preferences["photosensitivity"] = safe ? "high" : "low"; preferences["reduceflashing"] = safe; saveSettings(); sendSettings() }
    @objc func toggleDemo() {
        preview.toggle()
        if preview && enabled { enabled = false; Task { await audio.stop() }; audioItem.title = "Enable System Audio…" }
        rebuild()
    }
    @objc func toggleAudio() {
        guard !starting else { return }
        if enabled {
            enabled = false; audioItem.title = "Enable System Audio…"; Task { await audio.stop() }; return
        }
        if preview { preview = false; rebuild() }
        starting = true; audioItem.title = "Connecting System Audio…"
        Task {
            do { try await audio.start(); enabled = true; audioItem.title = "Disable System Audio" }
            catch { audioFailed(error) }
            starting = false
        }
    }

    func json(_ value: Any) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) else { return nil }
        return String(data: data, encoding: .utf8)
    }
    func saveSettings() {
        UserDefaults.standard.set(preferences, forKey: "wallpaperPreferences")
        views.forEach { applySettings(to: $0) }
    }
    func sendSettings() {
        var values = preferences
        if values["photosensitivity"] == nil { values["photosensitivity"] = safe ? "high" : "low" }
        if values["preset"] == nil { values["preset"] = preset }
        if values["lyricsautosync2"] == nil { values["lyricsautosync2"] = false }
        if values["lyricslead"] == nil { values["lyricslead"] = 0 }
        if values["lyricsopacity"] == nil { values["lyricsopacity"] = 50 }
        if let a = json(projectProperties), let b = json(values), let c = json(profiles) { settingsView?.evaluateJavaScript("window.loadSettings?.(\(a),\(b),\(c))", completionHandler: nil) }
    }
    @objc func showSettings() {
        if let w = settingsWindow { sendSettings(); w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true); return }
        let c = WKWebViewConfiguration()
        c.userContentController.add(self, name: "settings")
        let w = NSWindow(contentRect: CGRect(x: 0,y: 0,width: 560,height: 655), styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
        w.title = "Math Live Graph Settings"; w.isReleasedWhenClosed = false; w.center()
        let v = WKWebView(frame: w.contentView!.bounds, configuration: c); v.navigationDelegate = self
        w.contentView = v; settingsWindow = w; settingsView = v
        if let url = Bundle.main.resourceURL?.appendingPathComponent("settings.html") { v.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) }
        w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard mediaEnabled, message.name == "lyricsFetch", let raw = message.body as? String,
              let url = URL(string:raw), url.scheme == "https", url.host == "lrclib.net",
              ["/api/get","/api/search"].contains(url.path) else { replyHandler(nil,"Invalid lyrics request"); return }
        var request = URLRequest(url:url, timeoutInterval:15)
        request.setValue("MathLiveGraphMac/1.9", forHTTPHeaderField:"User-Agent")
        URLSession.shared.dataTask(with:request) { data,response,error in
            DispatchQueue.main.async {
                if let error { replyHandler(nil,error.localizedDescription); return }
                guard let status = (response as? HTTPURLResponse)?.statusCode, let data, data.count < 4_000_000, let body = String(data:data,encoding:.utf8) else { replyHandler(nil,"Invalid response"); return }
                replyHandler(["status":status,"body":body],nil)
            }
        }.resume()
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String:Any] else { return }
        if body["author"] as? Bool == true { openAuthor(); return }
        if body["original"] as? Bool == true {
            NSWorkspace.shared.open(URL(string: "https://steamcommunity.com/sharedfiles/filedetails/?id=3853088521")!)
            return
        }
        if body["nextScene"] as? Bool == true {
            views.forEach { $0.evaluateJavaScript("window.Cinema?.nextScene()", completionHandler: nil) }
            return
        }
        if body["close"] as? Bool == true { settingsWindow?.orderOut(nil); diagnosticWindow?.orderOut(nil); return }
        if body["resetOffset"] as? Bool == true { resetLyrics(); return }
        if let n = body["nudge"] as? Double { if n < 0 { lyricsEarlier() } else if n > 0 { lyricsLater() }; return }
        if let name = body["saveProfile"] as? String, !name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {
            profiles[String(name.prefix(80))] = effectiveSettings()
            UserDefaults.standard.set(profiles, forKey:"visualProfiles"); sendSettings(); return
        } else if let name = body["loadProfile"] as? String, let profile = profiles[name] {
            preferences = profile; saveSettings(); sendSettings(); return
        } else if body["reset"] as? Bool == true { preferences = ["photosensitivity":"high","reduceflashing":true]; preset = "auto"; safe = true }
        else if let key = body["key"] as? String, projectProperties[key] != nil, let value = body["value"] {
            preferences[key] = value
            if key == "photosensitivity" {
                preferences["reduceflashing"] = (value as? String) != "low"
                saveSettings()
                return
            }
            UserDefaults.standard.set(preferences, forKey: "wallpaperPreferences")
            if let data = json([key:["value":value]]) {
                views.forEach { $0.evaluateJavaScript("window.wallpaperPropertyListener?.applyUserProperties(\(data))", completionHandler: nil) }
            }
            views.forEach { applyEnhancements(to:$0) }
            return
        }
        saveSettings()
        sendSettings()
    }
    @objc func toggleMetadata() {
        if mediaEnabled {
            clearSong(); mediaEnabled = false; mediaTimer?.invalidate(); mediaTimer = nil; metadataItem.title = "Enable Music Track Info…"
            views.forEach { $0.evaluateJavaScript("window.__macStatus?.({enabled:false})", completionHandler: nil) }
            return
        }
        let a = NSAlert(); a.messageText = "Enable music track information?"
        a.informativeText = "This reads song title, artist, playback position and cover art from Apple Music or Spotify. The original wallpaper can use track information to look up lyrics and music metadata online. macOS may ask for permission to control your music app."
        a.addButton(withTitle:"Enable"); a.addButton(withTitle:"Cancel")
        NSApp.activate(ignoringOtherApps: true)
        guard a.runModal() == .alertFirstButtonReturn else { return }
        enableTrackInfo()
    }
    @objc func reconnectMetadata() {
        mediaTimer?.invalidate(); mediaTimer = nil; mediaEnabled = false
        mediaLast = ""; coverRequested = ""; mediaState = 0; enableTrackInfo()
    }
    func enableTrackInfo() {
        guard !mediaEnabled else { return }
        trackStatus = "Connecting to Music / Spotify…"
        mediaEnabled = true; metadataItem.title = "Disable Music Track Info"
        mediaTimer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in Task { @MainActor in self?.pollMedia() } }
        pollMedia()
    }
    // Fetch Spotify art independently of the time samples. Ignore late responses after a skip.
    func loadArtwork(_ url: URL, for key: String) {
        coverRequest?.cancel()
        let request = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad, timeoutInterval: 8)
        coverRequest = URLSession.shared.dataTask(with: request) { [weak self] bytes, response, _ in
            DispatchQueue.main.async {
                guard let self, self.mediaEnabled, self.mediaLast == key, self.coverRequested == key else { return }
                guard let bytes, !bytes.isEmpty, bytes.count < 5_000_000,
                      let mime = response?.mimeType, ["image/jpeg","image/png","image/webp"].contains(mime),
                      let data = self.json(["thumbnail":"data:" + mime + ";base64," + bytes.base64EncodedString()]) else {
                    self.coverRequested = ""
                    self.coverRetryAfter = Date().addingTimeInterval(12)
                    return
                }
                let js = "window.__macThumbnail?.(\(data)); window.MacVisuals?.setCover(\(data).thumbnail);"
                self.views.forEach { $0.evaluateJavaScript(js, completionHandler: nil) }
            }
        }
        coverRequest?.resume()
    }

    func clearSong() {
        musicLyricsIdentity = ""
        musicLyricsStatus = "Waiting for a track"
        guard !mediaLast.isEmpty || mediaState != 0 else { return }
        coverRequest?.cancel()
        mediaLast = ""; coverRequested = ""; mediaState = 0
        views.forEach { $0.evaluateJavaScript("window.__macAppleLyrics?.({key:'',text:''}); window.__macPlayback?.({state:0}); window.__macStatus?.({enabled:false})",completionHandler:nil) }
    }

    func pollMedia() {
        guard mediaEnabled, !mediaBusy else { return }
        let running = NSWorkspace.shared.runningApplications.compactMap { $0.bundleIdentifier }
        let players = [("com.apple.Music","Music"),("com.spotify.client","Spotify")].filter{ running.contains($0.0) }
        guard !players.isEmpty else { trackStatus = "No supported player running"; clearSong(); return }
        mediaBusy = true
        let last = Date() < coverRetryAfter ? mediaLast : coverRequested
        let oldTrack = mediaLast, oldIdentity = musicLyricsIdentity, wantLyrics = lyricsEnabled
        DispatchQueue.global(qos: .utility).async { [weak self] in
            var selected: [String:Any]?
            var reason = ""
            for (_,name) in players {
                let ms = name == "Spotify" ? "(duration of current track) / 1000" : "duration of current track"
                let script = """
                tell application "\(name)"
                    if player state is stopped then return {}
                    set myPlaybackCode to 2
                    if player state is playing then set myPlaybackCode to 1
                    return {name of current track, artist of current track, player position, \(ms), myPlaybackCode}
                end tell
                """
                var error: NSDictionary?
                let sampleStart = Date().timeIntervalSince1970 * 1000
                let result = NSAppleScript(source:script)?.executeAndReturnError(&error)
                guard let r = result, r.numberOfItems >= 5 else {
                    if let error { reason = name + ": " + (error["NSAppleScriptErrorMessage"] as? String ?? error.description) }
                    continue
                }
                let title = r.atIndex(1)?.stringValue ?? "", artist = r.atIndex(2)?.stringValue ?? ""
                let sampledAt = (sampleStart + Date().timeIntervalSince1970 * 1000) / 2
                let pos = r.atIndex(3)?.doubleValue ?? 0, dur = r.atIndex(4)?.doubleValue ?? 0
                let st = r.atIndex(5)?.int32Value ?? 0
                var info: [String:Any] = ["title":title,"artist":artist,"position":pos,"duration":dur,"state":st,"sampledAt":sampledAt]
                info["source"] = name
                if st == 1, last != title + "|" + artist {
                    var e: NSDictionary?
                    if name == "Music", let art = NSAppleScript(source:"tell application \"Music\" to get raw data of artwork 1 of current track")?.executeAndReturnError(&e), e == nil, let image = NSImage(data:art.data), let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data:tiff), let png = bitmap.representation(using:.png,properties:[:]) {
                        info["thumbnail"] = "data:image/png;base64," + png.base64EncodedString()
                    } else if name == "Spotify", let art = NSAppleScript(source:"tell application \"Spotify\" to get artwork url of current track")?.executeAndReturnError(&e).stringValue, let url = URL(string:art), url.scheme == "https" {
                        info["artURL"] = url
                    }
                }
                if selected == nil || st == 1 { selected = info }; if st == 1 { break }
            }
            // Look up only the chosen player, including a track paused on launch.
            if let info = selected, let title = info["title"] as? String,
               let artist = info["artist"] as? String, let source = info["source"] as? String,
               let duration = info["duration"] as? Double {
                let key = title + "|" + artist
                let identity = "\(source)|\(key)|\(duration.rounded())|\(wantLyrics)"
                if oldTrack != key || oldIdentity != identity {
                    selected?["lyricsIdentity"] = identity
                    selected?["musicLyrics"] = wantLyrics && source == "Music" && !title.isEmpty
                        ? MusicLyricsRead.read(title:title, artist:artist, duration:duration) : ""
                }
            }
            DispatchQueue.main.async {
                guard let self else { return }; self.mediaBusy = false
                guard self.mediaEnabled, self.mediaLast == oldTrack,
                      self.musicLyricsIdentity == oldIdentity, self.lyricsEnabled == wantLyrics else { return }
                guard let info = selected else {
                    self.trackStatus = reason.isEmpty ? "Waiting for a playing track" : reason
                    if reason.isEmpty { self.clearSong() }
                    return
                }
                let title = info["title"] as? String ?? "", artist = info["artist"] as? String ?? ""
                let key = title + "|" + artist
                self.trackStatus = title + " — " + artist
                let state = info["state"] as? Int32 ?? 0
                var js = ""
                if let identity = info["lyricsIdentity"] as? String,
                   let text = info["musicLyrics"] as? String,
                   let native = self.json(["key":key,"text":text]),
                   let data = self.json(["title":title,"artist":artist]) {
                    self.musicLyricsIdentity = identity
                    self.musicLyricsStatus = !wantLyrics ? "Disabled" :
                        ((info["source"] as? String) == "Spotify" ? "Spotify selected" :
                        (text.isEmpty ? "Unavailable" : "Available"))
                    if self.mediaLast != key {
                        self.coverRequest?.cancel()
                        self.coverRequested = ""; self.coverRetryAfter = .distantPast
                    }
                    js += "window.__macAppleLyrics?.(\(native));window.__macProperties?.(\(data));"
                    self.mediaLast = key
                }
                if self.mediaState != Int(state) { js += "window.__macPlayback?.({state:\(state)});"; self.mediaState = Int(state) }
                if let data = self.json(["position":info["position"] ?? 0,"duration":info["duration"] ?? 0,"state":state,"sampledAt":info["sampledAt"] ?? 0,"key":key]) { js += "window.__macClock?.(\(data));" }
                if let url = info["artURL"] as? URL {
                    self.coverRequested = key
                    self.loadArtwork(url, for:key)
                } else if info["thumbnail"] != nil {
                    self.coverRequested = key
                } else if Int(state) == 1 && self.coverRequested != key && Date() >= self.coverRetryAfter {
                    self.coverRetryAfter = Date().addingTimeInterval(12)
                }
                if let thumb = info["thumbnail"] as? String, let data = self.json(["thumbnail":thumb]) { js += "window.__macThumbnail?.(\(data)); window.MacVisuals?.setCover(\(data).thumbnail);" }
                self.views.forEach { $0.evaluateJavaScript(js, completionHandler: nil) }
            }
        }
    }

    func audioFailed(_ error: Error) {
        enabled = false; starting = false; audioItem.title = "Enable System Audio…"
        let alert = NSAlert(); alert.messageText = "System audio unavailable"; alert.informativeText = "Grant Math Live Graph access in System Settings → Privacy & Security → Screen & System Audio Recording, then try again. The wallpaper works without audio.\n\n" + error.localizedDescription; alert.runModal()
    }
}
@main struct Launcher {
    @MainActor static func main() {
        let delegate = App()
        NSApplication.shared.delegate = delegate
        NSApplication.shared.run()
    }
}
