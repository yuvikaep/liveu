import Foundation
@main struct InviteTests {
 static func main() throws {
  let token=String(repeating:"a",count:48)
  let https=try Connection.parse("https://join.example.org/#"+token,name:"Player 1",audio:true)
  precondition(https.socketURL.absoluteString=="wss://join.example.org:443/control")
  precondition(https.pin.isEmpty && https.token==token)
  let pin=String(repeating:"b",count:64)
  let local=try Connection.parse("procastios://join?host=192.168.1.13&port=3282&pin="+pin+"&room=123456",name:"Player 1",audio:false)
  precondition(local.pin==pin && local.room=="123456" && local.token.isEmpty)
  let restored=try Connection.parse(local.inviteURL,name:local.name,audio:local.audio)
  precondition(restored.host==local.host && restored.pin==local.pin && restored.room==local.room)
  let restoredPublic=try Connection.parse(https.inviteURL,name:https.name,audio:https.audio)
  precondition(restoredPublic.token==https.token && restoredPublic.host==https.host)
  for bad in ["http://join.example.org/#"+token,"https://user:password@join.example.org/#"+token,"https://join.example.org/#bad","procastios://join?host=abc&port=3282&pin="+pin+"&room=123456"] {
   do { _=try Connection.parse(bad,name:"Player 1",audio:true);fatalError("Accepted invalid invite") } catch {}
  }
  for code in [0, 1001, 1006, 1012, 1013, 4010, 4011] {
   precondition(!BroadcastRecovery.isTerminal(closeCode:code), "Transient closure must retry")
  }
  for code in [1000, 1008, 4003] {
   precondition(BroadcastRecovery.isTerminal(closeCode:code), "Explicit rejection must stop")
  }
  print("Recovery policy passed: stale sessions and pending approval retry; rejection stops.")
  print("Public and pinned local invite validation passed. Invalid schemes, credentials and malformed invites rejected.")
 }
}
