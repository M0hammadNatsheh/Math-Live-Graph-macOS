import AppKit
import WebKit
import ImageIO
import ScreenCaptureKit
import CoreMedia
import AVFoundation
import CoreAudio
import Darwin
import IOKit
import IOKit.ps

// MainActor serializes capture requests and installs callbacks before the first
// start. Hardware handles stay on hardwareQueue. Only the serial audio queue
// processes samples, and stop drains it before allowing a new capture.
final class AudioSpectrum: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    private let hardwareQueue = DispatchQueue(label:"wallpaper.audio.hardware", qos:.userInitiated)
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
    private var silentBlocks = 0
    private var lastSilentTick = Date.distantPast
    private static let silence = [Double](repeating:0,count:128)
    private static let flatTrace = [Int](repeating:0,count:256)
    private var sampleRate = 48000.0
    private let queue = DispatchQueue(label: "wallpaper.audio")
    var onSpectrum: (([Double], [Int]) -> Void)?
    var onError: ((Error) -> Void)?
    @MainActor func start() async throws {
        if #available(macOS 14.2, *) {
            do {
                try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
                    hardwareQueue.async {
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
        if let s = stream { stream = nil; try? await s.stopCapture() }
        await withCheckedContinuation { (cont: CheckedContinuation<Void,Never>) in
            hardwareQueue.async {
                self.stopCoreAudio()
                self.queue.async { self.samples.removeAll(); self.silentBlocks=0; cont.resume() }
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
    func stream(_ stream: SCStream, didStopWithError error: Error) {
        Task { @MainActor [weak self] in
            guard let self,self.stream === stream else {return}
            self.stream=nil
            self.onError?(error)
        }
    }
    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .audio, buffer.isValid,
              let format = buffer.formatDescription,
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { return }
        do { try buffer.withAudioBufferList { list, _ in consume(list, format:asbd) } } catch {
            onDiagnostic?("Audio buffer decode failed: " + error.localizedDescription)
        }
    }
    private static let blockLength = 2048
    // The audio queue is serial. Reuse both FFT planes and bake the fixed
    // Hann weights, permutation and butterfly roots before capture starts.
    private var real = [Double](repeating: 0, count: blockLength)
    private var imag = [Double](repeating: 0, count: blockLength)
    private let window: [(index: Int, gain: Double)] = {
        let n = AudioSpectrum.blockLength
        var j = 0
        return (0..<n).map { i in
            let gain = 0.5 - 0.5 * cos(2 * .pi * Double(i) / Double(n-1))
            let index = j
            var m = n >> 1
            while m > 0 && j & m != 0 { j ^= m; m >>= 1 }
            j ^= m
            return (index,gain)
        }
    }()
    private let roots: [(cosine: Double, sine: Double)] = {
        let n = AudioSpectrum.blockLength
        let angle = -2 * Double.pi / Double(n)
        return (0..<(n/2)).map { (cos(angle*Double($0)), sin(angle*Double($0))) }
    }()
    private var ranges = [Range<Int>]()
    private var rangeRate = 0.0

    // Both channels share an identical downmix. Transfer one 64-bin array
    // and reconstruct the exact 128-bin layout once on the WebKit side.
    static func bridge(_ values:[Double], _ trace:[Int]) -> String {
        var output = "((v,w)=>{const s=v.concat(v);window.__macAudio?.(s);window.MacVisuals?.signal(s);window.GraphWave?.capture(w)})(["
        output.reserveCapacity(2600)
        for i in 0..<64 {
            if i != 0 { output.append(",") }
            output += String(values[i])
        }
        output += "],["
        for (i,value) in trace.enumerated() {
            if i != 0 { output.append(",") }
            output += String(value)
        }
        output += "])"
        return output
    }

    // The FFT and waveform use the same downmix. A tap may deliver all channels
    // interleaved in one buffer, or one plane per channel in separate buffers.
    private func consume(_ list: UnsafeMutableAudioBufferListPointer, format: AudioStreamBasicDescription) {
        let bits = Int(format.mBitsPerChannel)
        let isFloat = format.mFormatFlags & kAudioFormatFlagIsFloat != 0
        guard format.mSampleRate > 0, isFloat ? (bits == 32 || bits == 64) : (bits == 16 || bits == 32) else { return }
        sampleRate = format.mSampleRate
        var frames = Int.max, channelCount = 0
        for buffer in list where buffer.mData != nil && buffer.mNumberChannels > 0 {
            let channels = Int(buffer.mNumberChannels)
            frames = min(frames, Int(buffer.mDataByteSize) / (bits / 8) / channels)
            channelCount += channels
        }
        guard frames > 0, channelCount > 0 else { return }
        let start = samples.count
        samples.append(contentsOf: repeatElement(Float.zero, count: frames))
        for buffer in list {
            guard let pointer = buffer.mData, buffer.mNumberChannels > 0 else { continue }
            let channels = Int(buffer.mNumberChannels)
            for i in 0..<frames {
                var sum: Float = 0
                for c in 0..<channels {
                    let offset = i*channels+c
                    if isFloat && bits == 32 { sum += pointer.assumingMemoryBound(to:Float.self)[offset] }
                    else if isFloat { sum += Float(pointer.assumingMemoryBound(to:Double.self)[offset]) }
                    else if bits == 16 { sum += Float(pointer.assumingMemoryBound(to:Int16.self)[offset])/32768 }
                    else { sum += Float(pointer.assumingMemoryBound(to:Int32.self)[offset])/2147483648 }
                }
                samples[start + i] += sum
            }
        }
        for i in start..<samples.count {
            let value = samples[i] / Float(channelCount)
            samples[i] = value.isFinite ? value : 0
        }
        let n = Self.blockLength
        guard samples.count >= n else { return }
        process(samples)
        samples.removeAll(keepingCapacity:true)
    }

    private func process(_ data:[Float]) {
        let n = Self.blockLength, offset = data.count - Self.blockLength
        // A private tap can keep handing us zeroes long after Pause. Let
        // the onset detector flush all 45 history slots, then send only a
        // keepalive. The first nonzero sample always takes the full path.
        if data.suffix(n).allSatisfy({ $0 == 0 }) {
            silentBlocks += 1
            let now = Date()
            if silentBlocks <= 45 || now.timeIntervalSince(lastSilentTick) >= 0.32 {
                lastSilentTick=now
                onSpectrum?(Self.silence, Self.flatTrace)
            }
            if now.timeIntervalSince(lastDiagnostic)>1 {
                lastDiagnostic=now
                onDiagnostic?(String(format:"%.0f Hz · -180.0 dBFS",sampleRate))
            }
            return
        }
        silentBlocks = 0
        if rangeRate != sampleRate {
            rangeRate = sampleRate
            ranges = (0..<64).map { i in
                let low = 30 * pow(16000.0/30, Double(i)/64)
                let high = 30 * pow(16000.0/30, Double(i+1)/64)
                let a = max(1, min(n/2-1, Int(low*Double(n)/sampleRate)))
                let b = min(n/2, max(a+1, Int(ceil(high*Double(n)/sampleRate))))
                return a..<b
            }
        }
        var bins = [Double]()
        bins.reserveCapacity(64)
        real.withUnsafeMutableBufferPointer { re in
            imag.withUnsafeMutableBufferPointer { im in
                for j in 0..<n {
                    let tap = window[j]
                    re[tap.index] = Double(data[offset+j])*tap.gain
                    im[j] = 0
                }
                var len = 2
                while len <= n {
                    let step = n/len
                    for base in stride(from:0, to:n, by:len) {
                        for k in 0..<(len/2) {
                            let a = base+k, b = a+len/2, (c,s) = roots[k*step]
                            let r = re[b]*c-im[b]*s, m = re[b]*s+im[b]*c
                            re[b] = re[a]-r; im[b] = im[a]-m; re[a] += r; im[a] += m
                        }
                    }
                    len *= 2
                }
                for range in ranges {
                    var peak = 0.0
                    for k in range { peak = max(peak, hypot(re[k], im[k])*4/Double(n)) }
                    bins.append(min(1, pow(peak*4, 0.7)))
                }
            }
        }
        // Average each group of eight before decimating. Keep polarity, and
        // use the original signal rather than the tapered FFT input.
        var trace = [Int]()
        trace.reserveCapacity(n/8)
        for i in stride(from: 0, to: n, by: 8) {
            var sum = 0.0
            for j in i..<(i+8) { sum += Double(data[offset+j]) }
            trace.append(Int((max(-1, min(1, sum/8)) * 1024).rounded()))
        }
        onSpectrum?(bins + bins, trace)
        if Date().timeIntervalSince(lastDiagnostic) > 1 {
            lastDiagnostic = Date()
            let squared = data.suffix(n).reduce(0.0) { (total: Double, value: Float) in total + Double(value)*Double(value) }
            let rms = sqrt(squared/Double(n))
            onDiagnostic?(String(format:"%.0f Hz · %.1f dBFS",sampleRate,20*log10(max(rms,0.000000001))))
        }
    }
}

// Monotonic timestamps. While music is playing keep the precise lyric clock.
// Coalesce bursts of player notifications and never run parallel player reads.
struct PlaybackPollSchedule {
    private var last = -Double.infinity
    private var wakePending = false
    mutating func due(now:Double, playing:Bool, busy:Bool, wake:Bool = false) -> Bool {
        wakePending = wakePending || wake
        guard !busy else { return false }
        let interval = wakePending ? 0.09 : (playing ? 0.23 : 1.25)
        guard now-last >= interval else { return false }
        last = now
        wakePending = false
        return true
    }
}

// Screen parameter notifications can also mean a brightness, colour profile
// or refresh-rate change. None of these needs a new wallpaper document.
struct WallpaperDisplay: Equatable {
    let id: UInt32
    let frame: NSRect
    let scale: CGFloat

    static func changed(_ previous: [Self], _ current: [Self]) -> Bool {
        guard !current.isEmpty else { return false } // transient disconnect / sleep
        return previous.count != current.count || !current.allSatisfy { previous.contains($0) }
    }
}

final class DesktopWindow: NSWindow {
    // Never gate a window that macOS has not yet acknowledged as visible.
    var onceVisible = false
    var renderingHidden = false
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class SystemMetrics {
    var lastTicks: [UInt64]?
    var lastNet: (UInt64, TimeInterval)?
    @MainActor func sample(includeCharts: Bool) -> [String:Any] {
        var data: [String:Any] = ["lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled]
        if let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(), let type = IOPSGetProvidingPowerSourceType(info)?.takeUnretainedValue() {
            data["battery"] = (type as String) == kIOPSBatteryPowerValue
        }
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier?.lowercased() ?? ""
        data["gaming"] = ["steam","shadow","battle.net","xplane","roblox","msfs","minecraft","crossover","whisky"].contains { front.contains($0) }
        guard includeCharts else {
            lastTicks=nil; lastNet=nil
            return data
        }
        let host = mach_host_self()
        defer { mach_port_deallocate(mach_task_self_,host) }
        var cpu = host_cpu_load_info()
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info_data_t>.size / MemoryLayout<integer_t>.size)
        if withUnsafeMutablePointer(to: &cpu, { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { host_statistics(host, HOST_CPU_LOAD_INFO, $0, &count) } }) == KERN_SUCCESS {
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
        if withUnsafeMutablePointer(to:&vm, { $0.withMemoryRebound(to: integer_t.self, capacity:Int(n)) { host_statistics64(host, HOST_VM_INFO64, $0, &n) } }) == KERN_SUCCESS {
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

// Compile each player's fixed automation query just once. Script objects
// never leave this serial queue. A player restart/error forces a fresh query.
private final class PlayerPoller: @unchecked Sendable {
    let queue = DispatchQueue(label:"wallpaper.player", qos:.utility)
    private var scripts = [String:NSAppleScript]()
    func invalidate(_ name:String) { scripts[name]=nil }
    func script(for name:String) -> NSAppleScript? {
        dispatchPrecondition(condition:.onQueue(queue))
        if let cached=scripts[name] {return cached}
        let duration = name=="Spotify" ? "(duration of current track) / 1000" : "duration of current track"
        let source = """
        tell application "\(name)"
            set playState to player state
            if playState is stopped then return {}
            set myPlaybackCode to 2
            if playState is playing then set myPlaybackCode to 1
            return {name of current track, artist of current track, player position, \(duration), myPlaybackCode}
        end tell
        """
        let script=NSAppleScript(source:source)
        scripts[name]=script
        return script
    }
}

@MainActor final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    let discord=DiscordLink()
    func discordReport(_ text:String) {
        guard let value=json(text) else{return}
        settingsView?.evaluateJavaScript("window.discordStatus?.(\(value))",completionHandler:nil)
    }
    func discordEvent(_ event:[String:Any]){
        guard let value=json(event) else{return}
        for web in views {
            web.evaluateJavaScript("window.GraphDiscord?.update(\(value))") { [weak self] result,_ in
                guard let self,let count=result as? Int,count>0,self.discord.local,
                      min(10,self.discord.members.count)==count else{return}
                self.discord.voiceStatus=self.discord.room+" · "+String(count)+" shown at bottom left"
            }
        }
    }
    var windows = [DesktopWindow]()
    var views = [WKWebView]()
    private var wallpaperDisplays = [WallpaperDisplay]()
    private var displayUpdate: Task<Void, Never>?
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
    var preset = UserDefaults.standard.string(forKey: "preset") ?? "auto"
    var safe = UserDefaults.standard.object(forKey: "safe") as? Bool ?? true
    var idleTimer: Timer?
    var mediaTimer: Timer?
    var metadataItem: NSMenuItem!
    var mediaEnabled = false
    var mediaBusy = false
    private var pollSchedule = PlaybackPollSchedule()
    private var lastMetrics:NSDictionary?
    private var pausedPosition:Double?
    private let playerPoller=PlayerPoller()
    private var lyricRetryAt = Date.distantFuture
    var mediaLast = ""
    private var spotifyArt:(String,URL)?
    var coverRequested = ""
    var coverRetryAfter = Date.distantPast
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
    func applicationWillTerminate(_ notification: Notification) {
        discord.track([:])
        discord.close()
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        if let id=Bundle.main.bundleIdentifier,let other=NSRunningApplication.runningApplications(withBundleIdentifier:id).first(where: {
            $0.processIdentifier != getpid() && !$0.isTerminated && ($0.launchDate ?? .distantPast) < (NSRunningApplication.current.launchDate ?? .distantFuture)
        }) {
            other.activate(options:[])
            NSApp.terminate(nil)
            return
        }
        discord.report = { [weak self] in self?.discordReport($0) }
        discord.emit = { [weak self] in self?.discordEvent($0) }
        discord.tick()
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
        audio.onSpectrum = { [weak self] values, trace in
            // Send both visual cues to the local wallpaper in one bounded WebKit update.
            let js = AudioSpectrum.bridge(values,trace)
            DispatchQueue.main.async {
                guard let self else { return }
                self.receivedPackets += 1
                if (values.max() ?? 0) > 0.0001 {
                    let now = Date()
                    let resumed = now.timeIntervalSince(self.lastSignal) > 0.6
                    self.lastSignal = now
                    if resumed && self.mediaState != 1 { self.pollMedia(wake:true) }
                }
                for view in self.views { self.sendSpectrum(js,to:view) }
            }
        }
        audio.onBackend = { [weak self] name in DispatchQueue.main.async { self?.sourceName = name } }
        audio.onDiagnostic = { [weak self] info in DispatchQueue.main.async { self?.diagnostic = info } }
        audio.onError = { [weak self] err in DispatchQueue.main.async { self?.audioFailed(err) } }
        // Notifications are hints only. Always read metadata from the player.
        for event in ["com.apple.Music.playerInfo", "com.spotify.client.PlaybackStateChanged"] {
            DistributedNotificationCenter.default().addObserver(self, selector:#selector(playerHint(_:)),
                name:Notification.Name(event), object:nil, suspensionBehavior:.coalesce)
        }
        NotificationCenter.default.addObserver(self,selector:#selector(visibilityChanged(_:)),
            name:NSWindow.didChangeOcclusionStateNotification,object:nil)
        rebuild()
        showSettings()
        toggleAudio()
        enableTrackInfo()
        NotificationCenter.default.addObserver(self, selector: #selector(screenParametersChanged(_:)), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        metricsTimer = Timer.scheduledTimer(withTimeInterval:1, repeats:true) { [weak self] _ in
            Task { @MainActor in
                self?.discord.tick()
                guard let self else { return }
                let charts = self.preferences["macmode"] as? String == "system"
                    && (self.preferences["macsystem"] as? Bool) != false
                let sample = self.metrics.sample(includeCharts:charts)
                if !charts && self.lastMetrics?.isEqual(to:sample) == true { return }
                guard let payload = self.json(sample) else { return }
                self.lastMetrics = charts ? nil : sample as NSDictionary
                self.views.forEach { $0.evaluateJavaScript("window.MacVisuals?.feed(\(payload))", completionHandler:nil) }
            }
        }
        mouseTimer = Timer.scheduledTimer(withTimeInterval:0.075, repeats:true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                guard (self.preferences["macmouse"] as? Bool) != false else { self.lastMouse="";return }
                let pt = NSEvent.mouseLocation
                let key = "\(Int(pt.x))|\(Int(pt.y))"
                guard key != self.lastMouse else { return }
                self.lastMouse = key
                for (win,view) in zip(self.windows,self.views) {
                    let r = win.frame
                    let x = (pt.x-r.minX)/r.width, y = 1-(pt.y-r.minY)/r.height
                    _ = try? await view.evaluateJavaScript("window.MacVisuals?.motion(\(x),\(y),\(r.contains(pt)))")
                }
            }
        }
        idleTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.updateDiagnostic()
                guard !self.enabled else { return }
                self.views.forEach { self.sendSpectrum("window.__macAudio?.(Array(128).fill(0));window.GraphWave?.capture(Array(256).fill(0))",to:$0) }
            }
        }
    }
    func updateDiagnostic() {
        let live = enabled && Date().timeIntervalSince(lastSignal) < 2
        let symbol = live ? "∿ ♪" : "∿"
        if status.button?.title != symbol {status.button?.title=symbol}
        let showDiagnostic = diagnosticWindow?.isVisible == true
        guard showDiagnostic || settingsWindow?.isVisible == true else {return}
        if Date().timeIntervalSince(lastLyricCheck) > 1.0, let view = views.first {
            lastLyricCheck = Date()
            view.evaluateJavaScript("window.LG?.LY?.status ?? 'Wallpaper loading'") { [weak self] result, error in
                if let self, let value = result as? String {
                    self.lyricStatus = value
                    self.updateLyricBadge()
                }
            }
        }
        guard showDiagnostic else {return}
        let heading=enabled
            ? "\(sourceName) — \(live ? "Signal received" : "No signal yet")\n\(diagnostic)\nSpectrum packets: \(receivedPackets)"
            : "System audio is off.\nClick Start / Reconnect to activate."
        diagnosticLabel?.stringValue = heading + "\n\nTrack: " + trackStatus + "\nLyrics: " + lyricStatus + "\nMusic.app lyrics: " + musicLyricsStatus
    }
    func updateLyricBadge() {
        guard settingsWindow?.isVisible == true,
              let payload=json(["lyrics":lyricStatus,"music":musicLyricsStatus]) else { return }
        settingsView?.evaluateJavaScript("window.showLyricsSource?.(\(payload))", completionHandler:nil)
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
        guard !starting else { return }
        starting=true
        Task {
            if enabled { enabled=false; await audio.stop() }
            starting=false
            receivedPackets=0; lastSignal = .distantPast; diagnostic="Connecting…"
            toggleAudio()
        }
    }
    @objc private func visibilityChanged(_ note:Notification) {
        guard let window=note.object as? DesktopWindow else {return}
        updateVisibility(window)
    }
    private func updateVisibility(_ window:DesktopWindow, resend:Bool = false) {
        guard let web=window.contentView as? WKWebView,views.contains(where:{$0 === web}) else {return}
        let visible=window.occlusionState.contains(.visible)
        if visible { window.onceVisible=true }
        let hidden=window.onceVisible && !visible
        guard resend || hidden != window.renderingHidden else { return }
        window.renderingHidden=hidden
        if hidden { pendingSpectrum.removeValue(forKey:ObjectIdentifier(web)) }
        // Keep track metadata and Discord up to date so revealing the desktop
        // does not trigger a reload, seek or a second lookup of the same song.
        web.evaluateJavaScript("window.__mlgCovered=\(hidden);void 0",completionHandler:nil)
    }
    @objc private func screenParametersChanged(_ note: Notification) {
        displayUpdate?.cancel()
        displayUpdate = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 180_000_000)
            guard let self, !Task.isCancelled else { return }
            self.rebuild(onlyIfChanged: true)
        }
    }
    private func rebuild(onlyIfChanged: Bool = false) {
        let screens = NSScreen.screens
        let next = screens.map {
            WallpaperDisplay(id: ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0,
                             frame: $0.frame, scale: $0.backingScaleFactor)
        }
        if onlyIfChanged && !WallpaperDisplay.changed(wallpaperDisplays, next) { return }
        guard let folder = Bundle.main.resourceURL?.appendingPathComponent("Wallpaper") else { return }
        wallpaperDisplays = next
        pendingSpectrum.removeAll(); sending.removeAll()
        for view in views {
            view.navigationDelegate = nil
            view.stopLoading()
            view.configuration.userContentController.removeScriptMessageHandler(forName:"lyricsFetch", contentWorld:.page)
        }
        views.removeAll()
        for window in windows { window.orderOut(nil); window.contentView = nil; window.close() }
        windows.removeAll()
        for screen in screens {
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
            config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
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
        lastMetrics = nil
        if let window=webView.window as? DesktopWindow {updateVisibility(window,resend:true)}
        pollSchedule = PlaybackPollSchedule()
        discord.render()
        mediaLast = ""; coverRequested = ""; mediaState = 0
    }
    func effectiveSettings() -> [String:Any] {
        var values: [String:Any] = [:]
        for (key, spec) in projectProperties {
            if let p = spec as? [String:Any], let v = p["value"] { values[key] = v }
        }
        values["preset"] = preset
        values["photosensitivity"] = safe ? "high" : "low"
        for (key,value) in preferences where projectProperties[key] != nil { values[key] = value }
        values["reduceflashing"] = ["high","max"].contains(values["photosensitivity"] as? String ?? "high")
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
    @objc func toggleAudio() {
        guard !starting else { return }
        if enabled {
            enabled = false; starting = true; audioItem.title = "Stopping System Audio…"
            Task {
                await audio.stop()
                audioItem.title = "Enable System Audio…"
                starting = false
            }
            return
        }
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
        var values = effectiveSettings()
        values["discordOptions"]=discord.settings
        values["discordStatus"]=discord.status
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
        request.setValue("MathLiveGraphMac/2.0", forHTTPHeaderField:"User-Agent")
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
        guard message.webView === settingsView, message.frameInfo.isMainFrame, settingsView?.url?.isFileURL==true else{return}
        if let options=body["discord"] as? [String:Any] {
            discord.configure(options)
            if discord.enabled("share"){coverRequested="";coverRetryAfter = .distantPast}
            discordReport(discord.status)
            return
        }
        if body["discordDemo"] as? Bool == true {
            views.forEach{$0.evaluateJavaScript("window.GraphDiscord?.preview()",completionHandler:nil)}
            return
        }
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
            if key == "photosensitivity", let level = value as? String {
                safe = level == "high" || level == "max"
                preferences["reduceflashing"] = safe
                UserDefaults.standard.set(safe, forKey:"safe")
                saveSettings();return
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
        a.informativeText = "This reads song title, artist, playback position and cover art from Apple Music or Spotify. When lyrics are enabled, the app may request synchronized lyrics from LRCLIB. macOS may ask for permission to control your music app."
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
        pollSchedule = PlaybackPollSchedule()
        mediaTimer = Timer.scheduledTimer(withTimeInterval: 0.33, repeats: true) { [weak self] _ in Task { @MainActor in self?.pollMedia() } }
        pollMedia()
    }
    // Bound the WebKit bridge to one executing frame and one latest sample per display.
    private var sending=Set<ObjectIdentifier>()
    private var pendingSpectrum=[ObjectIdentifier:String]()
    private func sendSpectrum(_ js:String,to view:WKWebView){
        if (view.window as? DesktopWindow)?.renderingHidden == true {return}
        let id=ObjectIdentifier(view)
        guard sending.insert(id).inserted else {pendingSpectrum[id]=js;return}
        view.evaluateJavaScript(js) { [weak self,weak view] _,error in
            guard let self,let view,self.views.contains(where:{$0 === view}) else{return}
            self.sending.remove(id)
            if let error {self.diagnostic="Wallpaper bridge: "+error.localizedDescription}
            if let next=self.pendingSpectrum.removeValue(forKey:id) {self.sendSpectrum(next,to:view)}
        }
    }
    private var lyricJob:Task<Void,Never>?
    private func requestLyrics(_ key:String,_ identity:String,_ title:String,_ artist:String,_ duration:Double,_ retry:Bool){
        lyricJob?.cancel()
        lyricRetryAt = .distantFuture
        lyricJob=Task { [weak self] in
            try? await Task.sleep(nanoseconds:90_000_000)
            guard !Task.isCancelled else{return}
            let text=await Task.detached(priority:.utility){
                MusicLyricsRead.read(title:title,artist:artist,duration:duration)
            }.value
            guard let self,!Task.isCancelled,self.mediaEnabled,self.lyricsEnabled,
                  self.mediaLast==key,self.musicLyricsIdentity==identity else{return}
            self.musicLyricsStatus=text.isEmpty ? "Unavailable" : "Available"
            if text.isEmpty {
                if !retry {self.lyricRetryAt=Date().addingTimeInterval(4)}
                return
            }
            for web in self.views {
                web.callAsyncJavaScript("window.__macAppleLyrics?.({key,text})",arguments:["key":key,"text":text],in:nil,in:.page,completionHandler:nil)
            }
        }
    }
    nonisolated private static func readCover(_ source:String,_ title:String,_ artist:String)->(Data?,URL?){
        guard source=="Music" || source=="Spotify" else{return(nil,nil)}
        let field=source=="Music" ? "raw data of artwork 1 of songRef" : "artwork url of songRef"
        let script="""
        if application "\(source)" is not running then return {}
        tell application "\(source)"
          with timeout of 2 seconds
            set songRef to current track
            return {name of songRef, artist of songRef, \(field)}
          end timeout
        end tell
        """
        var error:NSDictionary?
        guard let reply=NSAppleScript(source:script)?.executeAndReturnError(&error),
              reply.numberOfItems==3,reply.atIndex(1)?.stringValue==title,
              reply.atIndex(2)?.stringValue==artist,let art=reply.atIndex(3) else{return(nil,nil)}
        if source=="Music" {return(art.data,nil)}
        guard let address=art.stringValue,let url=URL(string:address),url.scheme=="https" else{return(nil,nil)}
        return(nil,url)
    }
    private var artworkJob:Task<Void,Never>?
    private var artworkRevision=0
    nonisolated static func resizedCover(_ bytes:Data)->String? {
        guard !bytes.isEmpty, bytes.count<=32_000_000,
              let source=CGImageSourceCreateWithData(bytes as CFData,[kCGImageSourceShouldCache:false] as CFDictionary) else{return nil}
        let options:[CFString:Any]=[kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:640,
            kCGImageSourceShouldCacheImmediately:true]
        guard let image=CGImageSourceCreateThumbnailAtIndex(source,0,options as CFDictionary) else{return nil}
        let output=NSMutableData()
        guard let encoder=CGImageDestinationCreateWithData(output,"public.jpeg" as CFString,1,nil) else{return nil}
        CGImageDestinationAddImage(encoder,image,[kCGImageDestinationLossyCompressionQuality:0.87] as CFDictionary)
        guard CGImageDestinationFinalize(encoder) else{return nil}
        return "data:image/jpeg;base64,"+output.base64EncodedString(options:[])
    }
    func cancelCover(){
        spotifyArt=nil
        artworkRevision += 1
        artworkJob?.cancel();artworkJob=nil
    }
    func loadArtwork(_ source:String,title:String,artist:String,for key:String){
        cancelCover()
        coverRequested=key
        let revision=artworkRevision
        artworkJob=Task { [weak self] in
            do {
                try await Task.sleep(nanoseconds:180_000_000)
                let (bytes,url)=await Task.detached(priority:.utility){Self.readCover(source,title,artist)}.value
                try Task.checkCancellation()
                if let url,url.host=="i.scdn.co",self?.artworkRevision==revision {self?.spotifyArt=(key,url)}
                let raw:Data
                if let bytes {raw=bytes}
                else if let url {
                    let request=URLRequest(url:url,cachePolicy:.returnCacheDataElseLoad,timeoutInterval:8)
                    let (data,response)=try await URLSession.shared.data(for:request)
                    guard data.count<5_000_000, response.mimeType?.hasPrefix("image/")==true else{throw URLError(.cannotDecodeContentData)}
                    raw=data
                } else {throw URLError(.resourceUnavailable)}
                try Task.checkCancellation()
                let thumb=await Task.detached(priority:.utility){Self.resizedCover(raw)}.value
                guard let thumb else{throw URLError(.cannotDecodeContentData)}
                guard let self,!Task.isCancelled,self.mediaEnabled,self.mediaLast==key,
                      self.artworkRevision==revision,self.coverRequested==key else{return}
                for web in self.views {
                    web.callAsyncJavaScript("if(window.MacVisuals){window.MacVisuals.setCover(art)}else{window.__macThumbnail?.({thumbnail:art})}",arguments:["art":thumb],in:nil,in:.page,completionHandler:nil)
                }
            } catch {
                if let self,self.artworkRevision==revision,self.mediaLast==key {
                    self.coverRequested="";self.coverRetryAfter=Date().addingTimeInterval(12)
                }
            }
        }
    }

    func clearSong() {
        discord.track([:])
        lyricRetryAt = .distantFuture
        lyricJob?.cancel();lyricJob=nil
        musicLyricsIdentity = ""
        musicLyricsStatus = "Waiting for a track"
        guard !mediaLast.isEmpty || mediaState != 0 else { return }
        cancelCover()
        mediaLast = ""; coverRequested = ""; mediaState = 0
        views.forEach { $0.evaluateJavaScript("window.__macAppleLyrics?.({key:'',text:''}); window.__macPlayback?.({state:0}); window.__macStatus?.({enabled:false})",completionHandler:nil) }
    }

    // Read the current item's labels once on a track change, outside the
    // 3 Hz clock loop. They are local scene hints, not Discord activity.
    nonisolated private static func sceneLabels(_ source:String, _ title:String, _ artist:String) -> [String] {
        guard source=="Music" || source=="Spotify" else {return []}
        let musicOnly = source=="Music" ? """
            try
              set trackGenre to genre of songRef
            end try
            try
              set listName to name of current playlist
            end try
        """ : ""
        let script = """
        if application "\(source)" is not running then return {}
        tell application "\(source)"
          with timeout of 1 second
            set songRef to current track
            set albumName to ""
            set trackGenre to ""
            set listName to ""
            try
              set albumName to album of songRef
            end try
            \(musicOnly)
            return {name of songRef, artist of songRef, albumName, trackGenre, listName}
          end timeout
        end tell
        """
        var error:NSDictionary?
        guard let result=NSAppleScript(source:script)?.executeAndReturnError(&error),
              result.numberOfItems==5, result.atIndex(1)?.stringValue==title,
              result.atIndex(2)?.stringValue==artist else {return []}
        return (3...5).compactMap { result.atIndex($0)?.stringValue }.filter { !$0.isEmpty }
    }

    @objc private func playerHint(_ note:Notification) {
        pollMedia(wake:true)
    }
    func pollMedia(wake:Bool = false) {
        guard mediaEnabled, pollSchedule.due(now:ProcessInfo.processInfo.systemUptime,
              playing:mediaState==1, busy:mediaBusy, wake:wake) else { return }
        let players = [("com.apple.Music","Music"),("com.spotify.client","Spotify")].filter{ !NSRunningApplication.runningApplications(withBundleIdentifier:$0.0).isEmpty }
        guard !players.isEmpty else { trackStatus = "No supported player running"; clearSong(); return }
        mediaBusy = true
        let oldTrack = mediaLast, oldIdentity = musicLyricsIdentity, wantLyrics = lyricsEnabled
        let retryLyrics = wantLyrics && Date() >= lyricRetryAt
        playerPoller.queue.async { [weak self,playerPoller] in
            var selected: [String:Any]?
            var reason = ""
            for (_,name) in players {
                guard let script = playerPoller.script(for:name) else {continue}
                var error: NSDictionary?
                let sampleStart = Date().timeIntervalSince1970 * 1000
                let r = script.executeAndReturnError(&error)
                if error != nil {playerPoller.invalidate(name)}
                guard r.numberOfItems >= 5 else {
                    if let error { reason = name + ": " + (error["NSAppleScriptErrorMessage"] as? String ?? error.description) }
                    continue
                }
                let title = r.atIndex(1)?.stringValue ?? "", artist = r.atIndex(2)?.stringValue ?? ""
                let sampledAt = (sampleStart + Date().timeIntervalSince1970 * 1000) / 2
                let pos = r.atIndex(3)?.doubleValue ?? 0, dur = r.atIndex(4)?.doubleValue ?? 0
                let st = r.atIndex(5)?.int32Value ?? 0
                var info: [String:Any] = ["title":title,"artist":artist,"position":pos,"duration":dur,"state":st,"sampledAt":sampledAt]
                info["source"] = name
                if selected == nil || st == 1 { selected = info }; if st == 1 { break }
            }
            var sceneHints=[String]()
            // Look up only the chosen player, including a track paused on launch.
            if let info = selected, let title = info["title"] as? String,
               let artist = info["artist"] as? String, let source = info["source"] as? String,
               let duration = info["duration"] as? Double {
                let key = title + "|" + artist
                let identity = "\(source)|\(key)|\(duration.rounded())|\(wantLyrics)"
                if oldTrack != key || oldIdentity != identity {
                    sceneHints=Self.sceneLabels(source,title,artist)
                }
                if oldTrack != key || oldIdentity != identity || (retryLyrics && source == "Music") {
                    selected?["lyricsIdentity"] = identity
                }
            }
            DispatchQueue.main.async {
                guard let self else { return }; self.mediaBusy = false
                guard self.mediaEnabled, self.mediaLast == oldTrack,
                      self.musicLyricsIdentity == oldIdentity, self.lyricsEnabled == wantLyrics else { return }
                guard let info = selected else {
                    self.trackStatus = reason.isEmpty ? "Waiting for a playing track" : reason
                    self.discord.track([:])
                    if reason.isEmpty { self.clearSong() }
                    return
                }
                let title = info["title"] as? String ?? "", artist = info["artist"] as? String ?? ""
                let key = title + "|" + artist
                var presence=info
                if let art=self.spotifyArt,art.0==key,info["source"] as? String=="Spotify"{presence["artURL"]=art.1}
                self.discord.track(presence)
                self.trackStatus = title + " — " + artist
                let state = info["state"] as? Int32 ?? 0
                var js = ""
                if let identity = info["lyricsIdentity"] as? String,
                   let source=info["source"] as? String,let duration=info["duration"] as? Double,
                   let data=self.json(["title":title,"artist":artist,"sceneHints":sceneHints] as [String:Any]) {
                    let retry=oldTrack==key && oldIdentity==identity
                    self.musicLyricsIdentity=identity
                    if !retry {
                        self.lyricJob?.cancel()
                        self.lyricRetryAt = .distantFuture
                        self.musicLyricsStatus = !wantLyrics ? "Disabled" : (source=="Music" ? "Checking" : "Spotify selected")
                        if self.mediaLast != key {
                            self.cancelCover()
                            self.coverRequested=""
                            self.coverRetryAfter = .distantPast
                        }
                        self.mediaLast=key
                        js += "window.__macProperties?.(\(data));"
                    }
                    if wantLyrics && source=="Music" && !title.isEmpty {
                        self.requestLyrics(key,identity,title,artist,duration,retry)
                    }
                }
                if self.mediaState != Int(state) { js += "window.__macPlayback?.({state:\(state)});"; self.mediaState = Int(state) }
                // Keep polling for resume/seeks, but the paused display already
                // knows this position. Never suppress a changed playback state.
                let position=info["position"] as? Double
                if js.isEmpty && state==2 && self.pausedPosition==position {return}
                self.pausedPosition=state==2 ? position : nil
                if let data = self.json(["position":info["position"] ?? 0,"duration":info["duration"] ?? 0,"state":state,"sampledAt":info["sampledAt"] ?? 0,"key":key]) { js += "window.__macClock?.(\(data));" }
                if state==1,self.coverRequested != key,Date()>=self.coverRetryAfter,let source=info["source"] as? String {
                    self.loadArtwork(source,title:title,artist:artist,for:key)
                }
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
