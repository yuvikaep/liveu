package net.procast.studio;

// Sample twice a second. Reduce quickly, recover only after six quiet seconds.
final class LinkRate {
    private int ceiling,quiet;
    int current;
    void reset(int bps){ceiling=current=bps;quiet=0;}
    int update(int queue){
        int before=current;
        if(queue>=140000){
            current=Math.max(ceiling<=400000?160000:900000,current*7/10);
            quiet=0;
        }else if(queue<64000){
            if(++quiet>=12){
                current=Math.min(ceiling,current+(ceiling<=400000?40000:300000));
                quiet=0;
            }
        }else quiet=0;
        return current==before?0:current;
    }
}
