import Foundation
import Darwin
@main struct Check {
 @MainActor static func main() throws {
    let link=DiscordLink()
    link.settings=["members":true,"react":true,"mute":true,"share":true]
    var event=DiscordLink.Object()
    link.emit={event=$0}
    var pair=[Int32](repeating:0,count:2)
    precondition(socketpair(AF_UNIX,SOCK_STREAM,0,&pair)==0)
    defer {Darwin.close(pair[0]);Darwin.close(pair[1])}
    link.fd=pair[0]
    // Exercise the real IPC buffer, including split headers and coalesced frames.
    func packet(_ op:UInt32,_ object:DiscordLink.Object) throws -> Data {
        let payload=try JSONSerialization.data(withJSONObject:object)
        return [op.littleEndian,UInt32(payload.count).littleEndian].withUnsafeBytes{Data($0)} + payload
    }
    func deliver(_ bytes:Data) {
        let written=bytes.withUnsafeBytes{Darwin.send(pair[1],$0.baseAddress,$0.count,0)}
        precondition(written==bytes.count)
        link.readPacket()
    }
    let hello=try packet(1,["cmd":"DISPATCH","evt":"READY"])
    deliver(hello.prefix(5))
    precondition(!link.ready)
    let ping=try packet(3,["id":1])
    deliver(hello.dropFirst(5)+ping)
    var pong=[UInt8](repeating:0,count:128)
    let received=Darwin.recv(pair[1],&pong,128,MSG_DONTWAIT)
    precondition(received==ping.count && pong[0]==4)
    precondition(link.ready && link.status.contains("Desktop connected"))
    func activity() throws -> Any {
        var b=[UInt8](repeating:0,count:4096)
        let n=Darwin.recv(pair[1],&b,4096,MSG_DONTWAIT)
        precondition(n>8 && b[0]==1)
        let json=try JSONSerialization.jsonObject(with:Data(b[8..<n])) as! DiscordLink.Object
        precondition(json["cmd"] as? String=="SET_ACTIVITY")
        return (json["args"] as! DiscordLink.Object)["activity"]!
    }
    link.track(["title":"Song","artist":"Singer","state":1,"position":12.0,"duration":60.0,"sampledAt":100000.0,"artURL":URL(string:"https://i.scdn.co/image/abc")!])
    let music=try activity() as! DiscordLink.Object
    precondition(music["details"] as? String=="Song" && music["assets"] != nil)
    precondition((music["timestamps"] as? [String:Int])?["start"]==88)
    deliver(try packet(1,["cmd":"SET_ACTIVITY"]))
    precondition(link.status.contains("Activity accepted"))
    link.track([:]);let clear=try activity(); precondition(clear is NSNull)
    link.settings=["members":true,"react":true,"mute":true]
    precondition(link.local)
    let local=LocalVoice(state:"Connected",room:"Room",people:[.init("ليلى, Deafened"),.init("Chris, Speaking"),.init("Alex, Jr., Muted")],mute:true)
    link.updateLocal(local)
    let rows=event["members"] as! [DiscordLink.Object]
    precondition(rows.count==3 && rows[0]["name"] as? String=="ليلى" && rows[0]["deaf"] as? Bool==true)
    precondition(rows[2]["name"] as? String=="Alex, Jr." && rows[2]["muted"] as? Bool==true)
    precondition(event["talk"] as? Bool==true && event["mute"] as? Bool==true)
    link.fail("Test disconnect")
    precondition(!link.ready && link.members.count==3)
    link.settings=["react":true]
    link.render()
    precondition(event["room"] as? String=="" && (event["members"] as? [DiscordLink.Object])?.count==0)
    precondition(event["mute"] as? Bool==false && event["talk"] as? Bool==true)
    link.updateLocal(LocalVoice(state:"Waiting"))
    precondition(link.members.isEmpty && link.room.isEmpty && link.speaking.isEmpty)
    print("Passed local names, mute, deafen, speaker and disconnect")
    print("Passed activity acknowledgment, art, progress, privacy and clear")
 }
}
