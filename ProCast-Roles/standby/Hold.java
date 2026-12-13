import java.awt.*;
import java.awt.image.*;
import java.awt.geom.*;
import java.io.*;

// Offline 4-second seamless holding slate for the secondary encoder.
class Hold {
  static final Color lime=new Color(187,246,106);
  public static void main(String[] args) throws Exception {
    int w=1920,h=1080;
    BufferedImage image=new BufferedImage(w,h,BufferedImage.TYPE_3BYTE_BGR);
    Graphics2D g=image.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING,RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    try(BufferedOutputStream out=new BufferedOutputStream(System.out,1024*1024)){
      for(int frame=0;frame<120;frame++){
        double t=frame*Math.PI/60;
        g.setPaint(new GradientPaint(0,0,new Color(8,16,28),w,h,new Color(25,37,51)));
        g.fillRect(0,0,w,h);
        g.setColor(new Color(61,80,99,60));
        for(int x=0;x<w;x+=36)for(int y=0;y<h;y+=36)g.fillRect(x,y,2,2);
        int cx=1600,cy=636;
        for(int r=160;r<=710;r+=48){
          g.setStroke(new BasicStroke(2));
          g.setColor(new Color(130,173,161,40));
          g.drawOval(cx-r,cy-r,r*2,r*2);
          g.setColor(new Color(187,246,106,85));
          g.setStroke(new BasicStroke(4));
          g.draw(new Arc2D.Double(cx-r,cy-r,r*2,r*2,(int)(r*0.59-3*frame),14,Arc2D.OPEN));
        }
        for(int n=0;n<29;n++){
          double v=0.19+0.81*Math.pow((1+Math.sin(t*2+n*.54))*.5,2);
          int size=(int)(v*184*(1-Math.abs(n-14)/21.0));
          g.setColor(lime);g.fillRoundRect(cx+(n-14)*16-5,cy-size/2,10,size,8,8);
        }
        g.fillRoundRect(140,190,16,16,8,8);
        g.setFont(new Font("Helvetica Neue",Font.BOLD,27));g.drawString("PROCAST     /     BROADCAST",178,208);
        g.setColor(Color.WHITE);g.setFont(new Font("Helvetica Neue",Font.BOLD,112));
        g.drawString("Coverage will",134,512);g.drawString("resume shortly.",134,642);
        g.setFont(new Font("Helvetica Neue",Font.PLAIN,40));
        g.setColor(new Color(193,206,220));g.drawString("Thanks for staying with us.",141,744);
        g.setColor(new Color(64,82,98));g.fillRect(140,883,480,4);
        g.setColor(lime);g.fillRect(140+(int)((1-Math.cos(t))*184),883,112,4);
        out.write(((DataBufferByte)image.getRaster().getDataBuffer()).getData());
      }
    }
  }
}
