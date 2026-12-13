package net.procast.studio

import android.Manifest
import android.app.*
import android.os.*
import android.content.*
import android.content.pm.*
import android.hardware.display.*
import android.media.*
import android.media.projection.*
import android.view.*
import android.widget.*
import okhttp3.*
import okio.ByteString.Companion.toByteString
import org.json.*
import kotlin.concurrent.thread

class MainActivity: Activity() {
    private lateinit var code: EditText
    private lateinit var slot: EditText
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val col = LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            setPadding(52,80,52,80)
            setBackgroundColor(0xff11141a.toInt())
        }
        fun field(h:String)=EditText(this).apply { hint=h; isSingleLine=true; col.addView(this) }
        col.addView(TextView(this).apply { text="ProCast  /  Observer"; textSize=26f; setTextColor(0xffbbf66a.toInt()) })
        code=field("6-digit room code")
        slot=field("Observer name")
        col.addView(TextView(this).apply { text="Choose ONE APP and select BGMI in the next dialog. Never select the whole screen. Android controls what is shared. Playback audio depends on game permissions." })
        col.addView(Button(this).apply {
            text="Join and share"
            setOnClickListener {
                if(!code.text.matches(Regex("[0-9]{6}")) || !slot.text.matches(Regex("[A-Za-z0-9 _-]{1,20}"))) {
                    Toast.makeText(context,"Check code and name",Toast.LENGTH_SHORT).show()
                } else if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),1)
                else share()
            }
        })
        col.addView(Button(this).apply { text="Stop sharing"; setOnClickListener { stopService(Intent(context,Capture::class.java)) } })
        setContentView(col)
    }
    override fun onRequestPermissionsResult(r:Int,p:Array<out String>,g:IntArray) {
        super.onRequestPermissionsResult(r,p,g)
        if(r==1 && g.firstOrNull()==PackageManager.PERMISSION_GRANTED) share()
    }
    private fun share(){
        val m=requireNotNull(getSystemService(MediaProjectionManager::class.java))
        startActivityForResult(m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForUserChoice()),2)
    }
    override fun onActivityResult(r:Int,result:Int,data:Intent?){
        super.onActivityResult(r,result,data)
        if(r==2 && result==RESULT_OK && data!=null) startForegroundService(Intent(this,Capture::class.java)
            .putExtra("consent",data).putExtra("code",code.text.toString()).putExtra("name",slot.text.toString()))
    }
}

class Capture: Service() {
    private val main=Handler(Looper.getMainLooper())
    private val client=OkHttpClient.Builder().pingInterval(10,java.util.concurrent.TimeUnit.SECONDS).build()
    private var projection:MediaProjection?=null
    private var display:VirtualDisplay?=null
    @Volatile private var codec:MediaCodec?=null
    private var surface:Surface?=null
    @Volatile private var recorder:AudioRecord?=null
    @Volatile private var socket:WebSocket?=null
    private var high:Boolean?=null
    private var ended=false
    private var retries=0
    private lateinit var hello:String
    private lateinit var nm:NotificationManager
    override fun onBind(i:Intent?)=null
    private fun note(t:String)=Notification.Builder(this,"share").setContentTitle("ProCast Observer")
        .setContentText(t).setSmallIcon(android.R.drawable.presence_video_online)
        .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?,"Stop",PendingIntent.getService(this,0,Intent(this,Capture::class.java).setAction("stop"),PendingIntent.FLAG_IMMUTABLE)).build()).build()
    override fun onStartCommand(i:Intent?,flags:Int,id:Int):Int {
        if(i==null || i.action=="stop"){stopSelf();return START_NOT_STICKY}
        if(projection!=null)return START_NOT_STICKY
        nm=requireNotNull(getSystemService(NotificationManager::class.java))
        nm.createNotificationChannel(NotificationChannel("share","Capture",NotificationManager.IMPORTANCE_LOW))
        startForeground(7,note("Joining room"),ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        hello=JSONArray().put("join").put(i.getStringExtra("code")).put(i.getStringExtra("name")).toString()
        val token=i.getParcelableExtra("consent",Intent::class.java)!!
        val mp=requireNotNull(getSystemService(MediaProjectionManager::class.java)).getMediaProjection(Activity.RESULT_OK,token)!!
        projection=mp
        mp.registerCallback(object:MediaProjection.Callback(){
            override fun onStop(){stopSelf()}
        },main)
        connect()
        return START_NOT_STICKY
    }
    private fun connect(){
        if(ended)return
        socket=client.newWebSocket(Request.Builder().url(BuildConfig.STUDIO_URL).build(),object:WebSocketListener(){
            override fun onOpen(w:WebSocket,r:Response){w.send(hello)}
            override fun onMessage(w:WebSocket,text:String){
                main.post {
                    if(w===socket && !ended)try {
                        retries=0
                        val live=JSONObject(text).getBoolean("high")
                        if(high!=live) configure(live)
                        else codec?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME,0) })
                        nm.notify(7,note(if(live)"Program / preview" else "Standby"))
                    }catch(e:Exception){Toast.makeText(this@Capture,"Encoder unavailable",Toast.LENGTH_LONG).show();stopSelf()}
                }
            }
            override fun onFailure(w:WebSocket,t:Throwable,response:Response?){retry(w)}
            override fun onClosing(w:WebSocket,code:Int,reason:String){
                w.close(1000,null)
                if(code==4003) main.post {Toast.makeText(this@Capture,reason,Toast.LENGTH_LONG).show();stopSelf()} else retry(w)
            }
        })
    }
    private fun retry(w:WebSocket){main.post {
        if(socket===w && !ended){
            socket=null
            nm.notify(7,note("Reconnecting"))
            main.postDelayed({connect()},1000L shl minOf(retries++,4))
        }
    }}
    private fun configure(live:Boolean){
        val width=if(live)1920 else 640
        val height=if(live)1080 else 360
        val fps=if(live)60 else 15
        val mp=projection!!
        display?.surface=null
        codec?.release();surface?.release()
        val fmt=MediaFormat.createVideoFormat("video/avc",width,height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE,if(live)4500000 else 400000)
            setInteger(MediaFormat.KEY_FRAME_RATE,fps)
            setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER,fps.toFloat())
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1)
            setInteger(MediaFormat.KEY_PROFILE,MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline)
        }
        val hardware=MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.firstOrNull {
            it.isEncoder && it.isHardwareAccelerated &&
                it.supportedTypes.contains("video/avc") &&
                it.getCapabilitiesForType("video/avc").videoCapabilities?.areSizeAndRateSupported(width,height,fps.toDouble())==true
        }
        val enc=if(hardware!=null) MediaCodec.createByCodecName(hardware.name) else MediaCodec.createEncoderByType("video/avc")
        codec=enc
        enc.configure(fmt,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE)
        surface=enc.createInputSurface()
        enc.start()
        val dpi=resources.displayMetrics.densityDpi
        if(display==null)display=mp.createVirtualDisplay("ProCast",width,height,dpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,surface,null,main)
        else {display?.resize(width,height,dpi);display?.surface=surface}
        high=live
        thread {
            val info=MediaCodec.BufferInfo()
            var config=byteArrayOf()
            try {
                while(codec===enc){
                    val index=enc.dequeueOutputBuffer(info,15000)
                    if(index>=0){
                        val data=ByteArray(info.size)
                        enc.getOutputBuffer(index)!!.get(data)
                        enc.releaseOutputBuffer(index,false)
                        if(info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG!=0)config=data
                        else if(info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME!=0)send(1,config+data)
                        else send(2,data)
                    }
                }
            }catch(_:IllegalStateException){}
        }
        if(live && recorder==null)runCatching {playback(mp)}
        if(!live)stopAudio()
    }
    private fun send(type:Byte,data:ByteArray){
        val w=socket?:return
        if(w.queueSize()<900000)w.send((byteArrayOf(type)+data).toByteString())
    }
    private fun playback(mp:MediaProjection){
        val uid=packageManager.getApplicationInfo("com.pubg.imobile",0).uid
        val cap=AudioPlaybackCaptureConfiguration.Builder(mp).addMatchingUid(uid).addMatchingUsage(AudioAttributes.USAGE_GAME).build()
        val format=AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build()
        val r=AudioRecord.Builder().setAudioFormat(format).setAudioPlaybackCaptureConfig(cap).setBufferSizeInBytes(19200).build()
        recorder=r
        r.startRecording()
        thread {
            val data=ByteArray(1920)
            while(recorder===r){
                val n=r.read(data,0,data.size)
                if(n<=0)break
                send(3,data.copyOf(n))
            }
        }
    }
    private fun stopAudio(){val r=recorder;recorder=null;runCatching{r?.stop()};r?.release()}
    override fun onDestroy(){
        ended=true;main.removeCallbacksAndMessages(null)
        socket?.cancel();socket=null
        stopAudio();display?.release();codec?.release();codec=null;surface?.release();projection?.stop()
        client.dispatcher.executorService.shutdown()
        super.onDestroy()
    }
}
