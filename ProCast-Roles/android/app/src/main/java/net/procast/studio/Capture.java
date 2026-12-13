package net.procast.studio;
import android.app.*;
import android.content.*;
import android.hardware.display.VirtualDisplay;
import android.media.*;
import android.media.projection.*;
import android.net.*;
import android.os.*;
import android.view.Surface;
import org.json.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

public final class Capture extends Service implements ObserverSocket.Listener {
    private final Handler main=new Handler(Looper.getMainLooper());
    private NotificationManager notes;
    private MediaProjection projection;
    private VirtualDisplay display;
    private volatile MediaCodec codec;
    private Surface surface;
    private volatile AudioRecord audio;
    private volatile ObserverSocket socket;
    private volatile boolean accepted,visible,ended;
    private final AtomicBoolean needKey=new AtomicBoolean(true);
    private String hello,host,pin,token,profile="Starting";
    private int retries,gameUid;
    private volatile int audioFailures;
    private long nextAudio;
    private final LinkRate rate=new LinkRate();
    private boolean fallbackMode;
    private void ensureAudio(){
        if(!visible||!accepted||!wantAudio||!Boolean.TRUE.equals(high)||audio!=null||
           checkSelfPermission(MainActivity.AUDIO)!=0||System.nanoTime()<nextAudio)return;
        try{playback();}catch(Exception e){audioFailed();}
    }
    private void audioFailed(){
        stopAudio();
        nextAudio=System.nanoTime()+(1000000000L<<Math.min(4,audioFailures++));
        status("Game audio unavailable · retrying");
    }
    private void tune(){
        if(!accepted||!visible||!shareScreen||codec==null||socket==null)return;
        int target=rate.update(socket.backlog());
        if(target==0)return;
        try{
            Bundle b=new Bundle();b.putInt("video-bitrate",target);codec.setParameters(b);
            profile=(fallbackMode?"720p30":Boolean.TRUE.equals(high)?"1080p60":"360p15")+" "+target/1000+"k";
        }catch(Exception ignored){}
    }
    private volatile Boolean high;
    private CameraInput camera;
    private boolean shareScreen,shareCamera,front,wantAudio;
    private String mode;
    private boolean hidden;
    public IBinder onBind(Intent i){return null;}
    private Notification note(String text){
        PendingIntent stop=PendingIntent.getService(this,0,new Intent(this,Capture.class).setAction("stop"),67108864);
        return new Notification.Builder(this,"observer").setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("ProCast Observer").setContentText(text).setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel,"Stop sharing",stop).build();
    }
    private void status(String text){if(!ended)notes.notify(7,note(text));}
    public int onStartCommand(Intent i,int flags,int id){
        if(i==null||"stop".equals(i.getAction())){stopSelf();return 2;}
        if(mode!=null)return 2;
        notes=getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel("observer","Sharing status",2));
        mode=i.getStringExtra("mode");shareScreen=!"camera".equals(mode);
        shareCamera="both".equals(mode)||"camera".equals(mode);
        front="front".equals(i.getStringExtra("lens"));
        try{
            startForeground(7,note("Joining studio · "+mode),(shareScreen?32:0)|(shareCamera?64:0));
            host=i.getStringExtra("address");pin=i.getStringExtra("pin");token=i.getStringExtra("token");
            String game=MainActivity.PUBG.equals(i.getStringExtra("game"))?MainActivity.PUBG:MainActivity.GAME;
            wantAudio=shareScreen&&"on".equals(i.getStringExtra("gameAudio"));
            if(shareScreen)gameUid=getPackageManager().getApplicationInfo(game,0).uid;
            SharedPreferences prefs=getSharedPreferences("observer",0);
            String identity=prefs.getString("device",null);
            if(identity==null){identity=UUID.randomUUID().toString();prefs.edit().putString("device",identity).apply();}
            if(token!=null&&token.length()==48)identity=UUID.randomUUID().toString();
            hello=new JSONArray().put("join").put(i.getStringExtra("room")).put(i.getStringExtra("name")).put(identity).put(5).put(mode).put(MainActivity.PUBG.equals(game)?"pubg":"bgmi").toString();
            if(shareScreen){
            Intent data=i.getParcelableExtra("consent",Intent.class);
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(-1,data);
            projection.registerCallback(new MediaProjection.Callback(){
                public void onStop(){accepted=false;stopSelf();}
                public void onCapturedContentVisibilityChanged(boolean shown){
                    hidden=!shown;visibility();
                }
            },main);
            }
            connect();main.post(heartbeat);main.post(rateCheck);
        }catch(Exception e){fail("Capture unavailable. Check permissions and rejoin.");}
        return 2;
    }
    private void fail(String reason){
        accepted=false;android.widget.Toast.makeText(this,reason,1).show();stopSelf();
    }
    private void connect(){
        if(ended)return;
        accepted=false;
        socket=new ObserverSocket(host,pin,token,hello,this);
        new Thread(socket,"ProCast link").start();
    }
    public void lost(ObserverSocket w,String reason){
        main.post(()->{
            if(w!=socket||ended)return;
            accepted=false;socket=null;needKey.set(true);stopAudio();stopCamera();
            if(reason!=null){fail(reason);return;}
            if(++retries>8){fail("No studio connection. Check the invite and join again.");return;}
            status("Reconnecting · "+retries+"/8");
            main.postDelayed(this::connect,1000L<<Math.min(3,retries-1));
        });
    }
    public void message(ObserverSocket w,String raw){
        main.post(()->{
            if(w!=socket||ended)return;
            try{
                JSONObject m=new JSONObject(raw);
                if(m.optBoolean("pending")){accepted=false;status("Waiting for approval");return;}
                if(m.optBoolean("requestKey")){if(accepted&&visible)sync();return;}
                w.timed=m.optBoolean("timed");
                boolean promote=m.getBoolean("high");retries=0;
                if(high==null||high!=promote){
                    accepted=false;
                    if(shareScreen)try{configure(promote,false);}
                    catch(Exception e){if(!promote)throw e;configure(true,true);}
                    if(!shareScreen)profile=promote?"Camera 12fps":"Camera 5fps";
                    high=promote;
                }
                if(shareCamera&&camera==null){
                    camera=new CameraInput(this,shareScreen,front,new CameraInput.Sink(){
                        public int interval(){
                            ObserverSocket w=socket;
                            if(!accepted||!visible||ended||w==null||w.backlog()>180000)return 0;
                            return Boolean.TRUE.equals(high)?(shareScreen?100:83):200;
                        }
                        public void frame(byte[] packet){send(packet);}
                        public void failed(){main.post(()->{if(!ended)fail("Camera unavailable. Check access and rejoin.");});}
                    });
                    camera.start(this);
                }
                if(!promote)stopAudio();
                accepted=true;visibility();ensureAudio();sync();report();
                status((shareCamera?"Camera · ":"")+(!visible?"Paused · return to source":(m.optBoolean("verified")?"Verified · ":"Preview only · ")+profile));
            }catch(Exception e){fail("Unable to start the selected camera or screen");}
        });
    }
    private void visibility(){
        boolean next=!hidden&&!getSystemService(KeyguardManager.class).isKeyguardLocked()&&getSystemService(PowerManager.class).isInteractive();
        if(next==visible)return;
        visible=next;
        if(next){sync();status("Visible · check Preview");}
        else{stopAudio();needKey.set(true);status("Paused · content hidden");}
        report();
    }
    private final Runnable rateCheck=new Runnable(){
        public void run(){
            if(ended)return;
            tune();main.postDelayed(this,500);
        }
    };
    private final Runnable heartbeat=new Runnable(){
        public void run(){
            if(ended)return;
            visibility();ensureAudio();report();main.postDelayed(this,2000);
        }
    };
    private void report(){
        ObserverSocket w=socket;
        if(!accepted||w==null)return;
        try{
            Intent b=registerReceiver(null,new IntentFilter("android.intent.action.BATTERY_CHANGED"));
            int level=b==null?-1:b.getIntExtra("level",-1),scale=b==null?0:b.getIntExtra("scale",0);
            ConnectivityManager cm=getSystemService(ConnectivityManager.class);
            NetworkCapabilities cap=cm.getNetworkCapabilities(cm.getActiveNetwork());
            String net=host.startsWith("127.")?"USB":cap==null?"Unknown":cap.hasTransport(1)?"Wi-Fi":cap.hasTransport(0)?"Mobile":cap.hasTransport(3)?"Ethernet":"Unknown";
            JSONObject health=new JSONObject().put("battery",level<0||scale<=0?-1:level*100/scale)
                .put("temp",b==null?-999:b.getIntExtra("temperature",-999)).put("charging",b!=null&&b.getIntExtra("plugged",0)!=0)
                .put("network",net).put("visible",visible).put("audio",audio!=null).put("audioWanted",wantAudio).put("profile",profile).put("queue",w.backlog());
            w.text(new JSONArray().put("health").put(health).toString());
        }catch(Exception ignored){}
    }
    private void sync(){
        needKey.set(true);
        try{Bundle b=new Bundle();b.putInt("request-sync",0);codec.setParameters(b);}catch(Exception ignored){}
    }
    private void configure(boolean live,boolean fallback)throws Exception{
        int width=fallback?1280:live?1920:640,height=fallback?720:live?1080:360,fps=fallback?30:live?60:15;
        if(display!=null)display.setSurface(null);
        releaseCodec();
        MediaFormat fmt=MediaFormat.createVideoFormat("video/avc",width,height);
        fmt.setInteger("color-format",2130708361);fmt.setInteger("bitrate",fallback?2500000:live?4500000:400000);
        fmt.setInteger("frame-rate",fps);fmt.setFloat("max-fps-to-encoder",fps);
        fmt.setInteger("i-frame-interval",1);fmt.setInteger("profile",1);
        String encoder=null;
        for(MediaCodecInfo c:new MediaCodecList(0).getCodecInfos()){
            if(!c.isEncoder()||!c.isHardwareAccelerated())continue;
            try{
                if(c.getCapabilitiesForType("video/avc").getVideoCapabilities().areSizeAndRateSupported(width,height,fps)){encoder=c.getName();break;}
            }catch(Exception ignored){}
        }
        if(encoder==null&&live&&!fallback)throw new IllegalStateException();
        MediaCodec enc=encoder==null?MediaCodec.createEncoderByType("video/avc"):MediaCodec.createByCodecName(encoder);
        codec=enc;enc.configure(fmt,null,null,1);surface=enc.createInputSurface();enc.start();
        int dpi=getResources().getDisplayMetrics().densityDpi;
        if(display==null)display=projection.createVirtualDisplay("ProCast game",width,height,dpi,16,surface,null,main);
        else{display.resize(width,height,dpi);display.setSurface(surface);}
        if(display==null)throw new IllegalStateException();
        fallbackMode=fallback;rate.reset(fallback?2500000:live?4500000:400000);profile=height+"p"+fps;needKey.set(true);
        new Thread(()->encode(enc),"ProCast AVC").start();
    }
    private void encode(MediaCodec enc){
        MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();byte[] config=new byte[0];
        try{
            while(enc==codec){
                int n=enc.dequeueOutputBuffer(info,30000L);if(n<0)continue;
                byte[] bytes=new byte[info.size];enc.getOutputBuffer(n).get(bytes);enc.releaseOutputBuffer(n,false);
                if(enc!=codec||bytes.length==0)continue;
                if((info.flags&2)!=0){config=bytes;continue;}
                boolean key=(info.flags&1)!=0;
                if(!key&&needKey.get())continue;
                byte[] packet=new byte[1+bytes.length+(key?config.length:0)];
                packet[0]=(byte)(key?1:2);
                if(key)System.arraycopy(config,0,packet,1,config.length);
                System.arraycopy(bytes,0,packet,packet.length-bytes.length,bytes.length);
                if(!send(packet))needKey.set(true);else if(key)needKey.set(false);
            }
        }catch(Exception e){main.post(()->{if(enc==codec&&!ended)fail("Video encoder stopped");});}
    }
    private boolean send(byte[] data){
        ObserverSocket w=socket;
        return w!=null&&visible&&accepted&&!ended&&w.offer(2,data);
    }
    private void playback(){
        AudioPlaybackCaptureConfiguration cap=new AudioPlaybackCaptureConfiguration.Builder(projection).addMatchingUid(gameUid).addMatchingUsage(14).addMatchingUsage(1).addMatchingUsage(0).build();
        AudioFormat fmt=new AudioFormat.Builder().setEncoding(2).setSampleRate(48000).setChannelMask(16).build();
        AudioRecord r=new AudioRecord.Builder().setAudioFormat(fmt).setAudioPlaybackCaptureConfig(cap).setBufferSizeInBytes(19200).build();
        audio=r;r.startRecording();
        if(r.getRecordingState()!=3)throw new IllegalStateException();
        new Thread(()->{
            try{
                byte[] data=new byte[1921];data[0]=3;
                while(audio==r){
                    int n=r.read(data,1,1920);
                    if(n<=0)break;
                    if(n%2!=0)continue;
                    if(audio==r)audioFailures=0;
                    if(audio==r&&!needKey.get())send(n==1920?data:java.util.Arrays.copyOf(data,n+1));
                }
            }catch(Exception ignored){}
            finally{main.post(()->{if(audio==r)audioFailed();});}
        },"Game playback").start();
    }
    private void stopCamera(){
        if(camera!=null){camera.close();camera=null;}
    }
    private void stopAudio(){
        AudioRecord r=audio;audio=null;
        if(r!=null){try{r.stop();}catch(Exception ignored){}r.release();}
    }
    private void releaseCodec(){
        MediaCodec old=codec;codec=null;
        if(old!=null)old.release();
        if(surface!=null){surface.release();surface=null;}
    }
    public void onDestroy(){
        ended=true;accepted=false;main.removeCallbacksAndMessages(null);
        if(socket!=null)socket.close();socket=null;stopAudio();stopCamera();
        if(display!=null)display.release();releaseCodec();
        if(projection!=null)projection.stop();super.onDestroy();
    }
}
