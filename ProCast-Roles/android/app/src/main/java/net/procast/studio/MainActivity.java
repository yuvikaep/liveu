package net.procast.studio;

import android.app.Activity;
import android.content.*;
import android.media.projection.*;
import android.net.nsd.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

public final class MainActivity extends Activity {
    private EditText room,slot,host,pin,invite;
    private CheckBox usb,confirm,screen,camera,rear,globalGame,audio;
    private String mode,lens,game;
    private boolean wantAudio;
    private static final String CAMERA="android.permission.CAMERA";
    private TextView status,probeStatus;
    private boolean checking;
    private LinearLayout form;
    private SharedPreferences prefs;
    private NsdManager.DiscoveryListener search;
    private String address, fingerprint, joinName, joinRoom, token;
    static final String PUBG="com.tencent.ig";
    static final String GAME="com.pubg.imobile";
    static final String AUDIO="android.permission.RECORD_AUDIO";
    static final String NOTES="android.permission.POST_NOTIFICATIONS";
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView label(String msg,int size,int color){
        TextView v=new TextView(this);v.setText(msg);v.setTextSize(size);v.setTextColor(color);
        v.setPadding(0,dp(12),0,dp(6));form.addView(v);return v;
    }
    private EditText input(String hint,String value){
        EditText v=new EditText(this);v.setHint(hint);v.setText(value);v.setSingleLine(true);
        v.setHintTextColor(0xffa2acb8);v.setTextColor(0xffffffff);v.setTextSize(17);
        v.setPadding(dp(12),dp(13),dp(10),dp(13));v.setBackgroundColor(0xff222d39);
        form.addView(v);return v;
    }
    private CheckBox check(String title){
        CheckBox b=new CheckBox(this);b.setText(title);b.setTextColor(0xffeef2f6);form.addView(b);return b;
    }
    private Button action(String title,int fill,View.OnClickListener click){
        Button b=new Button(this);b.setText(title);b.setTextColor(0xff10161c);b.setBackgroundColor(fill);
        b.setOnClickListener(click);form.addView(b);return b;
    }
    protected void onCreate(Bundle saved){
        super.onCreate(saved);
        prefs=getSharedPreferences("observer",0);
        ScrollView parent=new ScrollView(this);parent.setFillViewport(true);parent.setBackgroundColor(0xff10161e);
        form=new LinearLayout(this);form.setOrientation(1);
        form.setPadding(dp(21),dp(30),dp(21),dp(36));parent.addView(form);
        label("PROCAST    /    OBSERVER     V5.6",14,0xffbbf66a);
        label("Join a match",29,0xffffffff);
        label("OBSERVER NAME",12,0xffbbf66a);slot=input("Example  Observer 01",prefs.getString("slot",""));
        label("VIDEO SOURCES  /  SELECT ONE OR BOTH",12,0xffbbf66a);
        screen=check("Gameplay screen");screen.setChecked(true);
        globalGame=check("PUBG Mobile Global instead of BGMI");
        audio=check("Internal game audio · if the game permits");audio.setChecked(true);
        camera=check("Camera · live video, microphone off");
        rear=check("Use rear camera instead of front");
        label("Select both for a facecam over gameplay. Camera alone works without a game installed. Camera stays active during sharing. Use Stop in notifications to finish.",14,0xffc3ceda);
        label("REMOTE  /  MOBILE DATA OR OTHER WI-FI",12,0xffbbf66a);
        label("Open from a ProCast internet link or paste the full HTTPS invite. A private PC51 invite requires Tailscale on both devices. Skip local fields when using an invite.",14,0xffc3ceda);
        invite=input("Paste remote invite here","");
        invite.setInputType(129);
        action("Test connection",0xffccdbeb,v->testConnection());
        probeStatus=label("Tests only the connection. No screen or sound is shared.",14,0xffffd39a);
        label("LOCAL ONLY  /  WI-FI OR USB",12,0xffbbf66a);
        label("For local mode leave the invite empty. Use the address and codes from Sources.",14,0xffc3ceda);
        usb=check("USB mode with Connect-Observer.command");
        host=input("Studio IP and port",prefs.getString("host",""));
        action("Find studio on Wi-Fi",0xffccdbeb,v->discover());
        pin=input("24-character pairing code",prefs.getString("pin",""));
        room=input("6-digit room code","");room.setInputType(2);
        status=label("The Mac must approve your feed before video is sent.",14,0xffffd39a);
        label("In the picker select only the game you chose above. Cancel if Android offers only the entire screen. The switcher also sees battery, temperature and connection health.",14,0xffc3ceda);
        confirm=check("I agree to broadcast these sources. For screen sharing I will choose only my selected game.");
        action("Join with selected sources",0xffbbf66a,v->join());
        label("",4,0xffffffff);
        action("Stop sharing",0xffffb8af,v->{stopService(new Intent(this,Capture.class));status.setText("Sharing stopped.");});
        Intent launch=getIntent();
        if("android.intent.action.VIEW".equals(launch.getAction())){
            String link=launch.getStringExtra("invite");
            String[] target=ObserverSocket.webInvite(link);
            if(target!=null){
                invite.setText(link);
                String name=launch.getStringExtra("observer");
                if(name!=null&&name.matches("[A-Za-z0-9 _-]{1,20}"))slot.setText(name);
                camera.setChecked("both".equals(launch.getStringExtra("mode")));
                rear.setChecked("environment".equals(launch.getStringExtra("camera")));
                audio.setChecked("on".equals(launch.getStringExtra("audio")));
                globalGame.setChecked("pubg".equals(launch.getStringExtra("game")));
                probeStatus.setText("Check the destination before joining: "+target[1]);
                status.setText("Invited by "+target[1]+". Join only if you trust this studio.");
            }else status.setText("Invalid link. Request a new internet invite.");
        }
        setContentView(parent);
    }
    private void testConnection(){
        if(checking)return;
        String raw=invite.getText().toString().trim();
        String[] fields=ObserverSocket.parseInvite(raw);
        if(fields==null){probeStatus.setText("Paste the full internet link or a private PC51 invite.");return;}
        checking=true;probeStatus.setText("Checking private connection…");
        new Thread(()->{
            String result=ObserverSocket.probe(fields);
            runOnUiThread(()->{
                checking=false;
                probeStatus.setText(raw.equals(invite.getText().toString().trim())?result:"Invite changed. Test again.");
            });
        },"ProCast check").start();
    }
    private void discover(){
        stopSearch();
        final NsdManager manager=getSystemService(NsdManager.class);
        status.setText("Looking for the studio for 8 seconds…");
        search=new NsdManager.DiscoveryListener(){
            boolean resolving;
            public void onDiscoveryStarted(String t){}
            public void onDiscoveryStopped(String t){}
            public void onServiceLost(NsdServiceInfo info){}
            public void onStartDiscoveryFailed(String t,int code){failed();}
            public void onStopDiscoveryFailed(String t,int code){}
            private void failed(){runOnUiThread(()->status.setText("Enter the address shown in Sources."));}
            public void onServiceFound(NsdServiceInfo info){
                if(resolving||!info.getServiceName().startsWith("ProCast-"))return;
                resolving=true;
                try{manager.resolveService(info,new NsdManager.ResolveListener(){
                    public void onResolveFailed(NsdServiceInfo i,int e){failed();}
                    public void onServiceResolved(NsdServiceInfo i){
                        byte[] ip=i.getAttributes().get("ip");
                        if(ip==null){failed();return;}
                        String endpoint=new String(ip,StandardCharsets.US_ASCII)+":"+i.getPort();
                        runOnUiThread(()->{
                            if(search==null||!ObserverSocket.valid(endpoint))return;
                            host.setText(endpoint);status.setText("Address found. Compare it with Sources before joining.");stopSearch();
                        });
                    }
                });}catch(Exception ignored){failed();}
            }
        };
        NsdManager.DiscoveryListener active=search;
        try{manager.discoverServices("_procast._tcp.",1,active);}
        catch(Exception e){stopSearch();status.setText("Discovery unavailable. Type the address manually.");}
        new Handler(Looper.getMainLooper()).postDelayed(()->{
            if(active==search){stopSearch();status.setText("Enter the address shown in Sources.");}
        },8000);
    }
    private void stopSearch(){
        if(search!=null)try{getSystemService(NsdManager.class).stopServiceDiscovery(search);}catch(Exception ignored){}
        search=null;
    }
    protected void onDestroy(){stopSearch();super.onDestroy();}
    private void join(){
        stopSearch();
        joinName=slot.getText().toString().trim();joinRoom=room.getText().toString().trim();
        address=usb.isChecked()?"127.0.0.1:3181":host.getText().toString().trim();
        fingerprint=pin.getText().toString().replaceAll("[- :]+","").toUpperCase(Locale.ROOT);
        String raw=invite.getText().toString().trim();token=null;
        if(!raw.isEmpty()){
            if(usb.isChecked()){status.setText("Turn off USB mode or clear the remote invite.");return;}
            String[] fields=ObserverSocket.parseInvite(raw);
            if(fields==null){status.setText("Invalid remote invite. Copy it again from Sources.");return;}
            address=fields[1];fingerprint=fields[2];joinRoom=fields[3];token=fields[4];
        }else if(!usb.isChecked()&&(!ObserverSocket.valid(address)||!fingerprint.matches("[0-9A-F]{24}"))){
            status.setText("Check the private IP, port and 24-character pairing code in Sources.");return;
        }
        boolean web=token!=null&&token.length()==48;
        if((!web&&!joinRoom.matches("[0-9]{6}"))||!joinName.matches("[A-Za-z0-9 _-]{1,20}")){
            status.setText("Use a 6-digit code and an observer name up to 20 letters or digits.");return;
        }
        if(!screen.isChecked()&&!camera.isChecked()){status.setText("Select a camera, BGMI screen or both.");return;}
        mode=camera.isChecked()?(screen.isChecked()?"both":"camera"):"screen";
        lens=rear.isChecked()?"back":"front";
        if(!confirm.isChecked()){status.setText("Confirm sharing of the selected sources first.");return;}
        game=globalGame.isChecked()?PUBG:GAME;
        wantAudio=screen.isChecked()&&audio.isChecked();
        if(screen.isChecked()){
            try{getPackageManager().getApplicationInfo(game,0);}
            catch(Exception e){status.setText("Install "+(PUBG.equals(game)?"PUBG Mobile Global":"BGMI")+" or change the selected game.");return;}
        }
        if(web){
            new android.app.AlertDialog.Builder(this).setTitle("Confirm studio")
              .setMessage("Send "+("both".equals(mode)?"gameplay and camera":mode)+" to "+address+"? "+(wantAudio?"Eligible game audio will be included. ":"")+"Only continue if you trust the director.")
              .setNegativeButton("Cancel",null).setPositiveButton("Continue",(dialog,which)->permissions()).show();
        }else permissions();
    }
    private void permissions(){
        if(token==null&&!usb.isChecked())prefs.edit().putString("host",address).putString("pin",fingerprint).apply();
        prefs.edit().putString("slot",joinName).apply();
        java.util.List<String> permissions=new java.util.ArrayList<>();
        if(!"screen".equals(mode)&&checkSelfPermission(CAMERA)!=0)permissions.add(CAMERA);
        if(wantAudio&&checkSelfPermission(AUDIO)!=0)permissions.add(AUDIO);
        if(checkSelfPermission(NOTES)!=0)permissions.add(NOTES);
        if(!permissions.isEmpty())requestPermissions(permissions.toArray(new String[0]),1);
        else selectApp();
    }
    public void onRequestPermissionsResult(int code,String[] p,int[] r){
        super.onRequestPermissionsResult(code,p,r);
        if(code==1&&address!=null){
            if(checkSelfPermission(NOTES)!=0){status.setText("Allow notifications to keep the sharing indicator and Stop control visible.");return;}
            selectApp();
        }
    }
    private void selectApp(){
        if(!"screen".equals(mode)&&checkSelfPermission(CAMERA)!=0){status.setText("Allow camera access or select screen only.");return;}
        if("camera".equals(mode)){begin(null);return;}
        MediaProjectionManager m=getSystemService(MediaProjectionManager.class);
        startActivityForResult(m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForUserChoice()),2);
    }
    protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=2||result!=-1||data==null||address==null)return;
        begin(data);
    }
    private void begin(Intent data){
        Intent service=new Intent(this,Capture.class).putExtra("address",address).putExtra("pin",fingerprint)
            .putExtra("game",game).putExtra("gameAudio",wantAudio?"on":"off").putExtra("mode",mode).putExtra("lens",lens).putExtra("token",token).putExtra("room",joinRoom).putExtra("name",joinName).putExtra("consent",data);
        startForegroundService(service);confirm.setChecked(false);
        status.setText("Check Observer in notifications. Ask the director to approve and review your video.");
    }
}
