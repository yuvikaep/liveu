import Foundation
import CryptoKit
import Security

struct Connection: Codable {
    var host: String
    var port: Int
    var pin: String
    var room: String
    var token: String
    var name: String
    var audio: Bool
    var studioCode: String? = nil
    static var group: String { Bundle.main.object(forInfoDictionaryKey: "ProCastGroup") as? String ?? "" }
    static var defaults: UserDefaults { UserDefaults(suiteName: group)! }
    static func load() throws -> Connection {
        guard let data = defaults.data(forKey: "connection") else { throw failure("Save your studio invite first.") }
        return try JSONDecoder().decode(Connection.self, from: data)
    }
    static func failure(_ text: String) -> NSError { NSError(domain:"ProCast",code:1,userInfo:[NSLocalizedDescriptionKey:text]) }
    static func parse(_ text: String, name: String, audio: Bool) throws -> Connection {
        guard name.range(of: "^[a-zA-Z0-9 _-]{1,20}$", options: .regularExpression) != nil,
              let url = URLComponents(string:text.trimmingCharacters(in:.whitespacesAndNewlines)),
              let host = url.host, !host.isEmpty, url.user == nil, url.password == nil else { throw failure("Check your invite and display name.") }
        if url.scheme == "https", url.path == "" || url.path == "/" {
            guard let token=url.fragment, token.range(of:"^[a-f0-9]{48}$",options:.regularExpression) != nil,
                  url.query == nil, [443,8443].contains(url.port ?? 443) else { throw failure("Use the complete HTTPS guest invite.") }
            return Connection(host:host,port:url.port ?? 443,pin:"",room:"",token:token,name:name,audio:audio)
        }
        if url.scheme == "procastios", host == "join" {
            let fields=url.queryItems ?? []
            guard Set(fields.map(\.name)).count == fields.count else { throw failure("Duplicate invite fields.") }
            let values=Dictionary(uniqueKeysWithValues:fields.map {($0.name,$0.value ?? "")})
            if let invite=values["invite"] { return try parse(invite,name:name,audio:audio) }
            guard let address=values["host"], address.range(of:"^[0-9.]+$",options:.regularExpression) != nil,
                  let port=Int(values["port"] ?? ""), (1024...65535).contains(port),
                  let pin=values["pin"],pin.range(of:"^[a-fA-F0-9]{64}$",options:.regularExpression) != nil,
                  let room=values["room"],room.range(of:"^[0-9]{6}$",options:.regularExpression) != nil
            else { throw failure("Copy the iPhone join link from ProCast Wi-Fi inputs.") }
            return Connection(host:address,port:port,pin:pin.lowercased(),room:room,token:"",name:name,audio:audio)
        }
        throw failure("Use a ProCast HTTPS invite or procastios join link.")
    }
    func save() throws { Self.defaults.set(try JSONEncoder().encode(self),forKey:"connection") }
    var inviteURL: String {
        var u=URLComponents()
        if !token.isEmpty {u.scheme="https";u.host=host;u.port=port;u.fragment=token}
        else {
            u.scheme="procastios";u.host="join"
            u.queryItems=[URLQueryItem(name:"host",value:host),URLQueryItem(name:"port",value:String(port)),URLQueryItem(name:"pin",value:pin),URLQueryItem(name:"room",value:room)]
        }
        return u.string ?? ""
    }
    var socketURL: URL {
        var u=URLComponents();u.scheme="wss";u.host=host;u.port=port;u.path="/control"
        return u.url!
    }
}

final class StudioTrust: NSObject, URLSessionDelegate, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
    let config: Connection
    init(_ config: Connection) { self.config=config }
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard !config.pin.isEmpty else { completionHandler(.performDefaultHandling,nil);return }
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              challenge.protectionSpace.host == config.host,
              let trust=challenge.protectionSpace.serverTrust,
              let certificates=SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let cert=certificates.first else { completionHandler(.cancelAuthenticationChallenge,nil);return }
        let digest=SHA256.hash(data:SecCertificateCopyData(cert) as Data).map{String(format:"%02x",$0)}.joined()
        completionHandler(digest==config.pin ? .useCredential:.cancelAuthenticationChallenge,
                          digest==config.pin ? URLCredential(trust:trust):nil)
    }
}

// Protocol close codes shared with the receiver: these two mean retry, not revoke.
enum BroadcastRecovery {
    static func isTerminal(closeCode: Int) -> Bool {
        if closeCode == 4010 || closeCode == 4011 { return false }
        return closeCode >= 4000 || closeCode == 1000 || closeCode == 1008
    }
}

extension Connection {
    static func resolve(code: String, name: String, audio: Bool) async throws -> Connection {
        guard code.range(of:"^[0-9]{6}$",options:.regularExpression) != nil else {throw failure("Enter a six-digit studio code.")}
        guard let endpoint=Bundle.main.object(forInfoDictionaryKey:"ProCastJoinURL") as? String,
              let url=URL(string:endpoint),url.scheme=="https",let host=url.host,
              url.path=="/api/join",url.user==nil,url.password==nil,url.query==nil,url.fragment==nil else {
            throw failure("This build has no connection server configured. Ask the studio owner for the configured ProCast app.")
        }
        let pin=Bundle.main.object(forInfoDictionaryKey:"ProCastJoinPin") as? String ?? ""
        let bootstrap=Connection(host:host,port:url.port ?? 443,pin:pin,room:code,token:"",name:name,audio:audio)
        let session=URLSession(configuration:.ephemeral,delegate:StudioTrust(bootstrap),delegateQueue:nil)
        defer { session.invalidateAndCancel() }
        var request=URLRequest(url:url);request.httpMethod="POST";request.timeoutInterval=10
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody=try JSONSerialization.data(withJSONObject:["code":code])
        let (data,response)=try await session.data(for:request)
        guard data.count<4096,let http=response as? HTTPURLResponse else {throw failure("Invalid studio response.")}
        guard http.statusCode==200 else {
            throw failure(http.statusCode==429 ? "Too many attempts. Wait one minute." : "Studio unavailable. Check the code and ask your director to start the studio.")
        }
        struct Reply:Decodable {let invite:String}
        let reply=try JSONDecoder().decode(Reply.self,from:data)
        var result=try parse(reply.invite,name:name,audio:audio)
        guard result.host==host,result.port==bootstrap.port,result.pin.lowercased()==pin.lowercased() else {
            throw failure("Studio address did not match the configured server.")
        }
        result.studioCode=code
        return result
    }
}

// Keep a fixed frame cadence instead of rounding every capture interval upward.
struct CaptureCadence {
    private var next = 0.0
    private var rate = 0
    mutating func accepts(_ now: Double, fps: Int) -> Bool {
        let step = 1.0 / Double(fps)
        if rate != fps { rate = fps; next = now }
        guard now + 0.001 >= next else { return false }
        next = now - next > step ? now + step : next + step
        return true
    }
}
