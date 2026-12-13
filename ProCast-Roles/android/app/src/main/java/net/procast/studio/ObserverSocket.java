package net.procast.studio;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.*;

/** Dedicated single-session WebSocket. Separate trust paths for USB, pinned private listeners and verified HTTPS invitations. */
final class ObserverSocket implements Runnable {
    interface Listener {
        void message(ObserverSocket socket, String text);
        void lost(ObserverSocket socket, String fatal);
    }
    private final String address, pin, hello, token;
    private final Listener listener;
    private final SecureRandom rng = new SecureRandom();
    private final BlockingQueue<byte[]> queue = new ArrayBlockingQueue<>(96);
    private final AtomicInteger bytes = new AtomicInteger();
    private volatile Socket socket;
    private volatile boolean closed;
    private volatile Thread writer;
    ObserverSocket(String address,String pin,String token,String hello,Listener listener){
        this.address=address;this.token=token;this.pin=pin;this.hello=hello;this.listener=listener;
    }
    static boolean valid(String host){return valid(host,false);}
    static boolean valid(String host,boolean remote){
        if(!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}:328[123]"))return false;
        String[] parts=host.split(":")[0].split("\\.");
        for(String part:parts)if(Integer.parseInt(part)>255||!String.valueOf(Integer.parseInt(part)).equals(part))return false;
        int a=Integer.parseInt(parts[0]),b=Integer.parseInt(parts[1]);
        if(remote)return a==100&&b>=64&&b<=127;
        return a==10||(a==172&&b>=16&&b<=31)||(a==192&&b==168);
    }
    // The public guest link carries its invite in the fragment, never in a request URL.
    static String[] webInvite(String text){
        if(text==null||text.length()>340)return null;
        java.util.regex.Matcher m=java.util.regex.Pattern.compile(
            "^https://((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63})(?::(443|8443))?/#([a-f0-9]{48})$"
        ).matcher(text);
        if(!m.matches()||m.group(1).length()>253||m.group(1).endsWith(".local"))return null;
        String address=m.group(1)+":"+(m.group(2)==null?"443":m.group(2));
        return new String[]{"WEB",address,"",m.group(3),m.group(3)};
    }
    private boolean web(){return token!=null&&token.matches("[0-9a-f]{48}");}
    static String[] parseInvite(String text){
        if(text!=null&&text.startsWith("https://"))return webInvite(text);
        if(text==null||text.length()>110)return null;
        String[] fields=text.trim().split("\\|",-1);
        if(fields.length!=5||!fields[0].equals("PC51")||!valid(fields[1],true)
                ||!fields[2].matches("[0-9A-F]{24}")||!fields[3].matches("[0-9]{6}")
                ||!fields[4].matches("[a-f0-9]{32}"))return null;
        return fields;
    }
    private SSLSocket secure(Socket plain,String host,int port)throws Exception{
        if(web()){
            SSLSocketFactory factory=(SSLSocketFactory)SSLSocketFactory.getDefault();
            SSLSocket s=(SSLSocket)factory.createSocket(plain,host,port,true);
            SSLParameters config=s.getSSLParameters();
            config.setEndpointIdentificationAlgorithm("HTTPS");
            s.setSSLParameters(config);
            s.setEnabledProtocols(new String[]{"TLSv1.3","TLSv1.2"});
            s.startHandshake();
            return s;
        }
        X509TrustManager trust=new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] c,String a)throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] c,String a)throws CertificateException{
                if(c==null||c.length==0||!pin.matches("[0-9A-F]{24}"))throw new CertificateException();
                c[0].checkValidity();
                try{
                    byte[] hash=MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded());
                    byte[] expected=new byte[12];
                    for(int i=0;i<12;i++)expected[i]=(byte)Integer.parseInt(pin.substring(2*i,2*i+2),16);
                    if(!MessageDigest.isEqual(expected,Arrays.copyOf(hash,12)))throw new CertificateException("Studio identity mismatch");
                }catch(NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        };
        SSLContext tls=SSLContext.getInstance("TLS");
        tls.init(null,new TrustManager[]{trust},rng);
        SSLSocket sock=(SSLSocket)tls.getSocketFactory().createSocket(plain,host,port,true);
        sock.setEnabledProtocols(new String[]{"TLSv1.3","TLSv1.2"});
        sock.startHandshake();
        return sock;
    }
    private static String line(InputStream in)throws IOException{
        StringBuilder s=new StringBuilder();
        for(int c;(c=in.read())!=-1&&s.length()<2048;){
            if(c=='\n')return s.toString().trim();
            if(c!='\r')s.append((char)c);
        }
        throw new EOFException();
    }
    private void upgrade(DataInputStream in,OutputStream out)throws Exception{
        byte[] nonce=new byte[16];rng.nextBytes(nonce);
        String k=Base64.getEncoder().encodeToString(nonce);
        String request="GET /control HTTP/1.1\r\nHost: "+address+"\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: "+k+"\r\nSec-WebSocket-Version: 13\r\n"+(token==null?"":"X-ProCast-Invite: "+token+"\r\n")+"\r\n";
        out.write(request.getBytes(StandardCharsets.US_ASCII));out.flush();
        if(!line(in).startsWith("HTTP/1.1 101 "))throw new IOException("Upgrade refused");
        String expected=Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((k+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII)));
        boolean ok=false;
        for(int i=0;i<32;i++){
            String h=line(in);
            if(h.isEmpty()){if(ok)return;break;}
            if(h.toLowerCase(Locale.ROOT).startsWith("sec-websocket-accept:"))ok=h.substring(h.indexOf(':')+1).trim().equals(expected);
        }
        throw new IOException("Invalid handshake");
    }
    int backlog(){return bytes.get();}
    volatile boolean timed;
    static byte[] frame(int op,byte[] data,boolean timed,int ms){
        if(!timed||op!=2){
            byte[] out=new byte[data.length+1];out[0]=(byte)op;
            System.arraycopy(data,0,out,1,data.length);
            return out;
        }
        byte[] out=new byte[data.length+5];
        out[0]=2;out[1]=(byte)(128|data[0]);
        for(int i=0;i<4;i++)out[i+2]=(byte)(ms>>>(i*8));
        System.arraycopy(data,1,out,6,data.length-1);
        return out;
    }
    boolean offer(int op,byte[] data){
        if(closed||(op==2&&bytes.get()>350000))return false;
        byte[] packet=frame(op,data,timed,(int)(System.nanoTime()/1000000L));
        bytes.addAndGet(packet.length);
        if(queue.offer(packet))return true;
        bytes.addAndGet(-packet.length);return false;
    }
    void text(String s){offer(1,s.getBytes(StandardCharsets.UTF_8));}
    private void transmit(DataOutputStream out){
        try{
            while(!closed){
                byte[] b=queue.take();int n=b.length-1;
                out.writeByte(128|b[0]);
                if(n<126)out.writeByte(128|n);
                else if(n<=65535){out.writeByte(254);out.writeShort(n);}
                else {out.writeByte(255);out.writeLong(n);}
                byte[] mask=new byte[4];rng.nextBytes(mask);out.write(mask);
                for(int i=1;i<b.length;i++)b[i]^=mask[(i-1)%4];
                out.write(b,1,n);out.flush();bytes.addAndGet(-b.length);
            }
        }catch(Exception ignored){try{socket.close();}catch(Exception ignored2){}}
    }
    void close(){
        closed=true;
        if(writer!=null)writer.interrupt();
        final Socket s=socket;
        if(s!=null)new Thread(()->{try{s.close();}catch(Exception ignored){}}).start();
    }
    private void connect()throws Exception{
        boolean usb=address.equals("127.0.0.1:3181");
        if(web()){
            if(webInvite("https://"+address+"/#"+token)==null)throw new IllegalArgumentException();
        }else if(token!=null){
            if(!valid(address,true)||!token.matches("[0-9a-f]{32}"))throw new IllegalArgumentException();
        }else if(!usb&&!valid(address))throw new IllegalArgumentException();
        String host=address.split(":")[0];int port=Integer.parseInt(address.split(":")[1]);
        Socket plain=new Socket();socket=plain;
        if(closed)throw new IOException();
        plain.connect(new InetSocketAddress(host,port),6000);
        plain.setTcpNoDelay(true);plain.setSoTimeout(12000);
        if(!usb)socket=secure(plain,host,port);
        if(closed)throw new IOException();
    }
    // No MediaProjection, observer name or join request during a connectivity test.
    static String probe(String[] invite){
        ObserverSocket session=new ObserverSocket(invite[1],invite[2],invite[4],null,null);
        try{
            session.connect();
            session.upgrade(new DataInputStream(session.socket.getInputStream()),session.socket.getOutputStream());
            return "Connected to "+invite[1]+". Enter your name and join.";
        }catch(SSLException e){return "Studio certificate mismatch. Check the invite and phone clock.";}
        catch(SocketTimeoutException|SocketException e){return "Cannot reach Mac. Check the internet link or private network.";}
        catch(Exception e){return "Invite unavailable. Ask the switcher for a fresh copy.";}
        finally{session.close();}
    }
    public void run(){
        String fatal=null;
        try{
            connect();
            DataInputStream in=new DataInputStream(new BufferedInputStream(socket.getInputStream()));
            DataOutputStream out=new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
            upgrade(in,out);socket.setSoTimeout(100000);
            writer=new Thread(()->transmit(out),"ProCast uplink");writer.start();
            text(hello);
            while(!closed){
                int first=in.readUnsignedByte(),size=in.readUnsignedByte();
                if((first&240)!=128||size>=127)throw new IOException("Frame");
                if(size==126)size=in.readUnsignedShort();
                if(size>4096)throw new IOException("Length");
                byte[] b=new byte[size];in.readFully(b);
                int op=first&15;
                if(op==9){socket.setSoTimeout(15000);offer(10,b);}
                else if(op==1)listener.message(this,new String(b,StandardCharsets.UTF_8));
                else if(op==8){
                    if(size>=2&&(((b[0]&255)<<8)|(b[1]&255))==4003)fatal="Join declined or expired. Check the invite and observer name.";
                    break;
                }
            }
        }catch(SSLException e){fatal="Studio identity check failed. Check the studio address and phone time.";}
        catch(Exception ignored){}
        finally{
            boolean report=!closed;closed=true;
            if(writer!=null)writer.interrupt();
            try{if(socket!=null)socket.close();}catch(Exception ignored){}
            if(report)listener.lost(this,fatal);
        }
    }
}
