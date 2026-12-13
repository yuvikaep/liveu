package net.procast.studio;

import android.content.Context;
import android.graphics.*;
import android.hardware.camera2.*;
import android.hardware.display.DisplayManager;
import android.media.*;
import android.os.*;
import android.util.Size;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.Collections;

/** Camera frames share the approved observer socket with the game encoder. */
final class CameraInput {
    interface Sink {
        int interval();
        void frame(byte[] packet);
        void failed();
    }
    private final Sink sink;
    private final boolean inset,front;
    private final HandlerThread worker=new HandlerThread("Observer camera");
    private final DisplayManager display;
    private Handler handler;
    private ImageReader reader;
    private CameraDevice device;
    private CameraCaptureSession session;
    private volatile boolean closed;
    private int orientation;
    private long last;
    CameraInput(Context context, boolean inset,boolean front,Sink sink){
        this.sink=sink;this.inset=inset;this.front=front;
        display=context.getSystemService(DisplayManager.class);
    }
    void start(Context context) throws Exception {
        CameraManager manager=context.getSystemService(CameraManager.class);
        String id=null;Size size=null;
        for(String candidate:manager.getCameraIdList()){
            CameraCharacteristics c=manager.getCameraCharacteristics(candidate);
            Integer facing=c.get(CameraCharacteristics.LENS_FACING);
            if(facing==null||facing!=(front?0:1))continue;
            Size[] sizes=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP).getOutputSizes(ImageFormat.YUV_420_888);
            if(sizes==null)continue;
            for(Size s:sizes){
                int w=s.getWidth(),h=s.getHeight();
                if(w<240||w>640||h>480||w%2!=0||h%2!=0)continue;
                if(size==null||w*h>size.getWidth()*size.getHeight())size=s;
            }
            if(size!=null){id=candidate;orientation=c.get(CameraCharacteristics.SENSOR_ORIENTATION);break;}
        }
        if(id==null)throw new IllegalStateException("Selected camera unavailable");
        worker.start();handler=new Handler(worker.getLooper());
        reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
        reader.setOnImageAvailableListener(this::read,handler);
        manager.openCamera(id,new CameraDevice.StateCallback(){
            public void onOpened(CameraDevice d){
                if(closed){d.close();return;}
                device=d;
                try{
                    CaptureRequest.Builder request=d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                    request.addTarget(reader.getSurface());
                    d.createCaptureSession(Collections.singletonList(reader.getSurface()),new CameraCaptureSession.StateCallback(){
                        public void onConfigured(CameraCaptureSession s){
                            if(closed){s.close();return;}
                            session=s;
                            try{s.setRepeatingRequest(request.build(),null,handler);}catch(Exception e){failed();}
                        }
                        public void onConfigureFailed(CameraCaptureSession s){s.close();failed();}
                    },handler);
                }catch(Exception e){failed();}
            }
            public void onDisconnected(CameraDevice d){d.close();failed();}
            public void onError(CameraDevice d,int error){d.close();failed();}
        },handler);
    }
    private void failed(){if(!closed)sink.failed();}
    static void copy(ByteBuffer plane,int stride,int step,byte[] out,int at,int gap,int w,int h){
        int start=plane.position();
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            out[at]=plane.get(start+y*stride+x*step);at+=gap;
        }
    }
    private void read(ImageReader source){
        if(closed)return;
        try(Image image=source.acquireLatestImage()){
            long now=System.nanoTime()/1000000;
            int interval=sink.interval();
            if(image==null||interval==0||now-last<interval)return;
            last=now;
            int w=image.getWidth(),h=image.getHeight(),length=w*h;
            byte[] nv21=new byte[length*3/2];
            Image.Plane[] planes=image.getPlanes();
            for(int i=0;i<3;i++){
                Image.Plane p=planes[i];
                copy(p.getBuffer(),p.getRowStride(),p.getPixelStride(),nv21,
                    i==0?0:length+(i==1?1:0),i==0?1:2,i==0?w:w/2,i==0?h:h/2);
            }
            int angle=display.getDisplay(0).getRotation()*90;
            int turn=(orientation+(front?angle:-angle)+360)%360/90;
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            out.write(inset?5:6);out.write(turn);
            if(new YuvImage(nv21,ImageFormat.NV21,w,h,null).compressToJpeg(new Rect(0,0,w,h),inset?58:72,out)&&!closed)
                sink.frame(out.toByteArray());
        }catch(Exception e){failed();}
    }
    void close(){
        closed=true;
        if(handler!=null)handler.post(()->{
            if(session!=null)session.close();
            if(device!=null)device.close();
            if(reader!=null)reader.close();
            worker.quitSafely();
        });
    }
}
