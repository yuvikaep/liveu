package net.procast.studio;

final class InviteTest {
    static void check(boolean ok) {
        if (!ok) throw new AssertionError("Invalid invite handling");
    }
    public static void main(String[] args) {
        LinkRate rate=new LinkRate();
        rate.reset(4500000);
        check(rate.update(450000)==3150000);
        for(int i=0;i<12;i++)rate.update(600000);
        check(rate.current==900000);
        for(int i=0;i<11;i++)check(rate.update(0)==0);
        check(rate.update(0)==1200000);
        byte[] frame=ObserverSocket.frame(2,new byte[]{1,55,66},true,0x89abcdef);
        check(java.util.Arrays.equals(frame,new byte[]{2,-127,-17,-51,-85,-119,55,66}));
        check(java.util.Arrays.equals(ObserverSocket.frame(2,new byte[]{1,8},false,0),new byte[]{2,1,8}));
        System.out.println("Media timestamp, wrap and legacy envelope passed");
        rate.reset(400000);rate.update(500000);rate.update(500000);
        check(rate.current==196000);
        System.out.println("Congestion reduction, floors and recovery passed");
        String text = "PC51|100.80.1.2:3281|ABCDEF0123456789ABCDEF01|001234|0123456789abcdef0123456789abcdef";
        String[] fields = ObserverSocket.parseInvite(text);
        check(fields != null && fields[3].equals("001234"));
        check(ObserverSocket.parseInvite(text.replace("3281","3283"))!=null);
        for (String address : new String[]{"100.63.1.1","100.128.1.1","192.168.0.1","127.0.0.1","8.8.8.8","100.064.2.3","100.100.256.1","100.74.0.1\r\nX:"})
            check(ObserverSocket.parseInvite(text.replace("100.80.1.2",address))==null);
        check(ObserverSocket.parseInvite(text.replace("3281","3181"))==null);
        check(ObserverSocket.parseInvite(text+"a")==null);
        check(ObserverSocket.parseInvite(text.replace("001234","1234"))==null);
        check(ObserverSocket.valid("192.168.1.5:3281"));
        check(!ObserverSocket.valid("100.80.1.2:3281"));
        String token="abcdef0123456789abcdef0123456789abcdef0123456789";
        String web="https://mac.example.ts.net:8443/#"+token;
        String[] invite=ObserverSocket.parseInvite(web);
        check(invite!=null&&invite[1].equals("mac.example.ts.net:8443")&&invite[4].equals(token));
        check(ObserverSocket.parseInvite("https://guest.example.org/#"+token)[1].endsWith(":443"));
        for(String bad:new String[]{"http://mac.example.org","https://mac.example.org:22","https://a@b.example.org","https://a.b.local","https://127.0.0.1","https://invalid.org/path","https://mac.example.org?x=1"})
            check(ObserverSocket.parseInvite(bad+"/#"+token)==null);
        check(ObserverSocket.parseInvite(web+"x")==null);
        System.out.println("Public HTTPS invite and malformed destination tests passed");
        byte[] out=new byte[12];
        CameraInput.copy(java.nio.ByteBuffer.wrap(new byte[]{1,2,3,4,0,0,5,6,7,8}),6,1,out,0,1,4,2);
        java.nio.ByteBuffer chroma=java.nio.ByteBuffer.wrap(new byte[]{10,9,12,11});
        CameraInput.copy(chroma,4,2,out,9,2,2,1);
        chroma.position(1);
        CameraInput.copy(chroma,4,2,out,8,2,2,1);
        check(java.util.Arrays.equals(out,new byte[]{1,2,3,4,5,6,7,8,9,10,11,12}));
        System.out.println("Camera row padding and chroma interleaving passed");
        System.out.println("Observer invite parsing and mode separation passed");
    }
}
