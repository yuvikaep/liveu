"""Compile-only Android 34 method declarations for the isolated D8 build.
No Android implementation classes are included in the app. Use SDK 35 for release builds."""
import sys
from pathlib import Path
out=Path(sys.argv[1])
def api(name,body="",base="",kind="class"):
    package,cl=name.rsplit(".",1)
    f=out / (name.replace(".","/")+".java")
    f.parent.mkdir(parents=True,exist_ok=True)
    f.write_text("package "+package+";"+imports+"public "+kind+" "+cl+" "+base+"{"+body+"}")
imports="import android.app.*;import android.content.*;import android.content.pm.*;import android.os.*;import android.view.*;import android.widget.*;import android.media.projection.*;import android.hardware.display.*;"
api("android.R","public static class drawable{public static final int ic_menu_camera=0x0108002c,ic_menu_close_clear_cancel=0x01080038;}")
api("android.content.Context",'''public native <T> T getSystemService(Class<T> c);
public native int checkSelfPermission(String p);
public native SharedPreferences getSharedPreferences(String s,int m);
public native boolean stopService(Intent i);
public native ComponentName startForegroundService(Intent i);
public native Intent registerReceiver(BroadcastReceiver r,IntentFilter f);
public native PackageManager getPackageManager();
public native android.content.res.Resources getResources();''')
api("android.content.SharedPreferences","String getString(String k,String d);Editor edit();interface Editor{Editor putString(String k,String v);void apply();}",kind="interface")
api("android.content.Intent",'''public Intent(Context c,Class<?> cls){}public native String getAction(); public native String getStringExtra(String k);
public native int getIntExtra(String k,int d); public native Intent putExtra(String k,String v);
public native Intent putExtra(String k,Parcelable v); public native <T> T getParcelableExtra(String k,Class<T> c);
public native Intent setAction(String s);''',"implements Parcelable")
api("android.content.IntentFilter","public IntentFilter(String s){}")
api("android.content.pm.PackageManager","public native ApplicationInfo getApplicationInfo(String n,int flags)throws Exception;")
api("android.content.pm.ApplicationInfo","public int uid;")
api("android.content.res.Resources","public native android.util.DisplayMetrics getDisplayMetrics();")
api("android.util.DisplayMetrics","public float density;public int densityDpi;")
for cl in ["android.content.ComponentName","android.content.BroadcastReceiver","android.os.Looper","android.view.SurfaceHolder","android.net.Network","android.media.MediaCrypto","android.graphics.Rect"]:
    api(cl)
api("android.text.Editable",base="extends CharSequence",kind="interface")
for n in ["IBinder","Parcelable"]:api("android.os."+n,kind="interface")
api("android.os.Looper","public static native Looper getMainLooper();")
api("android.os.Bundle","public native void putInt(String s,int n);")
api("android.os.Handler","public Handler(Looper l){}public native boolean post(Runnable r);public native boolean postDelayed(Runnable r,long ms);public native void removeCallbacksAndMessages(Object o);")
api("android.os.PowerManager","public native boolean isInteractive();")
api("android.app.KeyguardManager","public native boolean isKeyguardLocked();")
api("android.app.Activity",'''public native Intent getIntent(); protected void onCreate(Bundle b){}protected void onDestroy(){}public void onRequestPermissionsResult(int a,String[] s,int[] i){}
protected void onActivityResult(int a,int b,Intent c){}
public native void requestPermissions(String[] p,int r);
public native void runOnUiThread(Runnable r);public native void startActivityForResult(Intent i,int n);public native void setContentView(View v);''',"extends Context")
api("android.app.Service","public void onDestroy(){}public native void startForeground(int id,Notification n,int type);public native void stopSelf();","extends Context")
api("android.app.PendingIntent","public static native PendingIntent getService(Context c,int n,Intent i,int f);")
api("android.app.NotificationChannel","public NotificationChannel(String s,CharSequence c,int n){}")
api("android.app.NotificationManager","public native void createNotificationChannel(NotificationChannel c);public native void notify(int n,Notification x);")
api("android.app.Notification",'''public static class Builder{
public Builder(Context c,String s){}public native Builder setSmallIcon(int id);public native Builder setContentTitle(CharSequence s);public native Builder setContentText(CharSequence s);
public native Builder setOngoing(boolean b);public native Builder addAction(int i,CharSequence s,PendingIntent p);public native Notification build();}''')
api("android.view.Surface","public native void release();")
api("android.view.View",'''public View(){}public View(Context c){}public interface OnClickListener{void onClick(View v);}
public native void setOnClickListener(OnClickListener l);public native void setBackgroundColor(int n);public native void setPadding(int a,int b,int c,int d);''')
for n,parent,body in [
("TextView","View","public native void setText(CharSequence c);public native void setTextSize(float s);public native void setTextColor(int n);"),
("EditText","TextView","public native void setSingleLine(boolean b);public native void setHint(CharSequence c);public native void setHintTextColor(int n);public native void setInputType(int n);public native android.text.Editable getText();"),
("Button","TextView",""),("CheckBox","Button","public native boolean isChecked();public native void setChecked(boolean b);"),
("LinearLayout","View","public native void setOrientation(int n);public native void addView(View v);"),("ScrollView","View","public native void setFillViewport(boolean b);public native void addView(View v);")]:
 api("android.widget."+n,"public "+n+"(Context c){super(c);}"+body,"extends "+parent)
api("android.widget.Toast","public static native Toast makeText(Context c,CharSequence s,int n);public native void show();")
api("android.net.nsd.NsdManager",'''public interface DiscoveryListener{void onDiscoveryStarted(String t);void onDiscoveryStopped(String t);void onServiceFound(NsdServiceInfo i);void onServiceLost(NsdServiceInfo i);void onStartDiscoveryFailed(String t,int n);void onStopDiscoveryFailed(String t,int n);}
public interface ResolveListener{void onServiceResolved(NsdServiceInfo i);void onResolveFailed(NsdServiceInfo i,int n);}
public native void discoverServices(String s,int n,DiscoveryListener l);
public native void stopServiceDiscovery(DiscoveryListener l);public native void resolveService(NsdServiceInfo i,ResolveListener l);''')
api("android.net.nsd.NsdServiceInfo","public native String getServiceName();public native int getPort();public native java.util.Map<String,byte[]> getAttributes();")
api("android.net.ConnectivityManager","public native Network getActiveNetwork();public native NetworkCapabilities getNetworkCapabilities(Network n);")
api("android.net.NetworkCapabilities","public native boolean hasTransport(int t);")
api("android.media.projection.MediaProjectionManager","public native Intent createScreenCaptureIntent(MediaProjectionConfig c);public native MediaProjection getMediaProjection(int r,Intent i);")
api("android.media.projection.MediaProjectionConfig","public static native MediaProjectionConfig createConfigForUserChoice();")
api("android.media.projection.MediaProjection",'''public static abstract class Callback{public void onStop(){}public void onCapturedContentVisibilityChanged(boolean b){}}
public native void registerCallback(Callback c,Handler h);public native void stop();
public native VirtualDisplay createVirtualDisplay(String name,int w,int h,int d,int f,Surface s,VirtualDisplay.Callback c,Handler m);''')
api("android.hardware.display.VirtualDisplay","public static class Callback{}public native void setSurface(Surface s);public native void resize(int w,int h,int d);public native void release();")
api("android.media.MediaCodecInfo",'''public static class VideoCapabilities{public native boolean areSizeAndRateSupported(int w,int h,double r);}
public static class CodecCapabilities{public native VideoCapabilities getVideoCapabilities();}
public native String getName();public native boolean isEncoder();public native boolean isHardwareAccelerated();public native CodecCapabilities getCapabilitiesForType(String t);''')
api("android.media.MediaCodecList","public MediaCodecList(int n){}public native MediaCodecInfo[] getCodecInfos();")
api("android.media.MediaFormat","public static native MediaFormat createVideoFormat(String s,int w,int h);public native void setInteger(String s,int n);public native void setFloat(String s,float n);")
api("android.media.MediaCodec",'''public static class BufferInfo{public int size,flags;}
public static native MediaCodec createEncoderByType(String t);public static native MediaCodec createByCodecName(String n);
public native void configure(MediaFormat f,Surface s,MediaCrypto c,int n);public native Surface createInputSurface();public native void start();
public native void setParameters(Bundle b);public native void release();public native int dequeueOutputBuffer(BufferInfo b,long n);public native java.nio.ByteBuffer getOutputBuffer(int n);
public native void releaseOutputBuffer(int n,boolean b);''')
api("android.media.AudioPlaybackCaptureConfiguration","public static class Builder{public Builder(MediaProjection p){}public native Builder addMatchingUid(int n);public native Builder addMatchingUsage(int u);public native AudioPlaybackCaptureConfiguration build();}")
api("android.media.AudioFormat","public static class Builder{public native Builder setEncoding(int n);public native Builder setChannelMask(int n);public native Builder setSampleRate(int n);public native AudioFormat build();}")
api("android.media.AudioRecord",'''public static class Builder{public native Builder setAudioFormat(AudioFormat f);public native Builder setAudioPlaybackCaptureConfig(AudioPlaybackCaptureConfiguration c);public native Builder setBufferSizeInBytes(int n);public native AudioRecord build();}
public native int read(byte[] b,int a,int n);public native void startRecording();public native int getRecordingState();public native void stop();public native void release();''')
api("org.json.JSONArray","public native JSONArray put(Object o);public native JSONArray put(int n);")
api("org.json.JSONObject","public JSONObject(){}public JSONObject(String s){}public native JSONObject put(String k,int v);public native JSONObject put(String k,Object v);public native JSONObject put(String k,boolean b);public native boolean optBoolean(String s);public native boolean getBoolean(String s);")
api("android.os.HandlerThread","public HandlerThread(String name){}public native Looper getLooper();public native boolean quitSafely();","extends Thread")
api("android.util.Size","public native int getWidth();public native int getHeight();")
api("android.hardware.display.DisplayManager","public native Display getDisplay(int id);")
api("android.view.Display","public native int getRotation();")
api("android.graphics.ImageFormat","public static final int NV21=17,YUV_420_888=35;")
api("android.graphics.Rect","public Rect(int a,int b,int c,int d){}")
api("android.graphics.YuvImage","public YuvImage(byte[] b,int format,int w,int h,int[] strides){}public native boolean compressToJpeg(Rect r,int quality,java.io.OutputStream o);")
api("android.media.ImageReader",'''public interface OnImageAvailableListener{void onImageAvailable(ImageReader r);}
public static native ImageReader newInstance(int w,int h,int f,int count);public native void setOnImageAvailableListener(OnImageAvailableListener l,Handler h);
public native Image acquireLatestImage();public native Surface getSurface();public native void close();''')
api("android.media.Image",'''public static abstract class Plane{public abstract java.nio.ByteBuffer getBuffer();public abstract int getRowStride();public abstract int getPixelStride();}
public native int getWidth();public native int getHeight();public native Plane[] getPlanes();public native void close();''',"implements AutoCloseable")
api("android.hardware.camera2.params.StreamConfigurationMap","public native android.util.Size[] getOutputSizes(int format);")
api("android.hardware.camera2.CameraManager",'''public native String[] getCameraIdList();public native CameraCharacteristics getCameraCharacteristics(String s);public native void openCamera(String id,CameraDevice.StateCallback c,Handler h);''')
api("android.hardware.camera2.CameraCharacteristics",'''public static final class Key<T>{}
public static Key<Integer> LENS_FACING,SENSOR_ORIENTATION;
public static Key<android.hardware.camera2.params.StreamConfigurationMap> SCALER_STREAM_CONFIGURATION_MAP;
public native <T>T get(Key<T> k);''')
api("android.hardware.camera2.CameraDevice",'''public static final int TEMPLATE_PREVIEW=1;
public static abstract class StateCallback{public abstract void onOpened(CameraDevice c);public abstract void onDisconnected(CameraDevice c);public abstract void onError(CameraDevice c,int e);}
public native CaptureRequest.Builder createCaptureRequest(int t);public native void createCaptureSession(java.util.List<Surface> s,CameraCaptureSession.StateCallback c,Handler h);public native void close();''')
api("android.hardware.camera2.CaptureRequest","public static class Builder{public native void addTarget(Surface s);public native CaptureRequest build();}")
api("android.hardware.camera2.CameraCaptureSession",'''public static abstract class StateCallback{public abstract void onConfigured(CameraCaptureSession s);public abstract void onConfigureFailed(CameraCaptureSession s);}
public static abstract class CaptureCallback{} public native int setRepeatingRequest(CaptureRequest r,CaptureCallback c,Handler h);public native void close();''')

api("android.content.DialogInterface","interface OnClickListener{void onClick(DialogInterface d,int i);}",kind="interface")
api("android.app.AlertDialog","""public static class Builder{public Builder(Context ctx){}public native Builder setTitle(CharSequence t);public native Builder setMessage(CharSequence s);
public native Builder setPositiveButton(CharSequence c,DialogInterface.OnClickListener l);public native Builder setNegativeButton(CharSequence c,DialogInterface.OnClickListener l);public native AlertDialog show();}""")
