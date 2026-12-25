import AppKit
import Darwin

// Opt-in desktop integration. Only the four display choices are saved.
@MainActor final class DiscordLink {
    static let applicationID = "1585410585376587951"
    typealias Object = [String:Any]
    var report: (String)->Void = {_ in}
    var emit: (Object)->Void = {_ in}
    var settings = UserDefaults.standard.dictionary(forKey:"discordOptions") ?? [:]
    func enabled(_ k:String)->Bool { settings[k] as? Bool == true }
    var local:Bool {enabled("members") || enabled("react") || enabled("mute")}
    var scanning=false
    private var panelPath:[Int]?
    var snapshot:LocalVoice?
    func updateLocal(_ value:LocalVoice){
        if snapshot==value && voiceStatus.hasSuffix("shown at bottom left") {return}
        voiceStatus=value.state
        guard snapshot != value else{return}
        snapshot=value
        members.removeAll();speaking.removeAll()
        room=value.room;mute=value.mute;deaf=value.deaf
        for (i,person) in value.people.enumerated(){
            let key=String(format:"local-%04d",i)
            members[key]=["id":key,"name":person.name,"avatar":"","muted":person.muted,"deaf":person.deaf]
            if person.speaking {speaking.insert(key)}
        }
        render()
    }
    func readLocal(){
        // A Discord-only grant can work even when the global trust check is false.
        guard !scanning else{return}
        let ids=["com.hnc.Discord","com.hnc.DiscordPTB","com.hnc.DiscordCanary"]
        let pids=ids.flatMap{NSRunningApplication.runningApplications(withBundleIdentifier:$0)}
            .filter{!$0.isTerminated}.map(\.processIdentifier)
        guard !pids.isEmpty else {panelPath=nil;updateLocal(LocalVoice(state:"Open Discord desktop"));return}
        scanning=true
        let gen=generation, hint=panelPath
        Task {
            let (result,path)=await Task.detached(priority:.utility){
                var path=hint
                let value=LocalVoice.scan(pids,panelPath:&path)
                return (value,path)
            }.value
            scanning=false
            guard local && gen==generation else{return}
            panelPath=path
            if result.people.isEmpty && result.state.contains("unavailable") && !AXIsProcessTrusted() {
                updateLocal(LocalVoice(state:"Allow Math Live Graph to read Discord in Privacy & Security. Select Discord only where available."))
            } else {updateLocal(result)}
        }
    }
    var voiceStatus="Waiting for Discord" {didSet { if voiceStatus != oldValue {report(status)} }}
    var musicStatus="Waiting for Discord" {didSet { if musicStatus != oldValue {report(status)} }}
    var status:String {
        var labels=[String]()
        if local {labels.append("Voice · "+voiceStatus)}
        if enabled("share") {labels.append("Music · "+musicStatus)}
        return labels.isEmpty ? "Off" : labels.joined(separator:"\n")
    }
    var transport:DispatchSourceRead?
    var fd:Int32 = -1
    var buffer=Data()
    var ready=false
    var room=""
    var members=[String:Object](), speaking=Set<String>()
    var mute=false, deaf=false
    var retry=Date.distantPast, sent=Date.distantPast, lastStart=0.0
    private var artworkTask:Task<Void,Never>?
    var song="", sentSong="", picture="", lastPicture=""
    var start=0.0, duration=0.0, current:Object=[:]
    var generation=0
    func configure(_ prefs:Object) {
        if ready && !sentSong.isEmpty { command("SET_ACTIVITY",["pid":getpid(),"activity":NSNull()]) }
        close()
        artworkTask?.cancel()
        song=""; current=[:]; picture=""
        snapshot=nil; panelPath=nil; members.removeAll(); speaking.removeAll()
        room=""; mute=false; deaf=false
        settings=[:]
        for key in ["members","react","mute","share"] { settings[key]=prefs[key] as? Bool == true }
        UserDefaults.standard.set(settings,forKey:"discordOptions")
        voiceStatus="Waiting for Discord"; musicStatus="Waiting for Discord"
        retry = .distantPast
        render()
        tick()
    }
    func tick(){
        if local {readLocal()}
        guard enabled("share") else{return}
        if fd<0 && Date()>=retry {connect()}
        if ready {publish()}
    }
    func close(){
        generation += 1
        if fd>=0 { Darwin.shutdown(fd,SHUT_RDWR) }
        transport?.cancel(); transport=nil; fd = -1; buffer.removeAll()
        ready=false
        sentSong=""; lastPicture=""; sent = .distantPast
        retry=Date().addingTimeInterval(6)
    }
    func fail(_ reason:String){close();musicStatus=reason}
    func connect(){
        retry=Date().addingTimeInterval(6)
        // Use the current user's private temp directory and check the peer before sending data.
        let base=FileManager.default.temporaryDirectory
        for i in 0..<10 {
            let path=base.appendingPathComponent("discord-ipc-\(i)").path
            guard FileManager.default.fileExists(atPath:path) else {continue}
            var addr=sockaddr_un()
            let bytes=path.utf8CString
            guard bytes.count<=MemoryLayout.size(ofValue:addr.sun_path) else {continue}
            addr.sun_family=sa_family_t(AF_UNIX); addr.sun_len=UInt8(MemoryLayout<sockaddr_un>.size)
            withUnsafeMutableBytes(of:&addr.sun_path){$0.copyBytes(from:bytes.map{UInt8(bitPattern:$0)})}
            let sock=socket(AF_UNIX,SOCK_STREAM,0)
            guard sock>=0 else {continue}
            var flag:Int32=1, pid:pid_t=0, size=socklen_t(MemoryLayout<pid_t>.size)
            setsockopt(sock,SOL_SOCKET,SO_NOSIGPIPE,&flag,4)
            _ = fcntl(sock,F_SETFL,O_NONBLOCK)
            let result=withUnsafePointer(to:&addr){p in p.withMemoryRebound(to:sockaddr.self,capacity:1){ Darwin.connect(sock,$0,socklen_t(MemoryLayout<sockaddr_un>.size)) }}
            guard result==0, getsockopt(sock,SOL_LOCAL,LOCAL_PEERPID,&pid,&size)==0,
                  let peer=NSRunningApplication(processIdentifier:pid)?.bundleIdentifier,
                  ["com.hnc.Discord","com.hnc.DiscordPTB","com.hnc.DiscordCanary"].contains(peer) else {Darwin.close(sock);continue}
            fd=sock
            let source=DispatchSource.makeReadSource(fileDescriptor:sock,queue:.main)
            let gen=generation
            source.setEventHandler{ [weak self] in guard let self,self.generation==gen else{return};self.readPacket() }
            source.setCancelHandler{Darwin.close(sock)}
            transport=source; source.resume();musicStatus="Connecting…"
            send(0,["v":1,"client_id":Self.applicationID])
            DispatchQueue.main.asyncAfter(deadline:.now()+6){[weak self] in
                if let self,self.generation==gen,!self.ready {self.fail("Discord did not respond. Retrying…")}
            }
            return
        }
        musicStatus="Waiting for Discord desktop…"
    }
    func send(_ op:UInt32,_ body:Object){
        guard fd>=0,let data=try? JSONSerialization.data(withJSONObject:body) else{return}
        let header=[op.littleEndian,UInt32(data.count).littleEndian]
        var packet=header.withUnsafeBytes{Data($0)}
        packet.append(data)
        if packet.withUnsafeBytes({Darwin.send(fd,$0.baseAddress,$0.count,0)}) != packet.count {fail("Reconnecting…")}
    }
    func command(_ cmd:String,_ args:Object){
        send(1,["cmd":cmd,"args":args,"nonce":UUID().uuidString])
    }
    func readPacket(){
        var bytes=[UInt8](repeating:0,count:16384)
        let count=Darwin.read(fd,&bytes,16384)
        if count<0 && (errno==EAGAIN || errno==EINTR){return}
        guard count>0 else {fail("Discord disconnected");return}
        buffer.append(contentsOf:bytes.prefix(count))
        while buffer.count>=8 {
            let (op,n)=buffer.withUnsafeBytes{(UInt32(littleEndian:$0.loadUnaligned(as:UInt32.self)),Int(UInt32(littleEndian:$0.loadUnaligned(fromByteOffset:4,as:UInt32.self))))}
            guard n<=1_048_576 else {fail("Invalid Discord response");return}
            if buffer.count<8+n{return}
            let data=Data(buffer.dropFirst(8).prefix(n)); buffer.removeFirst(8+n)
            if op==2 {fail("Discord closed the session. Retrying…");return}
            guard let obj=(try? JSONSerialization.jsonObject(with:data)) as? Object else {continue}
            if op==3 {send(4,obj)} else if op==1 {receive(obj)}
        }
    }
    func track(_ info:Object){
        guard enabled("share"), (info["state"] as? NSNumber)?.intValue==1,
              let title=info["title"] as? String,!title.isEmpty else {
            artworkTask?.cancel(); artworkTask=nil
            song=""; current=[:]; picture=""; publish(); return
        }
        let artist=info["artist"] as? String ?? ""
        let key=title+"|"+artist
        if song != key {
            artworkTask?.cancel(); picture=""
            if info["source"] as? String == "Music",!artist.isEmpty {findCover(key,title,artist)}
        }
        song=key
        if let url=info["artURL"] as? URL,url.scheme=="https",url.host=="i.scdn.co" {picture=url.absoluteString}
        let pos=info["position"] as? Double ?? 0
        duration=info["duration"] as? Double ?? 0
        start=(info["sampledAt"] as? Double).map{$0/1000} ?? Date().timeIntervalSince1970
        start -= max(0,pos)
        current=["type":2,"details":String(title.prefix(120)),"state":artist.isEmpty ? "Music":String(artist.prefix(120))]
        if duration>pos && duration<86400 { current["timestamps"]=["start":Int(start),"end":Int(start+duration)] }
        publish()
    }
    // Only send a verified public catalog URL to Discord. Never upload a local image.
    func findCover(_ key:String,_ title:String,_ artist:String){
        var parts=URLComponents(string:"https://itunes.apple.com/search")!
        parts.queryItems=[URLQueryItem(name:"term",value:title+" "+artist),URLQueryItem(name:"entity",value:"song"),URLQueryItem(name:"limit",value:"5")]
        guard let url=parts.url else{return}
        artworkTask=Task{ [weak self] in
            guard let (bytes,_)=try? await URLSession.shared.data(from:url),
                let json=(try? JSONSerialization.jsonObject(with:bytes)) as? Object,
                let results=json["results"] as? [Object],let self,!Task.isCancelled,
                self.song==key,self.enabled("share") else{return}
            for row in results {
                guard (row["artistName"] as? String)?.lowercased()==artist.lowercased(),
                      (row["trackName"] as? String)?.lowercased()==title.lowercased(),
                      let art=row["artworkUrl100"] as? String,let u=URL(string:art),
                      u.scheme=="https",u.host?.hasSuffix(".mzstatic.com")==true else {continue}
                self.picture=art.replacingOccurrences(of:"100x100bb",with:"512x512bb")
                self.publish();return
            }
        }
    }
    func publish(){
        guard ready,enabled("share") else{return}
        if song.isEmpty {
            if !sentSong.isEmpty { command("SET_ACTIVITY",["pid":getpid(),"activity":NSNull()]);sentSong="";sent = .distantPast }
            return
        }
        guard sentSong != song || lastPicture != picture || abs(lastStart-start)>3 else{return}
        guard Date().timeIntervalSince(sent)>5 else{return}
        var activity=current
        if !picture.isEmpty {activity["assets"]=["large_image":picture]}
        sent=Date();lastStart=start;sentSong=song;lastPicture=picture
        command("SET_ACTIVITY",["pid":getpid(),"activity":activity])
    }
    func receive(_ msg:Object){
        let event=msg["evt"] as? String, cmd=msg["cmd"] as? String
        if event=="ERROR" {
            musicStatus="Activity rejected by Discord"
        } else if cmd=="DISPATCH" && event=="READY" {
            ready=true; musicStatus="Desktop connected"; publish()
        } else if cmd=="SET_ACTIVITY" {
            musicStatus=sentSong.isEmpty ? "Desktop connected" : "Activity accepted by Discord"
        }
    }
    func render(){
        let roster=members.keys.sorted().map {uid -> Object in
            var m=members[uid]!;m["speaking"]=speaking.contains(uid);return m
        }
        emit(["room":enabled("members") ? room:"","members":enabled("members") ? roster:[],
              "talk":enabled("react") && !speaking.isDisjoint(with:members.keys),
              "mute":enabled("mute") && mute,
              "deaf":enabled("mute") && deaf])
    }
}

// Opt-in, read-only adapter for Discord desktop's visible voice sidebar.
struct LocalVoice: Equatable {
    struct Person: Equatable {
        var name:String
        var muted=false, deaf=false, speaking=false
        init(_ label:String) {
            var parts=label.components(separatedBy:", ")
            while parts.count>1 {
                switch parts.last?.lowercased() {
                case "muted","server muted","self muted": muted=true
                case "deafened","server deafened","self deafened": deaf=true;muted=true
                case "speaking","talking": speaking=true
                case "streaming","video enabled","live": break
                default: name=parts.joined(separator:", ");return
                }
                parts.removeLast()
            }
            name=parts[0]
        }
    }
    var state:String
    var room=""
    var people=[Person]()
    var mute=false, deaf=false

    struct Node {
        let element:AXUIElement
        let role:String, id:String, label:String, on:Bool
        init(_ e:AXUIElement) {
            element=e
            var result:CFArray?
            let keys=["AXRole","AXIdentifier","AXTitle","AXDescription","AXValue","AXDOMIdentifier"]
            AXUIElementCopyMultipleAttributeValues(e,keys as CFArray,[],&result)
            let a=result as? [Any] ?? []
            func str(_ index:Int)->String {a.indices.contains(index) ? a[index] as? String ?? "" : ""}
            role=str(0);id=str(1).isEmpty ? str(5):str(1)
            label=[str(2),str(3),str(4)].first{!$0.isEmpty} ?? ""
            on=a.count>4 && ((a[4] as? NSNumber)?.boolValue == true || str(4)=="1")
        }
        var isPanel:Bool {id=="user-panels" || label=="User status and settings"}
        func children(limit:Int=600)->[AXUIElement] {
            var list:CFArray?
            AXUIElementCopyAttributeValues(element,"AXChildren" as CFString,0,limit,&list)
            return list as? [AXUIElement] ?? []
        }
        func texts()->[String] {
            children(limit:10).map(Node.init).filter{$0.role=="AXStaticText"}.map(\.label)
        }
    }
    static func scan(_ pids:[pid_t],panelPath:inout [Int]?)->LocalVoice {
        var best=LocalVoice(state:"Open the Discord window")
        for pid in pids {
            let app=AXUIElementCreateApplication(pid)
            AXUIElementSetMessagingTimeout(app,0.65)
            var value:CFTypeRef?
            let error=AXUIElementCopyAttributeValue(app,"AXWindows" as CFString,&value)
            var windows=value as? [AXUIElement] ?? []
            if windows.isEmpty {
                for key in ["AXMainWindow","AXFocusedWindow"] {
                    if AXUIElementCopyAttributeValue(app,key as CFString,&value) == .success,
                       let item=value,CFGetTypeID(item)==AXUIElementGetTypeID() {
                        windows.append(item as! AXUIElement);break
                    }
                }
            }
            if windows.isEmpty && best.state=="Open the Discord window" {
                best.state="Discord window unavailable · "+String(pids.count)+" clients · "+String(error.rawValue)
            }
            for window in windows.prefix(5) {
                let result=inspect(window,panelPath:&panelPath)
                if !result.people.isEmpty {return result}
                if result.state.contains("sidebar") && (best.state=="Waiting for a call" || best.state.hasPrefix("Show")) {continue}
                best=result
            }
        }
        return best
    }
    // Retain only child indices between idle polls. Re-read the panel and all
    // controls on each tick. Any layout change or active call retries discovery.
    private static func idlePanel(_ window:AXUIElement,path:[Int])->LocalVoice? {
        var current=window
        for index in path {
            var list:CFArray?
            guard AXUIElementCopyAttributeValues(current,"AXChildren" as CFString,index,1,&list) == .success,
                  let next=(list as? [AXUIElement])?.first else{return nil}
            current=next
        }
        let panel=Node(current)
        guard panel.isPanel else{return nil}
        let controls=panel.children().map(Node.init)
        guard !controls.isEmpty,!connected(controls) else{return nil}
        return waiting(controls)
    }
    private static func connected(_ controls:[Node])->Bool {
        controls.contains{$0.id=="rtc-disconnect" || $0.label=="Disconnect"}
    }
    private static func waiting(_ controls:[Node])->LocalVoice {
        var out=LocalVoice(state:"Waiting for a call")
        out.mute=controls.contains{($0.id=="user-panel-mute" || $0.label=="Mute") && $0.on}
        out.deaf=controls.contains{($0.id=="user-panel-deafen" || $0.label=="Deafen") && $0.on}
        return out
    }
    static func inspect(_ window:AXUIElement,panelPath:inout [Int]?)->LocalVoice {
        if let path=panelPath,let out=idlePanel(window,path:path) {return out}
        panelPath=nil
        let deadline=ProcessInfo.processInfo.systemUptime+1.8
        var panel:Node?, server:Node?, channels:Node?
        var queue=[(window,[Int]())], cursor=0
        while cursor<queue.count && cursor<100 && ProcessInfo.processInfo.systemUptime<deadline {
            let (element,path)=queue[cursor];cursor+=1
            let n=Node(element)
            if n.isPanel {panel=n;panelPath=path;if server != nil {break};continue}
            if n.label.hasSuffix(" (server)") {server=n;continue}
            if n.role=="AXList" && n.label=="Channels" {channels=n;continue}
            if (cursor<=3 || ["AXWindow","AXGroup","AXWebArea","AXUnknown","AXScrollArea","AXSplitGroup","AXLandmarkRegion"].contains(n.role)),n.label != "Servers sidebar" {
                guard queue.count<100 else{continue}
                for (index,child) in n.children(limit:min(80,100-queue.count)).enumerated() {
                    queue.append((child,path+[index]))
                }
            }
        }
        guard let panel else{return LocalVoice(state:"Open Discord with the voice sidebar visible")}
        let controls=panel.children().map(Node.init)
        var out=waiting(controls)
        guard connected(controls) else{return out}
        panelPath=nil
        guard let active=controls.first(where:{$0.role=="AXLink" || $0.id=="rtc-channel"}),
              let full=active.texts().first ?? (active.label.contains(" / ") ? active.label:nil) else{return out}
        out.state="Show the connected server and expand its voice channel"
        guard let server,full.hasSuffix(" / "+String(server.label.dropLast(" (server)".count))) else{return out}
        let room=String(full.dropLast(server.label.count-" (server)".count+3))
        guard !room.isEmpty else{return out}
        if channels==nil {channels=server.children().lazy.map(Node.init).first{$0.role=="AXList" && $0.label=="Channels"}}
        guard let channels else{return out}
        var matched=false
        for item in channels.children() {
            if ProcessInfo.processInfo.systemUptime>deadline {return LocalVoice(state:"Discord is busy · retrying")}
            let row=Node(item)
            if row.role=="AXGroup" || row.role=="AXListItem" {
                if matched {break}
                for child in row.children(limit:3) {
                    let header=Node(child)
                    guard header.role=="AXLink" || header.role=="AXButton" else{continue}
                    let labels=header.texts()
                    if labels.contains(room) && labels.contains(where:{$0.hasPrefix("Voice")}) {matched=true;break}
                }
            } else if matched && row.role=="AXButton" && !row.label.isEmpty {
                out.people.append(Person(row.label))
            }
        }
        if !out.people.isEmpty {
            out.room=room
            out.state="Local · "+room+" · "+String(out.people.count)+" in call"
        }
        return out
    }
}
