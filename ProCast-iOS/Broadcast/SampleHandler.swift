import ReplayKit
import VideoToolbox
import CoreImage
import AVFoundation
import ImageIO

final class SampleHandler: RPBroadcastSampleHandler {
    private let queue=DispatchQueue(label:"net.procast.broadcast")
    private let context=CIContext(options:[.cacheIntermediates:false])
    private var socket: URLSessionWebSocketTask?
    private var session: URLSession?
    private var config: Connection?
    private var timer: DispatchSourceTimer?
    private var admitted=false, verified=false, high=false, stopped=false, paused=false
    private var pendingBytes=0, lastVideo=0.0, lastAudio=0.0, opened=0.0
    private var videoEncoder:H264Capture?
    private var encoderGeneration=0, videoPending=0
    private var forceKey=true
    private var encodingProfile="Starting"
    private var converter: AVAudioConverter?
    private var inputFormat: AVAudioFormat?
    private var congestedUntil=0.0
    private var videoAttempt=0.0
    private var outputFormat=AVAudioFormat(commonFormat:.pcmFormatInt16,sampleRate:48000,channels:1,interleaved:true)!

    override func broadcastStarted(withSetupInfo setupInfo:[String:NSObject]?) {
        queue.async {
            do {
                let config=try Connection.load();self.config=config
                self.connect()
                let timer=DispatchSource.makeTimerSource(queue:self.queue)
                timer.schedule(deadline:.now()+1,repeating:1)
                timer.setEventHandler{[weak self] in self?.heartbeat()}
                timer.resume();self.timer=timer
            } catch { self.fail(error.localizedDescription) }
        }
    }
    private var generation=0, retryAttempt=0
    private var retryWork: DispatchWorkItem?
    private var lastReply=0.0, lastPing=0.0
    private func connect() {
        guard !stopped, let config=config else{return}
        generation+=1
        let current=generation
        if let code=config.studioCode {
            Task {
                do {
                    let resolved=try await Connection.resolve(code:code,name:config.name,audio:config.audio)
                    self.queue.async {
                        guard !self.stopped,self.generation==current else{return}
                        self.config=resolved;self.openSocket(resolved)
                    }
                } catch {
                    self.queue.async {if !self.stopped,self.generation==current {self.reconnect(error)}}
                }
            }
        } else {openSocket(config)}
    }
    private func openSocket(_ config:Connection) {
        var request=URLRequest(url:config.socketURL)
        if !config.token.isEmpty {request.setValue(config.token,forHTTPHeaderField:"X-ProCast-Invite")}
        request.timeoutInterval=15
        session=URLSession(configuration:.ephemeral,delegate:StudioTrust(config),delegateQueue:nil)
        socket=session!.webSocketTask(with:request)
        socket!.maximumMessageSize=16384
        opened=ProcessInfo.processInfo.systemUptime;lastReply=opened;lastPing=0
        socket!.resume()
        let defaults=Connection.defaults
        let identity=defaults.string(forKey:"identity") ?? UUID().uuidString.lowercased()
        defaults.set(identity,forKey:"identity")
        text(["join",config.token.isEmpty ? config.room:config.token,config.name,identity,5,"screen","pubg","ios"])
        receive()
    }
    private func reconnect(_ error: Error? = nil) {
        guard !stopped, retryWork == nil else{return}
        let code=socket?.closeCode.rawValue ?? 0
        let ns=error as NSError?
        if BroadcastRecovery.isTerminal(closeCode: code) {
            fail("Studio ended or rejected the session. Check your room code and ask the director before restarting.");return
        }
        if ns?.domain == NSURLErrorDomain, let c=ns?.code, [-1200,-1201,-1202,-1203,-1204,-1205,-1206].contains(c) {
            fail("Studio certificate could not be verified. Obtain a fresh invite from your director.");return
        }
        NSLog("ProCast reconnect: close=%ld error=%ld attempt=%ld", code, ns?.code ?? 0, retryAttempt+1)
        generation+=1
        admitted=false;verified=false;high=false;pendingBytes=0;lastVideo=0;lastAudio=0
        converter=nil;inputFormat=nil;resetEncoder()
        socket?.cancel(with:.goingAway,reason:nil);socket=nil
        session?.invalidateAndCancel();session=nil
        let delay=min(30.0,pow(2.0,Double(min(retryAttempt,5))))
        retryAttempt+=1
        let work=DispatchWorkItem { [weak self] in
            guard let self=self,!self.stopped else{return}
            self.retryWork=nil;self.connect()
        }
        retryWork=work;queue.asyncAfter(deadline:.now()+delay,execute:work)
    }
    override func broadcastPaused() { queue.async { self.paused=true;self.verified=false;if self.admitted {self.health(false)} } }
    override func broadcastResumed() { queue.async {self.paused=false;self.verified=false;if self.admitted {self.health(true)} } }
    override func broadcastFinished() { queue.async { self.cleanup() } }
    override func processSampleBuffer(_ sampleBuffer:CMSampleBuffer,with type:RPSampleBufferType) {
        // Serialize work and keep at most the ReplayKit-delivered sample in flight.
        queue.sync {
            guard !stopped,!paused,admitted else{return}
            autoreleasepool {
                if type == .video {video(sampleBuffer)}
                else if type == .audioApp && verified && high && config?.audio == true {audio(sampleBuffer)}
                // audioMic is deliberately ignored.
            }
        }
    }
    private func receive() {
        let current=generation
        socket?.receive { [weak self] result in
            guard let self=self else{return}
            self.queue.async {
                guard !self.stopped,self.generation==current else{return}
                switch result {
                case .failure(let error): self.reconnect(error)
                case .success(let packet):
                    if case .string(let text)=packet, let bytes=text.data(using:.utf8),
                       let message=(try? JSONSerialization.jsonObject(with:bytes)) as? [String:Any] {
                        if message["requestKey"] as? Bool == true {self.forceKey=true}
                        if let high=message["high"] as? Bool {
                            self.high=high;self.admitted=true;self.retryAttempt=0
                            self.verified=message["verified"] as? Bool ?? false
                            self.health(!self.paused)
                        }
                    }
                    self.receive()
                }
            }
        }
    }
    private func heartbeat() {
        let now=ProcessInfo.processInfo.systemUptime
        guard socket != nil else{return}
        if now-lastReply>20 {reconnect();return}
        if now-lastPing>=5 {
            lastPing=now
            let current=generation
            socket?.sendPing { [weak self] error in
                guard let self=self else{return}
                self.queue.async {
                    guard !self.stopped,self.generation==current else{return}
                    if let error=error {self.reconnect(error)}
                    else {self.lastReply=ProcessInfo.processInfo.systemUptime}
                }
            }
        }
        if !admitted {
            // Keep ReplayKit running while the director is unavailable.
            // The receiver may renew the pending request with retry code 4011.
            if now-opened>120 {reconnect()}
            return
        }
        health(!paused && now-lastVideo<3)
    }
    private func health(_ visible:Bool) {
        let now=ProcessInfo.processInfo.systemUptime
        text(["health",["visible":visible,"audio":now-lastAudio<3,"audioWanted":config?.audio ?? false,
                        "network":"Unknown","profile":encodingProfile,"queue":pendingBytes]])
    }
    private func text(_ value:[Any]) {
        guard let data=try? JSONSerialization.data(withJSONObject:value),
              let text=String(data:data,encoding:.utf8) else{return}
        send(.string(text),size:data.count)
    }
    private func send(_ message:URLSessionWebSocketTask.Message,size:Int) {
        guard !stopped,let socket=socket else{return}
        if pendingBytes+size>600000 {reconnect();return}
        pendingBytes+=size
        let sentAt=ProcessInfo.processInfo.systemUptime
        let current=generation
        socket.send(message){[weak self] error in
            guard let self=self else{return}
            self.queue.async {
                guard !self.stopped,self.generation==current else{return}
                self.pendingBytes=max(0,self.pendingBytes-size)
                if ProcessInfo.processInfo.systemUptime-sentAt > 0.2 {
                    self.congestedUntil=ProcessInfo.processInfo.systemUptime+8
                }
                if let error=error {self.reconnect(error)}
            }
        }
    }
    private func media(_ type:UInt8,_ payload:Data) {
        var stamp=UInt32(truncatingIfNeeded:UInt64(ProcessInfo.processInfo.systemUptime*1000)).littleEndian
        var data=Data([type|128])
        withUnsafeBytes(of:&stamp){data.append(contentsOf:$0)}
        data.append(payload);send(.data(data),size:data.count)
    }
    private func resetEncoder() {
        encoderGeneration+=1;videoEncoder=nil;videoPending=0;forceKey=true
    }
    private func video(_ sample:CMSampleBuffer) {
        let now=ProcessInfo.processInfo.systemUptime
        if pendingBytes>100000 {congestedUntil=now+8}
        let reduced=now<congestedUntil
        let fps=high ? (reduced ? 24:30):12
        guard now-videoAttempt>=1.0/Double(fps),videoPending<2,
              let pixel=CMSampleBufferGetImageBuffer(sample) else{return}
        videoAttempt=now
        if pendingBytes>180000 {forceKey=true;return}
        var image=CIImage(cvPixelBuffer:pixel)
        if let number=CMGetAttachment(sample,key:RPVideoSampleOrientationKey as CFString,attachmentModeOut:nil) as? NSNumber,
           let orientation=CGImagePropertyOrientation(rawValue:number.uint32Value) {
            // ReplayKit landscape direction describes the display rotation.
            // Undo that rotation when rendering upright encoded pixels.
            let upright:CGImagePropertyOrientation=orientation == .left ? .right : orientation == .right ? .left : orientation
            image=image.oriented(upright)
        }
        let bounds=image.extent
        let long=high ? (reduced ? 854.0:1280.0):640.0
        let short=high ? (reduced ? 480.0:720.0):360.0
        let scale=min(long/max(bounds.width,bounds.height),short/min(bounds.width,bounds.height),1)
        let width=max(2,Int(bounds.width*scale)/2*2),height=max(2,Int(bounds.height*scale)/2*2)
        let profile=high ? (reduced ? "480p24":"720p30"):"360p12"
        image=image.transformed(by:CGAffineTransform(translationX:-bounds.minX,y:-bounds.minY))
            .transformed(by:CGAffineTransform(scaleX:Double(width)/bounds.width,y:Double(height)/bounds.height))
        if videoEncoder?.width != width || videoEncoder?.height != height || encodingProfile != profile {
            resetEncoder();encodingProfile=profile
            let current=encoderGeneration
            do {
                videoEncoder=try H264Capture(width:width,height:height,fps:fps,bitrate:high ? (reduced ? 900000:2200000):350000) { [weak self] data,key in
                    guard let self=self else{return}
                    self.queue.async {
                        guard !self.stopped,self.encoderGeneration==current else{return}
                        self.videoPending=max(0,self.videoPending-1)
                        guard self.admitted,!self.paused,let data=data else {self.forceKey=true;return}
                        if self.pendingBytes>180000 {self.forceKey=true;self.congestedUntil=ProcessInfo.processInfo.systemUptime+8;return}
                        if self.forceKey && !key {return}
                        if key {self.forceKey=false}
                        self.media(key ? 1:2,data);self.lastVideo=ProcessInfo.processInfo.systemUptime
                    }
                }
            } catch {fail(error.localizedDescription);return}
        }
        videoPending+=1
        if videoEncoder?.encode(image,context:context,time:now,key:forceKey) != true {
            videoPending=max(0,videoPending-1);forceKey=true;congestedUntil=now+8
        }
    }
    private func audio(_ sample:CMSampleBuffer) {
        guard pendingBytes<180000,let description=CMSampleBufferGetFormatDescription(sample) else{return}
        let format=AVAudioFormat(cmAudioFormatDescription:description)
        guard let input=AVAudioPCMBuffer(pcmFormat:format,frameCapacity:AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))) else{return}
        input.frameLength=input.frameCapacity
        guard CMSampleBufferCopyPCMDataIntoAudioBufferList(sample,at:0,frameCount:Int32(input.frameLength),into:input.mutableAudioBufferList)==noErr else{return}
        if inputFormat != format {inputFormat=format;converter=AVAudioConverter(from:format,to:outputFormat)}
        guard let converter=converter,
              let output=AVAudioPCMBuffer(pcmFormat:outputFormat,frameCapacity:AVAudioFrameCount(ceil(Double(input.frameLength)*48000/format.sampleRate)+64)) else{return}
        var supplied=false
        var error:NSError?
        converter.convert(to:output,error:&error){_,status in
            if supplied {status.pointee = .noDataNow;return nil}
            supplied=true;status.pointee = .haveData;return input
        }
        guard error==nil,output.frameLength>0,let channel=output.int16ChannelData?[0] else{return}
        let samples=Int(output.frameLength)
        for offset in stride(from:0,to:samples,by:1024) {
            let count=min(1024,samples-offset)
            media(3,Data(bytes:channel.advanced(by:offset),count:count*2))
        }
        lastAudio=ProcessInfo.processInfo.systemUptime
    }
    private func cleanup() {
        guard !stopped else{return}
        stopped=true;generation+=1;retryWork?.cancel();retryWork=nil;timer?.cancel();timer=nil
        socket?.cancel(with:.goingAway,reason:nil);socket=nil
        session?.invalidateAndCancel();session=nil;converter=nil;resetEncoder()
    }
    private func fail(_ message:String) {
        guard !stopped else{return}
        NSLog("ProCast broadcast stopped: %@", message)
        cleanup();finishBroadcastWithError(Connection.failure(message))
    }
}

// VideoToolbox owns at most two input surfaces at a time; no growing frame queue.
private final class H264Capture {
    private var encoder: VTCompressionSession?
    let width: Int, height: Int
    let deliver: (Data?, Bool) -> Void
    init(width:Int,height:Int,fps:Int,bitrate:Int,deliver:@escaping(Data?,Bool)->Void) throws {
        self.width=width;self.height=height;self.deliver=deliver
        let attrs:[String:Any]=[kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
            kCVPixelBufferWidthKey as String:width,kCVPixelBufferHeightKey as String:height,
            kCVPixelBufferIOSurfacePropertiesKey as String:[:]]
        var specification:[CFString:Any]=[:]
        if #available(iOS 17.4, *) {specification[kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder]=true}
        let status=VTCompressionSessionCreate(allocator:kCFAllocatorDefault,width:Int32(width),height:Int32(height),
            codecType:kCMVideoCodecType_H264,encoderSpecification:specification as CFDictionary,
            imageBufferAttributes:attrs as CFDictionary,compressedDataAllocator:nil,outputCallback:{ref,_,status,_,sample in
                guard let ref=ref else{return}
                let owner=Unmanaged<H264Capture>.fromOpaque(ref).takeUnretainedValue()
                guard status==noErr,let sample=sample,CMSampleBufferDataIsReady(sample) else {owner.deliver(nil,false);return}
                owner.output(sample)
            },refcon:Unmanaged.passUnretained(self).toOpaque(),compressionSessionOut:&encoder)
        guard status==noErr,let encoder=encoder else {throw Connection.failure("Video encoder unavailable.")}
        let properties:[CFString:Any]=[
            kVTCompressionPropertyKey_RealTime:true,kVTCompressionPropertyKey_AllowFrameReordering:false,
            kVTCompressionPropertyKey_ProfileLevel:kVTProfileLevel_H264_Baseline_AutoLevel,
            kVTCompressionPropertyKey_ExpectedFrameRate:fps,kVTCompressionPropertyKey_AverageBitRate:bitrate,
            kVTCompressionPropertyKey_DataRateLimits:[bitrate/8*3/2,1],
            kVTCompressionPropertyKey_MaxKeyFrameInterval:fps,kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration:1,
        ]
        for (key,value) in properties {
            guard VTSessionSetProperty(encoder,key:key,value:value as CFTypeRef)==noErr else {
                VTCompressionSessionInvalidate(encoder);self.encoder=nil
                throw Connection.failure("Could not configure low-latency video encoding.")
            }
        }
        guard VTCompressionSessionPrepareToEncodeFrames(encoder)==noErr else {throw Connection.failure("Video encoder preparation failed.")}
    }
    deinit {if let encoder=encoder {VTCompressionSessionInvalidate(encoder)}}
    func encode(_ image:CIImage, context:CIContext, time:Double, key:Bool) -> Bool {
        guard let encoder=encoder,let pool=VTCompressionSessionGetPixelBufferPool(encoder) else{return false}
        var pixel:CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil,pool,&pixel)==kCVReturnSuccess,let pixel=pixel else{return false}
        context.render(image,to:pixel,bounds:CGRect(x:0,y:0,width:width,height:height),colorSpace:CGColorSpaceCreateDeviceRGB())
        let properties=key ? [kVTEncodeFrameOptionKey_ForceKeyFrame:true] as CFDictionary:nil
        return VTCompressionSessionEncodeFrame(encoder,imageBuffer:pixel,presentationTimeStamp:CMTime(seconds:time,preferredTimescale:1000000),
            duration:.invalid,frameProperties:properties,sourceFrameRefcon:nil,infoFlagsOut:nil)==noErr
    }
    private func output(_ sample:CMSampleBuffer) {
        let attachments=CMSampleBufferGetSampleAttachmentsArray(sample,createIfNecessary:false) as? [[CFString:Any]]
        let key=(attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool) != true
        guard let description=CMSampleBufferGetFormatDescription(sample),let block=CMSampleBufferGetDataBuffer(sample) else {deliver(nil,false);return}
        var result=Data(), nalLength:Int32=0, count=0
        let prefix=Data([0,0,0,1])
        guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(description,parameterSetIndex:0,parameterSetPointerOut:nil,
              parameterSetSizeOut:nil,parameterSetCountOut:&count,nalUnitHeaderLengthOut:&nalLength)==noErr,nalLength==4 else {deliver(nil,false);return}
        if key {
            for index in 0..<count {
                var pointer:UnsafePointer<UInt8>?,size=0
                guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(description,parameterSetIndex:index,parameterSetPointerOut:&pointer,
                    parameterSetSizeOut:&size,parameterSetCountOut:nil,nalUnitHeaderLengthOut:nil)==noErr,let pointer=pointer else {deliver(nil,false);return}
                result.append(prefix);result.append(pointer,count:size)
            }
        }
        var raw=Data(count:CMBlockBufferGetDataLength(block))
        let status=raw.withUnsafeMutableBytes { CMBlockBufferCopyDataBytes(block,atOffset:0,dataLength:$0.count,destination:$0.baseAddress!) }
        guard status==noErr else {deliver(nil,false);return}
        var offset=0
        while offset+4<=raw.count {
            let n=Int(raw[offset])<<24 | Int(raw[offset+1])<<16 | Int(raw[offset+2])<<8 | Int(raw[offset+3]);offset+=4
            guard n>0,offset+n<=raw.count else {deliver(nil,false);return}
            result.append(prefix);result.append(raw.subdata(in:offset..<offset+n));offset+=n
        }
        guard offset==raw.count,!result.isEmpty else {deliver(nil,false);return}
        deliver(result,key)
    }
}
